import { describe, expect, it } from "vitest";

import type { MazeAlgorithm, MazePuzzle } from "@algo-arena/shared";

import { generateMazePuzzle, mazeEngine, validateMazeMove } from "../../src/rounds/maze.js";
import type { MazeSolution } from "../../src/rounds/maze.js";
import type { Generated } from "../../src/rounds/types.js";

function replay(solution: MazeSolution, puzzle: MazePuzzle): void {
  let progress = mazeEngine.createProgress(puzzle, solution);
  for (const node of solution.order) {
    const result = validateMazeMove(puzzle, solution, progress, { node });
    expect(result.ok, `node ${node}: ${result.reason ?? ""} ${result.explanation ?? ""}`).toBe(
      true,
    );
    if (!result.ok || !result.nextProgress) return;
    progress = result.nextProgress;
  }
  expect(mazeEngine.isComplete(puzzle, solution, progress)).toBe(true);
}

function findMaze(
  algorithm: MazeAlgorithm,
  difficulty: number,
): Generated<MazePuzzle, MazeSolution> {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const generated = generateMazePuzzle(`find-${algorithm}-${attempt}`, difficulty);
    if (generated.puzzle.algorithm === algorithm) return generated;
  }
  throw new Error(`No ${algorithm} puzzle found`);
}

function bfsDistances(puzzle: MazePuzzle): number[] {
  const distances = puzzle.nodes.map(() => -1);
  distances[puzzle.start] = 0;
  const queue = [puzzle.start];
  while (queue.length > 0) {
    const node = queue.shift() as number;
    const base = distances[node] ?? 0;
    for (const neighbor of puzzle.adjacency[node]?.neighbors ?? []) {
      if ((distances[neighbor.node] ?? -1) !== -1) continue;
      distances[neighbor.node] = base + 1;
      queue.push(neighbor.node);
    }
  }
  return distances;
}

interface BfsLayerScenario {
  puzzle: MazePuzzle;
  solution: MazeSolution;
  progress: { visited: number[]; stack: number[] };
  candidate: number;
}

function findBfsLayerScenario(): BfsLayerScenario | null {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const { puzzle, solution } = generateMazePuzzle(`bfs-layer-${attempt}`, 3);
    if (puzzle.algorithm !== "bfs") continue;
    const distances = bfsDistances(puzzle);
    let progress: { visited: number[]; stack: number[] } = { visited: [], stack: [] };
    for (const node of solution.order) {
      const applied = validateMazeMove(puzzle, solution, progress, { node });
      if (!applied.ok || !applied.nextProgress) break;
      progress = { visited: applied.nextProgress.visited, stack: applied.nextProgress.stack };
      const visitedSet = new Set(progress.visited);
      const unvisited = puzzle.nodes.map((entry) => entry.id).filter((id) => !visitedSet.has(id));
      if (unvisited.length === 0) break;
      let minimum = Infinity;
      for (const id of unvisited) minimum = Math.min(minimum, distances[id] ?? Infinity);
      const candidate = unvisited.find((id) => {
        const distance = distances[id] ?? Infinity;
        if (distance <= minimum) return false;
        return (puzzle.adjacency[id]?.neighbors ?? []).some((neighbor) =>
          visitedSet.has(neighbor.node),
        );
      });
      if (candidate !== undefined) return { puzzle, solution, progress, candidate };
    }
  }
  return null;
}

