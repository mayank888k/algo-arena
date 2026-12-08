import { describe, expect, it } from "vitest";

import type { TreePuzzle, TreeVariant } from "@algo-arena/shared";

import {
  generateTreePuzzleWithVariant,
  treeComplete,
  treeEngine,
  validateTreeMove,
} from "../../src/rounds/tree.js";
import type { TreeProgress, TreeSolution } from "../../src/rounds/tree.js";
import { inOrder, isBalanced, isMinHeap } from "../../src/rounds/treeUtils.js";

function replay(puzzle: TreePuzzle, solution: TreeSolution): TreeProgress {
  let progress = treeEngine.createProgress(puzzle, solution);
  for (const move of solution.steps) {
    const result = validateTreeMove(puzzle, solution, progress, move);
    expect(
      result.ok,
      `${JSON.stringify(move)}: ${result.reason ?? ""} ${result.explanation ?? ""}`,
    ).toBe(true);
    if (!result.ok || !result.nextProgress) return progress;
    progress = result.nextProgress;
  }
  return progress;
}

function manual(
  variant: TreeVariant,
  values: number[],
): {
  puzzle: TreePuzzle;
  solution: TreeSolution;
} {
  return {
    puzzle: { variant, values, initialTree: null, instruction: "" },
    solution: { steps: [] },
  };
}

describe("tree generation", () => {
  it("is deterministic per variant", () => {
    for (const variant of ["bst", "avl", "heap"] as const) {
      const first = generateTreePuzzleWithVariant("tree-seed", 3, variant);
      const second = generateTreePuzzleWithVariant("tree-seed", 3, variant);
      expect(first).toEqual(second);
    }
  });

  it("replays the recorded solution for every variant and difficulty", () => {
    for (const variant of ["bst", "avl", "heap"] as const) {
      for (let level = 1; level <= 5; level += 1) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const { puzzle, solution } = generateTreePuzzleWithVariant(
            `tree-${variant}-${level}-${attempt}`,
            level,
            variant,
          );
          expect(puzzle.values.length).toBe(4 + level * 2);
          expect(new Set(puzzle.values).size).toBe(puzzle.values.length);
          const progress = replay(puzzle, solution);
          expect(treeComplete(puzzle, progress)).toBe(true);
        }
      }
    }
  });

  it("produces the invariants of each variant", () => {
    const bst = generateTreePuzzleWithVariant("invariants", 4, "bst");
    const bstProgress = replay(bst.puzzle, bst.solution);
    expect(inOrder(bstProgress.tree)).toEqual([...bst.puzzle.values].sort((a, b) => a - b));

    const avl = generateTreePuzzleWithVariant("invariants", 4, "avl");
    const avlProgress = replay(avl.puzzle, avl.solution);
    expect(isBalanced(avlProgress.tree)).toBe(true);

    const heap = generateTreePuzzleWithVariant("invariants", 4, "heap");
    const heapProgress = replay(heap.puzzle, heap.solution);
    expect(isMinHeap(heapProgress.tree)).toBe(true);
    expect(heapProgress.pendingId).toBeNull();
  });
});

describe("BST validation", () => {
  it("requires the exact parent and side", () => {
    const { puzzle, solution } = manual("bst", [50, 30]);
    let progress = treeEngine.createProgress(puzzle, solution);

    const wrongRoot = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      parentId: "t50",
      side: "left",
    });
    expect(wrongRoot.ok).toBe(false);

    const root = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      parentId: null,
      side: null,
    });
    expect(root.ok).toBe(true);
    if (!root.nextProgress) return;
    progress = root.nextProgress;

    const wrongSide = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      parentId: "t50",
      side: "right",
    });
    expect(wrongSide.ok).toBe(false);
    expect(wrongSide.reason).toMatch(/placement/i);

    const correct = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      parentId: "t50",
      side: "left",
    });
    expect(correct.ok).toBe(true);
    expect(correct.nextProgress && treeComplete(puzzle, correct.nextProgress)).toBe(true);
  });

  it("rejects out-of-order values and duplicate insertion", () => {
    const { puzzle, solution } = manual("bst", [10, 20]);
    const progress = treeEngine.createProgress(puzzle, solution);
    const wrongValue = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      value: 20,
      parentId: null,
      side: null,
    });
    expect(wrongValue.ok).toBe(false);
    expect(wrongValue.reason).toMatch(/value/i);

    const inserted = validateTreeMove(puzzle, solution, progress, {
      action: "insert",
      parentId: null,
      side: null,
    });
    if (!inserted.nextProgress) return;
    const second = validateTreeMove(puzzle, solution, inserted.nextProgress, {
      action: "insert",
      parentId: null,
      side: null,
    });
    expect(second.ok).toBe(false);
  });

  it("rejects rotate and swap actions", () => {
    const { puzzle, solution } = manual("bst", [10]);
    const progress = treeEngine.createProgress(puzzle, solution);
    expect(
      validateTreeMove(puzzle, solution, progress, {
        action: "rotate",
        pivotId: "t10",
        direction: "left",
      }).ok,
    ).toBe(false);
    expect(
      validateTreeMove(puzzle, solution, progress, {
        action: "swap",
        nodeId: "t10",
        parentId: "t0",
      }).ok,
    ).toBe(false);
  });
});

