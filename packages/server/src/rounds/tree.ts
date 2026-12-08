import type { TreeMove, TreePuzzle, TreeVariant } from "@algo-arena/shared";

import { Rng } from "./rng.js";
import {
  avlPlan,
  bstPlacement,
  cloneTree,
  findNode,
  findParent,
  fromPublicTree,
  insertBstNode,
  isBalanced,
  makeNode,
  nextHeapSlot,
  rotateAt,
} from "./treeUtils.js";
import type { Rotation, TreeNode } from "./treeUtils.js";
import { clampDifficulty, failResult, invalidMove, isRecord, okResult } from "./types.js";
import type { Generated, RoundEngine, ValidationResult } from "./types.js";

export interface TreeSolution {
  steps: TreeMove[];
}

export interface TreeProgress {
  tree: TreeNode | null;
  inserted: number;
  /** Heap only: position holding the value that still needs to bubble up. */
  pendingId: string | null;
  /** AVL only: rotations still required before the next insert is legal. */
  required: Rotation[];
}

const TREE_VARIANTS: readonly TreeVariant[] = ["bst", "avl", "heap"];

const INSTRUCTIONS: Record<TreeVariant, string> = {
  bst: "Insert each value in order. Pick the parent node and side where the value belongs.",
  avl: "Insert each value in order. Rebalance with the required rotation before inserting again.",
  heap: "Insert each value in order, then bubble the new node up until it is at least as large as its parent.",
};

function cloneProgress(progress: TreeProgress): TreeProgress {
  return {
    tree: cloneTree(progress.tree),
    inserted: progress.inserted,
    pendingId: progress.pendingId,
    required: [...progress.required],
  };
}

function buildBst(values: readonly number[]): {
  tree: TreeNode | null;
  steps: TreeMove[];
} {
  let tree: TreeNode | null = null;
  const steps: TreeMove[] = [];
  for (const value of values) {
    const placement = bstPlacement(tree, value);
    steps.push({
      action: "insert",
      value,
      parentId: placement.parentId,
      side: placement.side,
    });
    tree = insertBstNode(tree, makeNode(`t${value}`, value));
  }
  return { tree, steps };
}

function buildAvl(values: readonly number[]): {
  tree: TreeNode | null;
  steps: TreeMove[];
} {
  let tree: TreeNode | null = null;
  const steps: TreeMove[] = [];
  for (const value of values) {
    steps.push({ action: "insert" });
    tree = insertBstNode(tree, makeNode(`t${value}`, value));
    for (const rotation of avlPlan(tree)) {
      const nextRoot = rotateAt(tree, rotation.pivotId, rotation.direction);
      if (!nextRoot) throw new Error("AVL generation produced an invalid rotation");
      tree = nextRoot;
      steps.push({
        action: "rotate",
        pivotId: rotation.pivotId,
        direction: rotation.direction,
      });
    }
  }
  return { tree, steps };
}

function buildHeap(values: readonly number[]): {
  tree: TreeNode | null;
  steps: TreeMove[];
} {
  let tree: TreeNode | null = null;
  const steps: TreeMove[] = [];
  let inserted = 0;

  for (const value of values) {
    const slot = nextHeapSlot(tree);
    const id = `h${inserted}`;
    steps.push({ action: "insert" });

    if (!slot.parentId) {
      tree = makeNode(id, value);
      inserted += 1;
      continue;
    }

    const parent = findNode(tree, slot.parentId);
    if (!parent) throw new Error("Heap generation lost the parent slot");
    const node = makeNode(id, value);
    if (slot.side === "left") parent.left = node;
    else parent.right = node;

    let pending = node;
    let pendingParent: TreeNode | null = parent;
    while (pendingParent && pending.value < pendingParent.value) {
      steps.push({ action: "swap", nodeId: pending.id, parentId: pendingParent.id });
      const smaller = pending.value;
      pending.value = pendingParent.value;
      pendingParent.value = smaller;
      pending = pendingParent;
      pendingParent = findParent(tree, pending.id);
    }

    inserted += 1;
  }

  return { tree, steps };
}

function buildPuzzle(seed: string, level: number, variant: TreeVariant): TreePuzzle {
  const rng = new Rng(`${seed}:tree:${variant}:${level}`);
  const count = 4 + level * 2;
  const pool = Array.from({ length: 90 }, (_, index) => index + 1);
  const values = rng.sample(pool, count);

  return {
    variant,
    values,
    initialTree: null,
    instruction: INSTRUCTIONS[variant],
  };
}

/** Direct variant selection is useful for deterministic tests and tutorials. */
export function generateTreePuzzleWithVariant(
  seed: string,
  difficulty: number,
  variant: TreeVariant,
): Generated<TreePuzzle, TreeSolution> {
  const level = clampDifficulty(difficulty);
  const draft = buildPuzzle(seed, level, variant);
  const built =
    variant === "bst"
      ? buildBst(draft.values)
      : variant === "avl"
        ? buildAvl(draft.values)
        : buildHeap(draft.values);

  const puzzle: TreePuzzle = { ...draft };
  return { puzzle, solution: { steps: built.steps } };
}

