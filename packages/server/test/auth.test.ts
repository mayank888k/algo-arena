import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { MemoryPersistence } from "../src/persistence.js";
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

const ACCOUNT_PASSWORD = "correct-horse-battery";

async function connectAccount(
  url: string,
  name: string,
  email: string,
  password: string = ACCOUNT_PASSWORD,
) {
  const client = track(await TestClient.connect(url));
  client.send({ v: PROTOCOL_VERSION, type: "auth", name, email, password });
  const session = await client.next("session");
  return { client, session, userId: session.user.id };
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) throw new Error("not a JWT");
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;
}

describe("accounts and JWT sessions", () => {
  it("registers an account, issues a JWT, and logs in with email + password", async () => {
    const { url } = await setup();
    const registered = await connectAccount(url, "Ada Lovelace", "ada@example.com");

    expect(registered.session.user).toMatchObject({
      name: "Ada Lovelace",
      isGuest: false,
      rating: 1_200,
    });
    expect(registered.session.token.split(".")).toHaveLength(3);

    const payload = decodeJwtPayload(registered.session.token);
    expect(payload).toMatchObject({ sub: registered.userId, name: "Ada Lovelace", guest: false });
    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("passwordHash");
    expect(payload).not.toHaveProperty("rating");

    const loginClient = track(await TestClient.connect(url));
    loginClient.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      email: "ADA@example.com",
      password: ACCOUNT_PASSWORD,
    });
    const login = await loginClient.next("session");
    expect(login.user.id).toBe(registered.userId);
    expect(login.user.isGuest).toBe(false);
    expect(login.user.rating).toBe(1_200);

    expect(registered.client.protocolErrors).toEqual([]);
    expect(loginClient.protocolErrors).toEqual([]);
  });

  it("rejects duplicate emails and wrong credentials", async () => {
    const { url } = await setup();
    await connectAccount(url, "Ada", "ada@example.com");

    const duplicate = track(await TestClient.connect(url));
    duplicate.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      name: "Impostor",
      email: "ada@example.com",
      password: ACCOUNT_PASSWORD,
    });
    expect((await duplicate.next("error")).code).toBe("email_taken");

    const wrongPassword = track(await TestClient.connect(url));
    wrongPassword.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      email: "ada@example.com",
      password: "definitely-wrong",
    });
    expect((await wrongPassword.next("error")).code).toBe("invalid_credentials");

    const unknownEmail = track(await TestClient.connect(url));
    unknownEmail.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      email: "nobody@example.com",
      password: ACCOUNT_PASSWORD,
    });
    expect((await unknownEmail.next("error")).code).toBe("invalid_credentials");
  });

  it("rejects weak passwords and incomplete credential pairs", async () => {
    const { url } = await setup();

    const weak = track(await TestClient.connect(url));
    weak.send({
      v: PROTOCOL_VERSION,
      type: "auth",
      name: "Ada",
      email: "ada@example.com",
      password: "short",
    });
    expect((await weak.next("error")).code).toBe("weak_password");

    const partial = track(await TestClient.connect(url));
    partial.send({ v: PROTOCOL_VERSION, type: "auth", email: "ada@example.com" });
    expect((await partial.next("error")).code).toBe("auth_failed");
  });

  it("resumes a guest JWT after a server restart", async () => {
    const first = await setup();
    const guest = await connectGuest(first.url, "Ada");
    track(guest.client);
    expect(guest.session.token.split(".")).toHaveLength(3);

    await first.game.close();
    server = null;

    const second = await setup();
    const resumedClient = track(await TestClient.connect(second.url));
    resumedClient.send({ v: PROTOCOL_VERSION, type: "auth", token: guest.session.token });
    const resumed = await resumedClient.next("session");

    expect(resumed.user.id).toBe(guest.userId);
    expect(resumed.user.name).toBe("Ada");
    expect(resumed.user.isGuest).toBe(true);
    expect(resumed.user.rating).toBe(1_200);
  });

  it("resumes an account from its JWT and the persisted user after a restart", async () => {
    const memory = new MemoryPersistence();
    const first = await setup({ persistence: memory });
    const account = await connectAccount(first.url, "Ada", "ada@example.com");

    await first.game.close();
    server = null;

    const second = await setup({ persistence: memory });
    const resumedClient = track(await TestClient.connect(second.url));
    resumedClient.send({ v: PROTOCOL_VERSION, type: "auth", token: account.session.token });
    const resumed = await resumedClient.next("session");

    expect(resumed.user.id).toBe(account.userId);
    expect(resumed.user.name).toBe("Ada");
    expect(resumed.user.isGuest).toBe(false);
    expect(resumed.user.rating).toBe(1_200);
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
