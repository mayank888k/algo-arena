import { describe, expect, it } from "vitest";

import {
  MAX_NAME_LENGTH,
  PROTOCOL_VERSION,
  parseClientMessage,
  parseJsonMessage,
  parseServerMessage,
  readEnvelopeVersion,
  readRequestId,
} from "../src/index";

describe("protocol v1 — client messages", () => {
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
    const result = parseClientMessage({ v: 1, type: "joinRoom", code: "ab2c3d" });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "joinRoom") return;
    expect(result.data.code).toBe("AB2C3D");
  });

  it("rejects malformed room codes", () => {
    expect(parseClientMessage({ v: 1, type: "joinRoom", code: "ABC" }).ok).toBe(false);
    expect(parseClientMessage({ v: 1, type: "joinRoom", code: "ABC!@#" }).ok).toBe(false);
  });

  it("accepts arbitrary round move payloads for per-engine validation", () => {
    const result = parseClientMessage({
      v: 1,
      type: "submitMove",
      roundId: "r_1",
      move: { node: 7, path: [1, 2, 7] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "submitMove") return;
    expect(result.data.move).toEqual({ node: 7, path: [1, 2, 7] });
  });

  it("rejects unknown sabotage types and oversized names", () => {
    expect(
      parseClientMessage({
        v: 1,
        type: "useSabotage",
        sabotageType: "rm-rf",
        targetId: "u_1",
      }).ok,
    ).toBe(false);
    expect(
      parseClientMessage({
        v: 1,
        type: "auth",
        name: "x".repeat(MAX_NAME_LENGTH + 1),
      }).ok,
    ).toBe(false);
  });

  it("parses a leaderboard request", () => {
    const result = parseClientMessage({ v: 1, type: "leaderboard", requestId: "lb-1" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ type: "leaderboard", requestId: "lb-1" });
  });

  it("rejects unknown keys instead of silently accepting them", () => {
    expect(parseClientMessage({ v: 1, type: "createRoom", admin: true }).ok).toBe(false);
  });

  it("rejects the wrong protocol version", () => {
    expect(parseClientMessage({ v: 2, type: "createRoom" }).ok).toBe(false);
  });

  it("returns issue paths, not raw values, on failure", () => {
    const result = parseClientMessage({ v: 1, type: "ready", ready: "yes" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.details.join(" ")).toContain("ready");
  });
});

describe("protocol v1 — server messages", () => {
  const player = {
    id: "u_1",
    name: "Ada",
    isGuest: true,
    ready: false,
    connected: true,
    isHost: true,
    score: 0,
    streak: 0,
    lives: 3,
    placement: null,
  };

  it("round-trips a roomState snapshot", () => {
    const message = {
      v: PROTOCOL_VERSION,
      type: "roomState",
      room: {
        code: "ABC234",
        phase: "lobby",
        revision: 1,
        maxPlayers: 4,
        players: [player],
        allReady: false,
        round: null,
        createdAt: 1_700_000_000_000,
      },
      serverTime: 1_700_000_000_100,
    };
    const result = parseServerMessage(message);
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.type !== "roomState") return;
    expect(result.data.room?.players[0]?.name).toBe("Ada");
  });

  it("allows an empty room state after leaving", () => {
    expect(parseServerMessage({ v: 1, type: "roomState", room: null, serverTime: 1 }).ok).toBe(
      true,
    );
  });

  it("parses error messages with correlation details", () => {
    const result = parseServerMessage({
      v: 1,
      type: "error",
      code: "rate_limited",
      message: "Slow down",
      requestId: "req-9",
      details: ["ready: expected boolean"],
      serverVersion: 1,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects an invalid error code", () => {
    expect(parseServerMessage({ v: 1, type: "error", code: "wat", message: "nope" }).ok).toBe(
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
      v: 1,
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
        v: 1,
        type: "leaderboard",
        entries: [],
        you: null,
        refreshedAt: 0,
        nextRefreshAt: 1,
      }).ok,
    ).toBe(true);

    expect(
      parseServerMessage({
        v: 1,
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
    expect(readEnvelopeVersion({ v: 1, type: "auth" })).toBe(1);
    expect(readEnvelopeVersion({ v: "1" })).toBeNull();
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
