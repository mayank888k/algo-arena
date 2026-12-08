import type { DpBaseCell, DpMove, DpPuzzle, DpVariant } from "@algo-arena/shared";

import { Rng } from "./rng.js";
import {
  clampDifficulty,
  failResult,
  invalidMove,
  isInteger,
  isRecord,
  okResult,
} from "./types.js";
import type { Generated, RoundEngine, ValidationResult } from "./types.js";

export interface DpSolution {
  /** Fully computed table, indexed [row][col]. */
  grid: number[][];
  /** For every non-base cell, the cells that must be filled first. */
  deps: Map<string, string[]>;
  base: Set<string>;
  rows: number;
  cols: number;
}

export interface DpProgress {
  filled: Set<string>;
}

function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

function parseKey(key: string): { row: number; col: number } {
  const [row, col] = key.split(":").map(Number);
  return { row: row ?? 0, col: col ?? 0 };
}

function describeCell(puzzle: DpPuzzle, key: string): string {
  const { row, col } = parseKey(key);
  const rowLabel = puzzle.rowLabels[row] ?? String(row);
  const colLabel = puzzle.colLabels[col] ?? String(col);
  return `(${rowLabel}, ${colLabel})`;
}

function buildKnapsack(seed: string, level: number): { puzzle: DpPuzzle; solution: DpSolution } {
  const rng = new Rng(`${seed}:dp:knapsack:${level}`);
  const itemCount = 3 + level;
  const capacity = 6 + level * 2;
  const weights = Array.from({ length: itemCount }, () => rng.int(1, capacity));
  const values = Array.from({ length: itemCount }, () => rng.int(2, 20));
  const rows = itemCount + 1;
  const cols = capacity + 1;

  const grid: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  const deps = new Map<string, string[]>();

  for (let i = 1; i < rows; i += 1) {
    const weight = weights[i - 1] ?? 0;
    const value = values[i - 1] ?? 0;
    for (let w = 1; w < cols; w += 1) {
      const skip = grid[i - 1]?.[w] ?? 0;
      if (weight <= w) {
        const take = (grid[i - 1]?.[w - weight] ?? 0) + value;
        grid[i]![w] = Math.max(skip, take);
        deps.set(cellKey(i, w), [cellKey(i - 1, w), cellKey(i - 1, w - weight)]);
      } else {
        grid[i]![w] = skip;
        deps.set(cellKey(i, w), [cellKey(i - 1, w)]);
      }
    }
  }

  const rowLabels = ["∅", ...weights.map((_, index) => `Item ${index + 1}`)];
  const colLabels = Array.from({ length: cols }, (_, w) => String(w));
  const baseCells: DpBaseCell[] = [];
  for (let w = 0; w < cols; w += 1) baseCells.push({ row: 0, col: w, value: 0 });
  for (let i = 1; i < rows; i += 1) baseCells.push({ row: i, col: 0, value: 0 });

  const puzzle: DpPuzzle = {
    variant: "knapsack",
    rows,
    cols,
    rowLabels,
    colLabels,
    baseCells,
    recurrence:
      "dp[i][w] = max(dp[i-1][w], dp[i-1][w-weightᵢ] + valueᵢ) when weightᵢ ≤ w; otherwise dp[i-1][w]",
    meta: { weights, values },
  };

  const base = new Set(baseCells.map((cell) => cellKey(cell.row, cell.col)));
  return { puzzle, solution: { grid, deps, base, rows, cols } };
}

function buildLcs(seed: string, level: number): { puzzle: DpPuzzle; solution: DpSolution } {
  const rng = new Rng(`${seed}:dp:lcs:${level}`);
  const alphabet = "ABCD".slice(0, Math.min(4, 2 + Math.floor(level / 2)));
  const lengthA = 3 + level;
  const lengthB = 3 + level;
  const pick = () => alphabet.charAt(rng.int(0, alphabet.length - 1));
  const a = Array.from({ length: lengthA }, pick).join("");
  const b = Array.from({ length: lengthB }, pick).join("");
  const rows = lengthA + 1;
  const cols = lengthB + 1;

  const grid: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  const deps = new Map<string, string[]>();

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const left = a.charAt(i - 1);
      const right = b.charAt(j - 1);
      if (left === right) {
        grid[i]![j] = (grid[i - 1]?.[j - 1] ?? 0) + 1;
        deps.set(cellKey(i, j), [cellKey(i - 1, j - 1)]);
      } else {
        const up = grid[i - 1]?.[j] ?? 0;
        const across = grid[i]?.[j - 1] ?? 0;
        grid[i]![j] = Math.max(up, across);
        deps.set(cellKey(i, j), [cellKey(i - 1, j), cellKey(i, j - 1)]);
      }
    }
  }

  const rowLabels = ["ε", ...a.split("")];
  const colLabels = ["ε", ...b.split("")];
  const baseCells: DpBaseCell[] = [];
  for (let j = 0; j < cols; j += 1) baseCells.push({ row: 0, col: j, value: 0 });
  for (let i = 1; i < rows; i += 1) baseCells.push({ row: i, col: 0, value: 0 });

  const puzzle: DpPuzzle = {
    variant: "lcs",
    rows,
    cols,
    rowLabels,
    colLabels,
    baseCells,
    recurrence: "dp[i][j] = dp[i-1][j-1] + 1 when aᵢ = bⱼ; otherwise max(dp[i-1][j], dp[i][j-1])",
    meta: { a, b },
  };

  const base = new Set(baseCells.map((cell) => cellKey(cell.row, cell.col)));
  return { puzzle, solution: { grid, deps, base, rows, cols } };
}

