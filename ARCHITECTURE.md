# Krikbuzz Live — Architecture

## System Overview

Krikbuzz Live runs on a single Cloudflare origin so the React SPA, REST API, WebSocket fan-out, Durable Object simulator, D1 SQLite database, and Workers AI share low-latency bindings without CORS overhead or external servers.

```mermaid
flowchart LR
    Client["Mobile / Desktop Browser\n(React + Vite + Tailwind)"]
    Assets["Workers Assets\n(dist/client)"]
    Worker["Cloudflare Worker\n(Hono REST + /ws router)"]
    DO["Durable Object: MatchRoom\n(SQLite-backed, 3s Alarm)"]
    D1[("Cloudflare D1\n(SQLite)")]
    AI["Workers AI\n(llama-3.1-8b-instruct)"]

    Client -->|"Static SPA"| Assets
    Client -->|"HTTPS /api/*"| Worker
    Client <-->|"WSS /ws?matchId=&since="| Worker
    Worker -->|"Upgrade + DO stub"| DO
    Worker -->|"Auth, Matches, Balls, Predictions,\nLeaderboard, Chat History, Ask SQL"| D1
    Worker -->|"Moderation & /ask phrasing"| AI
    DO -->|"Persist balls, score overs,\nsave chat & AI commentary"| D1
    DO -.->|"ctx.waitUntil async commentary"| AI
```

## Data Model (D1 / SQLite)

Defined in [schema.sql](src/worker/db/schema.sql):

- **`users`** (`id` PK, `email` UNIQUE, `password_hash`, `name`, `role` `'fan'|'admin'`, `created_at`)
- **`matches`** (`id` PK incl. seeded `'demo'`, `title`, `team_a`, `team_b`, `status`, `innings`, `legal_balls`, `runs`, `wickets`, `updated_at`)
- **`balls`** (`id` PK, `match_id` FK, `seq`, `innings`, `over_num`, `ball_in_over`, `batter`, `bowler`, `runs`, `extra_type`, `is_legal`, `is_wicket`, `commentary`, `created_at`, **`UNIQUE(match_id, seq)`**)
- **`predictions`** (`id` PK, `match_id` FK, `user_id` FK, `innings`, `over_num`, `bucket` `'0-5'|'6-10'|'11+'`, `points`, `created_at`, **`UNIQUE(user_id, match_id, innings, over_num)`**)
- **`chat_messages`** (`id` PK, `match_id` FK, `user_id` FK, `user_name`, `text`, `created_at`)

Key indexes:
- `idx_balls_match_seq(match_id, seq)` — fast `since=<seq>` replay and monotonic `MAX(seq)` lookup.
- `idx_balls_match_innings_over(match_id, innings, over_num)` — fast over auto-scoring.
- `idx_predictions_match_innings_over(match_id, innings, over_num)` and `idx_predictions_match_user(match_id, user_id)` — fast scoring and user history.
- `idx_chat_match_created(match_id, created_at)` — chronological recent chat reads.

## `MatchRoom` Durable Object & Buffer-Then-Flush Replay

Each match maps to one SQLite-backed Durable Object instance (`MATCH_ROOM.idFromName(matchId)`):

1. **Monotonic sequencing:** `emitNextBall()` serializes concurrent `alarm()` and `POST /simulate` calls behind an in-memory promise mutex (`emitPromise`), writes the `balls` row and `matches` snapshot atomically via `DB.batch(...)`, and updates `nextSeq` in DO storage.
2. **Always-live demo loop:** For match id `'demo'`, `alarm()` emits one T20 delivery every `3000 ms` and reschedules itself in `finally`. When an innings hits 20 overs (`120` legal balls) or `10` wickets, the simulator rolls over (`1 → 2 → 1`) while keeping `seq` strictly increasing forever.
3. **Buffer-then-flush reconnect replay on `/ws?matchId=<id>&since=<seq>`:**
   - Upon upgrade, the socket is registered in `this.clients` with `{ replaying: true, buffer: [], lastSeq: since }`.
   - Any live `ball` broadcast fired while D1 is being queried is pushed into `state.buffer` instead of sent out-of-order.
   - Once `SELECT ... FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC` resolves, missed balls are sent strictly ascending, updating `lastSeq`.
   - Buffered live frames are sorted by `seq` and flushed only where `frame.seq > state.lastSeq`.
   - The socket transitions to `replaying: false` for direct live fan-out.
   - **Result:** zero gaps and zero duplicates across disconnects, races, and restarts.
