import { parseArgs } from "node:util";

import { WebSocket } from "ws";

/**
 * Dependency-free load test for the Algo Arena WebSocket server.
 *
 * Each virtual client authenticates as a guest, joins a room in groups of four,
 * then exchanges `leave`/`roomState` round-trips for the configured duration.
 * Unique `X-Forwarded-For` headers let one machine emulate distinct clients, so
 * run the server with `TRUST_PROXY=true` (as behind a real proxy) or the per-IP
 * auth limiter will (correctly) throttle the run after ten clients.
 */

const PROTOCOL_VERSION = 1;
const MAX_CLIENTS_HARD_CAP = 5_000;
const CONNECT_CONCURRENCY = 10;

const { values, positionals } = parseArgs({
  options: {
    url: { type: "string" },
    clients: { type: "string" },
    duration: { type: "string" },
    interval: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
  allowPositionals: true,
});

if (values.help) {
  console.log(`Usage: node scripts/load.mjs [options] [url] [clients] [duration] [interval]

  --url        WebSocket URL            (env LOAD_TEST_URL,      default ws://127.0.0.1:8080/ws)
  --clients    virtual clients          (env LOAD_TEST_CLIENTS,  default 40)
  --duration   seconds of round-trips   (env LOAD_TEST_DURATION, default 10)
  --interval   ms between requests       (env LOAD_TEST_INTERVAL, default 250)

Positional arguments are accepted as a fallback because some npm versions
consume flag values when forwarding through npm run.
Run the server with TRUST_PROXY=true so each virtual client has its own IP.`);
  process.exit(0);
}

function envNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const [positionalUrl, positionalClients, positionalDuration, positionalInterval] = positionals;

const url = values.url ?? positionalUrl ?? process.env.LOAD_TEST_URL ?? "ws://127.0.0.1:8080/ws";
const clientCount = Math.max(
  1,
  Math.min(
    MAX_CLIENTS_HARD_CAP,
    Math.floor(
      values.clients !== undefined
        ? Number(values.clients)
        : positionalClients !== undefined
          ? Number(positionalClients)
          : envNumber("LOAD_TEST_CLIENTS", 40),
    ),
  ),
);
const durationMs =
  Math.max(
    1,
    values.duration !== undefined
      ? Number(values.duration)
      : positionalDuration !== undefined
        ? Number(positionalDuration)
        : envNumber("LOAD_TEST_DURATION", 10),
  ) * 1_000;
const intervalMs = Math.max(
  0,
  values.interval !== undefined
    ? Number(values.interval)
    : positionalInterval !== undefined
      ? Number(positionalInterval)
      : envNumber("LOAD_TEST_INTERVAL", 250),
);

if (!Number.isFinite(clientCount) || !Number.isFinite(durationMs) || !Number.isFinite(intervalMs)) {
  console.error("clients, duration and interval must be numbers");
  process.exit(2);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function percentile(values, fraction) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction));
  return sorted[index] ?? 0;
}

function formatMs(value) {
  return `${value.toFixed(1)}ms`;
}

/** Reserved benchmarking range so virtual clients look like distinct peers. */
function forwardedFor(index) {
  const third = Math.floor(index / 250) % 8;
  const fourth = (index % 250) + 1;
  return `198.18.${third}.${fourth}`;
}

class LoadClient {
  constructor(index) {
    this.index = index;
    this.name = `Load${index + 1}`;
    this.ws = null;
    this.queue = new Map();
    this.waiters = new Map();
    this.errors = [];
    this.closed = false;
  }

  attach(ws) {
    this.ws = ws;

    ws.on("message", (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        this.errors.push("bad_json");
        return;
      }
      if (message.type === "error") {
        this.errors.push(message.code ?? "error");
        this.rejectWaiters(new Error(message.code ?? "server_error"));
        return;
      }
      const waiters = this.waiters.get(message.type);
      if (waiters && waiters.length > 0) {
        const waiter = waiters.shift();
        clearTimeout(waiter.timer);
        if (waiters.length === 0) this.waiters.delete(message.type);
        waiter.resolve(message);
        return;
      }
      const queued = this.queue.get(message.type) ?? [];
      queued.push(message);
      this.queue.set(message.type, queued);
    });

