# Algo Arena

A real-time, 4-player multiplayer game that teaches Data Structures & Algorithms by making
players **perform** algorithms — not answer quizzes. Every puzzle is generated from a seed,
every move is validated by an authoritative server, and every mistake comes with an explanation.

> **Status:** Phase 3 (match state machine, scoring, sabotage) complete. Built in phases; see
> [Roadmap](#roadmap).

---

## Stack

| Layer      | Choice                                                           |
| ---------- | ---------------------------------------------------------------- |
| Frontend   | React + Vite + TypeScript, Canvas renderers                      |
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

| Command              | What it does                               |
| -------------------- | ------------------------------------------ |
| `npm run dev`        | Shared watcher + server + client           |
| `npm run build`      | Build shared, then server, then client     |
| `npm test`           | Run all unit tests with Vitest             |
| `npm run test:watch` | Vitest in watch mode                       |
| `npm run typecheck`  | Strict TypeScript checks for every package |
| `npm run lint`       | ESLint (flat config)                       |
| `npm run format`     | Prettier write                             |

`npm test` starts real `ws` servers on ephemeral ports and drives them with simulated clients that
validate every server frame against the shared schema. Suites cover protocol parsing, auth/reconnect,
lobby flows, host transfer, rate limits, health, room cleanup, all five round engines, and complete
live matches (134 tests at the end of Phase 3: 75 transport/match + 59 engine).

## Environment variables

| Variable                    | Used by | Purpose                                         |
| --------------------------- | ------- | ----------------------------------------------- |
| `HOST`                      | server  | Bind address (default `0.0.0.0`)                |
| `PORT`                      | server  | HTTP/WS listen port (default 8080)              |
| `WS_PATH`                   | server  | WebSocket upgrade path (default `/ws`)          |
| `LOG_LEVEL`                 | server  | `debug` / `info` / `warn` / `error` / `silent`  |
| `CLIENT_ORIGIN`             | server  | Comma-separated origin allowlist (empty = any)  |
| `JWT_SECRET`                | server  | HMAC secret for session tokens (Phase 4)        |
| `MONGODB_URI`               | server  | Atlas connection string (empty = memory-only)   |
| `MATCH_COUNTDOWN_MS`        | server  | Countdown before each round (default 3000)      |
| `MATCH_ROUND_END_MS`        | server  | Standings display between rounds (default 4000) |
| `MATCH_ROUND_TIME_LIMIT_MS` | server  | Optional fixed limit for every round            |
| `VITE_WS_URL`               | client  | Public WebSocket URL                            |

Never commit `.env` or real secrets. `.env.example` contains placeholders only.

## Protocol (v1)

The wire contract lives in [`packages/shared/src/protocol.ts`](packages/shared/src/protocol.ts) as
zod discriminated unions. Every frame is `{ v: 1, type, ...payload }`; mismatched versions get an
`unsupported_version` error with `serverVersion`, and unknown keys are rejected.

| Direction       | Messages                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Client → server | `auth`, `createRoom`, `joinRoom`, `quickMatch`, `ready`, `submitMove`, `useSabotage`, `leave`                                      |
| Server → client | `session`, `roomState`, `countdown`, `roundStart`, `moveResult`, `scoreUpdate`, `sabotageApplied`, `roundEnd`, `matchEnd`, `error` |

Connection flow:

1. Open `ws://<host>:8080/ws`.
2. Send `auth` with a guest `name`, or a `token` from a previous `session`.
3. Server replies with `session` (opaque token, user id, expiry).
4. `createRoom` / `joinRoom` / `quickMatch`; the server broadcasts `roomState` to members.
5. `ready` toggles readiness; the match auto-starts when all four connected players are ready.

Operational guarantees implemented in Phase 1:

- Authoritative room membership, host election, and 6-character codes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- Disconnect keeps a seat for **30s**; reconnecting with the session token restores it.
- A newer socket for the same session replaces the old one (old socket closes with code `4002`).
- Unauthenticated sockets close after 10s (code `4001`).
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
- **Provisional ratings:** 4 players `[+20, +6, −6, −20]`, 3 `[+15, 0, −15]`, 2 `[+12, −12]`. Phase 4
  persists real Elo values; Phase 3 only broadcasts deltas.
- **Reconnect:** a session that resumes inside the 30s grace window gets the current `roundStart`
  (puzzle), `scoreUpdate`, and any active sabotage effects replayed, so a refresh does not lose the
  match.
- **Memory-only:** no database writes occur during a match; Phase 4 adds the single match insert and
  one bulk rating write at `matchEnd`.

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
| 4     | Atlas, auth, Elo, end-of-match writes                                  | ⬜     |
| 5     | Cached leaderboards and rank                                           | ⬜     |
| 6     | React client, canvas visuals, post-match review                        | ⬜     |
| 7     | Hardening: rate limits, load test, leak checks                         | ⬜     |
| 8     | Deployment (Netlify Server + Atlas) and smoke test                     | ⬜     |
| 9     | Final report                                                           | ⬜     |

## Free-tier budget

Designed around hard free limits:

- One server instance → all live room state is in process memory.
- MongoDB free tier → **zero writes mid-match**, one match insert + one bulkWrite at end.
- Leaderboards cached in memory, refreshed every 45s (no per-request DB scan).
- No polling of serverless functions for state; WebSockets only.

## License

Private project. All dependencies are open-source and free to use.