describe("maze generation", () => {
  it("is deterministic and produces a valid connected graph", () => {
    const first = generateMazePuzzle("maze-seed", 3);
    const second = generateMazePuzzle("maze-seed", 3);
    expect(first.puzzle).toEqual(second.puzzle);
    expect(first.solution).toEqual(second.solution);

    const { puzzle } = first;
    expect(puzzle.nodes.length).toBeGreaterThanOrEqual(8);
    expect(puzzle.edges.length).toBeGreaterThanOrEqual(puzzle.nodes.length - 1);

    for (const edge of puzzle.edges) {
      expect(edge.a).toBeGreaterThanOrEqual(0);
      expect(edge.a).toBeLessThan(puzzle.nodes.length);
      expect(edge.b).toBeGreaterThanOrEqual(0);
      expect(edge.b).toBeLessThan(puzzle.nodes.length);
      expect(edge.a).not.toBe(edge.b);
      expect(edge.weight).toBeGreaterThan(0);
    }

    const distances = bfsDistances(puzzle);
    expect(distances.every((distance) => distance >= 0)).toBe(true);
    expect(puzzle.algorithm === "dijkstra" || puzzle.edges.every((edge) => edge.weight === 1)).toBe(
      true,
    );
  });

  it("uses adjacency lists that mirror the edges", () => {
    const { puzzle } = generateMazePuzzle("maze-adjacency", 4);
    for (const edge of puzzle.edges) {
      const forward = puzzle.adjacency[edge.a]?.neighbors.find(
        (neighbor) => neighbor.node === edge.b,
      );
      const backward = puzzle.adjacency[edge.b]?.neighbors.find(
        (neighbor) => neighbor.node === edge.a,
      );
      expect(forward?.weight).toBe(edge.weight);
      expect(backward?.weight).toBe(edge.weight);
    }
  });

  it("grows with difficulty", () => {
    const easy = generateMazePuzzle("growth", 1).puzzle;
    const hard = generateMazePuzzle("growth", 5).puzzle;
    expect(hard.nodes.length).toBeGreaterThan(easy.nodes.length);
  });

  it("replays the canonical order for every algorithm and difficulty", () => {
    for (const algorithm of ["bfs", "dfs", "dijkstra"] as const) {
      const levels = algorithm === "dijkstra" ? [2, 3, 4, 5] : [1, 2, 3, 4, 5];
      for (const level of levels) {
        const { puzzle, solution } = findMaze(algorithm, level);
        replay(solution, puzzle);
      }
    }
  });
});

describe("maze validation", () => {
  it("requires starting at the designated node", () => {
    const { puzzle, solution } = findMaze("bfs", 2);
    const other = (puzzle.start + 1) % puzzle.nodes.length;
    const result = validateMazeMove(puzzle, solution, { visited: [], stack: [] }, { node: other });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/start/i);
  });

  it("rejects revisiting a node", () => {
    const { puzzle, solution } = findMaze("bfs", 2);
    const [first, second] = solution.order;
    if (first === undefined) throw new Error("empty maze");
    const progress = { visited: [first], stack: [] };
    expect(validateMazeMove(puzzle, solution, progress, { node: first }).ok).toBe(false);
    if (second !== undefined) {
      expect(validateMazeMove(puzzle, solution, progress, { node: second }).ok).toBe(true);
    }
  });

  it("rejects a BFS node from a deeper layer", () => {
    const scenario = findBfsLayerScenario();
    expect(scenario).not.toBeNull();
    if (!scenario) return;
    const result = validateMazeMove(scenario.puzzle, scenario.solution, scenario.progress, {
      node: scenario.candidate,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/layer/i);
  });

  it("rejects a DFS jump to a node that is not adjacent to the current path", () => {
    const { puzzle, solution } = findMaze("dfs", 3);
    const start = puzzle.start;
    const neighborSet = new Set(
      (puzzle.adjacency[start]?.neighbors ?? []).map((neighbor) => neighbor.node),
    );
    const jump = puzzle.nodes
      .map((node) => node.id)
      .find((node) => node !== start && !neighborSet.has(node));
    expect(jump).toBeDefined();
    const result = validateMazeMove(
      puzzle,
      solution,
      { visited: [start], stack: [start] },
      {
        node: jump,
      },
    );
    expect(result.ok).toBe(false);
  });

  it("rejects settling a Dijkstra node before a closer one", () => {
    const { puzzle, solution } = findMaze("dijkstra", 3);
    const start = puzzle.start;
    const speculative = new Map<number, number>([[start, 0]]);
    for (const neighbor of puzzle.adjacency[start]?.neighbors ?? []) {
      speculative.set(
        neighbor.node,
        Math.min(speculative.get(neighbor.node) ?? Infinity, neighbor.weight),
      );
    }
    const unvisited = puzzle.nodes.map((node) => node.id).filter((node) => node !== start);
    const minimum = Math.min(...unvisited.map((node) => speculative.get(node) ?? Infinity));
    const farther = unvisited.find((node) => (speculative.get(node) ?? Infinity) > minimum);
    expect(farther).toBeDefined();
    const result = validateMazeMove(
      puzzle,
      solution,
      { visited: [start], stack: [] },
      { node: farther },
    );
    expect(result.ok).toBe(false);
  });

  it("rejects malformed and unknown-node moves", () => {
    const { puzzle, solution } = findMaze("bfs", 1);
    expect(validateMazeMove(puzzle, solution, { visited: [], stack: [] }, {}).ok).toBe(false);
    expect(
      validateMazeMove(puzzle, solution, { visited: [], stack: [] }, { node: "zero" }).ok,
    ).toBe(false);
    expect(validateMazeMove(puzzle, solution, { visited: [], stack: [] }, { node: 999 }).ok).toBe(
      false,
    );
  });
});
