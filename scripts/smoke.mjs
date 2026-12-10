#!/usr/bin/env node
/**
 * Post-deploy smoke test.
 *
 *   npm run smoke -- https://algo-arena.netlify.app
 *   npm run smoke -- https://algo-arena-ws.onrender.com
 *
 * Checks /health (no secrets, protocol v2) and opens a WebSocket, authenticates
 * a guest, and waits for a session frame. The token is never printed.
 */
const target = process.argv[2];
if (!target) {
  console.error("usage: npm run smoke -- <http(s)://host>");
  process.exit(2);
}

const base = new URL(target);
const healthUrl = new URL("/health", base);
const wsProtocol = base.protocol === "https:" ? "wss:" : "ws:";
const wsUrl = `${wsProtocol}//${base.host}/ws`;
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 30_000);
const guestName = `Smoke${Math.floor(Math.random() * 9000) + 1000}`;

function fail(message) {
  console.error(`smoke failed: ${message}`);
  process.exit(1);
}

console.log(`smoke: health ${healthUrl.href}`);
let health;
try {
  health = await fetch(healthUrl, { signal: AbortSignal.timeout(timeoutMs) });
} catch (error) {
  fail(`health request: ${error instanceof Error ? error.message : "unknown"}`);
}
if (!health.ok) fail(`health status ${health.status}`);

const body = await health.json();
if (body.ok !== true) fail("health did not report ok");
if (body.protocol !== 2) fail(`expected protocol 2, got ${body.protocol}`);
if ("jwtSecret" in body || "mongoUri" in body || "MONGODB_URI" in body) {
  fail("health response exposes secrets");
}
console.log(
  `smoke: health ok (protocol ${body.protocol}, rooms ${body.rooms?.rooms ?? 0}, matches ${
    body.matches?.matches ?? 0
  })`,
);

const socket = new WebSocket(wsUrl);
const timer = setTimeout(() => fail(`no session within ${timeoutMs}ms`), timeoutMs);

socket.addEventListener("open", () => {
  console.log(`smoke: websocket open ${wsUrl}`);
  socket.send(JSON.stringify({ v: 2, type: "auth", name: guestName }));
});

socket.addEventListener("message", (event) => {
  let message;
  try {
    message = JSON.parse(String(event.data));
  } catch {
    return;
  }
  if (message.type === "error") {
    fail(`server error ${message.code}: ${message.message}`);
  }
  if (message.type !== "session") return;
  if (!message.token) fail("session frame has no token");
  if (message.user?.name !== guestName) fail("session name mismatch");
  clearTimeout(timer);
  console.log(
    `smoke: websocket ok (${message.user.isGuest ? "guest" : "account"}, rating ${Math.round(
      message.user.rating,
    )})`,
  );
  socket.close(1000, "smoke complete");
  process.exit(0);
});

socket.addEventListener("error", () => fail("websocket error"));