export function generateTreePuzzle(
  seed: string,
  difficulty: number,
): Generated<TreePuzzle, TreeSolution> {
  const level = clampDifficulty(difficulty);
  const rng = new Rng(`${seed}:tree:${level}`);
  const variant = rng.pick(TREE_VARIANTS);
  return generateTreePuzzleWithVariant(seed, difficulty, variant);
}

function isDirection(value: unknown): value is "left" | "right" {
  return value === "left" || value === "right";
}

function readParentId(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : undefined;
}

function validateBstInsert(
  puzzle: TreePuzzle,
  progress: TreeProgress,
  move: Record<string, unknown>,
): ValidationResult<TreeProgress> {
  if (progress.inserted >= puzzle.values.length) {
    return failResult("Tree complete", "Every value has already been inserted.");
  }
  const expectedValue = puzzle.values[progress.inserted];
  if (expectedValue === undefined) {
    return failResult("Tree complete", "Every value has already been inserted.");
  }
  if (move.value !== undefined && move.value !== expectedValue) {
    return failResult(
      "Wrong value",
      `Insert the next value, ${expectedValue}, not ${String(move.value)}. Values must be inserted in the listed order.`,
    );
  }

  const placement = bstPlacement(progress.tree, expectedValue);
  const parentId = readParentId(move.parentId);
  if (parentId === undefined) {
    return invalidMove("insert needs parentId as a string or null");
  }
  const side = move.side ?? null;
  if (side !== null && !isDirection(side)) {
    return invalidMove('insert side must be "left", "right", or null');
  }

  if (parentId !== placement.parentId || side !== placement.side) {
    if (!placement.parentId) {
      return failResult(
        "Wrong placement",
        `The tree is empty, so ${expectedValue} becomes the root with no parent.`,
      );
    }
    const parentValue = findNode(progress.tree, placement.parentId)?.value;
    return failResult(
      "Wrong placement",
      `${expectedValue} belongs as the ${placement.side} child of ${
        parentValue ?? placement.parentId
      }. Smaller values go left; larger values go right.`,
    );
  }

  const next = cloneProgress(progress);
  next.tree = insertBstNode(next.tree, makeNode(`t${expectedValue}`, expectedValue));
  next.inserted += 1;
  return okResult(next, `Inserted ${expectedValue}.`);
}

function validateAvlInsert(
  puzzle: TreePuzzle,
  progress: TreeProgress,
  move: Record<string, unknown>,
): ValidationResult<TreeProgress> {
  if (move.value !== undefined && move.value !== puzzle.values[progress.inserted]) {
    return failResult(
      "Wrong value",
      `Insert the next value, ${String(puzzle.values[progress.inserted])}, in the listed order.`,
    );
  }
  if (progress.inserted >= puzzle.values.length) {
    return failResult("Tree complete", "Every value has already been inserted.");
  }
  const rotation = progress.required[0];
  if (rotation) {
    return failResult(
      "Tree unbalanced",
      "Inserting now would violate the AVL balance rule. Rotate the marked subtree first.",
    );
  }

  const value = puzzle.values[progress.inserted];
  if (value === undefined) return failResult("Tree complete", "Every value has been inserted.");

  const next = cloneProgress(progress);
  next.tree = insertBstNode(next.tree, makeNode(`t${value}`, value));
  next.inserted += 1;
  next.required = avlPlan(next.tree);
  return okResult(next, `Inserted ${value}.`);
}

function validateAvlRotate(
  progress: TreeProgress,
  move: Record<string, unknown>,
): ValidationResult<TreeProgress> {
  const pivotId = move.pivotId;
  const direction = move.direction;
  if (typeof pivotId !== "string" || !isDirection(direction)) {
    return invalidMove("rotate needs { pivotId: string, direction: left|right }");
  }
  const required = progress.required[0];
  if (!required) {
    return failResult(
      "Already balanced",
      "The tree is already AVL-balanced; no rotation is needed.",
    );
  }
  if (required.pivotId !== pivotId || required.direction !== direction) {
    return failResult(
      "Wrong rotation",
      `This tree needs a ${required.direction} rotation at node ${required.pivotId}. Rotating elsewhere does not restore balance.`,
    );
  }

  const next = cloneProgress(progress);
  if (!next.tree) return failResult("Empty tree", "There is nothing to rotate.");
  const nextRoot = rotateAt(next.tree, pivotId, direction);
  if (!nextRoot) {
    return failResult("Rotation failed", "That rotation is not possible in the current tree.");
  }
  next.tree = nextRoot;
  next.required = progress.required.slice(1);
  return okResult(next, `Rotated ${required.direction} at ${required.pivotId}.`);
}

