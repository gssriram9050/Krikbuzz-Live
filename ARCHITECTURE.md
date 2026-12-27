<div align="center">

<img src="./public/favicon.svg" alt="Krikbuzz Live logo" width="60" height="60" />

# Krikbuzz Live — Architecture

**Single-origin Cloudflare architecture combining Hono REST APIs, a SQLite-backed `MatchRoom` Durable Object, Cloudflare D1, and Workers AI.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-krikbuzz--live.workers.dev-10b981?style=flat-square&logo=cloudflareworkers&logoColor=white)](https://krikbuzz-live.gssriram.workers.dev)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Cloudflare D1](https://img.shields.io/badge/Database-D1%20SQLite-0051c3?style=flat-square&logo=sqlite&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Durable Objects](https://img.shields.io/badge/Realtime-Durable%20Objects-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![Workers AI](https://img.shields.io/badge/AI-Workers%20AI-8b5cf6?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers-ai/)

[Overview](./README.md) · [Live Demo](https://krikbuzz-live.gssriram.workers.dev) · [System Topology](#system-topology) · [Data Model](#data-model) · [Trade-Offs](#key-engineering-trade-offs)

</div>

---

## System Topology

Krikbuzz Live serves the React SPA and handles REST + WebSocket traffic from the same Cloudflare Worker origin (`run_worker_first: ["/api/*", "/ws"]`), eliminating CORS overhead and keeping compute, state, and inference co-located at the edge.

```text
+-----------------------------------------------------------------------------+
|                        Browser Client (React + Tailwind)                    |
+-------------------+-----------------------------------+---------------------+
                    | Static SPA                        | HTTPS /api/* & WSS /ws
                    v                                   v
      +---------------------------+       +-----------------------------------+
      |      Workers Assets       |       |     Cloudflare Worker (Hono)      |
      |       (dist/client)       |       |  REST API + /ws Upgrade Router    |
      +---------------------------+       +-----+-----------------+-----+-----+
                                                |                 |     |
                 +------------------------------+                 |     |
                 |                                                |     |
                 v                                                v     |
+---------------------------------+      DB.batch / Reads    +----+-----------+
|  MatchRoom Durable Object       | -----------------------> | Cloudflare D1  |
|  - Serialized seq mutex         |                          |   (SQLite)     |
|  - 3s demo Alarm simulator      | <----------------------- +----------------+
|  - Buffer-then-flush WS replay  |       Replay / Queries              |
|  - Sliding-window chat limit    |                                     |
+----------------+----------------+                                     |
                 |                                                      |
                 | ctx.waitUntil(commentary)                            |
                 +------------------------+   Moderation & Ask Phrasing |
                                          v                             v
                                      +---------------------------------------+
                                      |              Workers AI               |
                                      |  (@cf/meta/llama-3.1-8b-instruct-     |
                                      |                fast)                  |
                                      +---------------------------------------+
```

---

## Live Ball Tick, Non-Blocking AI Patch & Reconnect Replay

```text
1. 3-SECOND TICK & ASYNC AI COMMENTARY PATCH
------------------------------------------------------------------------------
MatchRoom Alarm (3000ms)
  |--[1] DB.batch(INSERT ball, UPDATE match) ------------------> Cloudflare D1
  |--[2] WS broadcast { type: "ball", seq, commentary: fallback } --> Clients
  '--[3] ctx.waitUntil(generateAiBallCommentary) --------------> Workers AI
            |
            '-- 1-line commentary (<= 5000ms)
                  |-- UPDATE balls SET commentary WHERE id ----> Cloudflare D1
                  '-- WS broadcast { type: "ball_commentary", seq, commentary }

2. CLIENT RECONNECT CATCH-UP (/ws?matchId=demo&since=<lastSeq>)
------------------------------------------------------------------------------
Client --[GET /ws?since=N]--> Worker --[Upgrade]--> MatchRoom DO
  |                                                   |-- state.replaying = true
  |                                                   |-- buffer any live balls
  |                                                   |-- SELECT balls WHERE seq > N
  |<--[1] Missed balls from D1 (seq > N, ASC) --------|
  |<--[2] Flush buffered live balls (seq > lastSeq) --|
  |                                                   '-- state.replaying = false
  |<==[3] Direct live WS fan-out =====================|
```

---

## Data Model

Defined in [schema.sql](./src/worker/db/schema.sql):

| Table | Key Columns | Constraints & Purpose |
| :--- | :--- | :--- |
| **`users`** | `id` PK, `email`, `password_hash`, `name`, `role`, `created_at` | `UNIQUE(email)`, `role IN ('fan', 'admin')` (self-signup forces `'fan'`). |
| **`matches`** | `id` PK, `title`, `team_a`, `team_b`, `status`, `innings`, `legal_balls`, `runs`, `wickets`, `updated_at` | Seeded with always-live `'demo'` match (`Mumbai Mavericks` vs `Bengaluru Blazers`). |
| **`balls`** | `id` PK, `match_id` FK, `seq`, `innings`, `over_num`, `ball_in_over`, `batter`, `bowler`, `runs`, `extra_type`, `is_legal`, `is_wicket`, `commentary`, `created_at` | `UNIQUE(match_id, seq)` ensures strict monotonic delivery ordering. |
| **`predictions`** | `id` PK, `match_id` FK, `user_id` FK, `innings`, `over_num`, `bucket`, `points`, `created_at` | `UNIQUE(user_id, match_id, innings, over_num)`, `bucket IN ('0-5', '6-10', '11+')`. |
| **`chat_messages`** | `id` PK, `match_id` FK, `user_id` FK, `user_name`, `text`, `created_at` | Stores only moderation-approved messages (`422` blocks never persist). |

### Key D1 Indexes
- `idx_balls_match_seq(match_id, seq)` — Supports `since=<seq>` replay and `MAX(seq)` recovery.
- `idx_balls_match_innings_over(match_id, innings, over_num)` — Supports over auto-scoring on the 6th legal ball.
- `idx_predictions_match_innings_over(match_id, innings, over_num)` and `idx_predictions_match_user(match_id, user_id)` — Support over settlement and per-user pick history.
- `idx_chat_match_created(match_id, created_at)` — Supports chronological recent chat retrieval.

### `MatchRoom` Durable Object State
- **Persisted DO Storage:** `matchId` and `nextSeq` (synchronized against `MAX(seq) + 1` in D1 on cold start).
- **In-Memory State:** `clients` map (`{ ws, replaying, buffer, lastSeq }`), `chatWindows` sliding 10-second rate-limit timestamps per `user_id`, and `emitPromise` mutex serializing concurrent `alarm()` and `POST /simulate` calls.

---

## Key Engineering Trade-Offs

| Decision | Trade-Off & Rationale |
| :--- | :--- |
| **Single `MatchRoom` DO vs. centralized Redis/WS server** | Eliminates external brokers and guarantees single-writer `seq` consistency + atomic buffer-then-flush replay on Cloudflare Workers. At 100k+ concurrent fans, this single DO becomes the CPU/socket fan-out bottleneck and would be split into 1 coordinator DO + sharded `FanoutRoom` edge DOs using WebSocket Hibernation. |
| **`ctx.waitUntil` non-blocking AI patch vs. blocking ticks** | Live deliveries broadcast immediately with deterministic commentary (`< 100ms` local, `113ms` avg WAN) while Workers AI enriches and patches `ball_commentary` in the background, preventing LLM latency from stalling the 3-second simulator. |
| **SQL-grounded Q&A vs. unconstrained RAG** | `Ask the Match` runs exact D1 aggregate queries scoped to the current innings (`seq > MAX(seq)` of other innings) and refuses out-of-scope topics via regex before calling Workers AI, preventing hallucinated math or off-topic answers. |
| **5000ms AI timeout + deterministic fallback** | Protects user-facing `/ask` and `/chat` endpoints from hanging under AI cold starts while logging `[AI]` errors and falling back cleanly to deterministic SQL answers and keyword moderation. |
| **Web Crypto PBKDF2 + stateless HS256 JWT** | Avoids Node-only crypto packages and per-request D1 session lookups; revoked or deleted user tokens rely on `/api/auth/me` `401`/`404` cleanup or token expiry rather than server-side session state. |
