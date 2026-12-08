import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { DEFAULT_SERVER_CONFIG } from "../src/config.js";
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
