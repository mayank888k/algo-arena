import type { RoundKind, SabotageType } from "@algo-arena/shared";

export interface RoundMeta {
  label: string;
  short: string;
  tagline: string;
  skill: string;
  accent: string;
  glyph: string;
}

export const ROUND_META: Record<RoundKind, RoundMeta> = {
  maze: {
    label: "Graph Traversal",
    short: "Graph",
    tagline: "Walk the graph in the exact order BFS, DFS, or Dijkstra visits it.",
    skill: "Traversal order",
    accent: "#60a5fa",
    glyph: "◉",
  },
  stack: {
    label: "Linear Structures",
    short: "Structures",
    tagline: "Route the conveyor into a stack, queue, and deque, then release the target output.",
    skill: "LIFO / FIFO",
    accent: "#34d399",
    glyph: "▤",
  },
  tree: {
    label: "Tree Builder",
    short: "Trees",
    tagline: "Insert values into a BST, rebalance an AVL tree, or bubble a min-heap.",
    skill: "Tree invariants",
    accent: "#c084fc",
    glyph: "⑂",
  },
  dp: {
    label: "DP Table",
    short: "DP",
    tagline: "Fill the table in dependency order — every cell only after its subproblems.",
    skill: "Subproblem order",
    accent: "#fbbf24",
    glyph: "▦",
  },
  sort: {
    label: "Sorting Sense",
    short: "Sorting",
    tagline: "Pick the algorithm that fits the input, then predict the state after N steps.",
    skill: "Algorithm choice",
    accent: "#fb7185",
    glyph: "≋",
  },
};

export interface SabotageMeta {
  label: string;
  short: string;
  description: string;
  accent: string;
  glyph: string;
  duration: string;
}

export const SABOTAGE_META: Record<SabotageType, SabotageMeta> = {
  fogOfWar: {
    label: "Fog of War",
    short: "Fog",
    description: "Obscure the target's puzzle for 10 seconds.",
    accent: "#818cf8",
    glyph: "◌",
    duration: "10s",
  },
  memoryLeak: {
    label: "Memory Leak",
    short: "Leak",
    description: "Drain points from the target instantly.",
    accent: "#f87171",
    glyph: "⌁",
    duration: "instant",
  },
  hintShield: {
    label: "Hint Shield",
    short: "Shield",
    description: "Hide the target's guidance for 10 seconds.",
    accent: "#38bdf8",
    glyph: "⬡",
    duration: "10s",
  },
  complexityTax: {
    label: "Complexity Tax",
    short: "Tax",
    description: "Halve the target's points for 12 seconds.",
    accent: "#fbbf24",
    glyph: "%",
    duration: "12s",
  },
};

export const SABOTAGE_ORDER: SabotageType[] = [
  "fogOfWar",
  "memoryLeak",
  "hintShield",
  "complexityTax",
];

export const ROUND_ORDER: RoundKind[] = ["maze", "stack", "tree", "dp", "sort"];

export function roundFromIndex(index: number): RoundKind {
  return ROUND_ORDER[index] ?? "maze";
}
