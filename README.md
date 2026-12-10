# Algo Arena

A real-time multiplayer tech quiz for 2–8 players. Every match is twenty questions drawn from six subjects — DSA,
databases, SQL, computer networks, operating systems, and agentic AI — with a live scoreboard,
speed and streak bonuses, and Elo after every game. The server is authoritative: clients send
intents only and never learn the correct answer until the reveal.

> **Status:** Phases 0–7 complete, plus a quiz pivot that replaced the original puzzle rounds with a
> server-authored 216-question bank. Phase 8 deployment configuration, docs, and the post-deploy smoke
> test are ready; a live deploy needs the host accounts. See [Roadmap](#roadmap).

---

## Stack

| Layer      | Choice                                                           |
| ---------- | ---------------------------------------------------------------- |
| Frontend   | React + Vite + TypeScript, SVG/CSS motion                        |
| Realtime   | Node + TypeScript + `ws` (plain WebSockets, host-portable)       |
| Database   | MongoDB Atlas free cluster, official `mongodb` driver            |
| Auth       | Email + bcrypt, JWT; guest play supported                        |
| Deployment | Netlify static frontend + WebSocket host (Netlify Server/Render) |

No paid services, no credit card, no Redis. Room state lives in process memory.

## Repository layout

```
algo-arena/
├── packages/
│   ├── shared/    # Types, zod WS protocol, topics, timing/scoring constants
│   ├── server/    # Rooms, matchmaking, quiz bank/deck/scoring, auth, db
│   └── client/    # React app, lobby, question/reveal UI, leaderboards
├── deploy/        # Optional Netlify Server entry for a single-site deploy
├── scripts/       # Dev runner, dependency-free load test, post-deploy smoke
├── netlify.toml   # Static client build/headers
├── render.yaml    # Free WebSocket service blueprint
├── DEPLOYMENT.md  # Both free deployment paths, Atlas setup, smoke checks
└── .env.example
```

## Prerequisites

- Node.js **20.19+** (Vite 8 requirement) and npm 10+
- A free MongoDB Atlas account (optional; empty URI runs memory-only)

## Local setup

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # shared watcher + WS server + Vite client
```

- Client: http://localhost:5173
- WS server: ws://localhost:8080

## Scripts

| Command                | What it does                                 |
| ---------------------- | -------------------------------------------- |
| `npm run dev`          | Shared watcher + server + client             |
| `npm run build`        | Build shared, then server, then client       |
| `npm test`             | Run all unit tests with Vitest               |
| `npm run test:watch`   | Vitest in watch mode                         |
| `npm run typecheck`    | Strict TypeScript checks for every package   |
| `npm run lint`         | ESLint (flat config)                         |
| `npm run loadtest`     | Dependency-free WebSocket load test          |
| `npm run smoke`        | Post-deploy `/health` + WebSocket auth check |
| `npm run format`       | Prettier write                               |
| `npm run format:check` | Verify formatting without writing            |

`npm test` starts real `ws` servers on ephemeral ports and drives them with simulated clients that
validate every server frame against the shared schema. Suites cover protocol parsing, the question
bank and deck sampler, quiz scoring, auth/reconnect, lobby flows, host transfer, rate limits, health,
room cleanup, Elo math, persistence, leaderboard caching/rank, complete twenty-question live matches,
connection caps, backpressure, HTTP hardening headers, and lifecycle leak checks (**137 tests**).

## Question bank

The bank is server-only and never ships in the browser bundle, so answers cannot be read from the
client.

- **Six topics:** `dsa`, `databases`, `sql`, `networks`, `os`, `agentic_ai`.
- **216 questions:** 36 per topic (12 easy / 12 medium / 12 hard).
- **Deck rules:** every 20-question deck mixes all six topics. A fixed level (easy/medium/hard)
  filters difficulty but still mixes topics; Mixed draws roughly 7/7/6 easy/medium/hard.
- **Freshness:** the sampler avoids the most recently used question IDs, so consecutive games
  differ. A seeded RNG keeps a room's deck reproducible from its code, start time, and difficulty.
- **Timing:** easy 12s, medium 15s, hard 18s per question; 5s reveal; 3s opening countdown.
- **Scoring:** base 100/150/200 by difficulty, plus up to 60 speed bonus, plus a streak bonus of 20
  per consecutive correct answer (capped at four steps). A miss resets the streak.

## Environment variables

| Variable                       | Used by | Purpose                                                        |
| ------------------------------ | ------- | -------------------------------------------------------------- |
| `HOST`                         | server  | Bind address (default `0.0.0.0`)                               |
| `PORT`                         | server  | HTTP/WS listen port (default 8080)                             |
| `WS_PATH`                      | server  | WebSocket upgrade path (default `/ws`)                         |
| `LOG_LEVEL`                    | server  | `debug` / `info` / `warn` / `error` / `silent`                 |
| `CLIENT_ORIGIN`                | server  | Comma-separated origin allowlist (empty = any)                 |
| `MAX_CONNECTIONS`              | server  | Global socket cap (default 1000)                               |
| `AUTH_TIMEOUT_MS`              | server  | Close unauthenticated sockets after this (default 60000)       |
| `MAX_CONNECTIONS_PER_IP`       | server  | Sockets per client IP, 0 disables (default 50)                 |
| `MAX_BUFFERED_BYTES`           | server  | Slow-consumer outbound buffer, 0 disables (default 1048576)    |
| `TRUST_PROXY`                  | server  | Honor `X-Forwarded-For`; only behind a trusted proxy           |
| `TRUST_PROXY_HOPS`             | server  | Trusted proxy count for XFF, 1–10 (default 1)                  |
| `JWT_SECRET`                   | server  | HMAC secret for session tokens (empty = ephemeral dev secret)  |
| `MONGODB_URI`                  | server  | Atlas connection string (empty = memory-only)                  |
| `MONGODB_DB`                   | server  | Database name (default `algo_arena`)                           |
| `BCRYPT_ROUNDS`                | server  | Password hash cost, 4–15 (default 10)                          |
| `LEADERBOARD_REFRESH_MS`       | server  | Leaderboard cache lifetime (default 45000)                     |
| `MATCH_COUNTDOWN_MS`           | server  | Countdown before question one (default 3000)                   |
| `MATCH_REVEAL_MS`              | server  | Answer-reveal window between questions (default 5000)          |
| `MATCH_QUESTION_TIME_LIMIT_MS` | server  | Optional fixed limit for every question (overrides difficulty) |
| `VITE_WS_URL`                  | client  | Public WebSocket URL                                           |

`MATCH_ROUND_END_MS` and `MATCH_ROUND_TIME_LIMIT_MS` remain accepted as legacy aliases. Never commit
`.env` or real secrets; `.env.example` contains placeholders only.

## Protocol (v2)

The wire contract lives in [`packages/shared/src/protocol.ts`](packages/shared/src/protocol.ts) as
zod discriminated unions. Every frame is `{ v: 2, type, ...payload }`; mismatched versions get an
`unsupported_version` error with `serverVersion`, and unknown keys are rejected.

| Direction       | Messages                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Client → server | `auth`, `createRoom`, `joinRoom`, `quickMatch`, `setDifficulty`, `ready`, `startMatch`, `answer`, `leave`, `leaderboard` |
| Server → client | `session`, `roomState`, `countdown`, `questionStart`, `answerAck`, `questionEnd`, `matchEnd`, `leaderboard`, `error`     |

`questionStart` deliberately omits the correct index; `questionEnd` carries it along with the
explanation and per-player results. The strict schema rejects any `questionStart` that leaks it.

Connection flow:

1. Open `ws://<host>:8080/ws`.
2. Send `auth` with one of:
   - `{ name }` — guest session;
   - `{ name, email, password }` — register an account (password ≥ 8 characters);
   - `{ email, password }` — log in;
   - `{ token }` — resume a guest or account session.
3. Server replies with `session` (JWT token, user id, name, guest flag, rating, expiry). The JWT carries
   only `sub`, `name`, `guest`, `iat`, `exp`, and `jti` — never an email, password hash, or rating.
4. `createRoom` / `joinRoom` / `quickMatch` (optionally with `difficulty`); the server broadcasts
   `roomState`. The host may change `difficulty` with `setDifficulty` while the room is in the lobby.
5. `ready` toggles readiness; the host sends `startMatch` to begin once at least two players are
   connected (the room seats up to eight). Nothing starts automatically.

Operational guarantees:

- Authoritative room membership, host election, and 6-character codes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- Disconnect keeps a seat for **30s**; reconnecting with the session token restores it.
- A newer socket for the same session replaces the old one (old socket closes with code `4002`).
- Unauthenticated sockets close after 60s (code `4001`, `AUTH_TIMEOUT_MS`); the client reconnects so an
  idle sign-in screen stays ready.
- Per-connection message bursts, per-IP auth attempts, and per-session room create/join caps.
- 8 KB JSON limit (32 KB frame limit), heartbeat pings, stale-lobby cleanup every 30s.
- `roomState.revision` is monotonic so clients can discard out-of-order snapshots.
- `GET /health` returns protocol, uptime, room/player counts. No secrets are logged or served.

## Match state machine

[`matchManager.ts`](packages/server/src/matchManager.ts) owns every live match: the countdown,
twenty questions, reveal windows, scores, streaks, and final placements. Clients never compute a
score or advance a question; they send `answer` intents for the active `questionId` and receive
projections.

- **Lifecycle:** `countdown` → `questionStart` → answers → `questionEnd` (reveal) → next question;
  the twentieth reveal is followed by `matchEnd`.
- **No elimination:** every player answers all twenty questions. A player who never answers simply
  scores zero for that question; their seat is never removed.
- **Scoring:** base points by difficulty, a speed bonus scaled by remaining time, and a streak bonus
  that grows with consecutive correct answers and resets on a miss.
- **Question length:** 12s / 15s / 18s by difficulty unless `MATCH_QUESTION_TIME_LIMIT_MS` pins a
  test value. The server ends the question when everyone still in the match has answered or the
  clock expires.
- **Ratings:** placement by score, then correct count, then seat. Equal-rating matches use pairwise
  Elo (K=32, rounded, zero-sum adjusted, floor 100); four equal players still produce
  `[+16, +5, −5, −16]`.
- **Reconnect:** a session resuming inside the 30s grace window is replayed the current phase —
  `countdown`, `questionStart`, `questionEnd`, or `matchEnd` — without leaking answers.
- **Memory-only during play:** no database writes occur during a match; the single match insert and
  one ratings `bulkWrite` happen at `matchEnd`. The match document stores `questions` (id, topic,
  difficulty, window) and each player's `correctCount`, never the chosen answers of other players.

## Accounts and persistence

[`server.ts`](packages/server/src/server.ts) turns the `auth` intent into either a guest session or an
account session. Passwords are hashed with `bcryptjs` (pure JS, no native build); the plaintext never
leaves the request handler and is never logged.

- **JWT sessions:** `jsonwebtoken` signs HS256 tokens synchronously, so the in-memory session registry
  stays synchronous. Verification checks the algorithm and required claims. If `JWT_SECRET` is empty a
  random secret is generated per process (fine for local play, not for restarts).
- **Resume order:** the in-memory session is used first; otherwise the JWT is verified and, for
  accounts, the user is reloaded from persistence.
- **Accounts:** registering requires a name, valid email, and password of at least 8 characters.
  Duplicate emails are rejected by a unique partial index (`email_taken`); login failures always return
  `invalid_credentials`.
- **Persistence:** `MONGODB_URI` selects `MongoPersistence`; an empty value selects
  `MemoryPersistence`. `GET /health` reports no credentials, and the logger redacts
  token/secret/password/authorization/cookie fields.
- **One write at the end:** `MatchManager` computes Elo once, broadcasts it, and fires one
  `onMatchComplete` hook. The server writes **one match document** plus **one `bulkWrite`** of registered
  players' ratings. Guests appear in match history but never get a rating update.

Without an Atlas URI the game is fully playable but leaderboard history resets on restart. With Atlas,
the server creates the `users` and `matches` indexes on startup and fails fast if the cluster is
unreachable.

## Leaderboards

[`leaderboard.ts`](packages/server/src/leaderboard.ts) keeps the top 100 registered players in process
memory and refreshes the page in the background every **45s** (`LEADERBOARD_REFRESH_MS`). The first
leaderboard request loads it lazily; requests never scan the database.

- **Transport:** send `{ type: "leaderboard" }` after authentication. The server replies with the top
  page, `you`, `refreshedAt`, and `nextRefreshAt`.
- **Rank:** `you` is included even when the caller is outside the top 100. Guests get `you: null`.
- **Freshness:** a successful match write marks the cache dirty, so the next request sees the new
  ratings immediately.
- **Ties:** equal ratings are ordered by who reached the rating first (`updatedAt`); exact ties share a
  rank.
- **Failure behavior:** a failed refresh keeps serving the last good page, logs without player data,
  and backs off for up to 5s instead of hot-looping Atlas.

## Client

[`packages/client`](packages/client) is a single React 19 + Vite app. The whole session lives in one
`GameProvider` ([`state/GameContext.tsx`](packages/client/src/state/GameContext.tsx)) that owns the
WebSocket, re-authentication, room/question/reveal projections, leaderboard, toasts, and the live feed.
Screens are chosen from server state, never from a client-side router.

- **Screens:** boot/session restore, auth (guest, sign in, create account), home dashboard with a
  difficulty picker, private lobby with host difficulty controls and the six-subject list, live match
  with question card and reveal, and post-match results with podium and Elo deltas.
- **Question UI:** topic and difficulty badges, four keyboard/click options, a server-clock timer ring
  and countdown, a twenty-pip progress bar, and a reveal panel showing the correct option, explanation,
  every player's pick, per-question score delta, and fresh standings.
- **Modern UI:** a dark glass design system split across [`src/styles`](packages/client/src/styles)
  (tokens, surfaces, gradient accents, responsive layouts, reduced-motion support). No external fonts,
  images, or UI libraries.
- **Realtime UX:** connection badge, automatic reconnect with token re-auth, new-socket takeover
  handling, answer locking (the UI locks instantly and the server ack is authoritative), live event
  feed, and toasts. `?room=CODE` invite links auto-join once the session is restored.
- **Dev and deploy:** in development the client connects to the same origin and Vite proxies `/ws` and
  `/health` to `localhost:8080`. For a split frontend/backend deploy, set `VITE_WS_URL` at build time
  (for example `wss://arena.example.com/ws`).

## Hardening

Connection-level defenses live in [`server.ts`](packages/server/src/server.ts),
[`connection.ts`](packages/server/src/connection.ts), and
[`config.ts`](packages/server/src/config.ts), and are covered by `limits.test.ts`,
`connection.test.ts`, and `lifecycle.test.ts`.

- **Per-IP sockets:** at most `MAX_CONNECTIONS_PER_IP` (default 50) simultaneous sockets per address;
  excess upgrades get HTTP `429` with `Retry-After: 30`, while the global cap (`MAX_CONNECTIONS`,
  default 1000) returns `503`. Set `TRUST_PROXY=true` behind a proxy so `X-Forwarded-For` is honored.
- **Slow consumers:** if a socket already has `MAX_BUFFERED_BYTES` (default 1 MiB) queued, it is
  terminated instead of buffering more.
- **HTTP surface:** `headersTimeout` 10s, `requestTimeout` 15s, `keepAliveTimeout` 5s; every response
  carries `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`,
  and a restrictive `permissions-policy`. `/health` reports the active limits and counters.
- **Startup warnings:** in production a single `insecure_config` warning names (never prints) missing
  `JWT_SECRET`, `CLIENT_ORIGIN`, or `MONGODB_URI`.
- **Process lifecycle:** `SIGINT`/`SIGTERM` drain writes and close the server behind a 10s force-exit
  guard; `unhandledRejection`/`uncaughtException` log a short message and shut down gracefully.
- **Client recovery:** capped 8s reconnect attempts continue while the page is open; an auth-timeout
  close (`4001`) reconnects instead of parking the sign-in screen as "offline".
- **Leak checks:** tests assert rooms, matches, sessions (TTL sweep), and sockets return to baseline
  after lobbies and matches close.
- **Load test:** `npm run loadtest -- <url> <clients> <duration>`. Each virtual client presents a
  distinct `X-Forwarded-For`, so start the server with `TRUST_PROXY=true` locally.

## Deployment (Phase 8)

Two free paths are documented step by step in [`DEPLOYMENT.md`](DEPLOYMENT.md):

- **Netlify Server, same origin.** Copy `deploy/netlify-server/index.mjs` to `netlify/server/index.mjs`
  and redeploy; the client talks to the same origin, so `VITE_WS_URL` stays unset. Netlify Server is
  free during Early Access for accounts created before Dec 16, 2026 (through Jan 7, 2027); afterwards
  the Free plan draws on monthly credits and pauses projects when they run out.
- **Render free web service + Netlify static (recommended long-term).** [`render.yaml`](render.yaml)
  defines the always-free server; set `VITE_WS_URL=wss://<service>.onrender.com/ws` in Netlify. Render
  gives 750 instance hours/month on one instance and spins down after 15 idle minutes (~1 minute cold
  start), which the client's reconnect logic handles.

Both paths use an Atlas M0 cluster for accounts, ratings, and match history; no card is required.
[`netlify.toml`](netlify.toml) builds the client, adds security headers, caches hashed assets, and
intentionally omits an SPA rewrite so `/ws` and `/health` remain reachable on the same-site option.
`npm run smoke -- https://<host>` verifies `/health` and a real guest WebSocket login without printing
the token. The same script was run against a local production build (built server + `vite preview`)
with protocol 2 and a successful guest session.

## Roadmap

| Phase | Scope                                                              | Status                                                 |
| ----- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| 0     | Monorepo scaffold, TS, lint/format, tests, scripts                 | ✅                                                     |
| 1     | WS server, rooms, lobby, reconnect, zod protocol                   | ✅                                                     |
| 2     | Puzzle round engines                                               | ✅ (now replaced)                                      |
| 3     | Puzzle scoring/lives/sabotage state machine                        | ✅ (now replaced)                                      |
| 4     | Atlas, auth, Elo, end-of-match writes                              | ✅                                                     |
| 5     | Cached leaderboards and rank                                       | ✅                                                     |
| 6     | React client, live match UI, post-match results                    | ✅                                                     |
| 7     | Hardening: rate limits, load test, leak checks                     | ✅                                                     |
| P     | Quiz pivot: six topics, 216 questions, protocol v2, 20-question UI | ✅                                                     |
| 8     | Deployment (Netlify Server + Atlas) and smoke test                 | 🟡 config/docs done; live deploy pending host accounts |
| 9     | Final report                                                       | ⬜                                                     |

## Free-tier budget

Designed around hard free limits:

- One server instance → all live room state is in process memory.
- MongoDB free tier → **zero writes mid-match**, one match insert + one bulkWrite at end.
- Leaderboards cached in memory, refreshed every 45s (no per-request DB scan); after a match the next
  request reloads the page.
- No polling of serverless functions for state; WebSockets only.

## License

Private project. All dependencies are open-source and free to use.
