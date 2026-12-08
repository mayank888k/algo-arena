import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { DEFAULT_SERVER_CONFIG } from "../src/config.js";
import { TestClient, connectGuest } from "./helpers/testClient.js";
import { startTestServer, waitFor } from "./helpers/testServer.js";
import type { TestServer } from "./helpers/testServer.js";

const clients: TestClient[] = [];
let server: TestServer | null = null;

async function setup(overrides: Parameters<typeof startTestServer>[0] = {}): Promise<TestServer> {
  server = await startTestServer(overrides);
  return server;
}

function track(client: TestClient): TestClient {
  clients.push(client);
  return client;
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  if (server) await server.game.close();
  server = null;
});

describe("rate limits and message guards", () => {
  it("drops a message flood with rate_limited errors", async () => {
    const { url } = await setup({
      rateLimits: {
        ...DEFAULT_SERVER_CONFIG.rateLimits,
        messageBurst: 5,
        messageRefillPerMs: 0,
      },
    });
    const { client } = await connectGuest(url, "Flood");
    track(client);

    for (let index = 0; index < 8; index += 1) {
      client.send({ v: PROTOCOL_VERSION, type: "leave" });
    }

    const error = await client.waitFor(
      (message) => message.type === "error" && message.code === "rate_limited",
      "rate_limited",
    );
    expect(error.type).toBe("error");
  });

  it("caps room creation per session", async () => {
    const { url } = await setup({
      rateLimits: {
        ...DEFAULT_SERVER_CONFIG.rateLimits,
        createRoomBurst: 2,
        createRoomRefillPerMs: 0,
      },
    });
    const { client } = await connectGuest(url, "Builder");
    track(client);

    for (let index = 0; index < 2; index += 1) {
      client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
      await client.next("roomState");
      client.send({ v: PROTOCOL_VERSION, type: "leave" });
      await client.next("roomState");
    }

    client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    const error = await client.next("error");
    expect(error.code).toBe("rate_limited");
  });

  it("caps authentication attempts per IP", async () => {
    const { url } = await setup({
      rateLimits: {
        ...DEFAULT_SERVER_CONFIG.rateLimits,
        authBurst: 2,
        authRefillPerMs: 0,
      },
    });

    const first = await connectGuest(url, "One");
    track(first.client);
    const second = await connectGuest(url, "Two");
    track(second.client);

    const third = track(await TestClient.connect(url));
    third.send({ v: PROTOCOL_VERSION, type: "auth", name: "Three" });
    const error = await third.next("error");
    expect(error.code).toBe("rate_limited");
  });
});

describe("connection hardening", () => {
  it("caps total simultaneous connections", async () => {
    const { url } = await setup({ maxConnections: 1 });
    const first = await connectGuest(url, "One");
    track(first.client);

    await expect(TestClient.connect(url)).rejects.toThrow(/503/);
  });

  it("caps simultaneous connections per IP and frees the slot on close", async () => {
    const testServer = await setup({ maxConnectionsPerIp: 2 });
    const first = await connectGuest(testServer.url, "One");
    track(first.client);
    const second = await connectGuest(testServer.url, "Two");
    track(second.client);

    await expect(TestClient.connect(testServer.url)).rejects.toThrow(/429/);

    await first.client.close();
    await waitFor(() => testServer.game.connectionCount === 1, "per-IP slot release", 2_000);

    const third = await connectGuest(testServer.url, "Three");
    track(third.client);
    expect(third.session.user.name).toBe("Three");
  });

  it("ignores X-Forwarded-For unless TRUST_PROXY is enabled", async () => {
    const testServer = await setup({ maxConnectionsPerIp: 2 });
    const first = await connectGuest(testServer.url, "One", {
      headers: { "x-forwarded-for": "203.0.113.1" },
    });
    track(first.client);
    const second = await connectGuest(testServer.url, "Two", {
      headers: { "x-forwarded-for": "203.0.113.2" },
    });
    track(second.client);

    await expect(
      TestClient.connect(testServer.url, {
        headers: { "x-forwarded-for": "203.0.113.3" },
      }),
    ).rejects.toThrow(/429/);
  });

  it("uses the proxy-appended X-Forwarded-For hop, not a client-supplied left value", async () => {
    const testServer = await setup({ maxConnectionsPerIp: 1, trustProxy: true });
    const first = await connectGuest(testServer.url, "One", {
      headers: { "x-forwarded-for": "203.0.113.1, 198.51.100.7" },
    });
    track(first.client);
    const second = await connectGuest(testServer.url, "Two", {
      headers: { "x-forwarded-for": "203.0.113.2" },
    });
    track(second.client);

    // Same right-most (proxy) entry as the first client, even with a different spoofed left value.
    await expect(
      TestClient.connect(testServer.url, {
        headers: { "x-forwarded-for": "203.0.113.99, 198.51.100.7" },
      }),
    ).rejects.toThrow(/429/);
  });

  it("counts the configured number of trusted proxy hops", async () => {
    const testServer = await setup({
      maxConnectionsPerIp: 1,
      trustProxy: true,
      trustProxyHops: 2,
    });
    const first = await connectGuest(testServer.url, "One", {
      headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.1" },
    });
    track(first.client);

    const second = await connectGuest(testServer.url, "Two", {
      headers: { "x-forwarded-for": "203.0.113.10" },
    });
    track(second.client);

    await expect(
      TestClient.connect(testServer.url, {
        headers: { "x-forwarded-for": "203.0.113.9" },
      }),
    ).rejects.toThrow(/429/);
  });

  it("sets hardening headers on every HTTP response", async () => {
    const { httpUrl } = await setup();
    const health = await fetch(`${httpUrl}/health`);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("x-frame-options")).toBe("DENY");
    expect(health.headers.get("referrer-policy")).toBe("no-referrer");

    const body = (await health.json()) as { limits?: Record<string, number> };
    expect(body.limits).toMatchObject({
      maxConnections: 1_000,
      maxConnectionsPerIp: 50,
      maxBufferedBytes: 1_048_576,
    });

    const missing = await fetch(`${httpUrl}/does-not-exist`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("round placeholders", () => {
  it("rejects moves and sabotage until a round is active", async () => {
    const { url } = await setup();
    const { client, userId } = await connectGuest(url, "Player");
    track(client);

    client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    await client.next("roomState");

    client.send({
      v: PROTOCOL_VERSION,
      type: "submitMove",
      roundId: "round-1",
      move: { node: 3 },
    });
    expect((await client.next("error")).code).toBe("round_not_active");

    client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "fogOfWar",
      targetId: userId,
    });
    expect((await client.next("error")).code).toBe("sabotage_unavailable");
  });

  it("requires room membership for moves", async () => {
    const { url } = await setup();
    const { client } = await connectGuest(url, "Loner");
    track(client);

    client.send({
      v: PROTOCOL_VERSION,
      type: "submitMove",
      roundId: "round-1",
      move: { node: 1 },
    });
    expect((await client.next("error")).code).toBe("not_in_room");
  });
});
