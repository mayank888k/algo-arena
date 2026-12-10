import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";

import { LeaderboardService } from "../src/leaderboard.js";
import { createLogger } from "../src/log.js";
import { MemoryPersistence } from "../src/persistence.js";
import type { UserRecord } from "../src/persistence.js";
import { TestClient, connectGuest } from "./helpers/testClient.js";
import type { GuestClient } from "./helpers/testClient.js";
import { startTestServer } from "./helpers/testServer.js";
import type { TestServer } from "./helpers/testServer.js";

const logger = createLogger("silent");
let seedSeq = 0;

async function addUser(
  memory: MemoryPersistence,
  userId: string,
  name: string,
): Promise<UserRecord> {
  return memory.createUser({
    userId,
    email: `${userId}@example.com`,
    name,
    passwordHash: "hash",
    rating: 1_200,
  });
}

/** Test-only shortcut: apply ratings without running a five-round match. */
async function seedRatings(
  memory: MemoryPersistence,
  updates: { userId: string; rating: number; win?: boolean }[],
): Promise<void> {
  seedSeq += 1;
  const endedAt = Date.now() + seedSeq;
  await memory.recordMatch(
    {
      matchId: `seed-${seedSeq}`,
      roomCode: "SEED01",
      startedAt: endedAt - 1,
      endedAt,
      questions: [],
      players: [],
    },
    updates.map((update) => ({
      userId: update.userId,
      rating: update.rating,
      win: update.win ?? false,
      updatedAt: endedAt,
    })),
  );
}