    ws.on("error", () => {
      // A close follows; pending waiters are rejected there.
    });

    ws.on("close", () => {
      this.closed = true;
      this.rejectWaiters(new Error("socket_closed"));
    });
  }

  rejectWaiters(error) {
    for (const waiters of this.waiters.values()) {
      for (const waiter of waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
    }
    this.waiters.clear();
  }

  send(message) {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("socket_not_open");
    }
    this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
  }

  next(type, timeoutMs = 5_000) {
    const queued = this.queue.get(type);
    if (queued && queued.length > 0) return Promise.resolve(queued.shift());

    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const waiters = this.waiters.get(type);
          if (waiters) {
            const index = waiters.indexOf(waiter);
            if (index !== -1) waiters.splice(index, 1);
          }
          reject(new Error(`timeout:${type}`));
        }, timeoutMs),
      };
      const waiters = this.waiters.get(type) ?? [];
      waiters.push(waiter);
      this.waiters.set(type, waiters);
    });
  }

  clearQueue() {
    this.queue.clear();
  }

  close() {
    if (!this.ws) return Promise.resolve();
    const ws = this.ws;
    if (ws.readyState === WebSocket.CLOSED) {
      this.closed = true;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        ws.terminate();
        resolve();
      }, 2_000);
      timer.unref();
      ws.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.close();
    });
  }
}

function openSocket(client) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, {
      headers: { "x-forwarded-for": forwardedFor(client.index) },
      handshakeTimeout: 5_000,
    });
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error("connect_timeout"));
    }, 6_000);
    ws.once("open", () => {
      clearTimeout(timer);
      client.attach(ws);
      resolve();
    });
    ws.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function withConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

const metrics = {
  connected: 0,
  connectFailures: 0,
  authLatencies: [],
  roomLatencies: [],
  rttLatencies: [],
  requests: 0,
  failures: 0,
  rooms: 0,
};

const clients = Array.from({ length: clientCount }, (_, index) => new LoadClient(index));

let interrupted = false;
process.on("SIGINT", () => {
  interrupted = true;
});

