import { Hono } from "hono";
import { answerMatchQuestion } from "./lib/askMatch";
import { hashPassword, signJwt, verifyPassword } from "./lib/crypto";
import { moderateChatMessage } from "./lib/moderation";
import { getMatchLeaderboard, isOverLocked, isValidBucket } from "./lib/predictions";
import { DEMO_MATCH_ID, toMatchDto } from "./lib/simulator";
import { requireAuth, requireRole } from "./middleware/auth";
import type {
	AppEnv,
	BallRow,
	ChatMessageRow,
	MatchRow,
	PredictionRow,
	PublicUser,
	UserRow,
} from "./types";

export { MatchRoom } from "./durable/MatchRoom";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = new Hono<AppEnv>();

app.onError((err, c) => {
	console.error("Unhandled Worker error:", err);
	return c.json({ error: "Internal server error" }, 500);
});

app.get("/api/health", (c) => {
	return c.json({ status: "ok" });
});

app.get("/api/matches", async (c) => {
	// Ensure the always-live demo match alarm loop is running (and bootstrapped on cold start).
	const demoRoom = c.env.MATCH_ROOM.get(c.env.MATCH_ROOM.idFromName(DEMO_MATCH_ID));
	try {
		await demoRoom.fetch(new Request(`http://do/ensure?matchId=${DEMO_MATCH_ID}`));
	} catch (err) {
		console.error("Failed to wake demo MatchRoom:", err);
	}

	const { results } = await c.env.DB.prepare(
		`SELECT id, title, team_a, team_b, status, innings, legal_balls, runs, wickets, updated_at
		 FROM matches
		 ORDER BY CASE WHEN id = 'demo' THEN 0 ELSE 1 END, updated_at DESC`,
	).all<MatchRow>();

	return c.json({
		matches: (results ?? []).map(toMatchDto),
	});
});

app.get("/api/matches/:id/balls", async (c) => {
	const matchId = c.req.param("id");
	const sinceRaw = c.req.query("since");
	const parsedSince = sinceRaw !== undefined ? Number.parseInt(sinceRaw, 10) : 0;
	const since = Number.isFinite(parsedSince) && parsedSince > 0 ? parsedSince : 0;

	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const { results } = await c.env.DB.prepare(
		`SELECT id, match_id, seq, innings, over_num, ball_in_over,
		        batter, bowler, runs, extra_type, is_legal, is_wicket,
		        commentary, created_at
		 FROM balls
		 WHERE match_id = ?1 AND seq > ?2
		 ORDER BY seq ASC`,
	)
		.bind(matchId, since)
		.all<BallRow>();

	return c.json({ balls: results ?? [] });
});

app.post("/api/matches/:id/simulate", requireAuth, requireRole("admin"), async (c) => {
	const matchId = c.req.param("id");
	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const room = c.env.MATCH_ROOM.get(c.env.MATCH_ROOM.idFromName(matchId));
	const doRes = await room.fetch(
		new Request(`http://do/simulate?matchId=${encodeURIComponent(matchId)}`, {
			method: "POST",
		}),
	);

	const payload = await doRes.json();
	return c.json(payload, doRes.status as 200 | 201 | 404 | 500);
});

app.get("/api/matches/:id/predictions", requireAuth, async (c) => {
	const matchId = c.req.param("id");
	const user = c.get("user");

	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const { results } = await c.env.DB.prepare(
		`SELECT id, match_id, user_id, innings, over_num, bucket, points, created_at
		 FROM predictions
		 WHERE match_id = ?1 AND user_id = ?2
		 ORDER BY innings DESC, over_num DESC`,
	)
		.bind(matchId, user.id)
		.all<PredictionRow>();

	return c.json({
		predictions: (results ?? []).map((p) => ({
			...p,
			over: p.over_num,
		})),
	});
});

