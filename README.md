<div align="center">

<img src="./public/favicon.svg" alt="Krikbuzz Live logo" width="60" height="60" />

# Krikbuzz Live

**Real-time T20 cricket scoreboard, ball-by-ball commentary, over predictions, moderated fan chat, and SQL-grounded AI match Q&A built end-to-end on Cloudflare.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-krikbuzz--live.workers.dev-10b981?style=flat-square&logo=cloudflareworkers&logoColor=white)](https://krikbuzz-live.gssriram.workers.dev)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Hono](https://img.shields.io/badge/API-Hono-e36002?style=flat-square&logo=hono&logoColor=white)](https://hono.dev/)
[![Cloudflare D1](https://img.shields.io/badge/Database-D1%20SQLite-0051c3?style=flat-square&logo=sqlite&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Durable Objects](https://img.shields.io/badge/Realtime-Durable%20Objects-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![Workers AI](https://img.shields.io/badge/AI-Workers%20AI-8b5cf6?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers-ai/)
[![React](https://img.shields.io/badge/Frontend-React%2019-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Checks](https://img.shields.io/badge/Tests-Unit%20%26%20Contract%20Pass-10b981?style=flat-square)](#feature--qa-status-checklist)

[Live Demo](https://krikbuzz-live.gssriram.workers.dev) · [Architecture](./ARCHITECTURE.md) · [Setup](#local-setup--deployment) · [Verification Checklist](#feature--qa-status-checklist)

</div>

---

## Live Demo

- **Production URL:** https://krikbuzz-live.gssriram.workers.dev
- **Always-Live `demo` Match:** A SQLite-backed `MatchRoom` Durable Object runs a 3-second alarm loop that generates T20 deliveries, tracks legal-ball overs, auto-scores predictions, and loops continuously across innings. Open the link above to watch live balls stream in immediately without signing in.

## What It Does

- **3-Second Live Simulator & Scoreboard:** Emits realistic deliveries (`0–6` runs, wickets, `WD`, `NB`) every 3 seconds with team SVG crests, exact `CRR`, `This Over` run totals, active batter/bowler indicators, and a 6-slot visual over tracker.
- **Zero-Gap WebSocket Replay:** Every delivery receives a monotonic `seq` number stored in D1. Clients reconnecting with `/ws?matchId=demo&since=<lastSeq>` receive missed deliveries in strict order via a buffer-then-flush handshake with zero gaps or duplicates.
- **Legal-Ball Over Tracking:** Wide (`WD`) and no-ball (`NB`) extras add runs without incrementing `legal_balls`, keeping cricket overs (`X.0`–`X.5`) and `This Over` calculations accurate across innings rollovers.
- **Locked Over Predictions & Live Leaderboard:** Signed-in fans pick `0-5`, `6-10`, or `11+` runs for the next upcoming over. Started or duplicate overs reject with `409`, completed overs auto-score on the 6th legal ball (`10` exact, `3` adjacent, `0` otherwise), and leaderboard updates broadcast over WebSocket.
- **Moderated Fan Chat (`422` / `429`):** Enforces a sliding-window limit of 5 messages per 10 seconds (`429` + `Retry-After` cooldown timer) and pre-persistence abuse filtering (`422`) via Workers AI plus keyword fallback.
- **Non-Blocking AI Commentary:** Deliveries broadcast immediately with deterministic fallback text while `MatchRoom` enriches commentary asynchronously via `ctx.waitUntil` (`@cf/meta/llama-3.1-8b-instruct-fast`) and patches matching balls in place over WebSocket (`ball_commentary`).
- **SQL-Grounded "Ask the Match":** Computes exact current-innings aggregates in D1 (top scorer, top bowler, CRR, boundaries, extras, recent over) and refuses out-of-scope questions (`grounded: false`) before calling the LLM.

## Tech Stack

| Layer | Technology | Why It Was Chosen |
| :--- | :--- | :--- |
| **Edge API & Routing** | Cloudflare Workers + Hono | Single-origin REST + WebSocket routing with low latency and zero cold-start server management. |
| **Realtime Hub & Sim** | SQLite-backed Durable Object (`MatchRoom`) | Guarantees serialized `seq` generation, 3s alarm scheduling, and atomic buffer-then-flush WS replay per match. |
| **Database** | Cloudflare D1 (SQLite) | Relational persistence for `users`, `matches`, `balls`, `predictions`, and `chat_messages` with native Worker bindings. |
| **AI Inference** | Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) | Built-in edge inference with zero external API keys, paired with 5000ms timeouts and deterministic fallbacks. |
| **Auth & Security** | Web Crypto API (PBKDF2-SHA256 + HS256 JWT) | Zero Node-only dependencies (`bcrypt`, `express`, `ws`), running natively in the Workers runtime. |
| **Frontend** | React 19 + TypeScript + Vite + Tailwind CSS v4 | Mobile-first responsive UI served from the same origin via Workers Assets with Dark-default and Light themes. |

## Visual Architecture Preview

```mermaid
flowchart LR
    Browser["Browser Client (React SPA)"] -->|"HTTPS /api/*"| Worker["Cloudflare Worker (Hono)"]
    Browser <-->|"WSS /ws?matchId=&since="| Worker
    Worker -->|"Stub & Upgrade"| DO["MatchRoom Durable Object"]
    Worker -->|"Auth, Predictions, Chat, Ask SQL"| D1[("Cloudflare D1")]
    DO -->|"Persist Balls, Score Overs, Chat"| D1
    Worker -->|"Moderation & Ask Phrasing"| AI["Workers AI"]
    DO -.->|"ctx.waitUntil Async Commentary"| AI
```

For sequence diagrams, full table schemas, and 100k-fan scaling trade-offs, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## Local Setup & Deployment

### Prerequisites
- Node.js 20+ and npm
- A Cloudflare account (only needed for remote D1 provisioning and `wrangler deploy`)

### 1. Clone & Install
```bash
git clone https://github.com/gssriram9050/Krikbuzz-Live.git
cd Krikbuzz-Live
npm install
```

### 2. Configure Local Environment
```bash
cp .dev.vars.example .dev.vars
```
Set a random 32-byte `JWT_SECRET` inside `.dev.vars` (ignored by git):
```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex'))" > .dev.vars
```

### 3. Apply Local D1 Schema & Build
```bash
npx wrangler d1 execute krikbuzz-db --local --file=src/worker/db/schema.sql
npm run build
```

### 4. Run Locally
```bash
npx wrangler dev --local --port 8787
```
Open `http://localhost:8787` in your browser (or use `npm run dev` for Vite HMR during UI edits).

### 5. Production Deploy (Cloudflare Workers)
```bash
npx wrangler login
npx wrangler d1 create krikbuzz-db
# Copy the returned database_id into wrangler.jsonc
npx wrangler d1 execute krikbuzz-db --remote --file=src/worker/db/schema.sql
npx wrangler secret put JWT_SECRET
npm run deploy
```

## Test Logins & API Quick Reference

- **Fan Account:** Click **Sign Up** in the top header (or `POST /api/auth/signup`) to create an account immediately. Self-signup always assigns `role: "fan"`.
- **Admin Role (Optional):** Promote a registered user in D1 to unlock the header **Next Ball** button (`POST /api/matches/:id/simulate`):
  ```bash
  npx wrangler d1 execute krikbuzz-db --local \
    --command="UPDATE users SET role = 'admin' WHERE email = 'you@example.com';"
  ```

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check (`{ status: "ok" }`) |
| `POST /api/auth/signup` | Public | Register user (`201`, forces `role: "fan"`, `409` duplicate email) |
| `POST /api/auth/login` | Public | Authenticate (`200 { token, user }`, `401` invalid credentials) |
| `GET /api/auth/me` | Bearer JWT | Return current authenticated user (`401` if unauthenticated) |
| `GET /api/matches` | Public | List matches (wakes and includes always-live `demo` match) |
| `GET /api/matches/:id/balls?since=` | Public | Fetch sequenced balls (`seq > since`, ascending) |
| `GET /ws?matchId=&since=` | Public | Live WebSocket stream with `since=` replay |
| `POST /api/matches/:id/predictions` | Bearer JWT | Submit over prediction (`0-5`, `6-10`, `11+`; `409` if locked/duplicate) |
| `GET /api/matches/:id/predictions` | Bearer JWT | Fetch caller's predictions for the match |
| `GET /api/matches/:id/leaderboard` | Public | Ranked prediction points and exact-hit leaderboard |
| `GET /api/matches/:id/chat?limit=` | Public | Fetch recent moderated chat messages |
| `POST /api/matches/:id/chat` | Bearer JWT | Post fan chat (`422` abuse block, `429` >5 msgs/10s) |
| `POST /api/matches/:id/ask` | Public | SQL-grounded Q&A (`grounded: true/false`, `400` empty question) |
| `POST /api/matches/:id/simulate` | Admin JWT | Emit next ball immediately (`401` unauth, `403` fan) |

## Feature & QA Status Checklist

- [x] Edge-native Worker API (Hono) + D1 remote schema (`krikbuzz-db`)
- [x] Durable Object (`MatchRoom`) WebSocket hub with `since=<seq>` zero-gap replay
- [x] 3-second looping match simulator with legal-ball over tracking & rollover-leak fix
- [x] Dismissed batter slot parity fix (`repeatAfterWicket: 0`)
- [x] Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) non-blocking commentary patching + initials-safe sanitizer
- [x] SQL-grounded "Ask the Match" with out-of-scope refusals & singular grammar fixes
- [x] Over predictions (lock/duplicate `409`) & live leaderboard
- [x] Fan chat moderation (`422`) & rate limiting (`429`)
- [x] Auth flows (`201`/`200`/`401`/`409`) & session persistence
- [x] Dark-default / Light themes, static header, custom SVG crests, responsive mobile layout
- [x] `npm run lint` (0 errors, 0 warnings), `npm run test:unit` (13/13), `npm run test:contract` (9/9), and 50-client WS load test
- [x] Remote D1 cleaned (`users=0, predictions=0, chat_messages=0`)
- [x] No secrets committed (`.gitignore` verified, `JWT_SECRET` stored via Wrangler secret)

## AI Usage Log

| Area | Details & Manual Verification |
| :--- | :--- |
| **Development Assistance** | Implemented and audited iteratively with Antigravity (Gemini), with all Worker routes, D1 queries, WebSocket replay ordering, and UI states verified directly via automated tests and live browser/CLI inspection. |
| **Workers AI Model Migration** | Live `wrangler tail` diagnostics caught `AiError: 5028` on `@cf/meta/llama-3.1-8b-instruct` (deprecated 2026-05-30); migrated `aiCommentary.ts`, `askMatch.ts`, and `moderation.ts` to `@cf/meta/llama-3.1-8b-instruct-fast` with 5000ms timeouts and explicit `[AI]` error logging. |
| **Commentary Sanitizer Fix** | Live WebSocket inspection showed player initials (`S. Yadav`, `M. Siraj`) truncating the 1-line commentary regex; updated `sanitizeCommentary` to require a 2+ character token before sentence punctuation and enforce minimum length `12`. |
| **Runtime Guardrails** | `Ask the Match` computes exact current-innings SQL aggregates first, refuses out-of-scope queries before invoking the LLM, and falls back deterministically when AI is unavailable locally. |
