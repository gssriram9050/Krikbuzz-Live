import { DurableObject } from "cloudflare:workers";
import { generateAiBallCommentary } from "../lib/aiCommentary";
import { scoreCompletedOver } from "../lib/predictions";
import { DEMO_MATCH_ID, generateNextDelivery } from "../lib/simulator";
import type {
	BallCommentaryWsEvent,
	BallRow,
	BallWsEvent,
	ChatMessageRow,
	ChatWsEvent,
	LeaderboardWsEvent,
	MatchDto,
	MatchRow,
	WorkerBindings,
} from "../types";

const ALARM_INTERVAL_MS = 3000;
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const MATCH_ID_KEY = "matchId";
const NEXT_SEQ_KEY = "nextSeq";
const LAST_ACTIVITY_KEY = "lastActivity";
const CHAT_RATE_LIMIT_MAX = 5;
const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;

interface SocketAttachment {
	lastSeq: number;
}

interface ClientState {
	ws: WebSocket;
	replaying: boolean;
	buffer: BallWsEvent[];
	lastSeq: number;
}

/**
 * SQLite-backed Durable Object managing:
 * - Monotonic per-match delivery sequence persisted in D1 and cached in DO state
 * - 3-second Alarm loop for match id 'demo' with 15-minute idle auto-sleep
 * - Live WebSocket fan-out (Hibernation API) with strict buffer-then-flush reconnect replay
 * - Prediction auto-scoring after the 6th legal ball of each over
 * - Per-user sliding-window chat rate limiting (5 msgs / 10s) and live chat broadcast
 */
export class MatchRoom extends DurableObject<WorkerBindings> {
	private clients = new Map<WebSocket, ClientState>();
	private chatWindows = new Map<string, number[]>();
	private matchId: string | null = null;
	private nextSeq: number | null = null;
	private lastActivity: number | null = null;
	private cachedMatch: MatchRow | null = null;
	private emitPromise: Promise<{ ball: BallRow; match: MatchDto } | null> | null = null;

	constructor(ctx: DurableObjectState, env: WorkerBindings) {
		super(ctx, env);
	}

	private async resolveMatchId(explicitId?: string | null): Promise<string> {
		if (explicitId && explicitId.trim()) {
			const clean = explicitId.trim();
			if (this.matchId !== clean) {
				this.matchId = clean;
				await this.ctx.storage.put(MATCH_ID_KEY, clean);
			}
			return clean;
		}
		if (this.matchId) return this.matchId;
		const stored = await this.ctx.storage.get<string>(MATCH_ID_KEY);
		if (stored) {
			this.matchId = stored;
			return stored;
		}
		this.matchId = DEMO_MATCH_ID;
		await this.ctx.storage.put(MATCH_ID_KEY, DEMO_MATCH_ID);
		return DEMO_MATCH_ID;
	}

	private async ensureNextSeq(matchId: string): Promise<number> {
		if (this.nextSeq !== null) return this.nextSeq;

		const row = await this.env.DB.prepare(
			"SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?1",
		)
			.bind(matchId)
			.first<{ max_seq: number }>();
		const dbNext = (row?.max_seq ?? 0) + 1;
		const stored = await this.ctx.storage.get<number>(NEXT_SEQ_KEY);
		this.nextSeq = Math.max(dbNext, stored ?? 1);
		return this.nextSeq;
	}

	private async touchActivity(): Promise<void> {
		const now = Date.now();
		this.lastActivity = now;
		await this.ctx.storage.put(LAST_ACTIVITY_KEY, now);
	}

	private async getLastActivity(): Promise<number> {
		if (this.lastActivity !== null) return this.lastActivity;
		const stored = await this.ctx.storage.get<number>(LAST_ACTIVITY_KEY);
		this.lastActivity = typeof stored === "number" ? stored : 0;
		return this.lastActivity;
	}

	private async ensureDemoAlarm(matchId: string): Promise<void> {
		if (matchId !== DEMO_MATCH_ID) return;
		const currentAlarm = await this.ctx.storage.getAlarm();
		if (currentAlarm === null) {
			await this.ctx.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
		}
	}

	private pruneChatWindow(userId: string, now: number): number[] {
		const cutoff = now - CHAT_RATE_LIMIT_WINDOW_MS;
		const existing = this.chatWindows.get(userId) ?? [];
		const active = existing.filter((ts) => ts > cutoff);
		if (active.length === 0) {
			this.chatWindows.delete(userId);
		} else {
			this.chatWindows.set(userId, active);
		}
		return active;
	}

