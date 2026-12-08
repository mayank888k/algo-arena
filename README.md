# Algo Arena

A real-time, 4-player multiplayer game that teaches Data Structures & Algorithms by making
players **perform** algorithms — not answer quizzes. Every puzzle is generated from a seed,
every move is validated by an authoritative server, and every mistake comes with an explanation.

> **Status:** Phase 1 (server core) complete. Built in phases; see [Roadmap](#roadmap).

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
lobby flows, host transfer, rate limits, health, and room cleanup (68 tests at the end of Phase 1).

## Environment variables

| Variable        | Used by | Purpose                                        |
| --------------- | ------- | ---------------------------------------------- |
| `HOST`          | server  | Bind address (default `0.0.0.0`)               |
| `PORT`          | server  | HTTP/WS listen port (default 8080)             |
| `WS_PATH`       | server  | WebSocket upgrade path (default `/ws`)         |
| `LOG_LEVEL`     | server  | `debug` / `info` / `warn` / `error` / `silent` |
| `CLIENT_ORIGIN` | server  | Comma-separated origin allowlist (empty = any) |
| `JWT_SECRET`    | server  | HMAC secret for session tokens (Phase 4)       |
| `MONGODB_URI`   | server  | Atlas connection string (empty = memory-only)  |
| `VITE_WS_URL`   | client  | Public WebSocket URL                           |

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
5. `ready` toggles readiness; `allReady` becomes true with four connected, ready players.

Operational guarantees implemented in Phase 1:

- Authoritative room membership, host election, and 6-character codes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- Disconnect keeps a seat for **30s**; reconnecting with the session token restores it.
- A newer socket for the same session replaces the old one (old socket closes with code `4002`).
- Unauthenticated sockets close after 10s (code `4001`).
- Per-connection message bursts, per-IP auth attempts, and per-session room create/join caps.
- 8 KB JSON limit (32 KB frame limit), heartbeat pings, stale-lobby cleanup every 30s.
- `roomState.revision` is monotonic so clients can discard out-of-order snapshots.
- `GET /health` returns protocol, uptime, room/player counts. No secrets are logged or served.

`moveResult`, `roundStart`, `countdown`, `scoreUpdate`, `roundEnd`, and `sabotageApplied` are
versioned now and become active in Phases 2–3; until then moves return `round_not_active`.

## Roadmap

| Phase | Scope                                                                  | Status |
| ----- | ---------------------------------------------------------------------- | ------ |
| 0     | Monorepo scaffold, TS, lint/format, tests, scripts                     | ✅     |
| 1     | WS server, rooms, lobby, reconnect, zod protocol                       | ✅     |
| 2     | Maze Runner, Stack Overflow, Tree Surgeon, Table Filler, Sort Showdown | ⬜     |
| 3     | Scoring, streaks, sabotage, round/match state machine                  | ⬜     |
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