app.post("/api/matches/:id/predictions", requireAuth, async (c) => {
	const matchId = c.req.param("id");
	const user = c.get("user");

	let body: { innings?: unknown; over?: unknown; bucket?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const innings = Number(body.innings);
	const over = Number(body.over);
	const bucket = body.bucket;

	if (!Number.isInteger(innings) || innings < 1 || innings > 2) {
		return c.json({ error: "innings must be 1 or 2" }, 400);
	}
	if (!Number.isInteger(over) || over < 0 || over >= 20) {
		return c.json({ error: "over must be an integer between 0 and 19" }, 400);
	}
	if (!isValidBucket(bucket)) {
		return c.json({ error: 'bucket must be one of "0-5", "6-10", "11+"' }, 400);
	}

	const match = await c.env.DB.prepare(
		"SELECT id, innings, legal_balls FROM matches WHERE id = ?1",
	)
		.bind(matchId)
		.first<{ id: string; innings: number; legal_balls: number }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	if (isOverLocked(match.innings, match.legal_balls, innings, over)) {
		return c.json(
			{
				error: `Predictions for innings ${innings}, over ${over + 1} are locked because that over has already started`,
			},
			409,
		);
	}

	const id = crypto.randomUUID();
	const createdAt = new Date().toISOString();

	try {
		await c.env.DB.prepare(
			`INSERT INTO predictions (id, match_id, user_id, innings, over_num, bucket, points, created_at)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)`,
		)
			.bind(id, matchId, user.id, innings, over, bucket, createdAt)
			.run();
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.includes("UNIQUE constraint failed")) {
			return c.json(
				{ error: "You have already submitted a prediction for this over" },
				409,
			);
		}
		throw err;
	}

	return c.json(
		{
			prediction: {
				id,
				match_id: matchId,
				user_id: user.id,
				innings,
				over_num: over,
				over,
				bucket,
				points: null,
				created_at: createdAt,
			},
		},
		201,
	);
});

app.get("/api/matches/:id/leaderboard", async (c) => {
	const matchId = c.req.param("id");
	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const leaderboard = await getMatchLeaderboard(c.env.DB, matchId);
	return c.json({ leaderboard });
});

app.get("/api/matches/:id/chat", async (c) => {
	const matchId = c.req.param("id");
	const limitRaw = c.req.query("limit");
	const parsedLimit = limitRaw !== undefined ? Number.parseInt(limitRaw, 10) : 50;
	const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;

	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const { results } = await c.env.DB.prepare(
		`SELECT id, match_id, user_id, user_name, text, created_at
		 FROM (
		     SELECT id, match_id, user_id, user_name, text, created_at
		     FROM chat_messages
		     WHERE match_id = ?1
		     ORDER BY created_at DESC
		     LIMIT ?2
		 )
		 ORDER BY created_at ASC`,
	)
		.bind(matchId, limit)
		.all<ChatMessageRow>();

	return c.json({ messages: results ?? [] });
});

app.post("/api/matches/:id/chat", requireAuth, async (c) => {
	const matchId = c.req.param("id");
	const user = c.get("user");

	let body: { text?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const text = typeof body.text === "string" ? body.text.trim() : "";
	if (!text) {
		return c.json({ error: "Message text is required" }, 400);
	}
	if (text.length > 300) {
		return c.json({ error: "Message must be 300 characters or fewer" }, 400);
	}

	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const room = c.env.MATCH_ROOM.get(c.env.MATCH_ROOM.idFromName(matchId));

	// 1. Pre-check rate limit before spending Workers AI quota.
	const preCheckRes = await room.fetch(
		new Request(`http://do/chat/check-limit?matchId=${encodeURIComponent(matchId)}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ user_id: user.id }),
		}),
	);
	const preCheck = (await preCheckRes.json()) as { allowed: boolean; retryAfterSec: number };
	if (!preCheck.allowed) {
		return c.json(
			{
				error: `Slow down! Max 5 messages per 10 seconds. Try again in ${preCheck.retryAfterSec}s.`,
				retry_after: preCheck.retryAfterSec,
			},
			429,
			{ "Retry-After": String(preCheck.retryAfterSec) },
		);
	}

	// 2. Moderate before persisting or broadcasting (HTTP 422 on abuse, does not burn quota).
	const moderation = await moderateChatMessage(text, c.env.AI);
	if (moderation.flagged) {
		return c.json(
			{
				error: "Message blocked by moderation policy",
				reason: moderation.reason ?? "Abusive or harassing content",
			},
			422,
		);
	}

	// 3. Record timestamp atomically in DO, persist to D1, and broadcast over /ws.
	const pubRes = await room.fetch(
		new Request(`http://do/chat/publish?matchId=${encodeURIComponent(matchId)}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				user_id: user.id,
				user_name: user.name,
				text,
			}),
		}),
	);

	const payload = await pubRes.json();
	const retryAfter = pubRes.headers.get("Retry-After");
	return c.json(
		payload,
		pubRes.status as 201 | 400 | 429 | 500,
		retryAfter ? { "Retry-After": retryAfter } : undefined,
	);
});