function describeFailure(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function connectAndAuth(client) {
  try {
    await openSocket(client);
    metrics.connected += 1;
  } catch (error) {
    metrics.connectFailures += 1;
    metrics.failures += 1;
    console.error(`  ${client.name}: connect failed (${describeFailure(error)})`);
    return false;
  }

  try {
    const started = performance.now();
    client.send({ type: "auth", name: client.name });
    await client.next("session");
    metrics.authLatencies.push(performance.now() - started);
    return true;
  } catch (error) {
    metrics.failures += 1;
    console.error(`  ${client.name}: auth failed (${describeFailure(error)})`);
    return false;
  }
}

async function fillRoom(group) {
  const [leader, ...followers] = group;
  if (!leader) return;
  try {
    const started = performance.now();
    leader.send({ type: "createRoom" });
    const created = await leader.next("roomState");
    const code = created.room?.code;
    if (!code) throw new Error("missing_room_code");
    metrics.roomLatencies.push(performance.now() - started);
    metrics.rooms += 1;

    for (const follower of followers) {
      const joinStarted = performance.now();
      follower.send({ type: "joinRoom", code });
      await follower.next("roomState");
      metrics.roomLatencies.push(performance.now() - joinStarted);
    }
  } catch (error) {
    metrics.failures += 1;
    console.error(`  room ${leader.name}: ${describeFailure(error)}`);
  }
}

async function roundTripLoop(client, until) {
  while (!interrupted && Date.now() < until && !client.closed) {
    const started = performance.now();
    try {
      client.send({ type: "leave" });
      await client.next("roomState");
      metrics.rttLatencies.push(performance.now() - started);
      metrics.requests += 1;
    } catch (error) {
      metrics.failures += 1;
      if (metrics.failures <= 10) {
        console.error(`  ${client.name}: request failed (${describeFailure(error)})`);
      }
    }
    if (intervalMs > 0) await sleep(intervalMs);
  }
}

function healthUrl() {
  const parsed = new URL(url);
  parsed.protocol = parsed.protocol === "wss:" ? "https:" : "http:";
  parsed.pathname = "/health";
  parsed.search = "";
  return parsed.toString();
}

async function readHealth() {
  try {
    const response = await fetch(healthUrl(), { signal: AbortSignal.timeout(2_000) });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function waitForDrain() {
  const deadline = Date.now() + 3_000;
  let health = await readHealth();
  while (Date.now() < deadline && health && health.connections > 0) {
    await sleep(100);
    health = await readHealth();
  }
  return health;
}

const startedAt = performance.now();
console.log("Algo Arena load test");
console.log(`  target    ${url}`);
console.log(`  clients   ${clientCount}`);
console.log(`  duration  ${(durationMs / 1_000).toFixed(1)}s`);
console.log(`  interval  ${intervalMs}ms`);
console.log("");

console.log("connecting and authenticating...");
const authenticated = await withConcurrency(clients, CONNECT_CONCURRENCY, connectAndAuth);
const live = clients.filter((_client, index) => authenticated[index]);

if (live.length === 0) {
  console.error("No clients authenticated; is the server running and TRUST_PROXY=true?");
  process.exit(1);
}

const groups = [];
for (let index = 0; index < live.length; index += 4) {
  groups.push(live.slice(index, index + 4));
}
console.log(`  ${live.length}/${clientCount} authenticated; filling ${groups.length} rooms...`);
await Promise.all(groups.map(fillRoom));
if (interrupted) {
  console.log("interrupted during room setup");
}

for (const client of live) client.clearQueue();
await sleep(50);

const until = Date.now() + durationMs;
await Promise.all(live.map((client) => roundTripLoop(client, until)));

for (const client of clients) await client.close();
const health = await waitForDrain();

const durationSeconds = (performance.now() - startedAt) / 1_000;
const serverErrors = clients.reduce((total, client) => total + client.errors.length, 0);
const errorCodes = new Map();
for (const client of clients) {
  for (const code of client.errors) errorCodes.set(code, (errorCodes.get(code) ?? 0) + 1);
}

console.log("");
console.log("result");
console.log(`  connected       ${metrics.connected}/${clientCount}`);
if (metrics.authLatencies.length > 0) {
  console.log(
    `  auth p50/p95    ${formatMs(percentile(metrics.authLatencies, 0.5))} / ${formatMs(percentile(metrics.authLatencies, 0.95))}`,
  );
}
if (metrics.roomLatencies.length > 0) {
  console.log(
    `  room p50/p95    ${formatMs(percentile(metrics.roomLatencies, 0.5))} / ${formatMs(percentile(metrics.roomLatencies, 0.95))}`,
  );
}
if (metrics.rttLatencies.length > 0) {
  console.log(
    `  rtt p50/p95/p99 ${formatMs(percentile(metrics.rttLatencies, 0.5))} / ${formatMs(percentile(metrics.rttLatencies, 0.95))} / ${formatMs(percentile(metrics.rttLatencies, 0.99))}`,
  );
}
console.log(`  requests        ${metrics.requests} in ${durationSeconds.toFixed(1)}s`);
console.log(`  throughput      ${(metrics.requests / durationSeconds).toFixed(1)} req/s`);
console.log(`  rooms           ${metrics.rooms}`);
console.log(`  failures        ${metrics.failures}`);
console.log(`  server errors   ${serverErrors}`);
if (errorCodes.size > 0) {
  console.log(
    `  error codes     ${[...errorCodes.entries()]
      .map(([code, count]) => `${code}:${count}`)
      .join(", ")}`,
  );
}
if (health) {
  console.log(
    `  health after    connections=${health.connections} rooms=${health.rooms?.rooms ?? "?"} matches=${health.matches?.matches ?? "?"}`,
  );
} else {
  console.log("  health after    unavailable");
}

const requestAttempts = metrics.requests + metrics.failures;
const failureRate = requestAttempts > 0 ? metrics.failures / requestAttempts : 1;
const leakedConnections = health ? health.connections > 0 : false;
const passed =
  !interrupted &&
  metrics.connectFailures === 0 &&
  metrics.connected === clientCount &&
  failureRate < 0.01 &&
  !leakedConnections;

console.log("");
console.log(passed ? "PASS" : "FAIL");
process.exit(passed ? 0 : 1);
