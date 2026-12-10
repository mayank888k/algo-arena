import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { connectGuest } from "./helpers/testClient.js";
import type { GuestClient, TestClient } from "./helpers/testClient.js";
import { startTestServer, waitFor } from "./helpers/testServer.js";
import type { TestServer } from "./helpers/testServer.js";

const clients: TestClient[] = [];
let server: TestServer | null = null;

async function setup(overrides: Parameters<typeof startTestServer>[0] = {}): Promise<TestServer> {
  server = await startTestServer({
    matchCountdownMs: 0,
    matchRevealMs: 0,
    ...overrides,
  });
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

async function createRoom(guests: GuestClient[]): Promise<string> {
  const host = guests[0];
  if (!host) throw new Error("createRoom needs a host");
  host.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
  const created = await host.client.next("roomState");
  const code = created.room?.code;
  if (!code) throw new Error("room was not created");
  return code;
}

async function joinRoom(guests: GuestClient[], code: string): Promise<void> {
  for (let index = 1; index < guests.length; index += 1) {
    const joiner = guests[index];
    if (!joiner) continue;
    joiner.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    await Promise.all(guests.slice(0, index + 1).map((guest) => guest.client.next("roomState")));
  }
}

async function readyUp(guests: GuestClient[]): Promise<void> {
  for (const guest of guests) {
    guest.client.send({ v: PROTOCOL_VERSION, type: "ready", ready: true });
    await Promise.all(guests.map((member) => member.client.next("roomState")));
  }
  // The host starts the match explicitly; the room snapshot is drained here.
  const host = guests[0];
  if (!host) throw new Error("missing host");
  host.client.send({ v: PROTOCOL_VERSION, type: "startMatch" });
  await Promise.all(guests.map((member) => member.client.next("roomState")));
}

async function leave(guest: GuestClient): Promise<void> {
  guest.client.send({ v: PROTOCOL_VERSION, type: "leave" });
  await guest.client.next("roomState");
}

describe("lifecycle and leak checks", () => {
  it("returns rooms, sessions and connections to baseline after a lobby closes", async () => {
    const testServer = await setup({ sessionTtlMs: 50 });
    const { game } = testServer;

    const first = await connectGuest(testServer.url, "One");
    track(first.client);
    const second = await connectGuest(testServer.url, "Two");
    track(second.client);

    const code = await createRoom([first]);
    await joinRoom([first, second], code);

    expect(game.roomManager.stats()).toMatchObject({ rooms: 1, players: 2 });
    expect(game.connectionCount).toBe(2);
    expect(game.sessions.size).toBe(2);

    // The host leaves first: the remaining player gets the smaller room snapshot.
    first.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    await Promise.all([first.client.next("roomState"), second.client.next("roomState")]);
    await leave(second);

    expect(game.roomManager.stats()).toMatchObject({ rooms: 0, players: 0 });

    await first.client.close();
    await second.client.close();
    await waitFor(() => game.connectionCount === 0, "connections drained");

    // Sessions are swept on their TTL, not on socket close (reconnect support).
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(game.sessions.sweep()).toBe(2);
    expect(game.sessions.size).toBe(0);
  });

  it("cancels match state and timers when a room empties", async () => {
    const testServer = await setup();
    const { game } = testServer;

    const guests: GuestClient[] = [];
    for (let index = 0; index < 4; index += 1) {
      const guest = await connectGuest(testServer.url, `P${index + 1}`);
      track(guest.client);
      guests.push(guest);
    }

    const code = await createRoom(guests);
    await joinRoom(guests, code);
    await readyUp(guests);
    await Promise.all(guests.map((guest) => guest.client.next("questionStart")));

    expect(game.matchManager.stats().matches).toBe(1);
    expect(game.roomManager.stats()).toMatchObject({ rooms: 1, players: 4 });

    // A started match cannot continue with an empty seat: the remaining
    // players see matchEnd, and the authoritative match entry is finalized.
    const [leaver, ...rest] = guests;
    if (!leaver) throw new Error("missing leaver");
    leaver.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    await Promise.all(rest.map((guest) => guest.client.next("matchEnd")));
    expect(game.matchManager.stats()).toMatchObject({ matches: 1, playing: 0 });

    for (const guest of rest) guest.client.send({ v: PROTOCOL_VERSION, type: "leave" });
    await waitFor(
      () => game.roomManager.stats().rooms === 0 && game.matchManager.stats().matches === 0,
      "match and room teardown",
    );

    expect(game.roomManager.stats()).toMatchObject({ rooms: 0, players: 0 });
    expect(game.matchManager.stats()).toMatchObject({ matches: 0, playing: 0 });
  });
});
