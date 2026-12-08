import { describe, expect, it } from "vitest";

import type { StackPuzzle } from "@algo-arena/shared";

import { generateStackPuzzle, stackEngine, validateStackMove } from "../../src/rounds/stack.js";
import type { StackSolution } from "../../src/rounds/stack.js";

function replay(puzzle: StackPuzzle, solution: StackSolution): void {
  let progress = stackEngine.createProgress(puzzle, solution);
  for (const move of solution.steps) {
    const result = validateStackMove(puzzle, solution, progress, move);
    expect(
      result.ok,
      `${JSON.stringify(move)}: ${result.reason ?? ""} ${result.explanation ?? ""}`,
    ).toBe(true);
    if (!result.ok || !result.nextProgress) return;
    progress = result.nextProgress;
  }
  expect(stackEngine.isComplete(puzzle, solution, progress)).toBe(true);
}

function manualPuzzle(
  arrivals: Array<{ id: number; value: number }>,
  targetOutput: number[],
  capacity = 5,
): { puzzle: StackPuzzle; solution: StackSolution } {
  return {
    puzzle: {
      arrivals,
      targetOutput,
      capacities: { stack: capacity, queue: capacity, deque: capacity },
    },
    solution: { targetOutput, steps: [] },
  };
}

describe("stack generation", () => {
  it("is deterministic", () => {
    const first = generateStackPuzzle("stack-seed", 3);
    const second = generateStackPuzzle("stack-seed", 3);
    expect(first).toEqual(second);
  });

  it("routes every item and drains every structure when replayed", () => {
    for (let level = 1; level <= 5; level += 1) {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const { puzzle, solution } = generateStackPuzzle(`stack-${level}-${attempt}`, level);
        expect(solution.targetOutput).toHaveLength(puzzle.arrivals.length);
        expect([...solution.targetOutput].sort((a, b) => a - b)).toEqual(
          puzzle.arrivals.map((item) => item.value).sort((a, b) => a - b),
        );
        replay(puzzle, solution);
      }
    }
  });

  it("uses more than one structure in generated puzzles", () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const { solution } = generateStackPuzzle(`mix-${attempt}`, 3);
      const structures = new Set(
        solution.steps
          .filter((step) => step.action === "route")
          .map((step) => (step.action === "route" ? step.structure : "")),
      );
      expect(structures.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("grows the conveyor with difficulty", () => {
    expect(generateStackPuzzle("size", 5).puzzle.arrivals.length).toBeGreaterThan(
      generateStackPuzzle("size", 1).puzzle.arrivals.length,
    );
  });
});

describe("stack validation", () => {
  it("only delivers the next item", () => {
    const { puzzle, solution } = manualPuzzle(
      [
        { id: 1, value: 5 },
        { id: 2, value: 6 },
      ],
      [],
    );
    const progress = stackEngine.createProgress(puzzle, solution);
    const result = validateStackMove(puzzle, solution, progress, {
      action: "route",
      itemId: 2,
      structure: "queue",
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/Wrong item/i);
  });

  it("rejects routing into a full structure", () => {
    const { puzzle, solution } = manualPuzzle(
      [
        { id: 1, value: 5 },
        { id: 2, value: 6 },
      ],
      [],
      1,
    );
    let progress = stackEngine.createProgress(puzzle, solution);
    const first = validateStackMove(puzzle, solution, progress, {
      action: "route",
      itemId: 1,
      structure: "stack",
    });
    expect(first.ok).toBe(true);
    if (!first.nextProgress) return;
    progress = first.nextProgress;

    const second = validateStackMove(puzzle, solution, progress, {
      action: "route",
      itemId: 2,
      structure: "stack",
    });
    expect(second.ok).toBe(false);
    expect(second.reason).toMatch(/full/i);
  });

  it("explains a LIFO mismatch on a stack", () => {
    const { puzzle, solution } = manualPuzzle(
      [
        { id: 1, value: 5 },
        { id: 2, value: 6 },
      ],
      [5],
    );
    let progress = stackEngine.createProgress(puzzle, solution);
    for (const itemId of [1, 2]) {
      const routed = validateStackMove(puzzle, solution, progress, {
        action: "route",
        itemId,
        structure: "stack",
      });
      expect(routed.ok).toBe(true);
      if (routed.nextProgress) progress = routed.nextProgress;
    }
    const pop = validateStackMove(puzzle, solution, progress, {
      action: "pop",
      structure: "stack",
    });
    expect(pop.ok).toBe(false);
    expect(pop.reason).toMatch(/LIFO/i);
  });

  it("explains a FIFO mismatch on a queue", () => {
    const { puzzle, solution } = manualPuzzle(
      [
        { id: 1, value: 5 },
        { id: 2, value: 6 },
      ],
      [6],
    );
    let progress = stackEngine.createProgress(puzzle, solution);
    for (const itemId of [1, 2]) {
      const routed = validateStackMove(puzzle, solution, progress, {
        action: "route",
        itemId,
        structure: "queue",
      });
      if (routed.nextProgress) progress = routed.nextProgress;
    }
    const pop = validateStackMove(puzzle, solution, progress, {
      action: "pop",
      structure: "queue",
    });
    expect(pop.ok).toBe(false);
    expect(pop.reason).toMatch(/FIFO/i);
  });

  it("requires a deque end and validates which end releases the target", () => {
    const { puzzle, solution } = manualPuzzle(
      [
        { id: 1, value: 5 },
        { id: 2, value: 6 },
      ],
      [5],
    );
    let progress = stackEngine.createProgress(puzzle, solution);
    for (const itemId of [1, 2]) {
      const routed = validateStackMove(puzzle, solution, progress, {
        action: "route",
        itemId,
        structure: "deque",
      });
      if (routed.nextProgress) progress = routed.nextProgress;
    }

    const noSide = validateStackMove(puzzle, solution, progress, {
      action: "pop",
      structure: "deque",
    });
    expect(noSide.ok).toBe(false);
    expect(noSide.reason).toMatch(/end/i);

    const wrongEnd = validateStackMove(puzzle, solution, progress, {
      action: "pop",
      structure: "deque",
      side: "back",
    });
    expect(wrongEnd.ok).toBe(false);
    expect(wrongEnd.reason).toMatch(/deque/i);

    const correct = validateStackMove(puzzle, solution, progress, {
      action: "pop",
      structure: "deque",
      side: "front",
    });
    expect(correct.ok).toBe(true);
  });

  it("rejects empty structures and malformed moves", () => {
    const { puzzle, solution } = manualPuzzle([{ id: 1, value: 1 }], [1]);
    const progress = stackEngine.createProgress(puzzle, solution);
    expect(
      validateStackMove(puzzle, solution, progress, { action: "pop", structure: "stack" }).ok,
    ).toBe(false);
    expect(validateStackMove(puzzle, solution, progress, null).ok).toBe(false);
    expect(validateStackMove(puzzle, solution, progress, { action: "fly" }).ok).toBe(false);
    expect(
      validateStackMove(puzzle, solution, progress, {
        action: "route",
        itemId: 1,
        structure: "bag",
      }).ok,
    ).toBe(false);
  });
});
