import type { StackItem, StackMove, StackPuzzle, StackStructure } from "@algo-arena/shared";

import { Rng } from "./rng.js";
import {
  clampDifficulty,
  failResult,
  invalidMove,
  isInteger,
  isRecord,
  isSide,
  isStructure,
  okResult,
} from "./types.js";
import type { Generated, RoundEngine, ValidationResult } from "./types.js";

export interface StackSolution {
  targetOutput: number[];
  steps: StackMove[];
}

export interface StackProgress {
  nextArrival: number;
  stack: number[];
  queue: number[];
  deque: number[];
  output: number[];
}

interface Structures {
  stack: number[];
  queue: number[];
  deque: number[];
}

const STRUCTURES: readonly StackStructure[] = ["stack", "queue", "deque"];

function cloneProgress(progress: StackProgress): StackProgress {
  return {
    nextArrival: progress.nextArrival,
    stack: [...progress.stack],
    queue: [...progress.queue],
    deque: [...progress.deque],
    output: [...progress.output],
  };
}

function structureOf(progress: StackProgress, structure: StackStructure): number[] {
  return progress[structure];
}

function topOf(
  state: Structures,
  structure: StackStructure,
  side?: "front" | "back",
): number | null {
  const items = state[structure];
  if (items.length === 0) return null;
  if (structure === "stack") return items[items.length - 1] ?? null;
  if (structure === "queue") return items[0] ?? null;
  if (side === "front") return items[0] ?? null;
  if (side === "back") return items[items.length - 1] ?? null;
  return null;
}

function removeFrom(
  state: Structures,
  structure: StackStructure,
  side?: "front" | "back",
): number | null {
  const items = state[structure];
  if (items.length === 0) return null;
  if (structure === "stack") return items.pop() ?? null;
  if (structure === "queue") return items.shift() ?? null;
  if (side === "front") return items.shift() ?? null;
  if (side === "back") return items.pop() ?? null;
  return null;
}

function makePopMove(rng: Rng, structure: StackStructure, state: Structures): StackMove | null {
  if (state[structure].length === 0) return null;
  if (structure === "deque") {
    return { action: "pop", structure, side: rng.bool() ? "front" : "back" };
  }
  return { action: "pop", structure };
}

function buildCandidate(
  seed: string,
  level: number,
): { puzzle: StackPuzzle; solution: StackSolution } {
  const rng = new Rng(`${seed}:stack:${level}`);
  const itemCount = 7 + level;
  const values = rng.shuffle(Array.from({ length: itemCount }, (_, index) => index + 1));
  const capacities = {
    stack: Math.max(3, Math.ceil(itemCount / 2)),
    queue: Math.max(3, Math.ceil(itemCount / 2)),
    deque: Math.max(3, Math.ceil(itemCount / 2)),
  };
  const arrivals: StackItem[] = values.map((value, index) => ({ id: index + 1, value }));
  const state: Structures = { stack: [], queue: [], deque: [] };
  const steps: StackMove[] = [];
  const output: number[] = [];
  const used = new Set<StackStructure>();

  for (const item of arrivals) {
    const available = STRUCTURES.filter(
      (structure) => state[structure].length < capacities[structure],
    );
    if (available.length === 0) break;
    const structure = rng.pick(available);
    state[structure].push(item.value);
    used.add(structure);
    steps.push({ action: "route", itemId: item.id, structure });

    const popAttempts = rng.int(0, 2);
    for (let attempt = 0; attempt < popAttempts; attempt += 1) {
      const nonEmpty = STRUCTURES.filter((candidate) => state[candidate].length > 0);
      if (nonEmpty.length === 0) break;
      const chosen = rng.pick(nonEmpty);
      const move = makePopMove(rng, chosen, state);
      if (!move) continue;
      const side = move.action === "pop" ? move.side : undefined;
      const value = removeFrom(state, chosen, side);
      if (value === null) continue;
      steps.push(move);
      output.push(value);
    }
  }

  while (STRUCTURES.some((structure) => state[structure].length > 0)) {
    const nonEmpty = STRUCTURES.filter((candidate) => state[candidate].length > 0);
    if (nonEmpty.length === 0) break;
    const chosen = rng.pick(nonEmpty);
    const move = makePopMove(rng, chosen, state);
    if (!move) continue;
    const side = move.action === "pop" ? move.side : undefined;
    const value = removeFrom(state, chosen, side);
    if (value === null) continue;
    steps.push(move);
    output.push(value);
  }

  const puzzle: StackPuzzle = {
    arrivals,
    targetOutput: output,
    capacities,
  };
  return { puzzle, solution: { targetOutput: output, steps } };
}

