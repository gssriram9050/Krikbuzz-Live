import type { JwtPayload, UserRole } from "../types";

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
	let hex = "";
	for (let i = 0; i < bytes.length; i++) {
		hex += bytes[i].toString(16).padStart(2, "0");
	}
	return hex;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
	if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
		return null;
	}
	const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}

function base64UrlEncode(bytes: Uint8Array): string {
	let binary = "";
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> | null {
	if (!/^[A-Za-z0-9\-_]+$/.test(input)) return null;
	const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
	try {
		const binary = atob(padded);
		const out = new Uint8Array(new ArrayBuffer(binary.length));
		for (let i = 0; i < binary.length; i++) {
			out[i] = binary.charCodeAt(i);
		}
		return out;
	} catch {
		return null;
	}
}

async function derivePbkdf2(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			hash: "SHA-256",
			salt,
			iterations,
		},
		keyMaterial,
		DERIVED_KEY_BITS,
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
	crypto.getRandomValues(salt);
	const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
	return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
	const parts = storedHash.split("$");
	if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
	const iterations = Number.parseInt(parts[1], 10);
	if (!Number.isInteger(iterations) || iterations < 1 || iterations > 100_000) return false;
	const salt = hexToBytes(parts[2]);
	const expected = hexToBytes(parts[3]);
	if (!salt || !expected) return false;
	const derived = await derivePbkdf2(password, salt, iterations);
	return timingSafeEqualBytes(derived, expected);
}

async function importHmacKey(secret: string, usages: ("sign" | "verify")[]): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		usages,
	);
}

export async function signJwt(
	claims: { sub: string; email: string; name: string; role: UserRole },
	secret: string,
	expiresInSeconds = 60 * 60 * 24 * 7,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const payload: JwtPayload = {
		sub: claims.sub,
		email: claims.email,
		name: claims.name,
		role: claims.role,
		iat: now,
		exp: now + expiresInSeconds,
	};
	const headerB64 = base64UrlEncode(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
	const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
	const signingInput = `${headerB64}.${payloadB64}`;
	const key = await importHmacKey(secret, ["sign"]);
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput)));
	return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const [headerB64, payloadB64, sigB64] = parts;

	const headerBytes = base64UrlDecode(headerB64);
	const payloadBytes = base64UrlDecode(payloadB64);
	const sigBytes = base64UrlDecode(sigB64);
	if (!headerBytes || !payloadBytes || !sigBytes) return null;

	try {
		const header = JSON.parse(decoder.decode(headerBytes)) as { alg?: string; typ?: string };
		if (header.alg !== "HS256") return null;

		const key = await importHmacKey(secret, ["verify"]);
		const valid = await crypto.subtle.verify(
			"HMAC",
			key,
			sigBytes,
			encoder.encode(`${headerB64}.${payloadB64}`),
		);
		if (!valid) return null;

		const payload = JSON.parse(decoder.decode(payloadBytes)) as Partial<JwtPayload>;
		const now = Math.floor(Date.now() / 1000);
		if (
			typeof payload.sub !== "string" ||
			typeof payload.email !== "string" ||
			typeof payload.name !== "string" ||
			(payload.role !== "fan" && payload.role !== "admin") ||
			typeof payload.exp !== "number" ||
			payload.exp <= now ||
			typeof payload.iat !== "number"
		) {
			return null;
		}
		return payload as JwtPayload;
	} catch {
		return null;
	}
}
