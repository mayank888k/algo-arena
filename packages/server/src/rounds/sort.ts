import type { SortAlgorithm, SortOption, SortProfile, SortPuzzle } from "@algo-arena/shared";

import { Rng } from "./rng.js";
import { clampDifficulty, failResult, invalidMove, isInteger, okResult } from "./types.js";
import type { Generated, RoundEngine, ValidationResult } from "./types.js";

export interface SortSolution {
  best: SortAlgorithm;
  /** trace[k] is the array after k steps; trace[0] is the input. */
  trace: number[][];
}

export interface SortProgress {
  chosen: SortAlgorithm | null;
  predicted: boolean;
}

const PROFILE_LABELS: Record<SortProfile, string> = {
  nearly_sorted: "Nearly sorted",
  reversed: "Reverse sorted",
  random: "Random order",
  many_duplicates: "Many duplicates",
};

const BEST_ALGORITHM: Record<SortProfile, SortAlgorithm> = {
  nearly_sorted: "insertion",
  reversed: "merge",
  random: "quick",
  many_duplicates: "merge",
};

const PROFILE_ADVICE: Record<SortProfile, string> = {
  nearly_sorted:
    "A nearly sorted array is insertion sort's best case: almost every element is already close to its final place, so it runs in nearly linear time.",
  reversed:
    "Insertion sort degrades to O(n²) on a reversed array. Merge sort keeps a guaranteed O(n log n) regardless of input order.",
  random:
    "On random data, quicksort's in-place partitioning is the fastest practical choice, with O(n log n) expected time.",
  many_duplicates:
    "Many duplicate values make Lomuto partitioning degrade. Merge sort stays O(n log n) without depending on pivot luck.",
};

const OPTIONS: SortOption[] = [
  { id: "insertion", label: "Insertion sort", complexity: "O(n²)" },
  { id: "merge", label: "Merge sort", complexity: "O(n log n)" },
  { id: "quick", label: "Quicksort (Lomuto)", complexity: "O(n log n) average" },
];

const STEP_DEFINITION =
  "One step is: insertion — finishing one outer insert; merge — merging two adjacent runs; quick — finishing one Lomuto partition.";

function isAlgorithm(value: unknown): value is SortAlgorithm {
  return value === "insertion" || value === "merge" || value === "quick";
}

function insertionTrace(input: readonly number[]): number[][] {
  const a = [...input];
  const trace: number[][] = [[...a]];
  for (let i = 1; i < a.length; i += 1) {
    const key = a[i] as number;
    let j = i - 1;
    while (j >= 0 && (a[j] as number) > key) {
      a[j + 1] = a[j] as number;
      j -= 1;
    }
    a[j + 1] = key;
    trace.push([...a]);
  }
  return trace;
}

function mergeRuns(a: number[], lo: number, mid: number, hi: number): void {
  const left = a.slice(lo, mid);
  const right = a.slice(mid, hi);
  let i = 0;
  let j = 0;
  let k = lo;
  while (i < left.length && j < right.length) {
    if ((left[i] as number) <= (right[j] as number)) {
      a[k] = left[i] as number;
      i += 1;
    } else {
      a[k] = right[j] as number;
      j += 1;
    }
    k += 1;
  }
  while (i < left.length) {
    a[k] = left[i] as number;
    k += 1;
    i += 1;
  }
  while (j < right.length) {
    a[k] = right[j] as number;
    k += 1;
    j += 1;
  }
}

function mergeTrace(input: readonly number[]): number[][] {
  const a = [...input];
  const trace: number[][] = [[...a]];
  for (let width = 1; width < a.length; width *= 2) {
    for (let lo = 0; lo < a.length; lo += 2 * width) {
      const mid = Math.min(lo + width, a.length);
      const hi = Math.min(lo + 2 * width, a.length);
      if (mid >= hi) continue;
      mergeRuns(a, lo, mid, hi);
      trace.push([...a]);
    }
  }
  return trace;
}

function lomutoPartition(a: number[], lo: number, hi: number): number {
  const pivot = a[hi] as number;
  let i = lo;
  for (let j = lo; j < hi; j += 1) {
    if ((a[j] as number) < pivot) {
      const swap = a[i] as number;
      a[i] = a[j] as number;
      a[j] = swap;
      i += 1;
    }
  }
  const swap = a[i] as number;
  a[i] = a[hi] as number;
  a[hi] = swap;
  return i;
}

function quickTrace(input: readonly number[]): number[][] {
  const a = [...input];
  const trace: number[][] = [[...a]];
  const stack: Array<[number, number]> = [[0, a.length - 1]];
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [lo, hi] = range;
    if (lo >= hi) continue;
    const pivot = lomutoPartition(a, lo, hi);
    trace.push([...a]);
    // Push right first so the left partition is processed next (deterministic).
    stack.push([pivot + 1, hi]);
    stack.push([lo, pivot - 1]);
  }
  return trace;
}

function traceFor(algorithm: SortAlgorithm, array: readonly number[]): number[][] {
  if (algorithm === "insertion") return insertionTrace(array);
  if (algorithm === "merge") return mergeTrace(array);
  return quickTrace(array);
}

