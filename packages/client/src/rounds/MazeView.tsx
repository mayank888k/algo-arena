import { useMemo, useState } from "react";

import type { MazeAlgorithm, MazePuzzle, MoveResultMessage } from "@algo-arena/shared";

import { useRoundMove } from "./useRoundMove";
import { cn } from "../lib/format";

const ALGORITHM_COPY: Record<MazeAlgorithm, { name: string; rule: string }> = {
  bfs: {
    name: "BFS",
    rule: "Visit every node at distance d before any node at distance d + 1.",
  },
  dfs: {
    name: "DFS",
    rule: "Go deeper along the current path; backtrack only when the branch is exhausted.",
  },
  dijkstra: {
    name: "Dijkstra",
    rule: "Always settle the unsettled node with the smallest tentative distance.",
  },
};

export function MazeView({
  puzzle,
  onMove,
  disabled,
  hintsDisabled,
}: {
  puzzle: MazePuzzle;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
  hintsDisabled: boolean;
}) {
  const [visited, setVisited] = useState<number[]>([]);
  const { pending, submit } = useRoundMove(onMove);

  const visitedSet = useMemo(() => new Set(visited), [visited]);
  const last = visited[visited.length - 1] ?? null;
  const available = useMemo(() => {
    const result = new Set<number>();
    for (const node of visited) {
      for (const neighbor of puzzle.adjacency[node]?.neighbors ?? []) {
        if (!visitedSet.has(neighbor.node)) result.add(neighbor.node);
      }
    }
    return result;
  }, [puzzle.adjacency, visited, visitedSet]);

  const copy = ALGORITHM_COPY[puzzle.algorithm];
  const startLabel = puzzle.nodes[puzzle.start]?.label ?? "?";

  function pick(node: number) {
    if (disabled || pending || visitedSet.has(node)) return;
    submit({ node }, () => setVisited((current) => [...current, node]));
  }

  return (
    <div className="round-body maze">
      <div className="round-instructions">
        <div className="round-instructions__main">
          <span className="badge badge--accent">{copy.name}</span>
          <p>
            {copy.rule} Start at <strong>{startLabel}</strong>.
          </p>
        </div>
        <div className="round-instructions__trail">
          <span className="muted">Visited</span>
          <div className="trail">
            {visited.length === 0 ? (
              <span className="trail__empty">Click {startLabel} to begin</span>
            ) : (
              visited.map((node, index) => (
                <span key={`${node}-${index}`} className="trail__node">
                  {puzzle.nodes[node]?.label ?? node}
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="maze__stage">
        <svg
          viewBox="0 0 1000 760"
          className={cn("maze__svg", pending && "is-pending")}
          role="img"
          aria-label={`${copy.name} graph traversal`}
        >
          <defs>
            <radialGradient id="maze-node" cx="35%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#2a3762" />
              <stop offset="100%" stopColor="#141b33" />
            </radialGradient>
            <linearGradient id="maze-visited" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#8b7cff" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
            <filter id="maze-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="7" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {puzzle.edges.map((edge) => {
            const a = puzzle.nodes[edge.a];
            const b = puzzle.nodes[edge.b];
            if (!a || !b) return null;
            const bothVisited = visitedSet.has(edge.a) && visitedSet.has(edge.b);
            return (
              <g key={`${edge.a}-${edge.b}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={cn("maze__edge", bothVisited && "is-traversed")}
                />
                {puzzle.algorithm === "dijkstra" ? (
                  <text
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 7}
                    className="maze__weight"
                    textAnchor="middle"
                  >
                    {edge.weight}
                  </text>
                ) : null}
              </g>
            );
          })}

          {puzzle.nodes.map((node) => {
            const isVisited = visitedSet.has(node.id);
            const isStart = node.id === puzzle.start;
            const isNext = available.has(node.id) && !isVisited;
            const isLast = last === node.id;
            return (
              <g
                key={node.id}
                className={cn(
                  "maze__node",
                  isVisited && "is-visited",
                  isStart && "is-start",
                  isNext && "is-available",
                  isLast && "is-last",
                  pending && "is-pending",
                )}
                onClick={() => pick(node.id)}
                role="button"
                tabIndex={isVisited || disabled ? -1 : 0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    pick(node.id);
                  }
                }}
                aria-label={`${node.label}${isVisited ? ", visited" : ""}${
                  isStart ? ", start" : ""
                }`}
              >
                {isStart ? (
                  <circle cx={node.x} cy={node.y} r={39} className="maze__start-ring" />
                ) : null}
                {isNext ? (
                  <circle cx={node.x} cy={node.y} r={35} className="maze__next-ring" />
                ) : null}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={27}
                  className="maze__disc"
                  fill={isVisited ? "url(#maze-visited)" : "url(#maze-node)"}
                  filter={isVisited || isNext ? "url(#maze-glow)" : undefined}
                />
                <text x={node.x} y={node.y + 6} textAnchor="middle" className="maze__label">
                  {node.label}
                </text>
                {isVisited ? (
                  <text x={node.x + 21} y={node.y - 21} className="maze__order" textAnchor="middle">
                    {visited.indexOf(node.id) + 1}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>

        {pending ? <span className="maze__pending">Checking…</span> : null}
      </div>

      <div className="maze__footer">
        <div className="legend">
          <span>
            <i className="legend__dot legend__dot--start" /> Start
          </span>
          <span>
            <i className="legend__dot legend__dot--visited" /> Visited
          </span>
          <span>
            <i className="legend__dot legend__dot--next" /> Adjacent
          </span>
          {puzzle.algorithm === "dijkstra" ? (
            <span>
              <i className="legend__dot legend__dot--weight" /> Edge weight
            </span>
          ) : null}
        </div>

        {hintsDisabled ? (
          <p className="hint-blocked">Hint shield active — adjacency guidance is hidden.</p>
        ) : (
          <details className="adjacency">
            <summary>Adjacency order (tie-break guidance)</summary>
            <div className="adjacency__grid">
              {puzzle.adjacency.map((entry) => (
                <div key={entry.node}>
                  <strong>{puzzle.nodes[entry.node]?.label ?? entry.node}</strong>
                  <span>
                    {entry.neighbors
                      .map((neighbor) => {
                        const label = puzzle.nodes[neighbor.node]?.label ?? neighbor.node;
                        return puzzle.algorithm === "dijkstra"
                          ? `${label}(${neighbor.weight})`
                          : label;
                      })
                      .join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
