import { describe, expect, it } from "vitest";

import type { SortAlgorithm, SortProfile, SortPuzzle } from "@algo-arena/shared";

import {
  generateSortPuzzleWithProfile,
  sortEngine,
  sortTrace,
  validateSortMove,
} from "../../src/rounds/sort.js";
import type { SortSolution } from "../../src/rounds/sort.js";

const PROFILES: SortProfile[] = ["nearly_sorted", "reversed", "random", "many_duplicates"];

const BEST: Record<SortProfile, SortAlgorithm> = {
  nearly_sorted: "insertion",
  reversed: "merge",
  random: "quick",
  many_duplicates: "merge",
};

function replay(puzzle: SortPuzzle, solution: SortSolution): void {
  let progress = sortEngine.createProgress(puzzle, solution);
  const choose = validateSortMove(puzzle, solution, progress, {
    action: "choose",
    algorithm: solution.best,
  });
  expect(choose.ok, choose.explanation).toBe(true);
  if (!choose.ok || !choose.nextProgress) return;
  progress = choose.nextProgress;

  const expected = solution.trace[puzzle.steps];
  expect(expected).toBeDefined();
  const predict = validateSortMove(puzzle, solution, progress, {
    action: "predict",
    array: expected,
  });
  expect(predict.ok, predict.explanation).toBe(true);
  if (!predict.nextProgress) return;
  expect(sortEngine.isComplete(puzzle, solution, predict.nextProgress)).toBe(true);
}

describe("sort generation", () => {
  it("is deterministic per profile", () => {
    for (const profile of PROFILES) {
      const first = generateSortPuzzleWithProfile("sort-seed", 3, profile);
      const second = generateSortPuzzleWithProfile("sort-seed", 3, profile);
      expect(first).toEqual(second);
    }
  });

  it("picks the documented best algorithm for each profile", () => {
    for (const profile of PROFILES) {
      const { solution } = generateSortPuzzleWithProfile("best", 3, profile);
      expect(solution.best).toBe(BEST[profile]);
    }
  });

  it("replays choose+predict for every profile and difficulty", () => {
    for (const profile of PROFILES) {
      for (let level = 1; level <= 5; level += 1) {
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const { puzzle, solution } = generateSortPuzzleWithProfile(
            `sort-${profile}-${level}-${attempt}`,
            level,
            profile,
          );
          expect(puzzle.array).toHaveLength(6 + level * 2);
          expect(puzzle.options).toHaveLength(3);
          expect(puzzle.steps).toBeGreaterThanOrEqual(1);
          expect(puzzle.steps).toBeLessThanOrEqual(solution.trace.length - 1);
          replay(puzzle, solution);
        }
      }
    }
  });

  it("produces a trace that starts at the input and ends sorted", () => {
    for (const profile of PROFILES) {
      const { puzzle, solution } = generateSortPuzzleWithProfile("trace", 4, profile);
      const trace = sortTrace(solution);
      expect(trace[0]).toEqual(puzzle.array);
      const final = trace[trace.length - 1];
      expect(final).toEqual([...puzzle.array].sort((a, b) => a - b));
    }
  });

  it("grows the array with difficulty", () => {
    const easy = generateSortPuzzleWithProfile("growth", 1, "random").puzzle;
    const hard = generateSortPuzzleWithProfile("growth", 5, "random").puzzle;
    expect(hard.array.length).toBeGreaterThan(easy.array.length);
  });
});

describe("sort validation", () => {
  it("rejects a suboptimal algorithm", () => {
    const { puzzle, solution } = generateSortPuzzleWithProfile("suboptimal", 2, "reversed");
    const progress = sortEngine.createProgress(puzzle, solution);
    const result = validateSortMove(puzzle, solution, progress, {
      action: "choose",
      algorithm: "insertion",
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/suboptimal/i);
    expect(result.explanation?.length ?? 0).toBeGreaterThan(20);
  });

  it("requires choosing before predicting", () => {
    const { puzzle, solution } = generateSortPuzzleWithProfile("order", 2, "random");
    const progress = sortEngine.createProgress(puzzle, solution);
    const result = validateSortMove(puzzle, solution, progress, {
      action: "predict",
      array: puzzle.array,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/choose/i);
  });

  it("rejects a wrong prediction after a correct choice", () => {
    const { puzzle, solution } = generateSortPuzzleWithProfile("wrong", 2, "nearly_sorted");
    const chosen = validateSortMove(puzzle, solution, sortEngine.createProgress(puzzle, solution), {
      action: "choose",
      algorithm: solution.best,
    });
    if (!chosen.nextProgress) throw new Error("choice rejected");

    const expected = [...(solution.trace[puzzle.steps] ?? [])];
    if (expected.length > 0) expected[0] = (expected[0] ?? 0) + 1;
    const result = validateSortMove(puzzle, solution, chosen.nextProgress, {
      action: "predict",
      array: expected,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/prediction/i);

    const short = validateSortMove(puzzle, solution, chosen.nextProgress, {
      action: "predict",
      array: expected.slice(0, Math.max(0, expected.length - 1)),
    });
    expect(short.ok).toBe(false);
  });

  it("does not allow changing the algorithm twice", () => {
    const { puzzle, solution } = generateSortPuzzleWithProfile("twice", 2, "random");
    const first = validateSortMove(puzzle, solution, sortEngine.createProgress(puzzle, solution), {
      action: "choose",
      algorithm: solution.best,
    });
    if (!first.nextProgress) throw new Error("choice rejected");
    const second = validateSortMove(puzzle, solution, first.nextProgress, {
      action: "choose",
      algorithm: "merge",
    });
    expect(second.ok).toBe(false);
    expect(second.reason).toMatch(/already/i);
  });

  it("rejects malformed choose and predict moves", () => {
    const { puzzle, solution } = generateSortPuzzleWithProfile("malformed", 2, "random");
    const progress = sortEngine.createProgress(puzzle, solution);
    expect(validateSortMove(puzzle, solution, progress, null).ok).toBe(false);
    expect(validateSortMove(puzzle, solution, progress, { action: "choose" }).ok).toBe(false);
    expect(
      validateSortMove(puzzle, solution, progress, {
        action: "choose",
        algorithm: "bubble",
      }).ok,
    ).toBe(false);
    expect(
      validateSortMove(puzzle, solution, progress, {
        action: "predict",
        array: [1, "two"],
      }).ok,
    ).toBe(false);
  });
});
