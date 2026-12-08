import type { PublicTreeNode } from "@algo-arena/shared";

/** Internal mutable tree node. Structurally identical to the public shape. */
export interface TreeNode {
  id: string;
  value: number;
  left: TreeNode | null;
  right: TreeNode | null;
}

export type TreeNodeSide = "left" | "right";
export type RotationDirection = "left" | "right";

export interface Rotation {
  pivotId: string;
  direction: RotationDirection;
}

export function cloneTree(node: TreeNode | null): TreeNode | null {
  if (!node) return null;
  return {
    id: node.id,
    value: node.value,
    left: cloneTree(node.left),
    right: cloneTree(node.right),
  };
}

export function makeNode(id: string, value: number): TreeNode {
  return { id, value, left: null, right: null };
}

export function toPublicTree(node: TreeNode | null): PublicTreeNode | null {
  if (!node) return null;
  return {
    id: node.id,
    value: node.value,
    left: toPublicTree(node.left),
    right: toPublicTree(node.right),
  };
}

export function fromPublicTree(node: PublicTreeNode | null): TreeNode | null {
  if (!node) return null;
  return {
    id: node.id,
    value: node.value,
    left: fromPublicTree(node.left),
    right: fromPublicTree(node.right),
  };
}

export function findNode(node: TreeNode | null, id: string): TreeNode | null {
  if (!node) return null;
  if (node.id === id) return node;
  return findNode(node.left, id) ?? findNode(node.right, id);
}

export function findParent(node: TreeNode | null, id: string): TreeNode | null {
  if (!node) return null;
  if (node.left?.id === id || node.right?.id === id) return node;
  return findParent(node.left, id) ?? findParent(node.right, id);
}

export function height(node: TreeNode | null): number {
  if (!node) return 0;
  return 1 + Math.max(height(node.left), height(node.right));
}

export function balanceFactor(node: TreeNode | null): number {
  if (!node) return 0;
  return height(node.left) - height(node.right);
}

/** Deepest node with |bf| > 1, or null when the tree is AVL-balanced. */
export function findDeepestUnbalanced(root: TreeNode | null): TreeNode | null {
  let best: TreeNode | null = null;
  let bestDepth = -1;

  const walk = (node: TreeNode | null, depth: number): void => {
    if (!node) return;
    if (Math.abs(balanceFactor(node)) > 1 && depth > bestDepth) {
      best = node;
      bestDepth = depth;
    }
    walk(node.left, depth + 1);
    walk(node.right, depth + 1);
  };

  walk(root, 0);
  return best;
}

export function isBalanced(root: TreeNode | null): boolean {
  return findDeepestUnbalanced(root) === null;
}

/** Insert a node into a BST by value. Returns the (possibly unchanged) root. */
export function insertBstNode(root: TreeNode | null, node: TreeNode): TreeNode {
  if (!root) return node;
  let current = root;
  for (;;) {
    if (node.value < current.value) {
      if (current.left) {
        current = current.left;
      } else {
        current.left = node;
        return root;
      }
    } else if (node.value > current.value) {
      if (current.right) {
        current = current.right;
      } else {
        current.right = node;
        return root;
      }
    } else {
      throw new Error(`Duplicate BST value ${node.value}`);
    }
  }
}

/** Where a value would be attached in a BST, without mutating it. */
export function bstPlacement(
  root: TreeNode | null,
  value: number,
): { parentId: string | null; side: TreeNodeSide | null } {
  if (!root) return { parentId: null, side: null };
  let current = root;
  for (;;) {
    if (value < current.value) {
      if (current.left) {
        current = current.left;
      } else {
        return { parentId: current.id, side: "left" };
      }
    } else if (value > current.value) {
      if (current.right) {
        current = current.right;
      } else {
        return { parentId: current.id, side: "right" };
      }
    } else {
      throw new Error(`Duplicate BST value ${value}`);
    }
  }
}