function buildArray(profile: SortProfile, level: number, rng: Rng): number[] {
  const size = 6 + level * 2;
  const distinct = (): number[] =>
    rng.sample(
      Array.from({ length: size * 3 }, (_, index) => index + 1),
      size,
    );

  switch (profile) {
    case "nearly_sorted": {
      const values = distinct().sort((left, right) => left - right);
      for (let swap = 0; swap < level + 1; swap += 1) {
        const index = rng.int(0, values.length - 2);
        const left = values[index] as number;
        values[index] = values[index + 1] as number;
        values[index + 1] = left;
      }
      return values;
    }
    case "reversed":
      return distinct().sort((left, right) => right - left);
    case "many_duplicates": {
      const bound = Math.max(2, Math.floor(size / 3));
      return Array.from({ length: size }, () => rng.int(1, bound));
    }
    case "random":
    default:
      return distinct();
  }
}

function buildPuzzle(
  seed: string,
  level: number,
  profile: SortProfile,
): { puzzle: SortPuzzle; solution: SortSolution } {
  const rng = new Rng(`${seed}:sort:${profile}:${level}`);
  const array = buildArray(profile, level, rng);
  const best = BEST_ALGORITHM[profile];
  const trace = traceFor(best, array);
  const maxSteps = Math.max(1, trace.length - 1);
  const steps = Math.min(1 + level, maxSteps);

  const puzzle: SortPuzzle = {
    profile,
    profileLabel: PROFILE_LABELS[profile],
    array: [...array],
    options: OPTIONS.map((option) => ({ ...option })),
    steps,
    stepDefinition: STEP_DEFINITION,
  };
  return { puzzle, solution: { best, trace } };
}

export function generateSortPuzzleWithProfile(
  seed: string,
  difficulty: number,
  profile: SortProfile,
): Generated<SortPuzzle, SortSolution> {
  const level = clampDifficulty(difficulty);
  return buildPuzzle(seed, level, profile);
}

export function generateSortPuzzle(
  seed: string,
  difficulty: number,
): Generated<SortPuzzle, SortSolution> {
  const level = clampDifficulty(difficulty);
  const rng = new Rng(`${seed}:sort:${level}`);
  const profiles: SortProfile[] = ["nearly_sorted", "reversed", "random", "many_duplicates"];
  const profile = rng.pick(profiles);
  return buildPuzzle(seed, level, profile);
}

function arraysEqual(left: readonly number[], right: readonly number[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

export function validateSortMove(
  puzzle: SortPuzzle,
  solution: SortSolution,
  progress: SortProgress,
  move: unknown,
): ValidationResult<SortProgress> {
  if (typeof move !== "object" || move === null || !("action" in move)) {
    return invalidMove("expected a choose or predict action");
  }
  const action = (move as { action: unknown }).action;

  if (action === "choose") {
    const algorithm = (move as { algorithm?: unknown }).algorithm;
    if (!isAlgorithm(algorithm)) {
      return invalidMove("choose needs { algorithm: insertion|merge|quick }");
    }
    if (progress.chosen !== null) {
      return failResult(
        "Already chosen",
        `You already chose ${progress.chosen}. Predicting the steps is the next stage.`,
      );
    }
    if (algorithm !== solution.best) {
      return failResult("Suboptimal algorithm", PROFILE_ADVICE[puzzle.profile]);
    }
    return okResult(
      { chosen: algorithm, predicted: false },
      `${OPTIONS.find((option) => option.id === algorithm)?.label ?? algorithm} is the best fit for ${puzzle.profileLabel.toLowerCase()}.`,
    );
  }

  if (action === "predict") {
    const array = (move as { array?: unknown }).array;
    if (!Array.isArray(array) || !array.every((value) => isInteger(value))) {
      return invalidMove("predict needs { array: number[] }");
    }
    if (progress.chosen === null) {
      return failResult(
        "Choose first",
        "Pick the algorithm that fits this input profile before predicting the array.",
      );
    }
    const expected = solution.trace[puzzle.steps];
    if (!expected) {
      return failResult("Prediction unavailable", "That many steps do not exist for this array.");
    }
    if (!arraysEqual(array as number[], expected)) {
      let mismatch = 0;
      while (mismatch < expected.length && array[mismatch] === expected[mismatch]) mismatch += 1;
      return failResult(
        "Wrong prediction",
        `The array differs from the expected state after ${puzzle.steps} step${
          puzzle.steps === 1 ? "" : "s"
        } at position ${mismatch + 1}. Simulate the ${solution.best} carefully — swaps and merges move several elements at once.`,
      );
    }
    return okResult({ chosen: progress.chosen, predicted: true }, "Prediction matches.");
  }

  return invalidMove("unknown action");
}

export const sortEngine: RoundEngine<SortPuzzle, SortSolution, SortProgress> = {
  kind: "sort",
  generate: generateSortPuzzle,
  createProgress: () => ({ chosen: null, predicted: false }),
  validate: validateSortMove,
  isComplete: (_puzzle, solution, progress) =>
    progress.chosen === solution.best && progress.predicted,
};

/** Exposed for tests and hints. */
export function sortTrace(solution: SortSolution): number[][] {
  return solution.trace;
}
