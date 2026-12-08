import type {
  MazeAdjacency,
  MazeAlgorithm,
  MazeEdge,
  MazeMove,
  MazePuzzle,
} from "@algo-arena/shared";

import { Rng } from "./rng.js";
import {
  clampDifficulty,
  failResult,
  invalidMove,
  isInteger,
  isRecord,
  okResult,
} from "./types.js";
import type { Generated, RoundEngine, ValidationResult } from "./types.js";

export interface MazeSolution {
  order: number[];
  distances: number[] | null;
}

export interface MazeProgress {
  visited: number[];
  /** DFS path used for backtracking validation; empty for BFS/Dijkstra. */
  stack: number[];
}

function algorithmName(algorithm: MazeAlgorithm): string {
  if (algorithm === "bfs") return "BFS";
  if (algorithm === "dfs") return "DFS";
  return "Dijkstra";
}

function labelOf(puzzle: MazePuzzle, node: number): string {
  return puzzle.nodes[node]?.label ?? String(node);
}

function neighborsOf(
  puzzle: MazePuzzle,
  node: number,
): ReadonlyArray<{ node: number; weight: number }> {
  return puzzle.adjacency[node]?.neighbors ?? [];
}

function isNeighbor(puzzle: MazePuzzle, a: number, b: number): boolean {
  return neighborsOf(puzzle, a).some((neighbor) => neighbor.node === b);
}

function bfsDistances(puzzle: MazePuzzle): number[] {
  const distances = puzzle.nodes.map(() => -1);
  if (puzzle.nodes.length === 0) return distances;
  distances[puzzle.start] = 0;
  const queue = [puzzle.start];
  while (queue.length > 0) {
    const node = queue.shift() as number;
    const distance = distances[node] ?? 0;
    for (const neighbor of neighborsOf(puzzle, node)) {
      if ((distances[neighbor.node] ?? -1) !== -1) continue;
      distances[neighbor.node] = distance + 1;
      queue.push(neighbor.node);
    }
  }
  return distances;
}

function tentativeDistances(puzzle: MazePuzzle, visited: readonly number[]): number[] {
  const distances = puzzle.nodes.map(() => Number.POSITIVE_INFINITY);
  distances[puzzle.start] = 0;
  for (const node of visited) {
    const base = distances[node] ?? Number.POSITIVE_INFINITY;
    if (!Number.isFinite(base)) continue;
    for (const neighbor of neighborsOf(puzzle, node)) {
      const candidate = base + neighbor.weight;
      if (candidate < (distances[neighbor.node] ?? Number.POSITIVE_INFINITY)) {
        distances[neighbor.node] = candidate;
      }
    }
  }
  return distances;
}

