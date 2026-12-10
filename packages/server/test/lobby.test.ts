import { afterEach, describe, expect, it } from "vitest";

import { MAX_PLAYERS, PROTOCOL_VERSION } from "@algo-arena/shared";
import type { ClientMessageInput, PublicRoomState } from "@algo-arena/shared";

import { connectGuest } from "./helpers/testClient.js";
import type { TestClient, GuestClient } from "./helpers/testClient.js";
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

interface Crew {
  code: string;
  guests: GuestClient[];
}

/** Connects `count` guests and fills one room, consuming every broadcast. */
async function createCrew(url: string, count: number): Promise<Crew> {
  const guests: GuestClient[] = [];
  for (let index = 0; index < count; index += 1) {
    const guest = await connectGuest(url, `P${index + 1}`);
    track(guest.client);
    guests.push(guest);
  }

  const host = guests[0];
  if (!host) throw new Error("createCrew requires at least one player");
  host.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
  const created = await host.client.next("roomState");
  const code = created.room?.code;
  if (!code) throw new Error("room was not created");

  for (let index = 1; index < count; index += 1) {
    const joiner = guests[index];
    if (!joiner) continue;
    joiner.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    await Promise.all(guests.slice(0, index + 1).map((guest) => guest.client.next("roomState")));
  }

  return { code, guests };
}

/** Sends a message from one member and drains the broadcast to all members. */
async function actAndSync(
  guests: GuestClient[],
  sender: number,
  message: ClientMessageInput,
): Promise<void> {
  const guest = guests[sender];
  if (!guest) throw new Error("unknown sender");
  guest.client.send(message);
  await Promise.all(guests.map((member) => member.client.next("roomState")));
}

function roomOf(guest: GuestClient): PublicRoomState {
  const room = guest.client.lastRoomState();
  if (!room) throw new Error("expected a room state");
  return room;
}

