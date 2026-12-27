import { createMiddleware } from "hono/factory";
import { verifyJwt } from "../lib/crypto";
import type { AppEnv, UserRole } from "../types";

async function drainBody(req: Request): Promise<void> {
	if (!req.body || req.bodyUsed) return;
	try {
		await req.arrayBuffer();
	} catch {
		// Ignore unreadable/aborted request body
	}
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	const authHeader = c.req.header("Authorization");
	if (!authHeader || !authHeader.startsWith("Bearer ")) {
		await drainBody(c.req.raw);
		return c.json({ error: "Unauthorized: missing Bearer token" }, 401);
	}

	const secret = c.env.JWT_SECRET;
	if (!secret) {
		await drainBody(c.req.raw);
		return c.json({ error: "Server auth configuration error" }, 500);
	}

	const token = authHeader.slice(7).trim();
	if (!token) {
		await drainBody(c.req.raw);
		return c.json({ error: "Unauthorized: empty Bearer token" }, 401);
	}

	const payload = await verifyJwt(token, secret);
	if (!payload) {
		await drainBody(c.req.raw);
		return c.json({ error: "Unauthorized: invalid or expired token" }, 401);
	}

	c.set("user", {
		id: payload.sub,
		email: payload.email,
		name: payload.name,
		role: payload.role,
		created_at: "",
	});

	await next();
});

export function requireRole(...allowedRoles: UserRole[]) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const user = c.get("user");
		if (!user) {
			await drainBody(c.req.raw);
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (!allowedRoles.includes(user.role)) {
			await drainBody(c.req.raw);
			return c.json({ error: "Forbidden: insufficient role" }, 403);
		}
		await next();
	});
}