4. **Non-blocking side events:**
   - `ball_commentary`, `chat`, and `leaderboard_update` are sent only to `!state.replaying` clients so they never interfere with `ball` sequence state.
   - AI commentary runs inside `ctx.waitUntil(...)` *after* the ball is already broadcast with deterministic fallback text.
   - Chat rate limiting (`5 msgs / 10s` per user) runs in memory inside `MatchRoom` (pre-checked before Workers AI moderation so `422` blocks never burn clean-message quota).

## Grounding AI in SQL Aggregates

- **`Ask the Match` (`POST /api/matches/:id/ask`)** never passes raw ball rows to the LLM for arithmetic.
- First, D1 computes exact aggregates strictly scoped to the current innings (`seq > MAX(seq)` of other innings, making it immune to `'demo'` loop resets): score, wickets, legal overs, run rate, top batters (with balls faced, fours, sixes), top bowlers (with wickets, runs conceded, overs), extras, boundaries, dots, and the most recent over.
- Second, out-of-scope or unanswerable questions (weather, salaries, future World Cup predictions, non-match topics) are refused **before** calling Workers AI.
- Third, if Workers AI is available, it receives only the compact `SQL_AGGREGATES` JSON to phrase a 1–2 sentence answer; otherwise a deterministic SQL-only answer builder replies instantly.

## What Breaks First at 100,000 Concurrent Fans?

1. **Single `MatchRoom` Durable Object fan-out & memory/CPU ceiling:**
   - One DO instance holding 100k open WebSockets and serializing 100k `JSON.stringify` / `ws.send()` frames per ball will saturate its single-thread CPU, memory, and outbound socket bandwidth, pushing tail latency well past 1s.
   - *Fix:* Split into a **1 writer/coordinator DO** (runs simulator, sequences balls, scores overs) + **sharded fan-out edge DOs** (e.g., 50–100 `FanoutRoom` shards, ~1k–2k sockets each), propagating each ball via Pub/Sub / Cloudflare Queues or internal RPC tree fan-out, and adopting WebSocket Hibernation (`ctx.acceptWebSocket`) so idle sockets don't pin memory.
2. **D1 single-writer write contention (chat bursts & prediction rush):**
   - At 100k fans, simultaneous prediction locks right before an over starts and high chat volume contend on D1's single SQLite writer.
   - *Fix:* Buffer accepted chat/predictions through Cloudflare Queues with batched writes, shard chat per room/region, cache read-heavy `/matches`, `/balls`, and `/leaderboard` responses briefly at the edge (Workers Cache API / KV / R2 snapshots).
3. **Workers AI throughput & latency budget:**
   - Calling the LLM synchronously per chat message across thousands of messages/sec hits AI rate limits and spikes tail latency.
   - *Fix:* Keep the fast deterministic filter on the hot path, batch or rate-cap AI moderation calls, and publish commentary asynchronously once per ball (never per client).

## Key Trade-Offs

- **Single `MatchRoom` DO (no sharding yet):** Dramatically simpler consistency and exact buffer-then-flush ordering on the Workers Free plan, sufficient for 50–1,000+ concurrent fans per match.
- **Standard `ws.accept()` vs Hibernation API:** Chosen so in-memory `replaying` + `buffer` state remains trivially atomic across `await` boundaries during replay.
- **Web Crypto PBKDF2 (100k) + HS256 JWT:** Zero Node-only dependencies, instant edge verification without a D1 session lookup on every request; trade-off is stateless tokens require short expiry or revocation lists for forced sign-out.
- **Deterministic fallbacks for AI features:** Keeps local development fast (no remote AI requirement) and guarantees live delivery never stalls on LLM latency or outages.
