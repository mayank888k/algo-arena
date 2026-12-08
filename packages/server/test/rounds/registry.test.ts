import { describe, expect, it } from "vitest";

import { ROUND_KINDS } from "@algo-arena/shared";

import { getRoundEngine, roundEngines } from "../../src/rounds/index.js";

describe("round engine registry", () => {
  it("registers exactly the five round kinds", () => {
    expect(Object.keys(roundEngines).sort()).toEqual([...ROUND_KINDS].sort());
    for (const kind of ROUND_KINDS) {
      expect(getRoundEngine(kind).kind).toBe(kind);
    }
  });

  it("generates deterministic output through the registry", () => {
    for (const kind of ROUND_KINDS) {
      const engine = getRoundEngine(kind);
      const first = engine.generate("registry-seed", 3);
      const second = engine.generate("registry-seed", 3);
      expect(first).toEqual(second);
    }
  });
});