export function canonicalMazeOrder(puzzle: MazePuzzle): number[] {
  const n = puzzle.nodes.length;
  if (n === 0) return [];

  if (puzzle.algorithm === "bfs") {
    const visited = new Set<number>();
    const queue = [puzzle.start];
    visited.add(puzzle.start);
    const order: number[] = [];
    while (queue.length > 0) {
      const node = queue.shift() as number;
      order.push(node);
      for (const neighbor of neighborsOf(puzzle, node)) {
        if (visited.has(neighbor.node)) continue;
        visited.add(neighbor.node);
        queue.push(neighbor.node);
      }
    }
    return order;
  }

  if (puzzle.algorithm === "dfs") {
    const visited = new Set<number>();
    const order: number[] = [];
    const visit = (node: number) => {
      visited.add(node);
      order.push(node);
      for (const neighbor of neighborsOf(puzzle, node)) {
        if (!visited.has(neighbor.node)) visit(neighbor.node);
      }
    };
    visit(puzzle.start);
    return order;
  }

  const distances = puzzle.nodes.map(() => Number.POSITIVE_INFINITY);
  distances[puzzle.start] = 0;
  const settled = new Set<number>();
  const order: number[] = [];
  while (settled.size < n) {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let node = 0; node < n; node += 1) {
      if (settled.has(node)) continue;
      const distance = distances[node] ?? Number.POSITIVE_INFINITY;
      if (distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
    if (best === -1) break;
    settled.add(best);
    order.push(best);
    for (const neighbor of neighborsOf(puzzle, best)) {
      const candidate = bestDistance + neighbor.weight;
      if (candidate < (distances[neighbor.node] ?? Number.POSITIVE_INFINITY)) {
        distances[neighbor.node] = candidate;
      }
    }
  }
  return order;
}

export function generateMazePuzzle(
  seed: string,
  difficulty: number,
): Generated<MazePuzzle, MazeSolution> {
  const level = clampDifficulty(difficulty);
  const rng = new Rng(`${seed}:maze:${level}`);
  const nodeCount = 6 + level * 2;

  const roll = rng.next();
  let algorithm: MazeAlgorithm;
  if (level === 1) {
    algorithm = roll < 0.5 ? "bfs" : "dfs";
  } else if (roll < 0.4) {
    algorithm = "bfs";
  } else if (roll < 0.72) {
    algorithm = "dfs";
  } else {
    algorithm = "dijkstra";
  }

  const edges: MazeEdge[] = [];
  const edgeKeys = new Set<string>();
  const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const addEdge = (a: number, b: number) => {
    const key = edgeKey(a, b);
    if (a === b || edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      a,
      b,
      weight: algorithm === "dijkstra" ? rng.int(1, 9) : 1,
    });
  };

  // Random spanning tree keeps every puzzle connected.
  for (let node = 1; node < nodeCount; node += 1) {
    addEdge(node, rng.int(0, node - 1));
  }
  const extraChance = 0.12 + level * 0.05;
  for (let a = 0; a < nodeCount; a += 1) {
    for (let b = a + 1; b < nodeCount; b += 1) {
      if (edgeKeys.has(edgeKey(a, b))) continue;
      if (rng.bool(extraChance)) addEdge(a, b);
    }
  }

  const adjacency: MazeAdjacency[] = Array.from({ length: nodeCount }, (_, node) => ({
    node,
    neighbors: [],
  }));
  for (const edge of edges) {
    adjacency[edge.a]?.neighbors.push({ node: edge.b, weight: edge.weight });
    adjacency[edge.b]?.neighbors.push({ node: edge.a, weight: edge.weight });
  }
  for (const entry of adjacency) rng.shuffle(entry.neighbors);

  const nodes = Array.from({ length: nodeCount }, (_, id) => {
    const angle = (2 * Math.PI * id) / nodeCount - Math.PI / 2;
    return {
      id,
      label: String.fromCharCode(65 + id),
      x: Math.round(500 + Math.cos(angle) * 370 + rng.int(-18, 18)),
      y: Math.round(380 + Math.sin(angle) * 290 + rng.int(-18, 18)),
    };
  });

  const puzzle: MazePuzzle = {
    algorithm,
    start: rng.int(0, nodeCount - 1),
    nodes,
    edges,
    adjacency,
  };

  const order = canonicalMazeOrder(puzzle);
  const distances =
    algorithm === "dijkstra"
      ? (() => {
          // Canonical Dijkstra distances (same result regardless of ties).
          const result = nodes.map(() => Number.POSITIVE_INFINITY);
          result[puzzle.start] = 0;
          const settled = new Set<number>();
          while (settled.size < nodeCount) {
            let best = -1;
            let bestDistance = Number.POSITIVE_INFINITY;
            for (let node = 0; node < nodeCount; node += 1) {
              if (settled.has(node)) continue;
              const distance = result[node] ?? Number.POSITIVE_INFINITY;
              if (distance < bestDistance) {
                best = node;
                bestDistance = distance;
              }
            }
            if (best === -1) break;
            settled.add(best);
            for (const neighbor of neighborsOf(puzzle, best)) {
              const candidate = bestDistance + neighbor.weight;
              if (candidate < (result[neighbor.node] ?? Number.POSITIVE_INFINITY)) {
                result[neighbor.node] = candidate;
              }
            }
          }
          return result;
        })()
      : null;

  return { puzzle, solution: { order, distances } };
}

