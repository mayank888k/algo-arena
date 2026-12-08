/**
 * Public puzzle shapes. These are safe to send to clients: no seeds, no
 * solutions, no dependency lists that would give away the answer.
 *
 * Server-side solutions and progress live in packages/server/src/rounds.
 */

/* ---------------------------------- Maze ---------------------------------- */

export type MazeAlgorithm = "bfs" | "dfs" | "dijkstra";

export interface MazeNode {
  id: number;
  label: string;
  x: number;
  y: number;
}

export interface MazeEdge {
  a: number;
  b: number;
  weight: number;
}

export interface MazeNeighbor {
  node: number;
  weight: number;
}

export interface MazeAdjacency {
  node: number;
  /** Deterministic order shown to the player; tie-breaking guidance. */
  neighbors: MazeNeighbor[];
}

export interface MazePuzzle {
  algorithm: MazeAlgorithm;
  start: number;
  nodes: MazeNode[];
  edges: MazeEdge[];
  adjacency: MazeAdjacency[];
}

export interface MazeMove {
  node: number;
}

/* --------------------------------- Stack ---------------------------------- */

export type StackStructure = "stack" | "queue" | "deque";

export interface StackItem {
  id: number;
  value: number;
}

export interface StackPuzzle {
  /** Conveyor order. Only the next item may be routed. */
  arrivals: StackItem[];
  /** Required output values, in order. */
  targetOutput: number[];
  capacities: Record<StackStructure, number>;
}

export type StackMove =
  | { action: "route"; itemId: number; structure: StackStructure }
  | { action: "pop"; structure: StackStructure; side?: "front" | "back" };

/* ---------------------------------- Tree ---------------------------------- */

export type TreeVariant = "bst" | "avl" | "heap";

export interface PublicTreeNode {
  id: string;
  value: number;
  left: PublicTreeNode | null;
  right: PublicTreeNode | null;
}

export interface TreePuzzle {
  variant: TreeVariant;
  /** Insertion order. Values are unique. */
  values: number[];
  initialTree: PublicTreeNode | null;
  instruction: string;
}

export type TreeMove =
  | { action: "insert"; value?: number; parentId?: string | null; side?: "left" | "right" | null }
  | { action: "rotate"; pivotId: string; direction: "left" | "right" }
  | { action: "swap"; nodeId: string; parentId: string };

/* ----------------------------------- DP ----------------------------------- */

export type DpVariant = "knapsack" | "lcs";

export interface DpBaseCell {
  row: number;
  col: number;
  value: number;
}

export interface DpPuzzle {
  variant: DpVariant;
  rows: number;
  cols: number;
  rowLabels: string[];
  colLabels: string[];
  baseCells: DpBaseCell[];
  recurrence: string;
  meta: {
    weights?: number[];
    values?: number[];
    a?: string;
    b?: string;
  };
}

export interface DpMove {
  row: number;
  col: number;
}

/* ---------------------------------- Sort ---------------------------------- */

export type SortProfile = "nearly_sorted" | "reversed" | "random" | "many_duplicates";
export type SortAlgorithm = "insertion" | "merge" | "quick";

export interface SortOption {
  id: SortAlgorithm;
  label: string;
  complexity: string;
}

export interface SortPuzzle {
  profile: SortProfile;
  profileLabel: string;
  array: number[];
  options: SortOption[];
  steps: number;
  stepDefinition: string;
}

export type SortMove =
  { action: "choose"; algorithm: SortAlgorithm } | { action: "predict"; array: number[] };
