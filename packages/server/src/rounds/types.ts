import type { RoundKind } from "@algo-arena/shared";

/** 1 = easiest, 5 = hardest. Derived from overall rating. */
export type Difficulty = 1 | 2 | 3 | 4 | 5;

export function difficultyFromRating(rating: number): Difficulty {
  if (!Number.isFinite(rating)) return 2;
  if (rating < 1_100) return 1;
  if (rating < 1_300) return 2;
  if (rating < 1_500) return 3;
  if (rating < 1_700) return 4;
  return 5;
}

export function clampDifficulty(value: number): Difficulty {
  if (!Number.isFinite(value)) return 2;
  return Math.min(5, Math.max(1, Math.round(value))) as Difficulty;
}

export interface ValidationResult<Progress> {
  ok: boolean;
  reason?: string;
  explanation?: string;
  /** Present only when ok: the next immutable progress snapshot. */
  nextProgress?: Progress;
}

export function okResult<Progress>(
  nextProgress: Progress,
  explanation?: string,
): ValidationResult<Progress> {
  return explanation ? { ok: true, nextProgress, explanation } : { ok: true, nextProgress };
}

export function failResult<Progress>(
  reason: string,
  explanation: string,
): ValidationResult<Progress> {
  return { ok: false, reason, explanation };
}

export interface Generated<Puzzle, Solution> {
  puzzle: Puzzle;
  solution: Solution;
}

export interface RoundEngine<Puzzle, Solution, Progress> {
  kind: RoundKind;
  generate(seed: string, difficulty: number): Generated<Puzzle, Solution>;
  createProgress(puzzle: Puzzle, solution: Solution): Progress;
  validate(
    puzzle: Puzzle,
    solution: Solution,
    progress: Progress,
    move: unknown,
  ): ValidationResult<Progress>;
  isComplete(puzzle: Puzzle, solution: Solution, progress: Progress): boolean;
}

/** Time limits shrink as difficulty rises (Phase 3 uses this). */
const TIME_LIMITS_MS: Record<RoundKind, readonly [number, number, number, number, number]> = {
  maze: [90_000, 80_000, 70_000, 60_000, 50_000],
  stack: [80_000, 72_000, 65_000, 58_000, 50_000],
  tree: [90_000, 80_000, 70_000, 60_000, 50_000],
  dp: [90_000, 80_000, 70_000, 60_000, 50_000],
  sort: [75_000, 68_000, 60_000, 52_000, 45_000],
};

export function timeLimitFor(kind: RoundKind, difficulty: number): number {
  const limits = TIME_LIMITS_MS[kind];
  return limits[clampDifficulty(difficulty) - 1] ?? limits[limits.length - 1] ?? 60_000;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isStructure(value: unknown): value is "stack" | "queue" | "deque" {
  return value === "stack" || value === "queue" || value === "deque";
}

export function isSide(value: unknown): value is "front" | "back" {
  return value === "front" || value === "back";
}

export function invalidMove<Progress>(detail: string): ValidationResult<Progress> {
  return failResult("Invalid move", `That move is not valid here: ${detail}.`);
}
