<p align="left">
  <img src="./public/favicon.svg" alt="Krikbuzz Live logo" width="44" height="44" />
</p>

# Krikbuzz Live

Real-time T20 cricket scoreboard, ball-by-ball commentary, over predictions, moderated fan chat, and SQL-grounded AI match Q&A built end-to-end on Cloudflare.

[Live Demo](https://krikbuzz-live.gssriram.workers.dev) · [Architecture](./ARCHITECTURE.md) · `Cloudflare Workers` · `D1` · `Durable Objects` · `Workers AI`

## Live Demo

- **Production URL:** https://krikbuzz-live.gssriram.workers.dev
- **Always-Live Match (`demo`):** A SQLite-backed `MatchRoom` Durable Object runs a 3-second alarm loop that generates deliveries, updates overs and run rates, auto-scores completed overs, and loops seamlessly across innings. Open the link above to watch live deliveries stream in without logging in.

## What It Does

- **Live Scoreboard & 6-Slot Over Tracker:** Shows team crests, `runs/wickets`, legal-ball `overs` (`WD` and `NB` do not increment legal balls), `CRR`, `This Over` runs, active batter/bowler, and a 6-slot visual over tracker.
- **Sequenced WebSocket Fan-Out & Replay:** `MatchRoom` assigns monotonic `seq` numbers in D1 and fans out live deliveries over `/ws`. Reconnecting with `?since=<lastSeq>` replays missed balls in strict order using buffer-then-flush with zero gaps or duplicates.
- **Over Predictions & Live Leaderboard:** Fans pick `0-5`, `6-10`, or `11+` runs for the next upcoming over before its first legal ball. Overs auto-score on the 6th legal ball (`10` exact, `3` adjacent, `0` otherwise) and broadcast leaderboard updates over WebSocket.
- **Moderated Fan Chat:** Realtime chat with a 5 messages / 10 seconds sliding-window rate limit (`429` + `Retry-After` countdown) and pre-persistence abuse filtering (`422`) via Workers AI + keyword fallback.
- **Non-Blocking AI Commentary:** Deliveries broadcast immediately with deterministic commentary, while Workers AI enriches the line asynchronously in `ctx.waitUntil` and patches the matching ball in place via `ball_commentary`.
- **SQL-Grounded "Ask the Match":** Computes exact current-innings aggregates in D1 (top scorer, top bowler, run rate, boundaries, extras, recent over) and refuses out-of-scope questions (weather, salaries, future tournaments) before calling the LLM.
- **Dark-Default / Light Theme & Custom Branding:** Defaults to a broadcast charcoal theme (`#0b0f14` / `#131922`) with a persisted Light mode toggle (`#f1f5f9` / `#fafbfc`), `Inter` + `JetBrains Mono` typography, and original SVG crests.

## Tech Stack & Workflow

| Layer | Technology |
| :--- | :--- |
| Frontend | React 19, Vite 7, Tailwind CSS v4 (served via Workers Assets) |
| API & Routing | Cloudflare Workers + Hono (TypeScript) |
| Realtime Hub | SQLite-backed Durable Object (`MatchRoom`) + 3s Alarm loop |
| Database | Cloudflare D1 (`users`, `matches`, `balls`, `predictions`, `chat_messages`) |
| Auth | Web Crypto API (PBKDF2-SHA256 + HS256 JWT), zero Node-only deps |
| AI | Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) + deterministic fallbacks |

```mermaid
flowchart LR
    Browser["Browser (React SPA)"] -->|HTTPS /api/*| Worker["Cloudflare Worker (Hono)"]
    Browser <-->|WSS /ws?matchId=&since=| Worker
    Worker -->|Stub & Upgrade| DO["MatchRoom Durable Object"]
    Worker -->|Auth, Predictions, Chat, Ask SQL| D1[("Cloudflare D1")]
    DO -->|Persist Balls, Score Overs, Chat| D1
    Worker -->|Moderation & Ask Phrasing| AI["Workers AI"]
    DO -.->|waitUntil Async Commentary| AI
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the data model, buffer-then-flush replay invariants, and 100k-fan scaling trade-offs.

## Quick Local Setup

```bash
npm install
cp .dev.vars.example .dev.vars
# Set a random local JWT_SECRET inside .dev.vars

npx wrangler d1 execute krikbuzz-db --local --file=src/worker/db/schema.sql
npm run build
npx wrangler dev --local --port 8787
```

Open `http://localhost:8787` in your browser.

### Test Suites

```bash
npm run lint          # ESLint check
npm run test:unit     # Unit tests (cricket math, scoring, locks, moderation, crypto, intent)
npm run test:contract # HTTP API contract suite (uses BASE_URL, defaults to http://127.0.0.1:8787)
npm run test:ws       # 50-client concurrent WS latency + reconnect replay test
```

## Test Logins & Feature Status

- **Fan Account:** Click **Sign Up** in the top header (or `POST /api/auth/signup`) to register immediately. Self-signup always assigns `role: "fan"`.
- **Admin Role (Optional):** Promote a registered user directly in D1 to unlock the header **Next Ball** button (`POST /api/matches/:id/simulate`):
  ```bash
  npx wrangler d1 execute krikbuzz-db --local \
    --command="UPDATE users SET role = 'admin' WHERE email = 'you@example.com';"
  ```

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **M1** | Edge-native Cloudflare stack, Web Crypto PBKDF2 + HS256 JWT, RBAC | Done |
| **M2** | Auth flows (`signup`, `login`, `me`), `401`/`403`/`409` enforcement | Done |
| **M3** | 3s `MatchRoom` simulator, legal-ball overs, WS fan-out & `since=` replay | Done |
| **M4** | Over predictions (`0-5`, `6-10`, `11+`), lock-on-start, auto-scoring, leaderboard | Done |
| **M5** | Moderated fan chat (`422` block without saving, `429` 5 msgs / 10s limit) | Done |
| **M6** | Non-blocking AI commentary patches + SQL-grounded Ask the Match with refusals | Done |
| **M7** | Responsive Dark/Light UI, unit/contract/50-client WS tests, documentation | Done |

## AI Usage Log

| Area | How AI Was Used |
| :--- | :--- |
| **Development** | Built and audited iteratively with Antigravity (Gemini), with every API route, D1 query, WebSocket replay invariant, and UI state verified against live Wrangler runs and automated tests. |
| **Runtime Commentary** | Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) generates a 1-line description from a single delivery's JSON in `ctx.waitUntil` (`src/worker/lib/aiCommentary.ts`), keeping deterministic fallback text if AI is slow or unavailable. |
| **Runtime Moderation** | Workers AI classifies chat text for abuse alongside a fast keyword filter (`src/worker/lib/moderation.ts`) before any message is written to D1. |
| **Runtime Ask the Match** | D1 computes exact current-innings aggregates and blocks out-of-scope topics first (`src/worker/lib/askMatch.ts`); Workers AI only phrases answers from `SQL_AGGREGATES` JSON, with a deterministic SQL fallback. |