app.post("/api/matches/:id/ask", async (c) => {
	const matchId = c.req.param("id");

	let body: { question?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const question = typeof body.question === "string" ? body.question.trim() : "";
	if (!question) {
		return c.json({ error: "Question is required" }, 400);
	}
	if (question.length > 300) {
		return c.json({ error: "Question must be 300 characters or fewer" }, 400);
	}

	const result = await answerMatchQuestion(c.env.DB, matchId, question, c.env.AI);
	if (!result) {
		return c.json({ error: "Match not found" }, 404);
	}

	return c.json(result);
});

app.get("/ws", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "Expected Upgrade: websocket" }, 426);
	}

	const matchId = (c.req.query("matchId") || DEMO_MATCH_ID).trim() || DEMO_MATCH_ID;
	const sinceRaw = c.req.query("since") ?? "0";

	const match = await c.env.DB.prepare("SELECT id FROM matches WHERE id = ?1")
		.bind(matchId)
		.first<{ id: string }>();
	if (!match) {
		return c.json({ error: "Match not found" }, 404);
	}

	const room = c.env.MATCH_ROOM.get(c.env.MATCH_ROOM.idFromName(matchId));
	const forwardUrl = new URL("http://do/ws");
	forwardUrl.searchParams.set("matchId", matchId);
	forwardUrl.searchParams.set("since", sinceRaw);

	return room.fetch(
		new Request(forwardUrl.toString(), {
			method: "GET",
			headers: c.req.raw.headers,
		}),
	);
});

app.post("/api/auth/signup", async (c) => {
	let body: { email?: unknown; password?: unknown; name?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
	const password = typeof body.password === "string" ? body.password : "";
	const name = typeof body.name === "string" ? body.name.trim() : "";

	if (!EMAIL_RE.test(email)) {
		return c.json({ error: "Valid email is required" }, 400);
	}
	if (password.length < 8) {
		return c.json({ error: "Password must be at least 8 characters" }, 400);
	}
	if (name.length < 1 || name.length > 80) {
		return c.json({ error: "Name must be between 1 and 80 characters" }, 400);
	}

	const secret = c.env.JWT_SECRET;
	if (!secret) {
		return c.json({ error: "Server auth configuration error" }, 500);
	}

	const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?1")
		.bind(email)
		.first<{ id: string }>();
	if (existing) {
		return c.json({ error: "Email is already registered" }, 409);
	}

	const id = crypto.randomUUID();
	const passwordHash = await hashPassword(password);
	const createdAt = new Date().toISOString();
	// Always force 'fan' on self-signup; admin role must be provisioned server-side.
	const role = "fan" as const;

	try {
		await c.env.DB.prepare(
			"INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
		)
			.bind(id, email, passwordHash, name, role, createdAt)
			.run();
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.includes("UNIQUE constraint failed")) {
			return c.json({ error: "Email is already registered" }, 409);
		}
		throw err;
	}

	const user: PublicUser = {
		id,
		email,
		name,
		role,
		created_at: createdAt,
	};

	const token = await signJwt({ sub: user.id, email: user.email, name: user.name, role: user.role }, secret);
	return c.json({ token, user }, 201);
});

app.post("/api/auth/login", async (c) => {
	let body: { email?: unknown; password?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
	const password = typeof body.password === "string" ? body.password : "";

	if (!email || !password) {
		return c.json({ error: "Email and password are required" }, 400);
	}

	const secret = c.env.JWT_SECRET;
	if (!secret) {
		return c.json({ error: "Server auth configuration error" }, 500);
	}

	const row = await c.env.DB.prepare(
		"SELECT id, email, password_hash, name, role, created_at FROM users WHERE email = ?1",
	)
		.bind(email)
		.first<UserRow>();

	if (!row) {
		return c.json({ error: "Invalid email or password" }, 401);
	}

	const ok = await verifyPassword(password, row.password_hash);
	if (!ok) {
		return c.json({ error: "Invalid email or password" }, 401);
	}

	const user: PublicUser = {
		id: row.id,
		email: row.email,
		name: row.name,
		role: row.role,
		created_at: row.created_at,
	};

	const token = await signJwt({ sub: user.id, email: user.email, name: user.name, role: user.role }, secret);
	return c.json({ token, user });
});

app.get("/api/auth/me", requireAuth, async (c) => {
	const claims = c.get("user");
	const row = await c.env.DB.prepare(
		"SELECT id, email, name, role, created_at FROM users WHERE id = ?1",
	)
		.bind(claims.id)
		.first<PublicUser>();
	if (!row) {
		return c.json({ error: "User not found" }, 404);
	}
	return c.json({ user: row });
});

app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

export default app;
