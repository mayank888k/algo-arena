# Deployment

Two free deployment paths. Pick one; both keep the current architecture (one
authoritative process, in-memory rooms, Atlas only for accounts/ratings/history).

|                    | Option A — Netlify Server                                                                                                             | Option B — Render + Netlify (recommended)  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Topology           | One Netlify site runs the static client **and** the WebSocket server                                                                  | Static client on Netlify, server on Render |
| Client config      | None (same origin)                                                                                                                    | `VITE_WS_URL` at build time                |
| Free window        | Free for accounts created before **Dec 16, 2026** until **Jan 7, 2027**; afterwards Free-plan credits (projects pause when exhausted) | Always free: 750 instance hours/month      |
| Instances          | 1 on Free (matches our in-memory room model)                                                                                          | 1                                          |
| Idle behavior      | Scales to zero after 5 min                                                                                                            | Spins down after 15 min                    |
| Cold start         | Usually warm during active play                                                                                                       | ~1 minute after idle                       |
| WebSocket lifetime | Closed at 30 min (client reconnects)                                                                                                  | No platform cutoff                         |
| Node               | 24+ required                                                                                                                          | 24 recommended                             |

Option A is the cleanest single-origin setup and is free during Netlify Server
Early Access. Option B is the one to use if the deployment must stay free after
January 2027.

Nothing in this repository contains secrets. `.env` is gitignored; put real
values in the host's environment UI.

---

## 0. MongoDB Atlas (both options)

The game is fully playable with `MONGODB_URI` empty (memory-only), but accounts,
Elo, and match history reset on restart. Atlas M0 is free and needs no card.

1. Create a free **M0** cluster at <https://cloud.mongodb.com>.
2. **Database Access** → add a user with `readWrite` on `algo_arena`.
3. **Network Access** → allow `0.0.0.0/0` (hosts use dynamic egress IPs). This is
   the pragmatic free-tier choice; use a dedicated database user and the
   `algo_arena` database only.
4. **Connect → Drivers** → copy the `mongodb+srv://…` string and append:
   `?retryWrites=true&w=majority&maxPoolSize=10`
5. The server creates the `users` and `matches` indexes on startup and fails fast
   if the cluster is unreachable.

Free M0 is 512 MB shared, which is plenty for text-only match records.

Generate a production JWT secret once (never commit or paste it in chat):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## Option A — Netlify Server (single site, same origin)

Netlify Server runs a long-lived Node process and supports WebSockets. On the
Free plan it runs **one instance**, which is exactly what the in-memory room
manager needs.

### A1. Enable the server entry

```bash
# from the repository root
mkdir netlify\server          # macOS/Linux: mkdir -p netlify/server
copy deploy\netlify-server\index.mjs netlify\server\index.mjs
```

Commit the copied file. Netlify detects `netlify/server/index.mjs` and bundles
it during the build. The entry imports the compiled server, so the build command
in [`netlify.toml`](../netlify.toml) builds shared + server + client first.

### A2. Environment variables (Netlify → Site configuration → Environment variables)

Scope each to **Functions** so the server process receives it:

| Variable                        | Value                                         |
| ------------------------------- | --------------------------------------------- |
| `JWT_SECRET`                    | the random hex string from step 0             |
| `MONGODB_URI`                   | Atlas SRV string                              |
| `MONGODB_DB`                    | `algo_arena`                                  |
| `CLIENT_ORIGIN`                 | `https://<your-site>.netlify.app`             |
| `TRUST_PROXY`                   | `true`                                        |
| `TRUST_PROXY_HOPS`              | `1`                                           |
| `LOG_LEVEL`                     | `info`                                        |
| `MONGODB_URI` / `CLIENT_ORIGIN` | exact values; no trailing slash on the origin |

`NODE_VERSION=24` is already set in [`netlify.toml`](../netlify.toml).

> Deploy Previews and branch deploys get their own origins. Either add each
> preview origin to `CLIENT_ORIGIN` (comma-separated) or test on the production
> URL only.

### A3. Deploy

Push to the connected Git branch, or run `netlify deploy --prod` with Netlify
CLI 27.17+. Open:

- `https://<your-site>.netlify.app/` — client
- `https://<your-site>.netlify.app/health` — server health
- `wss://<your-site>.netlify.app/ws` — game socket

Because client and server share an origin, **do not set `VITE_WS_URL`**. The
client defaults to `wss://<current host>/ws`.

### A4. Operational notes

- **30-minute WebSocket ceiling.** The client reconnects automatically; the
  server holds the seat for 30 seconds, so a reconnect lands back in the match.
- **8-hour instance replacement** and deploys close sockets the same way; the
  reconnect path handles both.
- **Scale-to-zero after 5 minutes idle.** With no players connected, in-memory
  rooms and guest sessions disappear. Accounts, ratings, and history live in
  Atlas and survive; guests can sign in again with their stored JWT but their old
  room is gone.