	private checkChatRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
		const now = Date.now();
		const active = this.pruneChatWindow(userId, now);
		if (active.length >= CHAT_RATE_LIMIT_MAX) {
			const oldest = active[0];
			const retryAfterMs = Math.max(1000, oldest + CHAT_RATE_LIMIT_WINDOW_MS - now);
			return { allowed: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
		}
		return { allowed: true, retryAfterSec: 0 };
	}

	private recordChatTimestamp(userId: string): { allowed: boolean; retryAfterSec: number } {
		const now = Date.now();
		const active = this.pruneChatWindow(userId, now);
		if (active.length >= CHAT_RATE_LIMIT_MAX) {
			const oldest = active[0];
			const retryAfterMs = Math.max(1000, oldest + CHAT_RATE_LIMIT_WINDOW_MS - now);
			return { allowed: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
		}
		active.push(now);
		this.chatWindows.set(userId, active);
		return { allowed: true, retryAfterSec: 0 };
	}

	private async emitNextBall(
		matchId: string,
		enrichAi = true,
	): Promise<{ ball: BallRow; match: MatchDto } | null> {
		// Serialize concurrent alarm() and POST /simulate calls so seq stays strictly monotonic.
		while (this.emitPromise) {
			await this.emitPromise.catch(() => null);
		}

		const run = async (): Promise<{ ball: BallRow; match: MatchDto } | null> => {
			let match = this.cachedMatch?.id === matchId ? this.cachedMatch : null;
			if (!match) {
				match = await this.env.DB.prepare(
					"SELECT id, title, team_a, team_b, status, innings, legal_balls, runs, wickets, updated_at FROM matches WHERE id = ?1",
				)
					.bind(matchId)
					.first<MatchRow>();
			}

			if (!match) {
				return null;
			}

			const seq = await this.ensureNextSeq(matchId);
			const { ball, updatedMatch } = generateNextDelivery(match, seq);

			await this.env.DB.batch([
				this.env.DB.prepare(
					`INSERT INTO balls (
						id, match_id, seq, innings, over_num, ball_in_over,
						batter, bowler, runs, extra_type, is_legal, is_wicket,
						commentary, created_at
					) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
				).bind(
					ball.id,
					ball.match_id,
					ball.seq,
					ball.innings,
					ball.over_num,
					ball.ball_in_over,
					ball.batter,
					ball.bowler,
					ball.runs,
					ball.extra_type,
					ball.is_legal,
					ball.is_wicket,
					ball.commentary,
					ball.created_at,
				),
				this.env.DB.prepare(
					`UPDATE matches
					 SET status = ?1, innings = ?2, legal_balls = ?3, runs = ?4, wickets = ?5, updated_at = ?6
					 WHERE id = ?7`,
				).bind(
					updatedMatch.status,
					updatedMatch.innings,
					updatedMatch.legal_balls,
					updatedMatch.runs,
					updatedMatch.wickets,
					updatedMatch.updated_at,
					matchId,
				),
			]);

			this.cachedMatch = {
				id: match.id,
				title: match.title,
				team_a: match.team_a,
				team_b: match.team_b,
				status: updatedMatch.status,
				innings: updatedMatch.innings,
				legal_balls: updatedMatch.legal_balls,
				runs: updatedMatch.runs,
				wickets: updatedMatch.wickets,
				updated_at: updatedMatch.updated_at,
			};
			this.nextSeq = seq + 1;
			await this.ctx.storage.put(NEXT_SEQ_KEY, this.nextSeq);

			const event: BallWsEvent = {
				type: "ball",
				...ball,
				match: updatedMatch,
			};
			this.broadcastBall(event);

			// Non-blocking AI commentary enrichment only when active listeners exist (or explicit /simulate).
			if (enrichAi) {
				this.ctx.waitUntil(this.enrichBallCommentary(ball));
			}

			// Auto-score predictions immediately after the 6th legal ball of an over is persisted.
			if (ball.is_legal === 1 && ball.ball_in_over === 6) {
				try {
					const scored = await scoreCompletedOver(
						this.env.DB,
						matchId,
						ball.innings,
						ball.over_num,
						ball.seq,
					);
					if (scored) {
						const lbEvent: LeaderboardWsEvent = {
							type: "leaderboard_update",
							leaderboard: scored.leaderboard,
							scored_over: scored.summary,
						};
						this.broadcastSideEvent(lbEvent);
					}
				} catch (err) {
					console.error("Failed to auto-score over:", err);
				}
			}

			return { ball, match: updatedMatch };
		};

		this.emitPromise = run();
		try {
			return await this.emitPromise;
		} finally {
			this.emitPromise = null;
		}
	}

	private removeClient(ws: WebSocket, code = 1011, reason = "Send failed"): void {
		this.clients.delete(ws);
		try {
			ws.close(code, reason);
		} catch {
			// Ignore close errors on dead socket
		}
	}

	private getActiveClients(): ClientState[] {
		const active: ClientState[] = [];
		for (const ws of this.ctx.getWebSockets()) {
			let state = this.clients.get(ws);
			if (!state) {
				const attachment = ws.deserializeAttachment() as SocketAttachment | null;
				state = {
					ws,
					replaying: false,
					buffer: [],
					lastSeq: typeof attachment?.lastSeq === "number" ? attachment.lastSeq : 0,
				};
				this.clients.set(ws, state);
			}
			active.push(state);
		}
		return active;
	}

	private sendBallEvent(state: ClientState, event: BallWsEvent): boolean {
		if (event.seq <= state.lastSeq) return true;
		try {
			state.ws.send(JSON.stringify(event));
			state.lastSeq = event.seq;
			state.ws.serializeAttachment({ lastSeq: state.lastSeq } satisfies SocketAttachment);
			return true;
		} catch {
			this.removeClient(state.ws, 1011, "Send failed");
			return false;
		}
	}

	private broadcastBall(event: BallWsEvent): void {
		for (const state of this.getActiveClients()) {
			if (state.replaying) {
				state.buffer.push(event);
			} else {
				this.sendBallEvent(state, event);
			}
		}
	}

	private async enrichBallCommentary(ball: BallRow): Promise<void> {
		try {
			const aiLine = await generateAiBallCommentary(ball, this.env.AI);
			if (!aiLine || aiLine === ball.commentary) return;

			await this.env.DB.prepare("UPDATE balls SET commentary = ?1 WHERE id = ?2")
				.bind(aiLine, ball.id)
				.run();

			const patchEvent: BallCommentaryWsEvent = {
				type: "ball_commentary",
				seq: ball.seq,
				commentary: aiLine,
			};
			this.broadcastSideEvent(patchEvent);
		} catch (err) {
			console.error("[AI] Non-blocking commentary patch failed:", err);
		}
	}

	private broadcastSideEvent(event: BallCommentaryWsEvent | ChatWsEvent | LeaderboardWsEvent): void {
		const payload = JSON.stringify(event);
		for (const state of this.getActiveClients()) {
			if (state.replaying) continue;
			try {
				state.ws.send(payload);
			} catch {
				this.removeClient(state.ws, 1011, "Send failed");
			}
		}
	}

	private async handleWebSocket(request: Request, matchId: string, url: URL): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("Expected Upgrade: websocket", { status: 426 });
		}

		const sinceParam = url.searchParams.get("since");
		const parsedSince = sinceParam !== null ? Number.parseInt(sinceParam, 10) : 0;
		const since = Number.isFinite(parsedSince) && parsedSince > 0 ? parsedSince : 0;

		const pair = new WebSocketPair();
		const [clientSocket, serverSocket] = Object.values(pair);
		serverSocket.serializeAttachment({ lastSeq: since } satisfies SocketAttachment);
		this.ctx.acceptWebSocket(serverSocket);

		const state: ClientState = {
			ws: serverSocket,
			replaying: true,
			buffer: [],
			lastSeq: since,
		};
		this.clients.set(serverSocket, state);

		this.ctx.waitUntil(
			(async () => {
				try {
					const { results } = await this.env.DB.prepare(
						`SELECT id, match_id, seq, innings, over_num, ball_in_over,
						        batter, bowler, runs, extra_type, is_legal, is_wicket,
						        commentary, created_at
						 FROM balls
						 WHERE match_id = ?1 AND seq > ?2
						 ORDER BY seq ASC`,
					)
						.bind(matchId, since)
						.all<BallRow>();

					if (!this.clients.has(serverSocket)) return;

					// 1. Send all missed balls from D1 in strict ascending seq order.
					for (const row of results ?? []) {
						if (!this.sendBallEvent(state, { type: "ball", ...row })) return;
					}

					// 2. Flush any live broadcasts buffered during the D1 query with seq > lastSentSeq.
					state.buffer.sort((a, b) => a.seq - b.seq);
					for (const frame of state.buffer) {
						if (!this.sendBallEvent(state, frame)) return;
					}

					// 3. Transition socket to direct live fan-out.
					state.buffer = [];
					state.replaying = false;
				} catch (err) {
					console.error("MatchRoom replay error:", err);
					this.removeClient(serverSocket, 1011, "Replay error");
				}
			})(),
		);

		return new Response(null, { status: 101, webSocket: clientSocket });
	}

	async webSocketMessage(): Promise<void> {
		await this.touchActivity();
	}

	async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
		this.clients.delete(ws);
		try {
			ws.close(code, reason);
		} catch {
			// Socket already closed
		}
		await this.touchActivity();
	}

	async webSocketError(ws: WebSocket): Promise<void> {
		this.clients.delete(ws);
		try {
			ws.close(1011, "WebSocket error");
		} catch {
			// Ignore close errors
		}
		await this.touchActivity();
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		await this.touchActivity();
		const matchId = await this.resolveMatchId(url.searchParams.get("matchId"));
		await this.ensureDemoAlarm(matchId);

		if (url.pathname === "/ws") {
			return this.handleWebSocket(request, matchId, url);
		}

		if (url.pathname === "/ensure") {
			let emitted: { ball: BallRow; match: MatchDto } | null = null;
			if (matchId === DEMO_MATCH_ID) {
				const seqCheck = await this.ensureNextSeq(matchId);
				if (seqCheck === 1) {
					emitted = await this.emitNextBall(matchId, true);
				}
			}
			return Response.json({
				ok: true,
				matchId,
				clients: this.ctx.getWebSockets().length,
				bootstrapped: emitted !== null,
			});
		}

		if (url.pathname === "/simulate" && request.method === "POST") {
			const result = await this.emitNextBall(matchId, true);
			if (!result) {
				return Response.json({ error: "Match not found" }, { status: 404 });
			}
			return Response.json(result, { status: 201 });
		}

		if (url.pathname === "/chat/check-limit" && request.method === "POST") {
			const body = (await request.json().catch(() => null)) as { user_id?: string } | null;
			if (!body?.user_id) {
				return Response.json({ error: "user_id required" }, { status: 400 });
			}
			return Response.json(this.checkChatRateLimit(body.user_id));
		}

		if (url.pathname === "/chat/publish" && request.method === "POST") {
			const body = (await request.json().catch(() => null)) as {
				user_id?: string;
				user_name?: string;
				text?: string;
			} | null;
			if (!body?.user_id || !body?.user_name || !body?.text) {
				return Response.json({ error: "Invalid chat payload" }, { status: 400 });
			}

			const limit = this.recordChatTimestamp(body.user_id);
			if (!limit.allowed) {
				return Response.json(
					{ error: "Rate limit exceeded: max 5 messages per 10 seconds", retry_after: limit.retryAfterSec },
					{
						status: 429,
						headers: { "Retry-After": String(limit.retryAfterSec) },
					},
				);
			}

			const message: ChatMessageRow = {
				id: crypto.randomUUID(),
				match_id: matchId,
				user_id: body.user_id,
				user_name: body.user_name,
				text: body.text,
				created_at: new Date().toISOString(),
			};

			await this.env.DB.prepare(
				`INSERT INTO chat_messages (id, match_id, user_id, user_name, text, created_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
			)
				.bind(
					message.id,
					message.match_id,
					message.user_id,
					message.user_name,
					message.text,
					message.created_at,
				)
				.run();

			this.broadcastSideEvent({ type: "chat", message });
			return Response.json({ message }, { status: 201 });
		}

		return Response.json({ error: "Not found" }, { status: 404 });
	}

	async alarm(): Promise<void> {
		const matchId = await this.resolveMatchId();
		const hasActiveClients = this.ctx.getWebSockets().length > 0;
		try {
			await this.emitNextBall(matchId, hasActiveClients);
		} catch (err) {
			console.error(`MatchRoom alarm error for ${matchId}:`, err);
		}

		if (matchId !== DEMO_MATCH_ID) {
			return;
		}

		const lastActivity = await this.getLastActivity();
		if (
			this.ctx.getWebSockets().length === 0 &&
			Date.now() - lastActivity > IDLE_TIMEOUT_MS
		) {
			await this.ctx.storage.deleteAlarm();
			return;
		}

		await this.ctx.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
	}
}
