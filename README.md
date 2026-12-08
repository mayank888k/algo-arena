# Algo Arena

A real-time, 4-player multiplayer game that teaches Data Structures & Algorithms by making
players **perform** algorithms — not answer quizzes. Every puzzle is generated from a seed,
every move is validated by an authoritative server, and every mistake comes with an explanation.

> **Status:** Phase 7 (hardening: connection limits, backpressure, load test, leak checks) complete.
> Built in phases; see [Roadmap](#roadmap).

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
│   ├── shared/    # Types, zod WS protocol, scoring constants (source of truth)
│   ├── server/    # Room manager, matchmaking, round engines, validators, db, auth
│   └── client/    # React app, canvas renderers, lobby, game UI, leaderboards
├── scripts/       # Dependency-free dev runner
├── netlify.toml   # Added in Phase 8
└── .env.example
```

## Prerequisites

- Node.js **20.19+** (Vite 8 requirement) and npm 10+
- A free MongoDB Atlas account (Phase 4+, optional for local in-memory mode)

## Local setup

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # shared watcher + WS server + Vite client
```

- Client: http://localhost:5173
- WS server: ws://localhost:8080 (Phase 1+)

## Scripts

| Command                | What it does                               |
| ---------------------- | ------------------------------------------ |
| `npm run dev`          | Shared watcher + server + client           |
| `npm run build`        | Build shared, then server, then client     |
| `npm test`             | Run all unit tests with Vitest             |
| `npm run test:watch`   | Vitest in watch mode                       |
| `npm run typecheck`    | Strict TypeScript checks for every package |
| `npm run lint`         | ESLint (flat config)                       |
| `npm run loadtest`     | Dependency-free WebSocket load test        |
| `npm run format`       | Prettier write                             |
| `npm run format:check` | Verify formatting without writing          |

`npm test` starts real `ws` servers on ephemeral ports and drives them with simulated clients that
validate every server frame against the shared schema. Suites cover protocol parsing, auth/reconnect,
lobby flows, host transfer, rate limits, health, room cleanup, all five round engines, accounts and
JWT resume, Elo math, persistence, leaderboard caching/rank, complete live matches, connection caps,
backpressure, HTTP hardening headers, and lifecycle leak checks (169 tests at the end of Phase 7).

## Environment variables

| Variable                    | Used by | Purpose                                                       |
| --------------------------- | ------- | ------------------------------------------------------------- |
| `HOST`                      | server  | Bind address (default `0.0.0.0`)                              |
| `PORT`                      | server  | HTTP/WS listen port (default 8080)                            |
| `WS_PATH`                   | server  | WebSocket upgrade path (default `/ws`)                        |
| `LOG_LEVEL`                 | server  | `debug` / `info` / `warn` / `error` / `silent`                |
| `CLIENT_ORIGIN`             | server  | Comma-separated origin allowlist (empty = any)                |
| `MAX_CONNECTIONS`           | server  | Global socket cap (default 1000)                              |
| `AUTH_TIMEOUT_MS`           | server  | Close unauthenticated sockets after this (default 60000)      |
| `MAX_CONNECTIONS_PER_IP`    | server  | Sockets per client IP, 0 disables (default 50)                |
| `MAX_BUFFERED_BYTES`        | server  | Slow-consumer outbound buffer, 0 disables (default 1048576)   |
| `TRUST_PROXY`               | server  | Honor `X-Forwarded-For`; only behind a trusted proxy          |
| `TRUST_PROXY_HOPS`          | server  | Trusted proxy count for XFF, 1–10 (default 1)                 |
| `JWT_SECRET`                | server  | HMAC secret for session tokens (empty = ephemeral dev secret) |
| `MONGODB_URI`               | server  | Atlas connection string (empty = memory-only)                 |
| `MONGODB_DB`                | server  | Database name (default `algo_arena`)                          |
| `BCRYPT_ROUNDS`             | server  | Password hash cost, 4–15 (default 10)                         |
| `LEADERBOARD_REFRESH_MS`    | server  | Leaderboard cache lifetime (default 45000)                    |
| `MATCH_COUNTDOWN_MS`        | server  | Countdown before each round (default 3000)                    |
| `MATCH_ROUND_END_MS`        | server  | Standings display between rounds (default 4000)               |
| `MATCH_ROUND_TIME_LIMIT_MS` | server  | Optional fixed limit for every round                          |
| `VITE_WS_URL`               | client  | Public WebSocket URL                                          |

Never commit `.env` or real secrets. `.env.example` contains placeholders only.

## Protocol (v1)

The wire contract lives in [`packages/shared/src/protocol.ts`](packages/shared/src/protocol.ts) as
zod discriminated unions. Every frame is `{ v: 1, type, ...payload }`; mismatched versions get an
`unsupported_version` error with `serverVersion`, and unknown keys are rejected.

| Direction       | Messages                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client → server | `auth`, `createRoom`, `joinRoom`, `quickMatch`, `ready`, `submitMove`, `useSabotage`, `leave`, `leaderboard`                                      |
| Server → client | `session`, `roomState`, `countdown`, `roundStart`, `moveResult`, `scoreUpdate`, `sabotageApplied`, `roundEnd`, `matchEnd`, `leaderboard`, `error` |

Connection flow:

1. Open `ws://<host>:8080/ws`.
2. Send `auth` with one of:
   - `{ name }` — guest session;
   - `{ name, email, password }` — register an account (password ≥ 8 characters);
   - `{ email, password }` — log in;
   - `{ token }` — resume a guest or account session.
3. Server replies with `session` (JWT token, user id, name, guest flag, rating, expiry). The JWT carries
   only `sub`, `name`, `guest`, `iat`, `exp`, and `jti` — never an email, password hash, or rating.
4. `createRoom` / `joinRoom` / `quickMatch`; the server broadcasts `roomState` to members.
5. `ready` toggles readiness; the match auto-starts when all four connected players are ready.

Operational guarantees implemented in Phase 1:

- Authoritative room membership, host election, and 6-character codes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- Disconnect keeps a seat for **30s**; reconnecting with the session token restores it.
- A newer socket for the same session replaces the old one (old socket closes with code `4002`).
- Unauthenticated sockets close after 60s (code `4001`, `AUTH_TIMEOUT_MS`); the client reconnects so an
  idle sign-in screen stays ready.
- Per-connection message bursts, per-IP auth attempts, and per-session room create/join caps.
- 8 KB JSON limit (32 KB frame limit), heartbeat pings, stale-lobby cleanup every 30s.
- `roomState.revision` is monotonic so clients can discard out-of-order snapshots.
- `GET /health` returns protocol, uptime, room/player counts. No secrets are logged or served.

## Match state machine (Phase 3)

[`matchManager.ts`](packages/server/src/matchManager.ts) owns every live match: five rounds in fixed
order (`maze → stack → tree → dp → sort`), countdowns, timers, scores, streaks, lives, sabotage, and
final placements. Clients never compute a score or advance a round; they send `submitMove` /
`useSabotage` intents for the active `roundId` and receive projections.

- **Round lifecycle:** `countdown` → `roundStart` → `playing` → `roundEnd`; the next countdown starts
  after a short standings display. The fifth `roundEnd` is followed by `matchEnd`.
- **Scoring:** a correct move is `10×difficulty + min(streak−1, 4)×difficulty`. A wrong move costs one
  of three lives, resets the streak, and records the engine's explanation. Completion adds
  `100×difficulty + round(timeRemaining ÷ timeLimit × 100×difficulty)` plus `[50, 30, 15, 0]×difficulty`
  for finishing first through fourth.
- **Elimination:** at zero lives a player becomes a spectator for the rest of the match.
- **Sabotage:** one use per player per round, never on yourself, only while a round is playing.
  `fogOfWar` and `hintShield` are 10s informational effects; `complexityTax` halves points for 12s;
  `memoryLeak` immediately removes `20×difficulty` from the target's current-round points.
- **Ratings:** placement feeds a pairwise multi-player Elo (K=32) at `matchEnd`; equal ratings produce
  `[+16, +5, −5, −16]` for a four-player match. The table is rounded and zero-sum adjusted.
- **Reconnect:** a session that resumes inside the 30s grace window gets the current `roundStart`
  (puzzle), `scoreUpdate`, and any active sabotage effects replayed, so a refresh does not lose the
  match.
- **Memory-only during play:** no database writes occur during a match; the single match insert and one
  ratings `bulkWrite` happen at `matchEnd`.

## Accounts and persistence (Phase 4)

[`server.ts`](packages/server/src/server.ts) turns the `auth` intent into either a guest session or an
account session. Passwords are hashed with `bcryptjs` (pure JS, no native build); the plaintext never
leaves the request handler and is never logged.

- **JWT sessions:** `jsonwebtoken` signs HS256 tokens synchronously, so the in-memory session registry
  stays synchronous. Verification checks the algorithm and required claims. If `JWT_SECRET` is empty a
  random secret is generated per process (fine for local play, not for restarts).
- **Resume order:** the in-memory session is used first; otherwise the JWT is verified and, for
  accounts, the user is reloaded from persistence. This lets guests survive a restart with a stable
  secret and accounts pick up their persisted rating.
- **Accounts:** registering requires a name, valid email, and password of at least 8 characters.
  Duplicate emails are rejected by a unique partial index (`email_taken`); login failures always return
  `invalid_credentials`. Auth is async, guarded by a per-connection `authPending` flag.
- **Persistence:** `MONGODB_URI` selects `MongoPersistence`; an empty value selects
  `MemoryPersistence` for local dev and tests. `GET /health` reports no credentials, and the logger
  redacts token/secret/password/authorization/cookie fields.
- **One write at the end:** `MatchManager` computes Elo once, broadcasts it, and fires one
  `onMatchComplete` hook. The server writes **one match document** plus **one `bulkWrite`** of registered
  players' ratings. Guests appear in match history but never get a user rating update.
- **Elo:** every pair of players is compared; lower placement wins, ties draw. `K=32`, deltas are
  rounded, adjusted to sum to zero, and applied with a floor of 100. Registered sessions are refreshed
  so the next match uses the new rating.
- **Leaderboard invalidation:** after the rating write succeeds, the cached page is marked dirty so the
  next request reloads without waiting for the full refresh window.

Without an Atlas URI the game is fully playable but leaderboard history resets on restart. With Atlas,
the server creates the `users` and `matches` indexes on startup and fails fast if the cluster is
unreachable.

## Leaderboards (Phase 5)

[`leaderboard.ts`](packages/server/src/leaderboard.ts) keeps the top 100 registered players in process
memory and refreshes the page in the background every **45s** (`LEADERBOARD_REFRESH_MS`). The first
leaderboard request loads it lazily; requests never scan the database.

- **Transport:** send `{ type: "leaderboard" }` after authentication. The server replies with the top
  page, `you`, `refreshedAt`, and `nextRefreshAt`.
- **Rank:** `you` is included even when the caller is outside the top 100. That lookup uses the
  `{ rating: -1, updatedAt: 1 }` index and is cached for the same window. Guests get `you: null`.
- **Freshness:** a successful match write marks the cache dirty, so the next request sees the new
  ratings immediately; the 45s timer keeps it current even with no traffic.
- **Ties:** equal ratings are ordered by who reached the rating first (`updatedAt`); exact ties share a
  rank.
- **Failure behavior:** a failed refresh keeps serving the last good page, logs without player data,
  and backs off for up to 5s instead of hot-looping Atlas. A failed personal-rank lookup still returns
  the cached page with `you: null`.

## Client (Phase 6)

[`packages/client`](packages/client) is a single React 19 + Vite app. The whole session lives in one
`GameProvider` ([`state/GameContext.tsx`](packages/client/src/state/GameContext.tsx)) that owns the
WebSocket, re-authentication, room/round/score projections, leaderboard, sabotage effects, toasts, and
the live feed. Screens are chosen from server state, never from a client-side router.

- **Screens:** boot/session restore, auth (guest, sign in, create account), home dashboard, private
  lobby, live match HUD, five round boards, and post-match results with podium and Elo deltas.
- **Round visuals:** SVG maze and tree canvases with keyboard-selectable nodes; DOM/CSS stack, queue,
  deque, DP-grid, and sort-prediction boards. All five views mirror server validation but only show a
  move as applied after `moveResult.ok`, so a rejected move never desynchronizes the board.
- **Modern UI:** a dark glass design system split across [`src/styles`](packages/client/src/styles)
  (tokens, surfaces, gradient accents, responsive layouts, reduced-motion support). No external fonts,
  images, or UI libraries. `color-mix()` and `backdrop-filter` target current evergreen browsers.
- **Realtime UX:** connection badge, automatic reconnect with token re-auth, new-socket takeover
  handling, countdowns, round-end standings, sabotage toasts and filters, score flashes, and a live
  event feed. `?room=CODE` invite links auto-join once the session is restored.
- **Dev and deploy:** in development the client connects to the same origin and Vite proxies `/ws` and
  `/health` to `localhost:8080`. For a split frontend/backend deploy, set `VITE_WS_URL` at build time
  (for example `wss://arena.example.com/ws`).

Verification at the end of Phase 6: `typecheck`, `lint`, `format:check`, all 156 server/shared tests, and
the production client build are green. A headless-Chrome smoke run opened four isolated browser
contexts, authenticated four guests, created and joined a room, readied all four seats, and observed the
full `maze → stack → tree → dp → sort → results` sequence with **no console errors**. Round timers were
shortened with `MATCH_*_MS` env vars for that run. Client unit tests are not added yet.

## Hardening (Phase 7)

Connection-level defenses live in [`server.ts`](packages/server/src/server.ts),
[`connection.ts`](packages/server/src/connection.ts), and
[`config.ts`](packages/server/src/config.ts), and are covered by `limits.test.ts`,
`connection.test.ts`, and `lifecycle.test.ts`.

- **Per-IP sockets:** at most `MAX_CONNECTIONS_PER_IP` (default 50) simultaneous sockets per address;
  excess upgrades get HTTP `429` with `Retry-After: 30`, while the global cap (`MAX_CONNECTIONS`,
  default 1000) returns `503`. Set `TRUST_PROXY=true` behind a proxy so `X-Forwarded-For` is honored;
  the right-most hop is used, and `TRUST_PROXY_HOPS` (default 1) sets how many proxies to skip so a
  client-supplied left value cannot spoof its address.
- **Slow consumers:** if a socket already has `MAX_BUFFERED_BYTES` (default 1 MiB) queued, it is
  terminated instead of buffering more, so one unresponsive client cannot grow server memory.
- **HTTP surface:** `headersTimeout` 10s, `requestTimeout` 15s, `keepAliveTimeout` 5s; every response
  carries `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`,
  and a restrictive `permissions-policy`. `/health` reports the active limits and counters.
- **Startup warnings:** in production a single `insecure_config` warning names (never prints) missing
  `JWT_SECRET`, `CLIENT_ORIGIN`, or `MONGODB_URI`.
- **Process lifecycle:** `SIGINT`/`SIGTERM` drain writes and close the server behind a 10s force-exit
  guard; `unhandledRejection`/`uncaughtException` log a short message and shut down gracefully.
- **Client recovery:** capped 8s reconnect attempts continue while the page is open (server restarts,
  laptop wake, network blips), and an auth-timeout close (`4001`) reconnects instead of parking the
  sign-in screen as "offline".
- **Bounded caches:** the leaderboard's personal-rank cache is capped (500 entries, oldest evicted),
  on top of the existing 45s page window.
- **Leak checks:** tests assert rooms, matches, sessions (TTL sweep), and sockets return to baseline
  after lobbies and matches close.
- **Load test:** `npm run loadtest -- <url> <clients> <duration>`. Each virtual client presents a
  distinct `X-Forwarded-For`, so start the server with `TRUST_PROXY=true` locally. The script reports
  connect/auth/room/RTT percentiles, server error codes, and re-reads `/health` to confirm zero leaked
  sockets. (`node scripts/load.mjs --help` lists flags and env fallbacks.)

Verification at the end of Phase 7: `format:check`, `lint`, `typecheck`, `npm run build`, and all **169**
tests are green. Two local loopback runs against the built server with memory-only persistence:

| Clients | Rooms | Duration | Requests | Throughput | RTT p50/p95/p99     | Failures | Errors | Health after |
| ------- | ----- | -------- | -------- | ---------- | ------------------- | -------- | ------ | ------------ |
| 40      | 10    | 8s       | 1,280    | 150 req/s  | 0.1 / 5.3 / 13.8 ms | 0        | 0      | all zero     |
| 100     | 25    | 8s       | 3,100    | 362 req/s  | 0.1 / 7.8 / 17.2 ms | 0        | 0      | all zero     |

Both runs authenticated every client, filled every room, and returned `/health` to
`connections=0 rooms=0 matches=0`, so sockets and rooms were released. These numbers are a loopback
baseline, not a production capacity claim; Atlas writes were not exercised.

## Round engines (Phase 2)

Each round is a pure, seeded engine in [`packages/server/src/rounds`](packages/server/src/rounds):
`generate(seed, difficulty)` returns a **public puzzle** plus a **server-only solution**, and
`validate(puzzle, solution, progress, move)` returns the next immutable progress snapshot or an
explanation. Public shapes live in [`packages/shared/src/puzzles.ts`](packages/shared/src/puzzles.ts);
seeds, solutions, traces, and dependency maps never leave the server.

| Round          | Teaches       | Player does                                                     | Validation                                                            |
| -------------- | ------------- | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Maze Runner    | Graphs        | Visits every node in BFS, DFS, or Dijkstra order                | Queue layers, DFS path/backtracking, minimum tentative distance       |
| Stack Overflow | Stacks/queues | Routes arrivals and releases items to match a target output     | LIFO/FIFO/deque ends, capacities, exact output prefix                 |
| Tree Surgeon   | Trees         | Builds a BST, rebalances an AVL tree, or bubbles a min-heap     | Exact parent/side, required AVL rotation plan, heap swaps only upward |
| Table Filler   | DP            | Fills a knapsack or LCS table in any valid dependency order     | Every recurrence dependency must already be filled                    |
| Sort Showdown  | Sorting       | Picks the best algorithm for a profile, then predicts the array | Profile→algorithm fit and exact state after N documented steps        |

- Difficulty (1–5) is derived from rating (`<1100`…`≥1700`) and controls size/time limits.
- All randomness uses a deterministic mulberry32 `Rng`, so the same seed reproduces a puzzle.
- Progress is immutable: clients receive only validated `moveResult` outcomes, never solutions.

## Roadmap

| Phase | Scope                                                                  | Status |
| ----- | ---------------------------------------------------------------------- | ------ |
| 0     | Monorepo scaffold, TS, lint/format, tests, scripts                     | ✅     |
| 1     | WS server, rooms, lobby, reconnect, zod protocol                       | ✅     |
| 2     | Maze Runner, Stack Overflow, Tree Surgeon, Table Filler, Sort Showdown | ✅     |
| 3     | Scoring, streaks, sabotage, round/match state machine                  | ✅     |
| 4     | Atlas, auth, Elo, end-of-match writes                                  | ✅     |
| 5     | Cached leaderboards and rank                                           | ✅     |
| 6     | React client, live round visuals, post-match results                   | ✅     |
| 7     | Hardening: rate limits, load test, leak checks                         | ✅     |
| 8     | Deployment (Netlify Server + Atlas) and smoke test                     | ⬜     |
| 9     | Final report                                                           | ⬜     |

## Free-tier budget

Designed around hard free limits:

- One server instance → all live room state is in process memory.
- MongoDB free tier → **zero writes mid-match**, one match insert + one bulkWrite at end.
- Leaderboards cached in memory, refreshed every 45s (no per-request DB scan); after a match the next
  request reloads the page, and personal ranks outside the top 100 use one indexed lookup per window.
- No polling of serverless functions for state; WebSockets only.

## License

Private project. All dependencies are open-source and free to use.
