import { describe, expect, it } from "vitest";

import { MIN_RATING, applyEloDelta, computeEloDeltas } from "../src/elo.js";

function deltasAsArray(entries: Parameters<typeof computeEloDeltas>[0]): number[] {
  const deltas = computeEloDeltas(entries);
  return entries.map((entry) => deltas.get(entry.userId) ?? 0);
}

describe("Elo", () => {
  it("awards equal-rating four-player placements 16/5/-5/-16 and stays zero-sum", () => {
    const deltas = deltasAsArray([
      { userId: "a", rating: 1_200, placement: 1 },
      { userId: "b", rating: 1_200, placement: 2 },
      { userId: "c", rating: 1_200, placement: 3 },
      { userId: "d", rating: 1_200, placement: 4 },
    ]);

    expect(deltas).toEqual([16, 5, -5, -16]);
    expect(deltas.reduce((sum, delta) => sum + delta, 0)).toBe(0);
  });

  it("rewards an upset more than a favourite's expected win", () => {
    const favouriteWins = deltasAsArray([
      { userId: "favourite", rating: 1_500, placement: 1 },
      { userId: "underdog", rating: 1_100, placement: 2 },
    ]);
    const upset = deltasAsArray([
      { userId: "underdog", rating: 1_100, placement: 1 },
      { userId: "favourite", rating: 1_500, placement: 2 },
    ]);

    expect(favouriteWins[0]).toBeGreaterThan(0);
    expect(favouriteWins[0]).toBeLessThan(upset[0] ?? 0);
    expect(upset.reduce((sum, delta) => sum + delta, 0)).toBe(0);
  });

  it("treats equal placements as draws", () => {
    expect(
      deltasAsArray([
        { userId: "a", rating: 1_200, placement: 1 },
        { userId: "b", rating: 1_200, placement: 1 },
      ]),
    ).toEqual([0, 0]);

    expect(computeEloDeltas([{ userId: "solo", rating: 1_200, placement: 1 }]).get("solo")).toBe(0);
  });

  it("never drops a rating below the floor", () => {
    expect(applyEloDelta(1_200, -50)).toBe(1_150);
    expect(applyEloDelta(105, -20)).toBe(MIN_RATING);
    expect(applyEloDelta(MIN_RATING, 0)).toBe(MIN_RATING);
  });
});