- **One instance.** `scale.max = 1` is exported by the entry file. Do not raise it
  without moving room state out of memory.

---

## Option B — Render free web service + Netlify static (recommended long-term)

The server owns WebSockets on Render; Netlify serves only the built client.

### B1. Create the Render service

1. Push the repository to GitHub/GitLab.
2. Render Dashboard → **New → Blueprint** → select the repository.
   [`render.yaml`](../render.yaml) defines the service.
3. When prompted, fill:
   - `MONGODB_URI` — Atlas SRV string
   - `CLIENT_ORIGIN` — your Netlify origin, e.g. `https://algo-arena.netlify.app`
4. `JWT_SECRET` is generated by Render and kept across deploys.
5. Confirm the service is healthy at `https://<service>.onrender.com/health`.

The blueprint uses:

- build: `npm ci --include=dev && npm run build -w @algo-arena/shared && npm run build -w @algo-arena/server`
- start: `npm run start -w @algo-arena/server`
- health check: `/health`
- plan: `free`, one instance, `oregon` (keep Atlas in the same region if possible)

### B2. Deploy the client on Netlify

1. **New site from Git** → same repository.
2. Netlify reads [`netlify.toml`](../netlify.toml): builds the monorepo and
   publishes `packages/client/dist`.
3. Add a **Build-scope** environment variable:

   | Variable      | Value                             |
   | ------------- | --------------------------------- |
   | `VITE_WS_URL` | `wss://<service>.onrender.com/ws` |

4. Deploy. The client bundle now points at Render; Netlify serves only static
   files.

If the Netlify site is already live when Render's URL is created, set
`VITE_WS_URL` and trigger a new deploy (Vite inlines it at build time).

### B3. Free-tier behavior

- Render free spins down after **15 minutes without inbound traffic** (including
  WebSocket messages). The next visit takes about **a minute** to wake. The
  client shows "Reconnecting…" and retries with capped backoff, so users land in
  the lobby once the service is up.
- 750 instance hours/month per workspace. One always-on service is ~730 hours, so
  keep it as the only free web service.
- Free instances may restart at any time; in-memory rooms vanish, accounts/ratings
  persist in Atlas.
- No paid services are required. Do not add a payment method unless you intend to
  exceed the free allowances.

---

## Production smoke test

[`scripts/smoke.mjs`](../scripts/smoke.mjs) checks `/health` and authenticates a
guest over the real WebSocket without printing the token.

```bash
# against the deployed server directly
npm run smoke -- https://<service>.onrender.com

# against the Netlify site (Option A; passes through to the same-origin server)
npm run smoke -- https://<your-site>.netlify.app
```

Expected output:

```
smoke: health ok (protocol 2, rooms 0, matches 0)
smoke: websocket open wss://…/ws
smoke: websocket ok (guest, rating 1200)
```

Run the same script locally before deploying:

```bash
npm run build
# terminal 1: MONGODB_URI="" JWT_SECRET=dev-secret CLIENT_ORIGIN=http://localhost:4173 npm run start -w @algo-arena/server
# terminal 2: npm run preview -w @algo-arena/client
npm run smoke -- http://localhost:4173
```

## Manual multiplayer check (post-deploy)

1. Open four or more isolated browser profiles.
2. Create a room, join from the others, ready up. Confirm nothing starts automatically, then
   have the host press **Start match** with only two players; run another match with five or more
   to confirm the larger lobby.
3. Verify the difficulty selector (host only), 20 questions, answer locking,
   reveal with explanation, score/streak updates, reconnect on refresh, results,
   and the leaderboard.
4. Confirm `/health` returns `protocol: 2` and no secret fields.

## Troubleshooting

| Symptom                                      | Likely cause / fix                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Browser console: WebSocket 403               | `CLIENT_ORIGIN` does not exactly match the page origin (scheme/host/port, no trailing slash)    |
| Client connects to the wrong host            | `VITE_WS_URL` missing or not set at **build** time; redeploy after adding it                    |
| Netlify deploy fails with “Node 24 required” | `NODE_VERSION` overridden in the UI; remove the override and keep `netlify.toml`                |
| Netlify Server returns 502                   | Server entry crashed during startup — check Atlas reachability, `JWT_SECRET`, and function logs |
| “Room not found” after a long idle period    | The free instance scaled down and in-memory rooms were lost; create a new room                  |
| First connection takes ~1 minute             | Render free cold start; the client reconnects automatically                                     |
| Health says `rooms: {…}` but no players      | Expected when no lobbies are open                                                               |

## Secret hygiene

- Never commit `.env`; only `.env.example` is tracked.
- Never paste `MONGODB_URI`, `JWT_SECRET`, or tokens into logs, issues, or chat.
- `/health` reports counts and limits only; it never returns credentials.
- Rotate `JWT_SECRET` by updating the host variable and redeploying. Existing
  sessions become invalid and players sign in again.
