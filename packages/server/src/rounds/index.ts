import type { RoundKind } from "@algo-arena/shared";

import { dpEngine } from "./dp.js";
import { mazeEngine } from "./maze.js";
import { sortEngine } from "./sort.js";
import { stackEngine } from "./stack.js";
import { treeEngine } from "./tree.js";

/**
 * Registry of pure round engines. Phase 3 narrows by `kind` before calling
 * generate/validate; Phase 2 keeps them independent and fully unit-tested.
 */
export const roundEngines = {
  maze: mazeEngine,
  stack: stackEngine,
  tree: treeEngine,
  dp: dpEngine,
  sort: sortEngine,
} as const;

export type RoundEngineRegistry = typeof roundEngines;

export function getRoundEngine(kind: RoundKind): RoundEngineRegistry[RoundKind] {
  return roundEngines[kind];
}

export { mazeEngine } from "./maze.js";
export { stackEngine } from "./stack.js";
export { treeEngine } from "./tree.js";
export { dpEngine } from "./dp.js";
export { sortEngine } from "./sort.js";

export { Rng, hashString } from "./rng.js";
export { clampDifficulty, difficultyFromRating, timeLimitFor } from "./types.js";
export type { Difficulty, Generated, RoundEngine, ValidationResult } from "./types.js";
