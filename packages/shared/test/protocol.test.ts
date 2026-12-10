import { describe, expect, it } from "vitest";

import {
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  parseClientMessage,
  parseJsonMessage,
  parseServerMessage,
  readEnvelopeVersion,
  readRequestId,
} from "../src/index";

describe("protocol v2 — client messages", () => {
  it("parses an auth message and keeps the requestId", () => {
    const result = parseClientMessage({
      v: PROTOCOL_VERSION,
      type: "auth",
      name: "Ada",
      requestId: "req-1",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ type: "auth", name: "Ada", requestId: "req-1" });
  });

  it("normalizes room codes to uppercase", () => {
    const result = parseClientMessage({ v: PROTOCOL_VERSION, type: "joinRoom", code: "ab2c3d" });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "joinRoom") return;
    expect(result.data.code).toBe("AB2C3D");
  });

  it("rejects malformed room codes", () => {
    expect(parseClientMessage({ v: 2, type: "joinRoom", code: "ABC" }).ok).toBe(false);
    expect(parseClientMessage({ v: 2, type: "joinRoom", code: "ABC!@#" }).ok).toBe(false);
  });

  it("accepts a deck difficulty on create and quick match", () => {
    const create = parseClientMessage({ v: 2, type: "createRoom", difficulty: "hard" });
    expect(create.ok).toBe(true);
    const quick = parseClientMessage({ v: 2, type: "quickMatch", difficulty: "mixed" });
    expect(quick.ok).toBe(true);
    expect(parseClientMessage({ v: 2, type: "createRoom", difficulty: "insane" }).ok).toBe(false);
  });

  it("parses host difficulty changes", () => {
    const result = parseClientMessage({ v: 2, type: "setDifficulty", difficulty: "medium" });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "setDifficulty") return;
    expect(result.data.difficulty).toBe("medium");
  });

  it("parses a host start intent", () => {
    const result = parseClientMessage({ v: 2, type: "startMatch" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.type).toBe("startMatch");
    expect(parseClientMessage({ v: 2, type: "startMatch", extra: true }).ok).toBe(false);
  });

  it("parses an answer intent and requires a valid option index", () => {
    const result = parseClientMessage({
      v: 2,
      type: "answer",
      questionId: "dsa-easy-001",
      choiceIndex: 2,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "answer") return;
    expect(result.data).toMatchObject({ questionId: "dsa-easy-001", choiceIndex: 2 });

    expect(parseClientMessage({ v: 2, type: "answer", questionId: "q", choiceIndex: 4 }).ok).toBe(
      false,
    );
    expect(parseClientMessage({ v: 2, type: "answer", questionId: "q" }).ok).toBe(false);
  });

  it("rejects unknown message types and oversized names", () => {
    expect(parseClientMessage({ v: 2, type: "submitMove", roundId: "r_1" }).ok).toBe(false);
    expect(
      parseClientMessage({
        v: 2,
        type: "auth",
        name: "x".repeat(MAX_NAME_LENGTH + 1),
      }).ok,
    ).toBe(false);
  });

  it("parses a leaderboard request", () => {
    const result = parseClientMessage({ v: 2, type: "leaderboard", requestId: "lb-1" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ type: "leaderboard", requestId: "lb-1" });
  });

  it("rejects unknown keys instead of silently accepting them", () => {
    expect(parseClientMessage({ v: 2, type: "createRoom", admin: true }).ok).toBe(false);
  });

  it("rejects the wrong protocol version", () => {
    expect(parseClientMessage({ v: 1, type: "createRoom" }).ok).toBe(false);
  });

  it("returns issue paths, not raw values, on failure", () => {
    const result = parseClientMessage({ v: 2, type: "ready", ready: "yes" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.details.join(" ")).toContain("ready");
  });
});

describe("protocol v2 — server messages", () => {
  const player = {
    id: "u_1",
    name: "Ada",
    isGuest: true,
    ready: false,
    connected: true,
    isHost: true,
    score: 0,
    streak: 0,
    correctCount: 0,
    answered: false,
    placement: null,
  };

  const room = {
    code: "ABC234",
    phase: "lobby" as const,
    revision: 1,
    maxPlayers: MAX_PLAYERS,
    players: [player],
    allReady: false,
    difficulty: "mixed" as const,
    question: null,
    questionIndex: 0,
    questionCount: 20 as const,
    createdAt: 1_700_000_000_000,
  };

  it("round-trips a roomState snapshot", () => {
    const result = parseServerMessage({
      v: PROTOCOL_VERSION,
      type: "roomState",
      room,
      serverTime: 1_700_000_000_100,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "roomState") return;
    expect(result.data.room?.players[0]?.name).toBe("Ada");
    expect(result.data.room?.difficulty).toBe("mixed");
  });

  it("allows an empty room state after leaving", () => {
    expect(parseServerMessage({ v: 2, type: "roomState", room: null, serverTime: 1 }).ok).toBe(
      true,
    );
  });

  it("round-trips a questionStart without a correct answer", () => {
    const result = parseServerMessage({
      v: 2,
      type: "questionStart",
      questionId: "q_1",
      questionIndex: 0,
      questionCount: 20,
      topic: "sql",
      difficulty: "medium",
      prompt: "Which clause filters groups?",
      options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
      startsAt: 1_000,
      endsAt: 16_000,
      timeLimitMs: 15_000,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects a questionStart that leaks the correct index", () => {
    expect(
      parseServerMessage({
        v: 2,
        type: "questionStart",
        questionId: "q_1",
        questionIndex: 0,
        questionCount: 20,
        topic: "sql",
        difficulty: "medium",
        prompt: "Which clause filters groups?",
        options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
        correctIndex: 1,
        startsAt: 1_000,
        endsAt: 16_000,
        timeLimitMs: 15_000,
      }).ok,
    ).toBe(false);
  });

  it("round-trips answerAck and questionEnd", () => {
    expect(
      parseServerMessage({
        v: 2,
        type: "answerAck",
        questionId: "q_1",
        choiceIndex: 1,
      }).ok,
    ).toBe(true);

    const end = parseServerMessage({
      v: 2,
      type: "questionEnd",
      questionId: "q_1",
      questionIndex: 0,
      questionCount: 20,
      topic: "sql",
      difficulty: "medium",
      correctIndex: 1,
      explanation: "HAVING filters after aggregation.",
      results: [
        {
          playerId: "u_1",
          choiceIndex: 1,
          correct: true,
          scoreDelta: 150,
          score: 150,
          streak: 1,
          correctCount: 1,
        },
        {
          playerId: "u_2",
          choiceIndex: null,
          correct: false,
          scoreDelta: 0,
          score: 0,
          streak: 0,
          correctCount: 0,
        },
      ],
      standings: [
        { playerId: "u_1", name: "Ada", score: 150, correctCount: 1, placement: 1 },
        { playerId: "u_2", name: "Grace", score: 0, correctCount: 0, placement: 2 },
      ],
      nextQuestionStartsAt: 21_000,
    });
    expect(end.ok).toBe(true);
  });

  it("round-trips matchEnd with rating deltas", () => {
    const result = parseServerMessage({
      v: 2,
      type: "matchEnd",
      standings: [{ playerId: "u_1", name: "Ada", score: 900, correctCount: 6, placement: 1 }],
      ratingDeltas: [{ playerId: "u_1", delta: 12 }],
    });
    expect(result.ok).toBe(true);
  });

  it("parses error messages with correlation details", () => {
    const result = parseServerMessage({
      v: 2,
      type: "error",
      code: "question_not_active",
      message: "No question is active right now.",
      requestId: "req-9",
      details: ["ready: expected boolean"],
      serverVersion: 2,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects an invalid error code", () => {
    expect(parseServerMessage({ v: 2, type: "error", code: "wat", message: "nope" }).ok).toBe(
      false,
    );
  });

  it("round-trips a leaderboard page with a nullable personal standing", () => {
    const entry = {
      playerId: "u_1",
      name: "Ada",
      rank: 1,
      rating: 1_500,
      gamesPlayed: 7,
      wins: 3,
    };
    const result = parseServerMessage({
      v: 2,
      type: "leaderboard",
      entries: [entry],
      you: entry,
      refreshedAt: 1_700_000_000_000,
      nextRefreshAt: 1_700_000_045_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "leaderboard") return;
    expect(result.data.you?.name).toBe("Ada");

    expect(
      parseServerMessage({
        v: 2,
        type: "leaderboard",
        entries: [],
        you: null,
        refreshedAt: 0,
        nextRefreshAt: 1,
      }).ok,
    ).toBe(true);

    expect(
      parseServerMessage({
        v: 2,
        type: "leaderboard",
        entries: [{ ...entry, rank: 0 }],
        you: null,
        refreshedAt: 0,
        nextRefreshAt: 1,
      }).ok,
    ).toBe(false);
  });
});

describe("protocol helpers", () => {
  it("reads envelope versions without full validation", () => {
    expect(readEnvelopeVersion({ v: 2, type: "auth" })).toBe(2);
    expect(readEnvelopeVersion({ v: "2" })).toBeNull();
    expect(readEnvelopeVersion(null)).toBeNull();
  });

  it("caps requestId extraction to safe strings", () => {
    expect(readRequestId({ requestId: "abc" })).toBe("abc");
    expect(readRequestId({ requestId: 42 })).toBeUndefined();
    expect(readRequestId({ requestId: "x".repeat(65) })).toBeUndefined();
  });

  it("parses valid JSON and rejects garbage", () => {
    expect(parseJsonMessage('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonMessage("{nope")).toEqual({ ok: false, error: "invalid_json" });
  });
});