export function validateMazeMove(
  puzzle: MazePuzzle,
  _solution: MazeSolution,
  progress: MazeProgress,
  move: unknown,
): ValidationResult<MazeProgress> {
  if (!isRecord(move) || !isInteger(move.node)) {
    return invalidMove("expected { node: <integer> }");
  }
  const node = move.node;
  if (node < 0 || node >= puzzle.nodes.length) {
    return failResult("Unknown node", `Node ${node} is not part of this graph.`);
  }

  const visited = progress.visited;
  const visitedSet = new Set(visited);
  if (visitedSet.has(node)) {
    return failResult(
      "Already visited",
      `${labelOf(puzzle, node)} was already visited. Each node is visited exactly once.`,
    );
  }
  if (visited.length >= puzzle.nodes.length) {
    return failResult("Traversal complete", "Every node has already been visited.");
  }
  if (visited.length === 0 && node !== puzzle.start) {
    return failResult(
      "Wrong start",
      `${algorithmName(puzzle.algorithm)} must begin at node ${labelOf(puzzle, puzzle.start)}.`,
    );
  }

  if (puzzle.algorithm === "bfs") {
    const distances = bfsDistances(puzzle);
    const distance = distances[node] ?? -1;
    if (distance < 0) {
      return failResult(
        "Unreachable node",
        `BFS can only visit nodes reached from the start; ${labelOf(puzzle, node)} is unreachable.`,
      );
    }
    if (visited.length > 0) {
      const discovered = neighborsOf(puzzle, node).some((neighbor) =>
        visitedSet.has(neighbor.node),
      );
      if (!discovered) {
        return failResult(
          "Not discovered yet",
          `BFS cannot jump to ${labelOf(puzzle, node)} until one of its neighbors is visited.`,
        );
      }
    }

    let minimum = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < puzzle.nodes.length; candidate += 1) {
      if (visitedSet.has(candidate)) continue;
      minimum = Math.min(minimum, distances[candidate] ?? Number.POSITIVE_INFINITY);
    }
    if (distance !== minimum) {
      const waiting = puzzle.nodes.find(
        (candidate) => !visitedSet.has(candidate.id) && (distances[candidate.id] ?? -1) === minimum,
      );
      return failResult(
        "Wrong BFS layer",
        `BFS is still finishing distance ${minimum}. ${
          waiting ? `Node ${waiting.label} is waiting at that layer, while ` : ""
        }${labelOf(puzzle, node)} is at distance ${distance}. BFS never visits a deeper layer early.`,
      );
    }

    return okResult({ visited: [...visited, node], stack: progress.stack });
  }

  if (puzzle.algorithm === "dfs") {
    const stack = progress.stack.length > 0 ? [...progress.stack] : [puzzle.start];

    if (visited.length === 0) {
      return okResult({ visited: [node], stack: [node] });
    }

    const top = stack[stack.length - 1];
    if (top !== undefined && isNeighbor(puzzle, top, node)) {
      return okResult({ visited: [...visited, node], stack: [...stack, node] });
    }

    // Backtrack only through nodes whose subtree is fully explored.
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (current === undefined) break;
      const hasUnvisited = neighborsOf(puzzle, current).some(
        (neighbor) => !visitedSet.has(neighbor.node),
      );
      if (hasUnvisited) {
        return failResult(
          "DFS cannot jump",
          `DFS is still exploring from ${labelOf(puzzle, current)}. It only backtracks after that branch has no unvisited neighbors.`,
        );
      }
      stack.pop();
      const next = stack[stack.length - 1];
      if (next !== undefined && isNeighbor(puzzle, next, node)) {
        return okResult({ visited: [...visited, node], stack: [...stack, node] });
      }
    }

    return failResult(
      "Not reachable in DFS order",
      `DFS can only move deeper from the current path or backtrack to an ancestor with an unvisited neighbor; ${labelOf(puzzle, node)} is not adjacent to that path.`,
    );
  }

  // Dijkstra: validate against the current priority-queue (tentative distance) state.
  const distances = tentativeDistances(puzzle, visited);
  const distance = distances[node] ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(distance)) {
    return failResult(
      "Not reached yet",
      `Dijkstra only settles nodes with a known path. ${labelOf(puzzle, node)} has not been reached.`,
    );
  }

  let minimum = Number.POSITIVE_INFINITY;
  let closest: number | null = null;
  for (let candidate = 0; candidate < puzzle.nodes.length; candidate += 1) {
    if (visitedSet.has(candidate)) continue;
    const candidateDistance = distances[candidate] ?? Number.POSITIVE_INFINITY;
    if (candidateDistance < minimum) {
      minimum = candidateDistance;
      closest = candidate;
    }
  }

  if (distance > minimum && closest !== null) {
    return failResult(
      "Closer node available",
      `Dijkstra always settles the closest unsettled node first. ${labelOf(
        puzzle,
        closest,
      )} is at distance ${minimum}, while ${labelOf(puzzle, node)} is at distance ${distance}.`,
    );
  }

  return okResult({ visited: [...visited, node], stack: progress.stack });
}

export const mazeEngine: RoundEngine<MazePuzzle, MazeSolution, MazeProgress> = {
  kind: "maze",
  generate: generateMazePuzzle,
  createProgress: () => ({ visited: [], stack: [] }),
  validate: validateMazeMove,
  isComplete: (puzzle, _solution, progress) => progress.visited.length === puzzle.nodes.length,
};

/** Small helper used by tests and Phase 6 hints. */
export function applyMazeMove(progress: MazeProgress, move: MazeMove): MazeProgress {
  return {
    visited: [...progress.visited, move.node],
    stack: progress.stack,
  };
}
