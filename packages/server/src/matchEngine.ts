import type {
  DpPuzzle,
  MazePuzzle,
  RoundKind,
  SortPuzzle,
  StackPuzzle,
  TreePuzzle,
} from "@algo-arena/shared";

import { dpEngine } from "./rounds/dp.js";
import type { DpProgress, DpSolution } from "./rounds/dp.js";
import { mazeEngine } from "./rounds/maze.js";
import type { MazeSolution } from "./rounds/maze.js";
import { sortEngine } from "./rounds/sort.js";
import type { SortSolution } from "./rounds/sort.js";
import { stackEngine } from "./rounds/stack.js";
import type { StackSolution } from "./rounds/stack.js";
import { treeEngine } from "./rounds/tree.js";
import type { TreeSolution } from "./rounds/tree.js";
import type { Difficulty, ValidationResult } from "./rounds/types.js";

/**
 * One server-side round instance. `puzzle` and `solution` are generated once and
 * shared by every player; each player owns an independent `progress` snapshot.
 *
 * Nothing in this module is ever serialized wholesale: `publicPuzzle` is the only
 * export the transport uses, and it never includes the solution or the seed.
 */
export interface RoundRuntime {
  id: string;
  index: number;
  kind: RoundKind;
  difficulty: Difficulty;
  puzzle: unknown;
  solution: unknown;
  startsAt: number;
  endsAt: number;
  timeLimitMs: number;
}

export interface CreateRoundParams {
  id: string;
  index: number;
  kind: RoundKind;
  seed: string;
  difficulty: Difficulty;
  startsAt: number;
  timeLimitMs: number;
}

/** Deterministic default seed. Room codes are random, so seeds vary per match. */
export function defaultMatchSeed(roomCode: string, roundIndex: number, kind: RoundKind): string {
  return `${roomCode}:${roundIndex}:${kind}`;
}

export function createRoundRuntime(params: CreateRoundParams): RoundRuntime {
  const { id, index, kind, seed, difficulty, startsAt, timeLimitMs } = params;
  const common = {
    id,
    index,
    kind,
    difficulty,
    startsAt,
    endsAt: startsAt + timeLimitMs,
    timeLimitMs,
  };

  switch (kind) {
    case "maze": {
      const { puzzle, solution } = mazeEngine.generate(seed, difficulty);
      return { ...common, puzzle, solution };
    }
    case "stack": {
      const { puzzle, solution } = stackEngine.generate(seed, difficulty);
      return { ...common, puzzle, solution };
    }
    case "tree": {
      const { puzzle, solution } = treeEngine.generate(seed, difficulty);
      return { ...common, puzzle, solution };
    }
    case "dp": {
      const { puzzle, solution } = dpEngine.generate(seed, difficulty);
      return { ...common, puzzle, solution };
    }
    case "sort": {
      const { puzzle, solution } = sortEngine.generate(seed, difficulty);
      return { ...common, puzzle, solution };
    }
    default: {
      const exhaustive: never = kind;
      throw new Error(`Unhandled round kind: ${String(exhaustive)}`);
    }
  }
}

export function publicPuzzle(runtime: RoundRuntime): Record<string, unknown> {
  return runtime.puzzle as Record<string, unknown>;
}

/** Fresh, per-player progress for the shared puzzle. */
export function createInitialProgress(runtime: RoundRuntime): unknown {
  switch (runtime.kind) {
    case "maze":
      return mazeEngine.createProgress(
        runtime.puzzle as MazePuzzle,
        runtime.solution as MazeSolution,
      );
    case "stack":
      return stackEngine.createProgress(
        runtime.puzzle as StackPuzzle,
        runtime.solution as StackSolution,
      );
    case "tree":
      return treeEngine.createProgress(
        runtime.puzzle as TreePuzzle,
        runtime.solution as TreeSolution,
      );
    case "dp":
      return dpEngine.createProgress(runtime.puzzle as DpPuzzle, runtime.solution as DpSolution);
    case "sort":
      return sortEngine.createProgress(
        runtime.puzzle as SortPuzzle,
        runtime.solution as SortSolution,
      );
    default: {
      const exhaustive: never = runtime.kind;
      throw new Error(`Unhandled round kind: ${String(exhaustive)}`);
    }
  }
}

export function validateRoundMove(
  runtime: RoundRuntime,
  progress: unknown,
  move: unknown,
): ValidationResult<unknown> {
  switch (runtime.kind) {
    case "maze":
      return mazeEngine.validate(
        runtime.puzzle as MazePuzzle,
        runtime.solution as MazeSolution,
        progress as ReturnType<typeof mazeEngine.createProgress>,
        move,
      );
    case "stack":
      return stackEngine.validate(
        runtime.puzzle as StackPuzzle,
        runtime.solution as StackSolution,
        progress as ReturnType<typeof stackEngine.createProgress>,
        move,
      );
    case "tree":
      return treeEngine.validate(
        runtime.puzzle as TreePuzzle,
        runtime.solution as TreeSolution,
        progress as ReturnType<typeof treeEngine.createProgress>,
        move,
      );
    case "dp":
      return dpEngine.validate(
        runtime.puzzle as DpPuzzle,
        runtime.solution as DpSolution,
        progress as DpProgress,
        move,
      );
    case "sort":
      return sortEngine.validate(
        runtime.puzzle as SortPuzzle,
        runtime.solution as SortSolution,
        progress as ReturnType<typeof sortEngine.createProgress>,
        move,
      );
    default: {
      const exhaustive: never = runtime.kind;
      throw new Error(`Unhandled round kind: ${String(exhaustive)}`);
    }
  }
}

export function isRoundComplete(runtime: RoundRuntime, progress: unknown): boolean {
  switch (runtime.kind) {
    case "maze":
      return mazeEngine.isComplete(
        runtime.puzzle as MazePuzzle,
        runtime.solution as MazeSolution,
        progress as ReturnType<typeof mazeEngine.createProgress>,
      );
    case "stack":
      return stackEngine.isComplete(
        runtime.puzzle as StackPuzzle,
        runtime.solution as StackSolution,
        progress as ReturnType<typeof stackEngine.createProgress>,
      );
    case "tree":
      return treeEngine.isComplete(
        runtime.puzzle as TreePuzzle,
        runtime.solution as TreeSolution,
        progress as ReturnType<typeof treeEngine.createProgress>,
      );
    case "dp":
      return dpEngine.isComplete(
        runtime.puzzle as DpPuzzle,
        runtime.solution as DpSolution,
        progress as DpProgress,
      );
    case "sort":
      return sortEngine.isComplete(
        runtime.puzzle as SortPuzzle,
        runtime.solution as SortSolution,
        progress as ReturnType<typeof sortEngine.createProgress>,
      );
    default: {
      const exhaustive: never = runtime.kind;
      throw new Error(`Unhandled round kind: ${String(exhaustive)}`);
    }
  }
}