describe("LeaderboardService", () => {
  it("ranks the top page and serves it from cache until the window expires", async () => {
    const memory = new MemoryPersistence();
    await addUser(memory, "u_ada", "Ada");
    await addUser(memory, "u_grace", "Grace");
    await addUser(memory, "u_linus", "Linus");
    await seedRatings(memory, [
      { userId: "u_ada", rating: 1_500, win: true },
      { userId: "u_grace", rating: 1_400 },
      { userId: "u_linus", rating: 1_300 },
    ]);

    let now = 1_000_000;
    const service = new LeaderboardService({
      persistence: memory,
      logger,
      refreshMs: 45_000,
      now: () => now,
    });

    const first = await service.get();
    expect(first.entries.map((entry) => [entry.playerId, entry.rank, entry.rating])).toEqual([
      ["u_ada", 1, 1_500],
      ["u_grace", 2, 1_400],
      ["u_linus", 3, 1_300],
    ]);
    expect(first.refreshedAt).toBe(now);
    expect(first.nextRefreshAt).toBe(now + 45_000);
    expect(await service.standingFor("u_ada", first)).toMatchObject({ rank: 1, rating: 1_500 });

    await seedRatings(memory, [{ userId: "u_linus", rating: 1_600, win: true }]);
    const cached = await service.get();
    expect(cached.entries[0]).toMatchObject({ playerId: "u_ada", rating: 1_500 });
    expect(cached.refreshedAt).toBe(now);

    now += 45_000;
    const refreshed = await service.get();
    expect(refreshed.entries[0]).toMatchObject({
      playerId: "u_linus",
      rank: 1,
      rating: 1_600,
    });
    expect(refreshed.refreshedAt).toBe(now);
  });

  it("reloads early when a finished match marks the cache dirty", async () => {
    const memory = new MemoryPersistence();
    await addUser(memory, "u_ada", "Ada");
    await addUser(memory, "u_grace", "Grace");
    await seedRatings(memory, [
      { userId: "u_ada", rating: 1_500, win: true },
      { userId: "u_grace", rating: 1_400 },
    ]);

    const now = 1_000_000;
    const service = new LeaderboardService({
      persistence: memory,
      logger,
      refreshMs: 45_000,
      now: () => now,
    });

    const first = await service.get();
    await seedRatings(memory, [{ userId: "u_grace", rating: 1_900, win: true }]);
    service.markDirty();
    const reloaded = await service.get();

    expect(first.entries[0]).toMatchObject({ playerId: "u_ada", rating: 1_500 });
    expect(reloaded.entries[0]).toMatchObject({ playerId: "u_grace", rating: 1_900 });
    expect(reloaded.refreshedAt).toBe(first.refreshedAt);
  });

  it("resolves ranks outside the cached page and caches them per window", async () => {
    const memory = new MemoryPersistence();
    for (const [userId, name] of [
      ["u_ada", "Ada"],
      ["u_grace", "Grace"],
      ["u_linus", "Linus"],
      ["u_alan", "Alan"],
    ] as const) {
      await addUser(memory, userId, name);
    }
    await seedRatings(memory, [
      { userId: "u_ada", rating: 1_500, win: true },
      { userId: "u_grace", rating: 1_400 },
      { userId: "u_linus", rating: 1_300 },
      { userId: "u_alan", rating: 1_200 },
    ]);

    let now = 1_000_000;
    const service = new LeaderboardService({
      persistence: memory,
      logger,
      refreshMs: 45_000,
      size: 2,
      now: () => now,
    });

    const page = await service.get();
    expect(page.entries).toHaveLength(2);
    expect(await service.standingFor("u_linus", page)).toMatchObject({
      playerId: "u_linus",
      rank: 3,
      rating: 1_300,
    });
    expect(await service.standingFor("u_missing", page)).toBeNull();

    await seedRatings(memory, [{ userId: "u_linus", rating: 1_900, win: true }]);
    expect(await service.standingFor("u_linus", page)).toMatchObject({ rank: 3, rating: 1_300 });

    now += 45_000;
    const refreshed = await service.get();
    expect(await service.standingFor("u_linus", refreshed)).toMatchObject({
      rank: 1,
      rating: 1_900,
    });
  });

  it("keeps the last good page and backs off when a refresh fails", async () => {
    class FlakyPersistence extends MemoryPersistence {
      fail = false;
      override async getTopUsers(limit: number): Promise<UserRecord[]> {
        if (this.fail) throw new Error("database unavailable");
        return super.getTopUsers(limit);
      }
    }

    const memory = new FlakyPersistence();
    await addUser(memory, "u_ada", "Ada");
    await addUser(memory, "u_grace", "Grace");
    await seedRatings(memory, [
      { userId: "u_ada", rating: 1_500, win: true },
      { userId: "u_grace", rating: 1_400 },
    ]);

    let now = 1_000_000;
    const service = new LeaderboardService({
      persistence: memory,
      logger,
      refreshMs: 1_000,
      now: () => now,
    });

    const first = await service.get();
    memory.fail = true;
    now += 1_000;

    const stale = await service.get();
    expect(stale.entries).toEqual(first.entries);
    expect(stale.refreshedAt).toBe(first.refreshedAt);

    // Within the retry back-off, the stale page is returned without another read.
    const backedOff = await service.get();
    expect(backedOff.refreshedAt).toBe(first.refreshedAt);

    memory.fail = false;
    now += 1_000;
    const recovered = await service.get();
    expect(recovered.refreshedAt).toBe(now);
  });

  it("bounds the cache of personal ranks outside the top page", async () => {
    const memory = new MemoryPersistence();
    for (const [userId, name] of [
      ["u_ada", "Ada"],
      ["u_grace", "Grace"],
      ["u_linus", "Linus"],
      ["u_alan", "Alan"],
    ] as const) {
      await addUser(memory, userId, name);
    }
    await seedRatings(memory, [
      { userId: "u_ada", rating: 1_500, win: true },
      { userId: "u_grace", rating: 1_400 },
      { userId: "u_linus", rating: 1_300 },
      { userId: "u_alan", rating: 1_200 },
    ]);

    const now = 1_000_000;
    const service = new LeaderboardService({
      persistence: memory,
      logger,
      refreshMs: 45_000,
      size: 1,
      outsideRankLimit: 2,
      now: () => now,
    });

    const page = await service.get();
    expect(await service.standingFor("u_grace", page)).toMatchObject({ rating: 1_400 });
    expect(await service.standingFor("u_linus", page)).toMatchObject({ rating: 1_300 });
    expect(service.stats().outsideRanks).toBe(2);

    // Third lookup evicts the oldest cached rank, keeping memory bounded.
    expect(await service.standingFor("u_alan", page)).toMatchObject({ rating: 1_200 });
    expect(service.stats().outsideRanks).toBe(2);

    // Grace was evicted, so a new lookup sees the updated database value even
    // while the page itself is still inside its refresh window.
    await seedRatings(memory, [{ userId: "u_grace", rating: 1_950, win: true }]);
    expect(await service.standingFor("u_grace", page)).toMatchObject({ rating: 1_950 });
    expect(service.stats().outsideRanks).toBe(2);
  });
});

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

