import assert from "node:assert/strict";
import { describe, it } from "node:test";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");

async function api(method, path, body, token) {
	const headers = { Connection: "close" };
	if (body !== undefined) headers["Content-Type"] = "application/json";
	if (token) headers["Authorization"] = `Bearer ${token}`;
	const res = await fetch(`${BASE_URL}${path}`, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => null);
	return { status: res.status, data, headers: res.headers };
}

describe(`Krikbuzz Live API contract (${BASE_URL})`, () => {
	const email = `contract-${Date.now()}@krikbuzz.local`;
	let fanToken = "";

	it("GET /api/health returns { status: 'ok' }", async () => {
		const res = await api("GET", "/api/health");
		assert.equal(res.status, 200);
		assert.deepEqual(res.data, { status: "ok" });
	});

	it("POST /api/auth/signup enforces 'fan' role and /login + /me work", async () => {
		const signup = await api("POST", "/api/auth/signup", {
			email,
			password: "StrongPassword123!",
			name: "Contract Fan",
			role: "admin", // Must be ignored server-side
		});
		assert.equal(signup.status, 201);
		assert.equal(signup.data?.user?.role, "fan");
		assert.ok(typeof signup.data?.token === "string" && signup.data.token.length > 20);
		fanToken = signup.data.token;

		const dup = await api("POST", "/api/auth/signup", {
			email,
			password: "StrongPassword123!",
			name: "Dup Fan",
		});
		assert.equal(dup.status, 409);

		const badLogin = await api("POST", "/api/auth/login", {
			email,
			password: "WrongPassword!",
		});
		assert.equal(badLogin.status, 401);

		const login = await api("POST", "/api/auth/login", {
			email,
			password: "StrongPassword123!",
		});
		assert.equal(login.status, 200);
		assert.equal(login.data?.user?.email, email);

		const meNoAuth = await api("GET", "/api/auth/me");
		assert.equal(meNoAuth.status, 401);

		const me = await api("GET", "/api/auth/me", undefined, fanToken);
		assert.equal(me.status, 200);
		assert.equal(me.data?.user?.email, email);
	});

	it("GET /api/matches includes always-live match 'demo'", async () => {
		const res = await api("GET", "/api/matches");
		assert.equal(res.status, 200);
		const demo = res.data?.matches?.find((m) => m.id === "demo");
		assert.ok(demo, "Expected match id 'demo'");
		assert.equal(demo.status, "live");
		assert.equal(typeof demo.overs, "string");
		assert.equal(typeof demo.run_rate, "number");
	});

	it("GET /api/matches/demo/balls?since=0 returns sequential balls ASC", async () => {
		const res = await api("GET", "/api/matches/demo/balls?since=0");
		assert.equal(res.status, 200);
		const balls = res.data?.balls ?? [];
		assert.ok(balls.length >= 1, "Expected at least 1 demo ball");
		for (let i = 1; i < balls.length; i++) {
			assert.ok(balls[i].seq > balls[i - 1].seq, "Expected strictly increasing seq");
		}
	});

	it("POST /api/matches/demo/simulate rejects unauthenticated (401) and fan (403)", async () => {
		const unauth = await api("POST", "/api/matches/demo/simulate");
		assert.equal(unauth.status, 401);

		const asFan = await api("POST", "/api/matches/demo/simulate", undefined, fanToken);
		assert.equal(asFan.status, 403);
	});

	it("POST /api/matches/demo/predictions enforces auth, bucket, lock, and uniqueness", async () => {
		const matchesRes = await api("GET", "/api/matches");
		const demo = matchesRes.data.matches.find((m) => m.id === "demo");
		const nextOpenOver = demo.legal_balls === 0 ? 0 : Math.floor((demo.legal_balls - 1) / 6) + 1;
		const targetInnings = nextOpenOver >= 20 ? (demo.innings === 1 ? 2 : 1) : demo.innings;
		const targetOver = nextOpenOver >= 20 ? 0 : nextOpenOver;

		const unauth = await api("POST", "/api/matches/demo/predictions", {
			innings: targetInnings,
			over: targetOver,
			bucket: "6-10",
		});
		assert.equal(unauth.status, 401);

		const badBucket = await api(
			"POST",
			"/api/matches/demo/predictions",
			{ innings: targetInnings, over: targetOver, bucket: "invalid" },
			fanToken,
		);
		assert.equal(badBucket.status, 400);

		if (demo.legal_balls > 0) {
			const locked = await api(
				"POST",
				"/api/matches/demo/predictions",
				{
					innings: demo.innings,
					over: Math.floor((demo.legal_balls - 1) / 6),
					bucket: "6-10",
				},
				fanToken,
			);
			assert.equal(locked.status, 409);
		}

		const created = await api(
			"POST",
			"/api/matches/demo/predictions",
			{ innings: targetInnings, over: targetOver, bucket: "6-10" },
			fanToken,
		);
		assert.equal(created.status, 201);

		const dup = await api(
			"POST",
			"/api/matches/demo/predictions",
			{ innings: targetInnings, over: targetOver, bucket: "11+" },
			fanToken,
		);
		assert.equal(dup.status, 409);
	});

	it("GET /api/matches/demo/leaderboard returns ranked array", async () => {
		const res = await api("GET", "/api/matches/demo/leaderboard");
		assert.equal(res.status, 200);
		assert.ok(Array.isArray(res.data?.leaderboard));
	});

	it("POST /api/matches/demo/chat enforces moderation (422) and rate limit (429)", async () => {
		const abuse = await api(
			"POST",
			"/api/matches/demo/chat",
			{ text: "you are a fucking idiot go die" },
			fanToken,
		);
		assert.equal(abuse.status, 422);

		const statuses = [];
		for (let i = 1; i <= 6; i++) {
			const res = await api(
				"POST",
				"/api/matches/demo/chat",
				{ text: `Contract cheer #${i}` },
				fanToken,
			);
			statuses.push(res.status);
		}
		assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
	});

	it("POST /api/matches/demo/ask validates empty (400), answers grounded stats (200), and refuses out-of-scope (200)", async () => {
		const empty = await api("POST", "/api/matches/demo/ask", { question: "   " });
		assert.equal(empty.status, 400);

		const grounded = await api("POST", "/api/matches/demo/ask", {
			question: "What is the current run rate?",
		});
		assert.equal(grounded.status, 200);
		assert.equal(typeof grounded.data?.answer, "string");
		assert.equal(grounded.data?.grounded, true);

		const refused = await api("POST", "/api/matches/demo/ask", {
			question: "What is the weather in Mumbai right now?",
		});
		assert.equal(refused.status, 200);
		assert.equal(typeof refused.data?.answer, "string");
		assert.equal(refused.data?.grounded, false);
		assert.match(refused.data.answer, /only answer/i);
	});
});
