import type { PublicTreeNode } from "@algo-arena/shared";

/** Client-side mirror of the server tree helpers, used only for rendering. */
export interface TreeNode {
  id: string;
  value: number;
  left: TreeNode | null;
  right: TreeNode | null;
}

export type TreeSide = "left" | "right";
export type RotationDirection = "left" | "right";

export interface Rotation {
  pivotId: string;
  direction: RotationDirection;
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

export function treeHeight(node: TreeNode | null): number {
  if (!node) return 0;
  return 1 + Math.max(treeHeight(node.left), treeHeight(node.right));
}

export function balanceFactor(node: TreeNode | null): number {
  if (!node) return 0;
  return treeHeight(node.left) - treeHeight(node.right);
}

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

export function avlPlan(root: TreeNode | null): Rotation[] {
  const node = findDeepestUnbalanced(root);
  if (!node) return [];

  const factor = balanceFactor(node);
  if (factor > 1) {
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
      return root;
    }
  }
}

/** Immutably insert a value using the shared node id convention. */
export function withInsertedValue(
  root: TreeNode | null,
  value: number,
  id: string,
): TreeNode | null {
  return insertBstNode(cloneTree(root), makeNode(id, value));
}

export function bstPlacement(
  root: TreeNode | null,
  value: number,
): { parentId: string | null; side: TreeSide | null } {
  if (!root) return { parentId: null, side: null };
  let current = root;
  for (;;) {
    if (value < current.value) {
      if (current.left) {
        current = current.left;
      } else {
        return { parentId: current.id, side: "left" };
      }
    } else {
      if (current.right) {
        current = current.right;
      } else {
        return { parentId: current.id, side: "right" };
      }
    }
  }
}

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

  let promoted: TreeNode;
  if (direction === "left") {
    const next = pivot.right;
    if (!next) return null;
    pivot.right = next.left;
    next.left = pivot;
    promoted = next;
  } else {
    const next = pivot.left;
    if (!next) return null;
    pivot.left = next.right;
    next.right = pivot;
    promoted = next;
  }

  if (!parent) return promoted;
  if (wasLeft) parent.left = promoted;
  else if (wasRight) parent.right = promoted;
  else return null;
  return root;
}

export function applyRotation(
  root: TreeNode | null,
  pivotId: string,
  direction: RotationDirection,
): { tree: TreeNode | null; ok: boolean } {
  if (!root) return { tree: root, ok: false };
  const next = rotateAt(cloneTree(root) as TreeNode, pivotId, direction);
  return next ? { tree: next, ok: true } : { tree: root, ok: false };
}

export function nextHeapSlot(root: TreeNode | null): { parentId: string | null; side: TreeSide } {
  if (!root) return { parentId: null, side: "left" };
  const queue: TreeNode[] = [root];
  while (queue.length > 0) {
    const node = queue.shift() as TreeNode;
    if (!node.left) return { parentId: node.id, side: "left" };
    if (!node.right) return { parentId: node.id, side: "right" };
    queue.push(node.left, node.right);
  }
  return { parentId: null, side: "left" };
}

export interface HeapInsertResult {
  tree: TreeNode | null;
  pendingId: string | null;
}

/** Mirror of the server's heap insertion + pending bubble flag. */
export function applyHeapInsert(
  root: TreeNode | null,
  value: number,
  insertedIndex: number,
): HeapInsertResult {
  const next = cloneTree(root);
  const slot = nextHeapSlot(next);
  const id = `h${insertedIndex}`;
  const node = makeNode(id, value);

  if (!slot.parentId) {
    return { tree: node, pendingId: null };
  }
  const parent = findNode(next, slot.parentId);
  if (!parent) return { tree: next, pendingId: null };
  if (slot.side === "left") parent.left = node;
  else parent.right = node;
  return { tree: next, pendingId: value < parent.value ? id : null };
}

/** Mirror of the server's heap swap, returning the next pending node. */
export function applyHeapSwap(
  root: TreeNode | null,
  nodeId: string,
  parentId: string,
): { tree: TreeNode | null; pendingId: string | null } {
  const next = cloneTree(root);
  const node = findNode(next, nodeId);
  const parent = findNode(next, parentId);
  if (!next || !node || !parent) return { tree: root, pendingId: null };
  const smaller = node.value;
  node.value = parent.value;
  parent.value = smaller;

  const grandParent = findParent(next, parent.id);
  return {
    tree: next,
    pendingId: grandParent && parent.value < grandParent.value ? parent.id : null,
  };
}

export interface LayoutNode {
  node: TreeNode;
  x: number;
  y: number;
}

export interface LayoutEdge {
  parentId: string;
  childId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  byId: Map<string, LayoutNode>;
  width: number;
  height: number;
}

/** Lay the tree out by in-order x and depth y, in SVG pixel space. */
export function layoutTree(root: TreeNode | null): TreeLayout {
  const spacing = 78;
  const levelGap = 98;
  const marginX = 56;
  const marginY = 52;

  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const byId = new Map<string, LayoutNode>();
  let index = 0;
  let maxDepth = 0;

  const walk = (node: TreeNode | null, depth: number): void => {
    if (!node) return;
    walk(node.left, depth + 1);
    const layout: LayoutNode = {
      node,
      x: marginX + index * spacing,
      y: marginY + depth * levelGap,
    };
    index += 1;
    maxDepth = Math.max(maxDepth, depth);
    nodes.push(layout);
    byId.set(node.id, layout);
    walk(node.right, depth + 1);
  };
  walk(root, 0);

  for (const layout of nodes) {
    for (const child of [layout.node.left, layout.node.right]) {
      if (!child) continue;
      const childLayout = byId.get(child.id);
      if (!childLayout) continue;
      edges.push({
        parentId: layout.node.id,
        childId: child.id,
        x1: layout.x,
        y1: layout.y,
        x2: childLayout.x,
        y2: childLayout.y,
      });
    }
  }

  return {
    nodes,
    edges,
    byId,
    width: Math.max(360, marginX * 2 + Math.max(0, index - 1) * spacing),
    height: Math.max(220, marginY * 2 + maxDepth * levelGap),
  };
}