export function generateDpPuzzleWithVariant(
  seed: string,
  difficulty: number,
  variant: DpVariant,
): Generated<DpPuzzle, DpSolution> {
  const level = clampDifficulty(difficulty);
  return variant === "knapsack" ? buildKnapsack(seed, level) : buildLcs(seed, level);
}

export function generateDpPuzzle(
  seed: string,
  difficulty: number,
): Generated<DpPuzzle, DpSolution> {
  const level = clampDifficulty(difficulty);
  const rng = new Rng(`${seed}:dp:${level}`);
  const variant: DpVariant = rng.bool() ? "knapsack" : "lcs";
  return generateDpPuzzleWithVariant(seed, difficulty, variant);
}

export function validateDpMove(
  puzzle: DpPuzzle,
  solution: DpSolution,
  progress: DpProgress,
  move: unknown,
): ValidationResult<DpProgress> {
  if (!isRecord(move) || !isInteger(move.row) || !isInteger(move.col)) {
    return invalidMove("expected { row: <integer>, col: <integer> }");
  }
  const row = move.row;
  const col = move.col;
  if (row < 0 || row >= puzzle.rows || col < 0 || col >= puzzle.cols) {
    return failResult(
      "Outside the table",
      `Cell (${row}, ${col}) is outside the ${puzzle.rows}×${puzzle.cols} table.`,
    );
  }

  const key = cellKey(row, col);
  if (solution.base.has(key)) {
    return failResult(
      "Base cell",
      `${describeCell(puzzle, key)} is a given base case and is already filled.`,
    );
  }
  if (progress.filled.has(key)) {
    return failResult(
      "Already filled",
      `${describeCell(puzzle, key)} is already filled. Each cell is computed once.`,
    );
  }

  const deps = solution.deps.get(key) ?? [];
  const missing = deps.filter((dependency) => !progress.filled.has(dependency));
  if (missing.length > 0) {
    const missingText = missing.map((dependency) => describeCell(puzzle, dependency)).join(" and ");
    return failResult(
      "Dependencies not ready",
      `${describeCell(puzzle, key)} depends on ${missingText}. Fill those cells first — dynamic programming builds answers from smaller subproblems.`,
    );
  }

  const next = new Set(progress.filled);
  next.add(key);
  const value = solution.grid[row]?.[col] ?? 0;
  return okResult({ filled: next }, `Filled ${describeCell(puzzle, key)} = ${value}.`);
}

export const dpEngine: RoundEngine<DpPuzzle, DpSolution, DpProgress> = {
  kind: "dp",
  generate: generateDpPuzzle,
  createProgress: (_puzzle, solution) => ({ filled: new Set(solution.base) }),
  validate: validateDpMove,
  isComplete: (puzzle, solution, progress) =>
    progress.filled.size === puzzle.rows * puzzle.cols && solution.rows === puzzle.rows,
};

/** Convenience for hints and tests: the value that belongs in a cell. */
export function expectedDpValue(solution: DpSolution, row: number, col: number): number {
  return solution.grid[row]?.[col] ?? 0;
}

/** A valid topological order of non-base cells (used by tests and hints). */
export function canonicalDpOrder(solution: DpSolution): DpMove[] {
  const order: DpMove[] = [];
  for (let row = 0; row < solution.rows; row += 1) {
    for (let col = 0; col < solution.cols; col += 1) {
      if (!solution.base.has(cellKey(row, col))) order.push({ row, col });
    }
  }
  return order;
}
