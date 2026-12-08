import { describe, expect, it } from "vitest";

import { Rng, hashString } from "../../src/rounds/rng.js";

describe("Rng", () => {
  it("is deterministic for the same seed and differs across seeds", () => {
    const first = new Rng("seed-a");
    const second = new Rng("seed-a");
    const other = new Rng("seed-b");

    const a = Array.from({ length: 12 }, () => first.next());
    const b = Array.from({ length: 12 }, () => second.next());
    const c = Array.from({ length: 12 }, () => other.next());

    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("returns values in [0, 1)", () => {
    const rng = new Rng(42);
    for (let index = 0; index < 1_000; index += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("int is inclusive on both ends and rejects inverted ranges", () => {
    const rng = new Rng("ints");
    const seen = new Set<number>();
    for (let index = 0; index < 2_000; index += 1) {
      const value = rng.int(3, 7);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(7);
      seen.add(value);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7]);
    expect(() => rng.int(5, 4)).toThrow();
  });

  it("shuffle keeps every element exactly once", () => {
    const rng = new Rng("shuffle");
    const input = Array.from({ length: 40 }, (_, index) => index);
    const shuffled = rng.shuffle([...input]);
    expect(shuffled).toHaveLength(input.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(input);
  });

  it("sample returns the requested number of distinct elements", () => {
    const rng = new Rng("sample");
    const pool = Array.from({ length: 20 }, (_, index) => index);
    const sample = rng.sample(pool, 8);
    expect(sample).toHaveLength(8);
    expect(new Set(sample).size).toBe(8);
    expect(rng.sample(pool, 100)).toHaveLength(20);
  });

  it("pick rejects an empty array", () => {
    const rng = new Rng("pick");
    expect(() => rng.pick([])).toThrow();
  });
});

describe("hashString", () => {
  it("is stable and unsigned", () => {
    expect(hashString("algo-arena")).toBe(hashString("algo-arena"));
    expect(hashString("algo-arena")).not.toBe(hashString("Algo-Arena"));
    expect(hashString("")).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(hashString("x"))).toBe(true);
  });
});
