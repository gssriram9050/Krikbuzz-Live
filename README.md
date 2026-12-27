<div align="center">

<img src="./public/favicon.svg" alt="Krikbuzz Live logo" width="60" height="60" />

# Krikbuzz Live

**Real-time T20 cricket scoreboard, ball-by-ball commentary, over predictions, moderated fan chat, and SQL-grounded AI match Q&A on Cloudflare.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-krikbuzz--live.workers.dev-10b981?style=flat-square&logo=cloudflareworkers&logoColor=white)](https://krikbuzz-live.gssriram.workers.dev)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Hono](https://img.shields.io/badge/API-Hono-e36002?style=flat-square&logo=hono&logoColor=white)](https://hono.dev/)
[![Cloudflare D1](https://img.shields.io/badge/Database-D1%20SQLite-0051c3?style=flat-square&logo=sqlite&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Durable Objects](https://img.shields.io/badge/Realtime-Durable%20Objects-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![Workers AI](https://img.shields.io/badge/AI-Workers%20AI-8b5cf6?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers-ai/)
[![React](https://img.shields.io/badge/Frontend-React%2019-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[Live Demo](https://krikbuzz-live.gssriram.workers.dev) · [Architecture](./ARCHITECTURE.md) · [Project Structure](#project-structure) · [Local Setup](#local-setup--deployment) · [API](#api-reference)

</div>

---

## Overview

Krikbuzz Live is an edge-native cricket match centre running on a single Cloudflare origin (`https://krikbuzz-live.gssriram.workers.dev`). A SQLite-backed Durable Object (`MatchRoom`) drives an always-live `demo` T20 match every 3 seconds and fans out sequenced deliveries over WebSockets.

### Key Features

- **Live Scoreboard & Over Tracker:** Displays team crests, `runs/wickets`, legal-ball `overs` (`WD` and `NB` extras add runs without consuming legal balls), `CRR`, `This Over` runs, active batter/bowler, and a 6-slot visual over tracker.
- **Sequenced WebSocket Stream & Replay:** Assigns monotonic `seq` numbers persisted in D1. Clients reconnecting with `/ws?matchId=demo&since=<lastSeq>` receive missed deliveries in strict order via buffer-then-flush replay with zero gaps or duplicates.
- **Over Predictions & Leaderboard:** Authenticated fans predict `0-5`, `6-10`, or `11+` runs for the next upcoming over before its first legal ball. Overs auto-score on completion (`10` exact, `3` adjacent, `0` otherwise) and broadcast live leaderboard updates.
- **Moderated Fan Chat:** Enforces a sliding-window limit of 5 messages per 10 seconds (`429` with `Retry-After`) and pre-persistence abuse filtering (`422`) via Workers AI with a keyword fallback.
- **Non-Blocking AI Commentary:** Broadcasts deliveries immediately with deterministic fallback commentary while Workers AI generates a 1-line description asynchronously in `ctx.waitUntil` and patches the delivery in place (`ball_commentary`).
- **SQL-Grounded "Ask the Match":** Computes exact current-innings aggregates in D1 (top batters, top bowlers, run rate, boundaries, extras, recent over) and refuses out-of-scope questions (`grounded: false`) before calling the LLM.
- **Responsive Dark/Light UI:** Defaults to a broadcast charcoal theme (`#0b0f14` / `#131922`) with a persisted Light mode toggle (`#f1f5f9` / `#fafbfc`), `Inter` + `JetBrains Mono` typography, and mobile tab navigation.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 7, Tailwind CSS v4 | Mobile-first SPA served from Workers Assets on the same origin |
| **Edge API** | Cloudflare Workers + Hono | Typed REST endpoints and `/ws` WebSocket upgrade routing |
| **Realtime Hub** | SQLite-backed Durable Object (`MatchRoom`) | Serialized `seq` generation, 3s alarm simulator, WS fan-out, and chat rate limiting |
| **Database** | Cloudflare D1 (SQLite) | Persistent storage for `users`, `matches`, `balls`, `predictions`, and `chat_messages` |
| **AI** | Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) | Async ball commentary, chat moderation, and SQL-grounded Q&A phrasing |
| **Auth** | Web Crypto API (PBKDF2-SHA256 + HS256 JWT) | Password hashing and stateless token verification without Node-only dependencies |

---

## Architecture

```text
+-------------------+     HTTPS /api/*     +---------------------------+
|  Browser Client   | -------------------> |     Cloudflare Worker     |
|    (React SPA)    | <==================> |          (Hono)           |
+-------------------+  WSS /ws?matchId=... +-------------+-------------+
                                                         |
                   +-------------------------------------+-------------------------------------+
                   |                                     |                                     |
                   v                                     v                                     v
       +-----------------------+             +-----------------------+             +-----------------------+
       |  MatchRoom Durable    | ----------> |     Cloudflare D1     |             |      Workers AI       |
       |  Object (3s Alarm)    |             |       (SQLite)        | <---------- |  (llama-3.1-8b-fast)  |
       +-----------------------+             +-----------------------+             +-----------------------+
                   |                                                                           ^
                   +------------------------ ctx.waitUntil(AI commentary) ---------------------+
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for sequence flows, database schema details, and scaling trade-offs.

---

## Project Structure

```text
Krikbuzz-Live/
├── public/
│   └── favicon.svg                 # Custom SVG cricket-ball & live-signal icon
├── src/
│   ├── react-app/
│   │   ├── components/
│   │   │   ├── AskPanel.tsx        # SQL-grounded "Ask the Match" Q&A panel
│   │   │   ├── AuthModal.tsx       # Sign In / Sign Up modal dialog
│   │   │   ├── BallFeed.tsx        # Live ball-by-ball feed with over dividers
│   │   │   ├── ChatPanel.tsx       # Moderated fan chat with cooldown timer
│   │   │   ├── Icons.tsx           # Inline stroke SVG icons
│   │   │   ├── LeaderboardPanel.tsx# Live prediction points leaderboard
│   │   │   ├── Logo.tsx            # Brand mark SVG component
│   │   │   ├── PredictionsPanel.tsx# Upcoming-over bucket selector & picks history
│   │   │   ├── Scoreboard.tsx      # Hero scoreboard, crests, and 6-slot over tracker
│   │   │   └── TeamLogo.tsx        # Custom geometric SVG team crests
│   │   ├── hooks/
│   │   │   └── useMatchSocket.ts   # Initial load, WS reconnect replay, and event state
│   │   ├── lib/
│   │   │   └── cricket.ts          # Over formatting, CRR math, and outcome badge styles
│   │   ├── App.tsx                 # Main layout, theme toggle, header/footer, mobile tabs
│   │   ├── index.css               # Tailwind v4 theme variables and keyframes
│   │   ├── main.tsx                # React entrypoint
│   │   └── types.ts                # Frontend TypeScript interfaces
│   └── worker/
│       ├── db/
│       │   └── schema.sql          # D1 tables, indexes, and seeded 'demo' match
│       ├── durable/
│       │   └── MatchRoom.ts        # 3s alarm simulator, WS replay, chat rate limits
│       ├── lib/
│       │   ├── aiCommentary.ts     # Non-blocking Workers AI ball commentary & sanitizer
│       │   ├── askMatch.ts         # D1 aggregates, scope guard, and AI phrasing
│       │   ├── crypto.ts           # Web Crypto PBKDF2-SHA256 & HS256 JWT helpers
│       │   ├── moderation.ts       # Keyword + Workers AI chat moderation filter
│       │   ├── predictions.ts      # Over lock rules, scoring (10/3/0), leaderboard SQL
│       │   └── simulator.ts        # Realistic T20 delivery generator & innings rollover
│       ├── middleware/
│       │   └── auth.ts             # Bearer JWT & role-based access middleware
│       ├── index.ts                # Hono router & /ws entrypoint
│       └── types.ts                # Worker bindings and DTO types
├── tests/
│   ├── contract.test.mjs           # End-to-end HTTP API contract tests
│   ├── load-ws.mjs                 # 50-client WS fan-out & reconnect replay test
│   └── unit.test.ts                # Unit tests for math, scoring, moderation, and crypto
├── .dev.vars.example               # Template for local JWT_SECRET
├── eslint.config.js                # ESLint configuration
├── index.html                      # SPA shell, Google Fonts, and pre-hydration theme script
├── package.json                    # Scripts and Cloudflare-compatible dependencies
├── vite.config.ts                  # Vite + React + Tailwind + Cloudflare plugin config
└── wrangler.jsonc                  # Workers, D1, Durable Objects, and AI bindings
```

---

## Local Setup & Deployment

### Prerequisites
- Node.js 20+ and npm
- A Cloudflare account (required only for remote D1 provisioning and production deploy)

### 1. Clone & Install
```bash
git clone https://github.com/gssriram9050/Krikbuzz-Live.git
cd Krikbuzz-Live
npm install
```

### 2. Configure Local Secret
Create `.dev.vars` from `.dev.vars.example` and set a random 32-byte `JWT_SECRET`:
```bash
cp .dev.vars.example .dev.vars
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex'))" > .dev.vars
```

### 3. Initialize Local D1 & Run
```bash
npx wrangler d1 execute krikbuzz-db --local --file=src/worker/db/schema.sql
npm run build
npx wrangler dev --local --port 8787
```
Open `http://localhost:8787` in your browser (or run `npm run dev` for Vite HMR during frontend development).

### 4. Deploy to Cloudflare Workers
```bash
npx wrangler login
npx wrangler d1 create krikbuzz-db
# Update database_id in wrangler.jsonc with the UUID returned above
npx wrangler d1 execute krikbuzz-db --remote --file=src/worker/db/schema.sql
npx wrangler secret put JWT_SECRET
npm run deploy
```

---

## API Reference

> **Auth note:** Self-registration (`Sign Up` or `POST /api/auth/signup`) always assigns `role: "fan"`. To test admin simulation (`POST /api/matches/:id/simulate`), promote a user in D1 via `UPDATE users SET role = 'admin' WHERE email = '...';`.

| Method & Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check (`{ status: "ok" }`) |
| `POST /api/auth/signup` | Public | Create a fan account (`201`, `409` duplicate email) |
| `POST /api/auth/login` | Public | Issue JWT (`200`, `401` invalid credentials) |
| `GET /api/auth/me` | Bearer JWT | Return current user profile (`401` if unauthenticated) |
| `GET /api/matches` | Public | List matches (wakes and returns always-live `demo` match) |
| `GET /api/matches/:id/balls?since=` | Public | List deliveries with `seq > since` in ascending order |
| `GET /ws?matchId=&since=` | Public | Stream live match events with `since=` catch-up replay |
| `POST /api/matches/:id/predictions` | Bearer JWT | Submit over prediction (`0-5`, `6-10`, `11+`; `409` locked/duplicate) |
| `GET /api/matches/:id/predictions` | Bearer JWT | List the current user's match predictions |
| `GET /api/matches/:id/leaderboard` | Public | Return ranked fan leaderboard by points and exact hits |
| `GET /api/matches/:id/chat?limit=` | Public | List recent approved chat messages |
| `POST /api/matches/:id/chat` | Bearer JWT | Publish chat message (`422` blocked, `429` rate limit) |
| `POST /api/matches/:id/ask` | Public | Answer SQL-grounded match questions (`grounded: true/false`, `400` empty) |
| `POST /api/matches/:id/simulate` | Admin JWT | Trigger an immediate delivery (`401`/`403` otherwise) |

---

## Testing

```bash
npm run lint          # ESLint check
npm run test:unit     # Pure unit tests (cricket math, scoring, locks, moderation, crypto, intent)
npm run test:contract # HTTP API contract tests (supports BASE_URL=...)
npm run test:ws       # 50-client concurrent WebSocket fan-out & reconnect replay test
```
