import { describe, expect, it } from "vitest";

import type { DpPuzzle, DpVariant } from "@algo-arena/shared";

import {
  canonicalDpOrder,
  dpEngine,
  expectedDpValue,
  generateDpPuzzleWithVariant,
  validateDpMove,
} from "../../src/rounds/dp.js";
import type { DpSolution } from "../../src/rounds/dp.js";

function keyOf(row: number, col: number): string {
  return `${row}:${col}`;
}

function replay(puzzle: DpPuzzle, solution: DpSolution): void {
  let progress = dpEngine.createProgress(puzzle, solution);
  for (const move of canonicalDpOrder(solution)) {
    const result = validateDpMove(puzzle, solution, progress, move);
    expect(
      result.ok,
      `(${move.row}, ${move.col}): ${result.reason ?? ""} ${result.explanation ?? ""}`,
    ).toBe(true);
    if (!result.ok || !result.nextProgress) return;
    progress = result.nextProgress;
  }
  expect(dpEngine.isComplete(puzzle, solution, progress)).toBe(true);
  expect(progress.filled.size).toBe(puzzle.rows * puzzle.cols);
}

describe("DP generation", () => {
  it("is deterministic per variant", () => {
    for (const variant of ["knapsack", "lcs"] as const) {
      const first = generateDpPuzzleWithVariant("dp-seed", 3, variant);
      const second = generateDpPuzzleWithVariant("dp-seed", 3, variant);
      expect(first).toEqual(second);
    }
  });

  it("replays a valid fill order for every variant and difficulty", () => {
    for (const variant of ["knapsack", "lcs"] as const) {
      for (let level = 1; level <= 5; level += 1) {
        const { puzzle, solution } = generateDpPuzzleWithVariant(
          `dp-${variant}-${level}`,
          level,
          variant,
        );
        expect(puzzle.variant).toBe(variant);
        expect(solution.base.size).toBe(puzzle.rows + puzzle.cols - 1);
        expect(solution.deps.size).toBe(puzzle.rows * puzzle.cols - solution.base.size);
        replay(puzzle, solution);
      }
    }
  });

  it("computes the documented recurrence", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("dp-check", 2, "knapsack");
    const items = puzzle.meta.weights ?? [];
    const values = puzzle.meta.values ?? [];
    for (let row = 1; row < puzzle.rows; row += 1) {
      const weight = items[row - 1] ?? 0;
      const value = values[row - 1] ?? 0;
      for (let col = 0; col < puzzle.cols; col += 1) {
        const skip = expectedDpValue(solution, row - 1, col);
        const take =
          weight <= col ? expectedDpValue(solution, row - 1, col - weight) + value : -Infinity;
        expect(expectedDpValue(solution, row, col)).toBe(Math.max(skip, take));
      }
    }
  });

  it("grows the table with difficulty", () => {
    const easy = generateDpPuzzleWithVariant("growth", 1, "lcs").puzzle;
    const hard = generateDpPuzzleWithVariant("growth", 5, "lcs").puzzle;
    expect(hard.rows).toBeGreaterThan(easy.rows);
    expect(hard.cols).toBeGreaterThan(easy.cols);
  });

  it("exposes a well-formed public puzzle", () => {
    for (const variant of ["knapsack", "lcs"] as const) {
      const { puzzle } = generateDpPuzzleWithVariant("public", 3, variant as DpVariant);
      expect(puzzle.rowLabels).toHaveLength(puzzle.rows);
      expect(puzzle.colLabels).toHaveLength(puzzle.cols);
      expect(puzzle.recurrence.length).toBeGreaterThan(0);
      for (const cell of puzzle.baseCells) {
        expect(cell.row).toBeGreaterThanOrEqual(0);
        expect(cell.row).toBeLessThan(puzzle.rows);
        expect(cell.col).toBeGreaterThanOrEqual(0);
        expect(cell.col).toBeLessThan(puzzle.cols);
      }
    }
  });
});

describe("DP validation", () => {
  it("rejects base cells", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("base", 2, "knapsack");
    const base = puzzle.baseCells[0];
    if (!base) throw new Error("no base cell");
    const progress = dpEngine.createProgress(puzzle, solution);
    const result = validateDpMove(puzzle, solution, progress, { row: base.row, col: base.col });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/base/i);
  });

  it("requires dependencies to be filled first", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("deps", 2, "knapsack");
    const entry = [...solution.deps.entries()].find(([, dependencies]) =>
      dependencies.some((dependency) => !solution.base.has(dependency)),
    );
    expect(entry).toBeDefined();
    if (!entry) return;
    const [key] = entry;
    const [row, col] = key.split(":").map(Number);
    const progress = dpEngine.createProgress(puzzle, solution);
    const result = validateDpMove(puzzle, solution, progress, { row, col });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/depend/i);
  });

  it("rejects filling the same cell twice", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("twice", 2, "lcs");
    const order = canonicalDpOrder(solution);
    const first = order[0];
    if (!first) throw new Error("empty table");
    let progress = dpEngine.createProgress(puzzle, solution);
    const ok = validateDpMove(puzzle, solution, progress, first);
    expect(ok.ok).toBe(true);
    if (!ok.nextProgress) return;
    progress = ok.nextProgress;
    const again = validateDpMove(puzzle, solution, progress, first);
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/already/i);
  });

  it("rejects out-of-range and malformed moves", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("bounds", 1, "lcs");
    const progress = dpEngine.createProgress(puzzle, solution);
    expect(validateDpMove(puzzle, solution, progress, { row: -1, col: 0 }).ok).toBe(false);
    expect(validateDpMove(puzzle, solution, progress, { row: 0, col: puzzle.cols }).ok).toBe(false);
    expect(validateDpMove(puzzle, solution, progress, { row: 0.5, col: 1 }).ok).toBe(false);
    expect(validateDpMove(puzzle, solution, progress, null).ok).toBe(false);
    expect(validateDpMove(puzzle, solution, progress, { row: 1 }).ok).toBe(false);
  });

  it("accepts a different valid topological order", () => {
    const { puzzle, solution } = generateDpPuzzleWithVariant("order", 2, "knapsack");
    let progress = dpEngine.createProgress(puzzle, solution);
    // Row 1 depends only on the base row, so any column order is valid.
    for (let col = puzzle.cols - 1; col >= 1; col -= 1) {
      const result = validateDpMove(puzzle, solution, progress, { row: 1, col });
      expect(result.ok, `row 1, col ${col}: ${result.reason ?? ""}`).toBe(true);
      if (result.nextProgress) progress = result.nextProgress;
    }
    expect(keyOf(1, 1)).toBe("1:1");
  });
});
