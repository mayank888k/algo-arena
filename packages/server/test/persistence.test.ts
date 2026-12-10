import { describe, expect, it } from "vitest";

import { DuplicateEmailError, MemoryPersistence, createPersistence } from "../src/persistence.js";
import type { MatchRecord } from "../src/persistence.js";

function sampleMatch(overrides: Partial<MatchRecord> = {}): MatchRecord {
  return {
    matchId: "ABCDEF-1000-1",
    roomCode: "ABCDEF",
    startedAt: 1_000,
    endedAt: 9_000,
    questions: [
      {
        index: 0,
        questionId: "dsa-easy-001",
        topic: "dsa",
        difficulty: "easy",
        startsAt: 1_000,
        endsAt: 13_000,
      },
      {
        index: 1,
        questionId: "sql-medium-004",
        topic: "sql",
        difficulty: "medium",
        startsAt: 13_000,
        endsAt: 28_000,
      },
    ],
    players: [
      {
        userId: "u_ada",
        name: "Ada",
        isGuest: false,
        score: 400,
        correctCount: 3,
        placement: 1,
        ratingBefore: 1_200,
        ratingAfter: 1_216,
        delta: 16,
      },
      {
        userId: "u_grace",
        name: "Grace",
        isGuest: false,
        score: 200,
        correctCount: 1,
        placement: 2,
        ratingBefore: 1_200,
        ratingAfter: 1_205,
        delta: 5,
      },
    ],
    ...overrides,
  };
}

describe("MemoryPersistence", () => {
  it("normalizes emails, detects duplicates, and finds users by id", async () => {
    const memory = new MemoryPersistence();
    const user = await memory.createUser({
      userId: "u_ada",
      email: "  Ada@Example.COM ",
      name: "Ada",
      passwordHash: "hash",
      rating: 1_200,
    });

    expect(user.email).toBe("ada@example.com");
    expect(await memory.findUserByEmail("ADA@example.com")).toBe(user);
    expect(await memory.findUserById("u_ada")).toBe(user);
    expect(await memory.findUserById("u_missing")).toBeNull();

    await expect(
      memory.createUser({
        userId: "u_other",
        email: "ada@example.com",
        name: "Other",
        passwordHash: "hash",
        rating: 1_200,
      }),
    ).rejects.toBeInstanceOf(DuplicateEmailError);
  });

  it("records one match and applies rating updates to registered users", async () => {
    const memory = new MemoryPersistence();
    await memory.createUser({
      userId: "u_ada",
      email: "ada@example.com",
      name: "Ada",
      passwordHash: "hash",
      rating: 1_200,
    });
    await memory.createUser({
      userId: "u_grace",
      email: "grace@example.com",
      name: "Grace",
      passwordHash: "hash",
      rating: 1_200,
    });

    const match = sampleMatch();
    await memory.recordMatch(match, [
      { userId: "u_ada", rating: 1_216, win: true, updatedAt: 9_000 },
      { userId: "u_grace", rating: 1_205, win: false, updatedAt: 9_000 },
    ]);

    expect(memory.getMatches()).toEqual([match]);
    expect(await memory.findUserById("u_ada")).toMatchObject({
      rating: 1_216,
      gamesPlayed: 1,
      wins: 1,
      updatedAt: 9_000,
    });
    expect(await memory.findUserById("u_grace")).toMatchObject({
      rating: 1_205,
      gamesPlayed: 1,
      wins: 0,
    });
    expect((await memory.getTopUsers(10)).map((user) => user.userId)).toEqual(["u_ada", "u_grace"]);
    expect(await memory.getUserStanding("u_ada")).toMatchObject({
      rank: 1,
      user: { userId: "u_ada", rating: 1_216 },
    });
    expect(await memory.getUserStanding("u_grace")).toMatchObject({ rank: 2 });
    expect(await memory.getUserStanding("u_missing")).toBeNull();
  });

  it("selects the Mongo driver only when a URI is configured", async () => {
    expect(createPersistence({ mongodbUri: "  ", mongodbDbName: "algo_arena" }).driver).toBe(
      "memory",
    );

    const mongo = createPersistence({
      mongodbUri: "mongodb://127.0.0.1:27017",
      mongodbDbName: "algo_arena",
    });
    expect(mongo.driver).toBe("mongo");
    await mongo.close();
  });
});
