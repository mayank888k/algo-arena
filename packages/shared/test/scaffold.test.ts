import { describe, expect, it } from "vitest";

import {
  DEFAULT_MATCH_DIFFICULTY,
  GAME_NAME,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PROTOCOL_VERSION,
  QUESTION_COUNT,
  QUESTION_REVEAL_MS,
  QUESTION_TIME_LIMITS_MS,
  QUIZ_DIFFICULTIES,
  QUIZ_TOPICS,
  RECONNECT_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from "../src/index";

describe("shared constants", () => {
  it("exposes a versioned protocol", () => {
    expect(PROTOCOL_VERSION).toBe(2);
    expect(GAME_NAME).toBe("Algo Arena");
  });

  it("encodes the quiz match shape", () => {
    expect(MIN_PLAYERS).toBe(2);
    expect(MAX_PLAYERS).toBe(8);
    expect(QUESTION_COUNT).toBe(20);
    expect(RECONNECT_GRACE_MS).toBe(30_000);
    expect(QUIZ_TOPICS).toHaveLength(6);
    expect(QUIZ_DIFFICULTIES).toEqual(["easy", "medium", "hard"]);
    expect(DEFAULT_MATCH_DIFFICULTY).toBe("mixed");
  });

  it("gives every difficulty a server-authoritative answer window", () => {
    expect(QUESTION_TIME_LIMITS_MS.easy).toBeLessThan(QUESTION_TIME_LIMITS_MS.medium);
    expect(QUESTION_TIME_LIMITS_MS.medium).toBeLessThan(QUESTION_TIME_LIMITS_MS.hard);
    expect(QUESTION_REVEAL_MS).toBe(5_000);
  });

  it("generates unambiguous 6-character room codes", () => {
    expect(ROOM_CODE_LENGTH).toBe(6);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
  });
});