export function generateStackPuzzle(
  seed: string,
  difficulty: number,
): Generated<StackPuzzle, StackSolution> {
  const level = clampDifficulty(difficulty);
  let fallback: { puzzle: StackPuzzle; solution: StackSolution } | null = null;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = buildCandidate(`${seed}:${attempt}`, level);
    if (!fallback) fallback = candidate;
    const usedStructures = new Set(
      candidate.puzzle.arrivals.map(
        (_, index) =>
          candidate.solution.steps.find(
            (step) => step.action === "route" && step.itemId === index + 1,
          )?.structure,
      ),
    );
    if (
      usedStructures.size >= 2 &&
      candidate.solution.targetOutput.length === candidate.puzzle.arrivals.length
    ) {
      return candidate;
    }
  }

  if (!fallback) throw new Error("Unable to generate a stack puzzle");
  return fallback;
}

export function validateStackMove(
  puzzle: StackPuzzle,
  solution: StackSolution,
  progress: StackProgress,
  move: unknown,
): ValidationResult<StackProgress> {
  if (!isRecord(move) || typeof move.action !== "string") {
    return invalidMove("expected a route or pop action");
  }

  if (move.action === "route") {
    if (!isInteger(move.itemId) || !isStructure(move.structure)) {
      return invalidMove("route needs { itemId: integer, structure: stack|queue|deque }");
    }
    const item = puzzle.arrivals[progress.nextArrival];
    if (!item) {
      return failResult(
        "Conveyor empty",
        "Every item has already been routed; now pop from the structures to match the target output.",
      );
    }
    if (move.itemId !== item.id) {
      return failResult(
        "Wrong item",
        `The conveyor only delivers one item at a time. Route item ${item.value} next, not item ${move.itemId}.`,
      );
    }
    if (structureOf(progress, move.structure).length >= puzzle.capacities[move.structure]) {
      return failResult(
        "Structure full",
        `The ${move.structure} already holds ${puzzle.capacities[move.structure]} items. Route this item somewhere with free capacity.`,
      );
    }

    const next = cloneProgress(progress);
    next[move.structure].push(item.value);
    next.nextArrival += 1;
    return okResult(next, `Routed ${item.value} into the ${move.structure}.`);
  }

  if (move.action === "pop") {
    if (!isStructure(move.structure)) {
      return invalidMove("pop needs { structure: stack|queue|deque }");
    }
    if (move.side !== undefined && !isSide(move.side)) {
      return invalidMove("deque side must be front or back");
    }
    if (structureOf(progress, move.structure).length === 0) {
      return failResult(
        "Structure empty",
        `The ${move.structure} is empty, so it cannot release an item.`,
      );
    }
    if (move.structure === "deque" && move.side === undefined) {
      return failResult(
        "Choose an end",
        "A deque can release from either end. Choose front or back.",
      );
    }

    const expected = solution.targetOutput[progress.output.length];
    if (expected === undefined) {
      return failResult("Output complete", "Every required output has already been produced.");
    }

    const candidateState: Structures = {
      stack: progress.stack,
      queue: progress.queue,
      deque: progress.deque,
    };
    const candidate = topOf(candidateState, move.structure, move.side);
    if (candidate === null) {
      return failResult(
        "Structure empty",
        `The ${move.structure} is empty, so it cannot release an item.`,
      );
    }

    if (candidate !== expected) {
      if (move.structure === "stack") {
        return failResult(
          "LIFO mismatch",
          `A stack releases the most recently pushed item. ${candidate} is on top, but the required output is ${expected}.`,
        );
      }
      if (move.structure === "queue") {
        return failResult(
          "FIFO mismatch",
          `A queue releases the item that arrived first. ${candidate} is at the front, but the required output is ${expected}.`,
        );
      }
      return failResult(
        "Wrong deque end",
        `Removing from the ${move.side ?? "unknown"} gives ${candidate}, but the required output is ${expected}. A deque can use either end — try the other one.`,
      );
    }

    const next = cloneProgress(progress);
    const removed = removeFrom(
      { stack: next.stack, queue: next.queue, deque: next.deque },
      move.structure,
      move.side,
    );
    if (removed === null) {
      return failResult("Structure empty", "That structure has no item to release.");
    }
    next.output.push(removed);
    return okResult(next, `Released ${removed} — matching the target.`);
  }

  return invalidMove("unknown action");
}

export const stackEngine: RoundEngine<StackPuzzle, StackSolution, StackProgress> = {
  kind: "stack",
  generate: generateStackPuzzle,
  createProgress: () => ({
    nextArrival: 0,
    stack: [],
    queue: [],
    deque: [],
    output: [],
  }),
  validate: validateStackMove,
  isComplete: (puzzle, solution, progress) => {
    return (
      progress.nextArrival === puzzle.arrivals.length &&
      progress.output.length === solution.targetOutput.length &&
      progress.stack.length === 0 &&
      progress.queue.length === 0 &&
      progress.deque.length === 0
    );
  },
};
