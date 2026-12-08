import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";
import type { RoomStateMessage } from "@algo-arena/shared";

import { TestClient, connectGuest } from "./helpers/testClient.js";
import type { GuestClient } from "./helpers/testClient.js";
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

async function createCrew(url: string, count: number): Promise<GuestClient[]> {
  const guests: GuestClient[] = [];
  for (let index = 0; index < count; index += 1) {
    const guest = await connectGuest(url, `P${index + 1}`);
    track(guest.client);
    guests.push(guest);
  }
  const host = guests[0];
  if (!host) throw new Error("no host");
  host.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
  await host.client.next("roomState");
  const code = host.client.lastRoomState()?.code;
  if (!code) throw new Error("no room code");

  for (let index = 1; index < count; index += 1) {
    const joiner = guests[index];
    if (!joiner) continue;
    joiner.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    await Promise.all(guests.slice(0, index + 1).map((guest) => guest.client.next("roomState")));
  }
  return guests;
}

function waitForRoom(
  guest: GuestClient,
  predicate: (room: NonNullable<RoomStateMessage["room"]>) => boolean,
  label: string,
): Promise<RoomStateMessage> {
  return guest.client.waitForNext((message) => {
    return message.type === "roomState" && message.room !== null && predicate(message.room);
  }, label) as Promise<RoomStateMessage>;
}

async function reconnect(
  url: string,
  token: string,
  expectRoom = true,
): Promise<{ client: TestClient; room: RoomStateMessage | null }> {
  const client = track(await TestClient.connect(url));
  client.send({ v: PROTOCOL_VERSION, type: "auth", token });
  await client.next("session");
  if (!expectRoom) return { client, room: null };
  const room = await client.waitForNext(
    (message) => message.type === "roomState",
    "roomState after reconnect",
    1_000,
  );
  return { client, room: room as RoomStateMessage };
}

describe("reconnect within the grace window", () => {
  it("restores the same seat and user after a dropped socket", async () => {
    const { url } = await setup({ reconnectGraceMs: 400 });
    const [a, b] = await createCrew(url, 2);
    if (!a || !b) throw new Error("missing players");
    const code = a.client.lastRoomState()?.code;
    if (!code) throw new Error("missing room");

    await b.client.close();

    const dropped = await waitForRoom(
      a,
      (room) => room.players.length === 2 && !room.players[1]?.connected,
      "player 2 marked disconnected",
    );
    expect(dropped.room?.players[1]?.id).toBe(b.userId);

    const { client, room } = await reconnect(url, b.session.token);
    expect(room?.room?.code).toBe(code);
    expect(room?.room?.players).toHaveLength(2);
    expect(room?.room?.players[1]).toMatchObject({ id: b.userId, connected: true });

    const resynced = await waitForRoom(
      a,
      (next) => next.players.length === 2 && next.players[1]?.connected === true,
      "peer reconnected",
    );
    expect(resynced.room?.code).toBe(code);
    client.send({ v: PROTOCOL_VERSION, type: "leave" });
  });

  it("removes the seat after grace and still allows a fresh room", async () => {
    const { url } = await setup({ reconnectGraceMs: 120 });
    const [a, b] = await createCrew(url, 2);
    if (!a || !b) throw new Error("missing players");

    await b.client.close();
    const remaining = await waitForRoom(
      a,
      (room) => room.players.length === 1,
      "player removed after grace",
    );
    expect(remaining.room?.players).toHaveLength(1);
    expect(remaining.room?.players[0]?.id).toBe(a.userId);

    const { client } = await reconnect(url, b.session.token, false);
    client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    const fresh = await client.next("roomState");
    expect(fresh.room?.code).toBeDefined();
    expect(fresh.room?.code).not.toBe(a.client.lastRoomState()?.code);
  });

  it("transfers host only after the host's grace expires", async () => {
    const { url } = await setup({ reconnectGraceMs: 120 });
    const [a, b] = await createCrew(url, 2);
    if (!a || !b) throw new Error("missing players");

    await a.client.close();

    const graceState = await waitForRoom(
      b,
      (room) => room.players.length === 2 && room.players[0]?.connected === false,
      "host disconnected but still present",
    );
    expect(graceState.room?.players.find((player) => player.isHost)?.id).toBe(a.userId);

    const transferred = await waitForRoom(
      b,
      (room) => room.players.length === 1 && room.players[0]?.isHost === true,
      "host transferred after grace",
    );
    expect(transferred.room?.players[0]?.id).toBe(b.userId);
  });
});
