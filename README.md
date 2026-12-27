# Krikbuzz Live

Real-time T20 cricket scoreboard, ball-by-ball commentary, over predictions, moderated fan chat, and SQL-grounded AI match Q&A — built **100% end-to-end on Cloudflare** (Workers + Hono, SQLite-backed Durable Objects, D1, Workers AI, and Workers Assets).

## Tech Stack

- **Frontend:** React 19 + Vite 7 + Tailwind CSS v4 (mobile-first, served on the same origin via Workers Assets)
- **API:** Cloudflare Workers + Hono (TypeScript)
- **Realtime & Simulator:** SQLite-backed Durable Object (`MatchRoom` via `new_sqlite_classes`) handling `/ws` fan-out, **buffer-then-flush** reconnect replay, and a 3-second looping `demo` match Alarm simulator
- **Database:** Cloudflare D1 (SQLite) for `users`, `matches`, `balls`, `predictions`, and `chat_messages`
- **Auth:** Web Crypto API (`crypto.subtle` PBKDF2-SHA256 + HS256 HMAC-JWT); zero Node-only packages
- **AI:** Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct`) with deterministic fallbacks for local dev and outages

## Feature Status (M1–M7)

| Milestone | Feature | Status |
| --- | --- | --- |
| **M1** | Auth & Roles (`signup`, `login`, `me`, server-enforced `fan` / `admin`) | Verified |
| **M2** | Sequenced Live Feed (`runs`, `wickets`, legal-ball `overs`, `run_rate`) | Verified |
| **M3** | Realtime WebSocket fan-out (<1s across 50+ clients) + buffer-then-flush replay | Verified |
| **M4** | Over Predictions (`0-5`, `6-10`, `11+`), lock-on-start, `UNIQUE`, auto-score (`10`/`3`/`0`), live leaderboard | Verified |
| **M5** | Moderated Fan Chat (5 msgs / 10s → `429`, AI + keyword abuse filter → `422`) | Verified |
| **M6a** | Non-blocking 1-line AI commentary (`ball` immediate, `ball_commentary` async patch + fallback) | Verified |
| **M6b** | SQL-grounded "Ask the Match" (aggregates only; refuses out-of-scope questions) | Verified |
| **M7** | Mobile-first accessible UI, loading/empty/error states, unit/contract/load tests, docs | Verified |

## API & WebSocket Contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `201 { token, user }` (forces `role: "fan"`)
- `POST /api/auth/login` `{ email, password }` → `200 { token, user }`
- `GET /api/auth/me` (Bearer JWT) → `200 { user }`
- `GET /api/matches` → `{ matches }` (always includes live match id `demo`)
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls }` (strictly `seq > since`, ASC)
- `WS /ws?matchId=<id>&since=<seq>` → JSON events (`"type": "ball"` with monotonic `"seq"`, `"ball_commentary"`, `"chat"`, `"leaderboard_update"`)
- `POST /api/matches/:id/predictions` (Bearer JWT) `{ innings, over, bucket }` → `201` / `400` / `409`
- `GET /api/matches/:id/predictions` (Bearer JWT) → user's predictions for the match
- `GET /api/matches/:id/leaderboard` → `{ leaderboard }`
- `GET /api/matches/:id/chat?limit=50` → `{ messages }`
- `POST /api/matches/:id/chat` (Bearer JWT) `{ text }` → `201` / `422` (moderation) / `429` (rate limit)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer, grounded, stats_used }` (`400` on empty/long)
- `POST /api/matches/:id/simulate` (admin JWT) → `201 { ball, match }` (`401` unauthenticated, `403` for `fan`)

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure local secret:**
   Copy `.dev.vars.example` to `.dev.vars` and set a strong random `JWT_SECRET`:
   ```bash
   cp .dev.vars.example .dev.vars
   # Example: JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")
   ```
3. **Apply D1 schema locally:**
   ```bash
   npx wrangler d1 execute krikbuzz-db --local --file=src/worker/db/schema.sql
   ```
4. **Run locally:**
   ```bash
   npm run dev
   ```
   Or build and serve the production bundle locally with Wrangler:
   ```bash
   npm run build
   npx wrangler dev --local --port 8787
   ```

## Test Accounts (Fan & Admin)

- **Fan account:** Self-register in the UI (**Sign in → Sign up**) or via `POST /api/auth/signup`. Self-signup always assigns `role: "fan"`.
- **Admin account:** Promote an existing signed-up user directly in D1 (no weak default password is ever shipped):
  ```bash
  npx wrangler d1 execute krikbuzz-db --local \
    --command="UPDATE users SET role = 'admin' WHERE email = 'you@example.com';"
  ```
  Log out and back in to receive a JWT carrying `role: "admin"`, unlocking `POST /api/matches/:id/simulate` and the **Next Ball** button in the header.

## Testing & Verification

```bash
npm run lint              # ESLint check
npm run build             # TypeScript project build + Vite client/worker build
npm run test:unit         # Pure unit tests (cricket math, scoring, locks, moderation, crypto, intent)
npm run test:contract     # Full HTTP API contract tests (supports BASE_URL=...)
npm run test:ws           # 50-client concurrent WS fan-out latency + reconnect replay test
```

Example targeting a remote deployment:
```bash
BASE_URL=https://krikbuzz-live.<your-subdomain>.workers.dev npm run test:contract
BASE_URL=https://krikbuzz-live.<your-subdomain>.workers.dev ADMIN_TOKEN=<jwt> npm run test:ws
```

## Production Deployment (Cloudflare)

1. Create the D1 database and update `database_id` in `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create krikbuzz-db
   ```
2. Apply schema to remote D1:
   ```bash
   npx wrangler d1 execute krikbuzz-db --remote --file=src/worker/db/schema.sql
   ```
3. Set the production JWT secret:
   ```bash
   npx wrangler secret put JWT_SECRET
   ```
4. Build and deploy:
   ```bash
   npm run build && npx wrangler deploy
   ```

## AI Usage Log

- **Development assistance:** Scaffolded and implemented iteratively across Phases 1–5 with Antigravity (Gemini), with every route, D1 query, WebSocket reconnect invariant, and test run verified locally against Wrangler.
- **Runtime AI (Cloudflare Workers AI `@cf/meta/llama-3.1-8b-instruct`):**
  1. **Chat moderation** (`src/worker/lib/moderation.ts`): short-timeout JSON classifier paired with a deterministic keyword fallback.
  2. **Non-blocking ball commentary** (`src/worker/lib/aiCommentary.ts`): runs asynchronously via `ctx.waitUntil` after the ball is broadcast; only receives that single delivery's fields.
  3. **Ask the Match** (`src/worker/lib/askMatch.ts`): answers strictly from SQL-computed aggregates with out-of-scope refusal before calling the LLM and a deterministic SQL fallback when Workers AI is unavailable.