async function connectAccount(url: string, name: string, email: string): Promise<GuestClient> {
  const client = track(await TestClient.connect(url));
  client.send({
    v: PROTOCOL_VERSION,
    type: "auth",
    name,
    email,
    password: "leaderboard-pass",
  });
  const session = await client.next("session");
  return { client, session, userId: session.user.id };
}

describe("leaderboard over WebSocket", () => {
  it("serves the cached top page and the caller's rank", async () => {
    const memory = new MemoryPersistence();
    const testServer = await setup({ persistence: memory, leaderboardRefreshMs: 60_000 });
    const ada = await connectAccount(testServer.url, "Ada", "ada@example.com");
    const grace = await connectAccount(testServer.url, "Grace", "grace@example.com");
    await seedRatings(memory, [
      { userId: ada.userId, rating: 1_400, win: true },
      { userId: grace.userId, rating: 1_500, win: true },
    ]);

    ada.client.send({ v: PROTOCOL_VERSION, type: "leaderboard", requestId: "lb-1" });
    const board = await ada.client.next("leaderboard");
    expect(board.entries.map((entry) => [entry.name, entry.rank, entry.rating])).toEqual([
      ["Grace", 1, 1_500],
      ["Ada", 2, 1_400],
    ]);
    expect(board.you).toMatchObject({
      playerId: ada.userId,
      name: "Ada",
      rank: 2,
      rating: 1_400,
    });
    expect(board.refreshedAt).toBeGreaterThan(0);
    expect(board.nextRefreshAt).toBe(board.refreshedAt + 60_000);

    await seedRatings(memory, [{ userId: ada.userId, rating: 1_600, win: true }]);
    ada.client.send({ v: PROTOCOL_VERSION, type: "leaderboard" });
    const cached = await ada.client.next("leaderboard");
    expect(cached.refreshedAt).toBe(board.refreshedAt);
    expect(cached.entries[1]).toMatchObject({ playerId: ada.userId, rating: 1_400 });
    expect(cached.you).toMatchObject({ rank: 2, rating: 1_400 });
  });

  it("returns a null standing for guests while still serving the top page", async () => {
    const memory = new MemoryPersistence();
    const testServer = await setup({ persistence: memory });
    const account = await connectAccount(testServer.url, "Ada", "ada@example.com");
    await seedRatings(memory, [{ userId: account.userId, rating: 1_500, win: true }]);

    const guest = await connectGuest(testServer.url, "Guest");
    track(guest.client);
    guest.client.send({ v: PROTOCOL_VERSION, type: "leaderboard" });
    const board = await guest.client.next("leaderboard");

    expect(board.entries).toHaveLength(1);
    expect(board.entries[0]).toMatchObject({ name: "Ada", rank: 1, rating: 1_500 });
    expect(board.you).toBeNull();
  });

  it("requires authentication", async () => {
    const { url } = await setup();
    const client = track(await TestClient.connect(url));

    client.send({ v: PROTOCOL_VERSION, type: "leaderboard", requestId: "lb-anon" });
    const error = await client.next("error");
    expect(error.code).toBe("not_authenticated");
    expect(error.requestId).toBe("lb-anon");
  });
});