function rotateLeftInPlace(pivot: TreeNode): TreeNode {
  const promoted = pivot.right;
  if (!promoted) throw new Error("rotateLeft requires a right child");
  pivot.right = promoted.left;
  promoted.left = pivot;
  return promoted;
}

function rotateRightInPlace(pivot: TreeNode): TreeNode {
  const promoted = pivot.left;
  if (!promoted) throw new Error("rotateRight requires a left child");
  pivot.left = promoted.right;
  promoted.right = pivot;
  return promoted;
}

/**
 * Rotate the subtree rooted at `pivotId`. Returns the new overall root, or null
 * when the pivot or the required child does not exist. Mutates the tree.
 */
export function rotateAt(
  root: TreeNode,
  pivotId: string,
  direction: RotationDirection,
): TreeNode | null {
  const pivot = findNode(root, pivotId);
  if (!pivot) return null;
  if (direction === "left" && !pivot.right) return null;
  if (direction === "right" && !pivot.left) return null;

  const parent = findParent(root, pivotId);
  const wasLeft = parent?.left?.id === pivotId;
  const wasRight = parent?.right?.id === pivotId;

  const promoted = direction === "left" ? rotateLeftInPlace(pivot) : rotateRightInPlace(pivot);

  if (!parent) return promoted;
  if (wasLeft) parent.left = promoted;
  else if (wasRight) parent.right = promoted;
  else return null;
  return root;
}

/**
 * Full standard AVL fix for the deepest unbalanced node. A double rotation is
 * returned as two ordered steps; the second step targets the original node.
 */
export function avlPlan(root: TreeNode | null): Rotation[] {
  const node = findDeepestUnbalanced(root);
  if (!node) return [];

  const bf = balanceFactor(node);
  if (bf > 1) {
    const left = node.left;
    if (!left) return [];
    if (balanceFactor(left) >= 0) return [{ pivotId: node.id, direction: "right" }];
    return [
      { pivotId: left.id, direction: "left" },
      { pivotId: node.id, direction: "right" },
    ];
  }

  const right = node.right;
  if (!right) return [];
  if (balanceFactor(right) <= 0) return [{ pivotId: node.id, direction: "left" }];
  return [
    { pivotId: right.id, direction: "right" },
    { pivotId: node.id, direction: "left" },
  ];
}

/** First free slot in level order, for a complete binary tree (min-heap). */
export function nextHeapSlot(root: TreeNode | null): {
  parentId: string | null;
  side: TreeNodeSide;
} {
  if (!root) return { parentId: null, side: "left" };
  const queue: TreeNode[] = [root];
  while (queue.length > 0) {
    const node = queue.shift() as TreeNode;
    if (!node.left) return { parentId: node.id, side: "left" };
    if (!node.right) return { parentId: node.id, side: "right" };
    queue.push(node.left, node.right);
  }
  throw new Error("nextHeapSlot: unreachable");
}

export function isMinHeap(node: TreeNode | null): boolean {
  if (!node) return true;
  if (node.left) {
    if (node.left.value < node.value) return false;
    if (!isMinHeap(node.left)) return false;
  }
  if (node.right) {
    if (node.right.value < node.value) return false;
    if (!isMinHeap(node.right)) return false;
  }
  return true;
}

/** In-order values, used by tests and hints. */
export function inOrder(node: TreeNode | null, out: number[] = []): number[] {
  if (!node) return out;
  inOrder(node.left, out);
  out.push(node.value);
  inOrder(node.right, out);
  return out;
}

/** Level-order values, used by tests. */
export function levelOrder(node: TreeNode | null): number[] {
  if (!node) return [];
  const out: number[] = [];
  const queue: TreeNode[] = [node];
  while (queue.length > 0) {
    const current = queue.shift() as TreeNode;
    out.push(current.value);
    if (current.left) queue.push(current.left);
    if (current.right) queue.push(current.right);
  }
  return out;
}