function validateHeapInsert(
  puzzle: TreePuzzle,
  progress: TreeProgress,
): ValidationResult<TreeProgress> {
  if (progress.pendingId !== null) {
    return failResult(
      "Heap violation pending",
      "The newly inserted value is smaller than its parent. Swap it upward before inserting another value.",
    );
  }
  if (progress.inserted >= puzzle.values.length) {
    return failResult("Heap complete", "Every value has already been inserted.");
  }
  const value = puzzle.values[progress.inserted];
  if (value === undefined) return failResult("Heap complete", "Every value has been inserted.");

  const next = cloneProgress(progress);
  const slot = nextHeapSlot(next.tree);
  const id = `h${next.inserted}`;
  const node = makeNode(id, value);

  if (!slot.parentId) {
    next.tree = node;
  } else {
    const parent = findNode(next.tree, slot.parentId);
    if (!parent) return failResult("Heap error", "Could not find the insertion slot.");
    if (slot.side === "left") parent.left = node;
    else parent.right = node;
    if (value < parent.value) next.pendingId = node.id;
  }

  next.inserted += 1;
  return okResult(next, `Placed ${value} at the next heap slot.`);
}

function validateHeapSwap(
  progress: TreeProgress,
  move: Record<string, unknown>,
): ValidationResult<TreeProgress> {
  const nodeId = move.nodeId;
  const parentId = move.parentId;
  if (typeof nodeId !== "string" || typeof parentId !== "string") {
    return invalidMove("swap needs { nodeId: string, parentId: string }");
  }
  if (progress.pendingId === null) {
    return failResult("Nothing to bubble", "The heap property already holds; no swap is needed.");
  }
  if (nodeId !== progress.pendingId) {
    return failResult(
      "Wrong node",
      "Only the value that is currently out of place may be swapped upward.",
    );
  }
  if (!progress.tree) return failResult("Empty heap", "There is nothing to swap.");
  const node = findNode(progress.tree, nodeId);
  const parent = findNode(progress.tree, parentId);
  if (!node || !parent) {
    return failResult("Unknown node", "That node is not part of the heap.");
  }
  if (findParent(progress.tree, node.id)?.id !== parent.id) {
    return failResult(
      "Not the parent",
      "A heap swap can only move a value into its direct parent.",
    );
  }
  if (node.value >= parent.value) {
    return failResult(
      "No violation",
      `${node.value} is already at least as large as its parent ${parent.value}; the min-heap property holds.`,
    );
  }

  const next = cloneProgress(progress);
  const nextNode = findNode(next.tree, nodeId);
  const nextParent = findNode(next.tree, parentId);
  if (!nextNode || !nextParent)
    return failResult("Unknown node", "That node is not part of the heap.");
  const smaller = nextNode.value;
  nextNode.value = nextParent.value;
  nextParent.value = smaller;

  const grandParent = findParent(next.tree, nextParent.id);
  next.pendingId = grandParent && nextParent.value < grandParent.value ? nextParent.id : null;

  return okResult(next, `Swapped ${smaller} upward.`);
}

export function validateTreeMove(
  puzzle: TreePuzzle,
  _solution: TreeSolution,
  progress: TreeProgress,
  move: unknown,
): ValidationResult<TreeProgress> {
  if (!isRecord(move) || typeof move.action !== "string") {
    return invalidMove("expected an insert, rotate, or swap action");
  }

  switch (puzzle.variant) {
    case "bst": {
      if (move.action !== "insert") {
        return failResult(
          "Not allowed",
          "A binary search tree is built only by inserting values; rotations and swaps are not part of this puzzle.",
        );
      }
      return validateBstInsert(puzzle, progress, move);
    }
    case "avl": {
      if (move.action === "insert") return validateAvlInsert(puzzle, progress, move);
      if (move.action === "rotate") return validateAvlRotate(progress, move);
      return failResult("Not allowed", "AVL trees use insert and rotate only.");
    }
    case "heap": {
      if (move.action === "insert") return validateHeapInsert(puzzle, progress);
      if (move.action === "swap") return validateHeapSwap(progress, move);
      return failResult("Not allowed", "A min-heap uses insert and swap only.");
    }
    default: {
      return failResult("Unknown variant", "This tree variant is not supported.");
    }
  }
}

export function treeComplete(puzzle: TreePuzzle, progress: TreeProgress): boolean {
  if (progress.inserted !== puzzle.values.length) return false;
  if (puzzle.variant === "heap") return progress.pendingId === null;
  if (puzzle.variant === "avl") return progress.required.length === 0 && isBalanced(progress.tree);
  return true;
}

export const treeEngine: RoundEngine<TreePuzzle, TreeSolution, TreeProgress> = {
  kind: "tree",
  generate: generateTreePuzzle,
  createProgress: (puzzle) => ({
    tree: fromPublicTree(puzzle.initialTree),
    inserted: 0,
    pendingId: null,
    required: [],
  }),
  validate: validateTreeMove,
  isComplete: (puzzle, _solution, progress) => treeComplete(puzzle, progress),
};
