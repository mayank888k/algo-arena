import { describe, expect, it } from "vitest";

import {
  GAME_NAME,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  RECONNECT_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROUND_COUNT,
} from "../src/index";

describe("shared constants", () => {
  it("exposes a versioned protocol", () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(GAME_NAME).toBe("Algo Arena");
  });

  it("encodes the match shape from the product spec", () => {
    expect(MAX_PLAYERS).toBe(4);
    expect(ROUND_COUNT).toBe(5);
    expect(RECONNECT_GRACE_MS).toBe(30_000);
  });

  it("generates unambiguous 6-character room codes", () => {
    expect(ROOM_CODE_LENGTH).toBe(6);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
  });
});
