import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { TestClient, connectGuest } from "./helpers/testClient.js";
import { startTestServer } from "./helpers/testServer.js";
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

describe("authentication", () => {
  it("issues a guest session with a sanitized name", async () => {
    const { url } = await setup();
    const client = track(await TestClient.connect(url));

    client.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      name: "  Ada\n\tLovelace  ",
      requestId: "auth-1",
    });
    const session = await client.next("session");

    expect(session.user.name).toBe("Ada Lovelace");
    expect(session.user.isGuest).toBe(true);
    expect(session.user.id).toMatch(/^u_/);
    expect(session.expiresAt).toBeGreaterThan(Date.now());
    expect(session.token.length).toBeGreaterThanOrEqual(32);
    expect(client.protocolErrors).toEqual([]);
  });

  it("rejects game messages before authentication", async () => {
    const { url } = await setup();
    const client = track(await TestClient.connect(url));

    client.send({ v: PROTOCOL_VERSION, type: "createRoom", requestId: "pre-auth" });
    const error = await client.next("error");

    expect(error.code).toBe("not_authenticated");
    expect(error.requestId).toBe("pre-auth");
  });

  it("rejects an unknown resume token without creating a session", async () => {
    const { url } = await setup();
    const client = track(await TestClient.connect(url));

    client.send({ v: PROTOCOL_VERSION, type: "auth", token: "not-a-real-token" });
    const error = await client.next("error");
    expect(error.code).toBe("session_expired");

    client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    const second = await client.next("error");
    expect(second.code).toBe("not_authenticated");
  });

  it("rejects a second auth on the same socket", async () => {
    const { url } = await setup();
    const { client } = await connectGuest(url, "Ada");
    track(client);

    client.send({ v: PROTOCOL_VERSION, type: "auth", name: "Eve" });
    const error = await client.next("error");
    expect(error.code).toBe("already_authenticated");
  });

  it("closes sockets that never authenticate", async () => {
    const { url } = await setup({ authTimeoutMs: 80 });
    const client = track(await TestClient.connect(url));

    const error = await client.next("error");
    expect(error.code).toBe("auth_failed");
    const close = await client.waitForClose();
    expect(close.code).toBe(4001);
  });

  it("lets a new socket take over a session and closes the old one", async () => {
    const { url } = await setup();
    const first = await connectGuest(url, "Ada");
    track(first.client);

    const second = track(await TestClient.connect(url));
    second.send({ v: PROTOCOL_VERSION, type: "auth", token: first.session.token });
    const session = await second.next("session");

    expect(session.user.id).toBe(first.userId);
    const close = await first.client.waitForClose();
    expect(close.code).toBe(4002);
  });
});

describe("protocol hardening", () => {
  it("reports malformed JSON, unknown types, and bad versions distinctly", async () => {
    const { url } = await setup();
    const client = track(await TestClient.connect(url));

    client.sendRaw("{oops");
    expect((await client.next("error")).code).toBe("bad_message");

    client.sendRaw(JSON.stringify({ v: PROTOCOL_VERSION, type: "hackThePlanet" }));
    expect((await client.next("error")).code).toBe("bad_message");

    client.sendRaw(JSON.stringify({ v: 999, type: "auth", name: "Ada" }));
    const versionError = await client.next("error");
    expect(versionError.code).toBe("unsupported_version");
    expect(versionError.serverVersion).toBe(PROTOCOL_VERSION);
  });

  it("rejects binary frames and oversized messages", async () => {
    const { url } = await setup();
    const { client } = await connectGuest(url, "Ada");
    track(client);

    client.sendRaw(Buffer.from([1, 2, 3]));
    expect((await client.next("error")).code).toBe("bad_message");

    client.sendRaw("x".repeat(9_000));
    expect((await client.next("error")).code).toBe("message_too_large");
  });

  it("returns zod issue paths for schema failures", async () => {
    const { url } = await setup();
    const { client } = await connectGuest(url, "Ada");
    track(client);

    client.sendRaw(
      JSON.stringify({ v: PROTOCOL_VERSION, type: "ready", ready: "yes", requestId: "r-1" }),
    );
    const error = await client.next("error");
    expect(error.code).toBe("bad_message");
    expect(error.requestId).toBe("r-1");
    expect(error.details?.join(" ")).toContain("ready");
  });

  it("enforces the origin allowlist during upgrade", async () => {
    const { url } = await setup({ clientOrigins: ["https://good.example"] });

    await expect(TestClient.connect(url, { origin: "https://bad.example" })).rejects.toThrow(
      /HTTP 403/,
    );

    const allowed = track(await TestClient.connect(url, { origin: "https://good.example" }));
    allowed.send({ v: PROTOCOL_VERSION, type: "auth", name: "Ada" });
    await expect(allowed.next("session")).resolves.toMatchObject({
      user: { name: "Ada" },
    });
  });
});

describe("http health", () => {
  it("serves runtime stats without secrets", async () => {
    const { httpUrl } = await setup();
    const response = await fetch(`${httpUrl}/health`);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, game: "Algo Arena", protocol: 1 });
    expect(body).not.toHaveProperty("jwtSecret");
    expect(body).not.toHaveProperty("mongoUri");
  });
});