describe("room lobby", () => {
  it("creates a 6-character room and syncs joins to everyone", async () => {
    const { url } = await setup();
    const { code, guests } = await createCrew(url, 2);

    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    const hostRoom = roomOf(guests[0]!);
    expect(hostRoom).toMatchObject({
      code,
      phase: "lobby",
      maxPlayers: MAX_PLAYERS,
      allReady: false,
      difficulty: "mixed",
      question: null,
      questionIndex: 0,
    });
    expect(hostRoom.players).toHaveLength(2);
    expect(hostRoom.players[0]).toMatchObject({ name: "P1", isHost: true });
    expect(hostRoom.players.filter((player) => player.isHost)).toHaveLength(1);
    expect(hostRoom.revision).toBeGreaterThan(1);
    expect(guests.every((guest) => guest.client.protocolErrors.length === 0)).toBe(true);
  });

  it("rejects players beyond capacity, duplicate rooms, and invalid codes", async () => {
    const { url } = await setup();
    const { code, guests } = await createCrew(url, MAX_PLAYERS);

    const overflow = await connectGuest(url, "Overflow");
    track(overflow.client);
    overflow.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    expect((await overflow.client.next("error")).code).toBe("room_full");

    guests[0]!.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    expect((await guests[0]!.client.next("error")).code).toBe("already_in_room");

    overflow.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code: "ABC" });
    expect((await overflow.client.next("error")).code).toBe("bad_message");

    overflow.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code: "ZZZZZZ" });
    expect((await overflow.client.next("error")).code).toBe("room_not_found");
  });

  it("reports allReady without starting until the host asks", async () => {
    const { url } = await setup();
    const { guests } = await createCrew(url, 2);

    await actAndSync(guests, 0, { v: PROTOCOL_VERSION, type: "ready", ready: true });
    expect(roomOf(guests[0]!).allReady).toBe(false);

    await actAndSync(guests, 1, { v: PROTOCOL_VERSION, type: "ready", ready: true });
    for (const guest of guests) {
      // Readiness is informational: the room stays in the lobby until the host starts.
      expect(roomOf(guest).phase).toBe("lobby");
      expect(roomOf(guest).allReady).toBe(true);
      expect(roomOf(guest).players.every((player) => player.ready)).toBe(true);
    }

    await actAndSync(guests, 0, { v: PROTOCOL_VERSION, type: "startMatch" });
    for (const guest of guests) {
      expect(roomOf(guest).phase).toBe("countdown");
    }
    const countdown = await guests[0]!.client.next("countdown");
    expect(countdown.durationMs).toBeGreaterThan(0);
    expect(countdown.startsAt).toBeGreaterThan(0);
  });

  it("only lets the host start, and never with fewer than two players", async () => {
    const { url } = await setup();

    // A lone player cannot start.
    const solo = await createCrew(url, 1);
    solo.guests[0]!.client.send({ v: PROTOCOL_VERSION, type: "startMatch" });
    expect((await solo.guests[0]!.client.next("error")).code).toBe("not_enough_players");

    // A non-host cannot start even with two players connected.
    const { guests } = await createCrew(url, 2);
    guests[1]!.client.send({ v: PROTOCOL_VERSION, type: "startMatch" });
    expect((await guests[1]!.client.next("error")).code).toBe("not_host");
    expect(roomOf(guests[0]!).phase).toBe("lobby");
  });

  it("transfers host on leave and closes an empty room", async () => {
    const { url } = await setup();
    const { code, guests } = await createCrew(url, 3);
    const [a, b, c] = guests;
    if (!a || !b || !c) throw new Error("expected three guests");

    a.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    const [aLeft, bState, cState] = await Promise.all([
      a.client.next("roomState"),
      b.client.next("roomState"),
      c.client.next("roomState"),
    ]);
    expect(aLeft.room).toBeNull();
    expect(bState.room?.players).toHaveLength(2);
    expect(cState.room?.players).toHaveLength(2);
    expect(bState.room?.players.find((player) => player.isHost)?.name).toBe("P2");

    a.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
    const fresh = await a.client.next("roomState");
    expect(fresh.room?.code).not.toBe(code);

    b.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    await Promise.all([b.client.next("roomState"), c.client.next("roomState")]);
    c.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    await c.client.next("roomState");

    expect(server?.game.roomManager.stats().rooms).toBe(1);
  });

  it("quick-matches into the same room until it is full", async () => {
    const { url } = await setup();
    const guests: GuestClient[] = [];
    for (let index = 0; index < MAX_PLAYERS + 1; index += 1) {
      const guest = await connectGuest(url, `Q${index + 1}`);
      track(guest.client);
      guests.push(guest);
    }

    const first = guests[0];
    if (!first) throw new Error("missing guests");

    first.client.send({ v: PROTOCOL_VERSION, type: "quickMatch" });
    const firstState = await first.client.next("roomState");
    const code = firstState.room?.code;
    if (!code) throw new Error("quickMatch did not create a room");

    for (let index = 1; index < MAX_PLAYERS; index += 1) {
      const joiner = guests[index];
      if (!joiner) continue;
      joiner.client.send({ v: PROTOCOL_VERSION, type: "quickMatch" });
      await Promise.all(guests.slice(0, index + 1).map((guest) => guest.client.next("roomState")));
      expect(roomOf(joiner).code).toBe(code);
    }

    const overflow = guests[MAX_PLAYERS];
    if (!overflow) throw new Error("missing overflow guest");
    overflow.client.send({ v: PROTOCOL_VERSION, type: "quickMatch" });
    const overflowState = await overflow.client.next("roomState");
    expect(overflowState.room?.code).toBeDefined();
    expect(overflowState.room?.code).not.toBe(code);
    expect(overflowState.room?.players).toHaveLength(1);
  });

  it("keeps revision monotonic across lobby mutations", async () => {
    const { url } = await setup();
    const { guests } = await createCrew(url, 2);
    const before = roomOf(guests[0]!).revision;

    await actAndSync(guests, 0, { v: PROTOCOL_VERSION, type: "ready", ready: true });
    const after = roomOf(guests[0]!).revision;

    expect(after).toBeGreaterThan(before);
  });
});