describe("AVL validation", () => {
  it("blocks inserts while unbalanced and enforces the required rotation", () => {
    const { puzzle, solution } = manual("avl", [3, 2, 1, 4]);
    let progress = treeEngine.createProgress(puzzle, solution);

    for (const value of [3, 2, 1]) {
      const result = validateTreeMove(puzzle, solution, progress, { action: "insert", value });
      expect(result.ok).toBe(true);
      if (!result.nextProgress) return;
      progress = result.nextProgress;
    }

    const blocked = validateTreeMove(puzzle, solution, progress, { action: "insert" });
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toMatch(/unbalanced/i);

    const wrongPivot = validateTreeMove(puzzle, solution, progress, {
      action: "rotate",
      pivotId: "t2",
      direction: "right",
    });
    expect(wrongPivot.ok).toBe(false);
    expect(wrongPivot.reason).toMatch(/rotation/i);

    const correct = validateTreeMove(puzzle, solution, progress, {
      action: "rotate",
      pivotId: "t3",
      direction: "right",
    });
    expect(correct.ok).toBe(true);
    if (!correct.nextProgress) return;
    progress = correct.nextProgress;

    const balancedRotation = validateTreeMove(puzzle, solution, progress, {
      action: "rotate",
      pivotId: "t2",
      direction: "left",
    });
    expect(balancedRotation.ok).toBe(false);
    expect(balancedRotation.reason).toMatch(/balanced/i);

    const finalInsert = validateTreeMove(puzzle, solution, progress, { action: "insert" });
    expect(finalInsert.ok).toBe(true);
    expect(finalInsert.nextProgress && treeComplete(puzzle, finalInsert.nextProgress)).toBe(true);
  });
});

describe("min-heap validation", () => {
  it("bubbles the pending node up and requires resolution before another insert", () => {
    const { puzzle, solution } = manual("heap", [10, 5]);
    let progress = treeEngine.createProgress(puzzle, solution);

    const root = validateTreeMove(puzzle, solution, progress, { action: "insert" });
    expect(root.ok).toBe(true);
    if (!root.nextProgress) return;
    progress = root.nextProgress;

    const child = validateTreeMove(puzzle, solution, progress, { action: "insert" });
    expect(child.ok).toBe(true);
    if (!child.nextProgress) return;
    progress = child.nextProgress;
    expect(progress.pendingId).not.toBeNull();

    const premature = validateTreeMove(puzzle, solution, progress, { action: "insert" });
    expect(premature.ok).toBe(false);
    expect(premature.reason).toMatch(/bubble|violation/i);

    const wrongNode = validateTreeMove(puzzle, solution, progress, {
      action: "swap",
      nodeId: "h0",
      parentId: "h1",
    });
    expect(wrongNode.ok).toBe(false);

    const swap = validateTreeMove(puzzle, solution, progress, {
      action: "swap",
      nodeId: progress.pendingId,
      parentId: "h0",
    });
    expect(swap.ok).toBe(true);
    if (!swap.nextProgress) return;
    expect(swap.nextProgress.pendingId).toBeNull();
    expect(treeComplete(puzzle, swap.nextProgress)).toBe(true);
    expect(isMinHeap(swap.nextProgress.tree)).toBe(true);
  });

  it("rejects swaps when the heap property already holds", () => {
    const { puzzle, solution } = manual("heap", [10, 20]);
    let progress = treeEngine.createProgress(puzzle, solution);
    for (let insertion = 0; insertion < 2; insertion += 1) {
      const result = validateTreeMove(puzzle, solution, progress, { action: "insert" });
      expect(result.ok).toBe(true);
      if (result.nextProgress) progress = result.nextProgress;
    }
    const swap = validateTreeMove(puzzle, solution, progress, {
      action: "swap",
      nodeId: "h1",
      parentId: "h0",
    });
    expect(swap.ok).toBe(false);
    expect(swap.reason).toMatch(/nothing|already/i);
  });
});

describe("tree move parsing", () => {
  it("rejects malformed moves", () => {
    const { puzzle, solution } = manual("bst", [10]);
    const progress = treeEngine.createProgress(puzzle, solution);
    expect(validateTreeMove(puzzle, solution, progress, null).ok).toBe(false);
    expect(validateTreeMove(puzzle, solution, progress, {}).ok).toBe(false);
    expect(validateTreeMove(puzzle, solution, progress, { action: "insert", parentId: 5 }).ok).toBe(
      false,
    );
  });
});
