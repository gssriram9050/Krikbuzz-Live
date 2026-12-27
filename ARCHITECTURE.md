<div align="center">

# Krikbuzz Live — Architecture

**Single-origin Cloudflare architecture combining Hono REST APIs, a SQLite-backed `MatchRoom` Durable Object, Cloudflare D1, and Workers AI.**

</div>

---

## System Topology

Krikbuzz Live serves the React SPA and handles REST + WebSocket traffic from the same Cloudflare Worker origin (`run_worker_first: ["/api/*", "/ws"]`), eliminating CORS overhead and keeping state close to the edge.

```mermaid
flowchart LR
    Browser["Browser Client (React + Tailwind)"] -->|"Static SPA"| Assets["Workers Assets (dist/client)"]
    Browser -->|"HTTPS /api/*"| Worker["Cloudflare Worker (Hono)"]
    Browser <-->|"WSS /ws?matchId=&since="| Worker
    Worker -->|"Auth, Matches, Balls,\nPredictions, Leaderboard, Chat, Ask"| D1[("Cloudflare D1 (SQLite)")]
    Worker -->|"Upgrade /ws, /simulate,\n/chat/check-limit, /chat/publish"| DO["Durable Object: MatchRoom\n(SQLite-backed, 3s Alarm)"]
    DO -->|"DB.batch Balls + Match Snapshot,\nScore Overs, Save Chat & Patches"| D1
    Worker -->|"Chat Moderation & Ask Phrasing"| AI["Workers AI\n(llama-3.1-8b-instruct-fast)"]
    DO -.->|"ctx.waitUntil Non-Blocking Commentary"| AI
```

---

## Ball Tick, Non-Blocking AI Patch & Reconnect Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Client as Browser Client
    participant Worker as Worker (Hono)
    participant DO as MatchRoom DO
    participant D1 as Cloudflare D1
    participant AI as Workers AI

    Note over DO: Every 3000ms (demo match alarm)
    DO->>D1: DB.batch(INSERT ball, UPDATE match)
    DO-->>Client: WS broadcast { type: "ball", seq, commentary: fallback }
    DO-)AI: ctx.waitUntil(generateAiBallCommentary)
    AI-->>DO: 1-line commentary (<= 5000ms)
    DO->>D1: UPDATE balls SET commentary WHERE id
    DO-->>Client: WS broadcast { type: "ball_commentary", seq, commentary }

    Note over Client,DO: Client reconnects after disconnect
    Client->>Worker: GET /ws?matchId=demo&since=lastSeq
    Worker->>DO: Forward WebSocket upgrade
    Note over DO: Set state.replaying = true, buffer live balls
    DO->>D1: SELECT balls WHERE match_id=? AND seq > ? ORDER BY seq ASC
    D1-->>DO: Missed balls
    DO-->>Client: Send missed balls strictly ascending
    DO-->>Client: Flush buffered live balls with seq > lastSeq
    Note over DO: Transition state.replaying = false
```

---

## Data Model (Cloudflare D1 & Durable Object State)

Defined in [schema.sql](./src/worker/db/schema.sql):

| Table | Key Columns | Constraints & Purpose |
| :--- | :--- | :--- |
| **`users`** | `id` PK, `email`, `password_hash`, `name`, `role`, `created_at` | `UNIQUE(email)`, `role IN ('fan', 'admin')` (self-signup forces `'fan'`). |
| **`matches`** | `id` PK, `title`, `team_a`, `team_b`, `status`, `innings`, `legal_balls`, `runs`, `wickets`, `updated_at` | Seeded with always-live `'demo'` match (`Mumbai Mavericks` vs `Bengaluru Blazers`). |
| **`balls`** | `id` PK, `match_id` FK, `seq`, `innings`, `over_num`, `ball_in_over`, `batter`, `bowler`, `runs`, `extra_type`, `is_legal`, `is_wicket`, `commentary`, `created_at` | `UNIQUE(match_id, seq)` ensures strict monotonic delivery ordering. |
| **`predictions`** | `id` PK, `match_id` FK, `user_id` FK, `innings`, `over_num`, `bucket`, `points`, `created_at` | `UNIQUE(user_id, match_id, innings, over_num)`, `bucket IN ('0-5', '6-10', '11+')`. |
| **`chat_messages`** | `id` PK, `match_id` FK, `user_id` FK, `user_name`, `text`, `created_at` | Stores only moderation-approved messages (`422` blocks never persist). |

### Key D1 Indexes
- `idx_balls_match_seq(match_id, seq)` — fast `since=<seq>` replay and `MAX(seq)` recovery.
- `idx_balls_match_innings_over(match_id, innings, over_num)` — fast over auto-scoring on the 6th legal ball.
- `idx_predictions_match_innings_over(match_id, innings, over_num)` & `idx_predictions_match_user(match_id, user_id)` — fast settlement and per-user pick history.
- `idx_chat_match_created(match_id, created_at)` — chronological recent chat retrieval.

### `MatchRoom` Durable Object State
- **Persisted DO Storage:** `matchId` and `nextSeq` (synchronized against `MAX(seq) + 1` in D1 on cold start).
- **In-Memory State:** `clients` map (`{ ws, replaying, buffer, lastSeq }`), `chatWindows` sliding 10-second rate-limit timestamps per `user_id`, and `emitPromise` mutex serializing concurrent `alarm()` and `POST /simulate` calls.

---

## Key Engineering Trade-Offs

| Decision | Trade-Off & Rationale |
| :--- | :--- |
| **Single `MatchRoom` DO vs. centralized Redis/WS server** | Eliminates external brokers and guarantees single-writer `seq` consistency + atomic buffer-then-flush replay on Cloudflare Free/Standard Workers. At 100k+ concurrent fans, this single DO becomes the CPU/socket fan-out bottleneck and would be split into 1 coordinator DO + sharded `FanoutRoom` edge DOs using WebSocket Hibernation. |
| **`ctx.waitUntil` non-blocking AI patch vs. blocking ticks** | Live deliveries broadcast immediately with deterministic commentary (`< 100ms` local, `113ms` avg WAN) while Workers AI enriches and patches `ball_commentary` in the background, preventing LLM latency from stalling the 3-second simulator. |
| **SQL-grounded Q&A vs. unconstrained RAG** | `Ask the Match` runs exact D1 aggregate queries scoped to the current innings (`seq > MAX(seq)` of other innings) and refuses out-of-scope topics via regex before calling Workers AI, preventing hallucinated math or off-topic answers. |
| **5000ms AI timeout + deterministic fallback** | Protects user-facing `/ask` and `/chat` endpoints from hanging under AI cold starts or deprecations while surfacing explicit `[AI]` error logs in `wrangler tail` and falling back cleanly to deterministic SQL answers and keyword moderation. |
| **Web Crypto PBKDF2 + stateless HS256 JWT** | Avoids Node-only crypto packages and per-request D1 session lookups; trade-off is that revoked or deleted user tokens rely on `/api/auth/me` `401`/`404` cleanup or token expiry rather than server-side session state. |
