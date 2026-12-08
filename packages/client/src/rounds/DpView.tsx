import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { DpPuzzle, MoveResultMessage } from "@algo-arena/shared";

import { useRoundMove } from "./useRoundMove";
import { cn } from "../lib/format";

function keyOf(row: number, col: number): string {
  return `${row}:${col}`;
}

export function DpView({
  puzzle,
  onMove,
  disabled,
  hintsDisabled,
}: {
  puzzle: DpPuzzle;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
  hintsDisabled: boolean;
}) {
  const base = useMemo(() => {
    const map = new Map<string, number>();
    for (const cell of puzzle.baseCells) map.set(keyOf(cell.row, cell.col), cell.value);
    return map;
  }, [puzzle.baseCells]);

  const [filled, setFilled] = useState<Set<string>>(() => new Set(base.keys()));
  const [values, setValues] = useState<Map<string, number>>(() => new Map(base));
  const { pending, submit } = useRoundMove(onMove);

  const total = puzzle.rows * puzzle.cols;
  const done = filled.size >= total;
  const gridStyle = {
    "--cols": String(puzzle.cols),
    gridTemplateColumns: `minmax(72px, auto) repeat(${puzzle.cols}, minmax(34px, 1fr))`,
  } as CSSProperties;

  function fill(row: number, col: number) {
    const key = keyOf(row, col);
    if (disabled || pending || base.has(key) || filled.has(key)) return;
    submit({ row, col }, (result) => {
      setFilled((current) => new Set(current).add(key));
      const match = /= (-?\d+)/.exec(result.explanation ?? "");
      if (match?.[1]) {
        const value = Number(match[1]);
        setValues((current) => new Map(current).set(key, value));
      }
    });
  }

  return (
    <div className="round-body dp">
      <div className="round-instructions">
        <div className="round-instructions__main">
          <span className="badge badge--accent">
            {puzzle.variant === "knapsack" ? "0/1 Knapsack" : "Longest common subsequence"}
          </span>
          <p>
            {hintsDisabled
              ? "Hint shield active — the recurrence is hidden. Build from smaller subproblems."
              : puzzle.recurrence}
          </p>
        </div>
        <div className="round-instructions__trail">
          <span className="muted">Cells</span>
          <span className={cn("dp__count", done && "is-done")}>
            {filled.size}/{total}
          </span>
        </div>
      </div>

      {puzzle.variant === "knapsack" && puzzle.meta.weights && puzzle.meta.values ? (
        <div className="dp__items">
          {puzzle.meta.weights.map((weight, index) => (
            <span key={index} className="dp__item">
              <strong>Item {index + 1}</strong>
              <small>
                w {weight} · v {puzzle.meta.values?.[index] ?? 0}
              </small>
            </span>
          ))}
        </div>
      ) : null}

      {puzzle.variant === "lcs" ? (
        <div className="dp__strings">
          <span>
            <small>A</small>
            <strong>{puzzle.meta.a ?? ""}</strong>
          </span>
          <span>
            <small>B</small>
            <strong>{puzzle.meta.b ?? ""}</strong>
          </span>
        </div>
      ) : null}

      <div className="dp__stage">
        <div
          className="dp__grid"
          style={gridStyle}
          role="grid"
          aria-label="Dynamic programming table"
        >
          <div className="dp__corner" />
          {puzzle.colLabels.map((label, col) => (
            <div key={`col-${col}`} className="dp__axis dp__axis--col">
              {label}
            </div>
          ))}
          {Array.from({ length: puzzle.rows }, (_, row) => {
            const rowLabel = puzzle.rowLabels[row] ?? String(row);
            return (
              <div className="dp__row" key={`row-${row}`} style={{ display: "contents" }}>
                <div className="dp__axis dp__axis--row">{rowLabel}</div>
                {Array.from({ length: puzzle.cols }, (_, col) => {
                  const key = keyOf(row, col);
                  const isBase = base.has(key);
                  const isFilled = filled.has(key);
                  const value = values.get(key);
                  const isNextCandidate = !isBase && !isFilled;
                  return (
                    <button
                      key={key}
                      className={cn(
                        "dp__cell",
                        isBase && "is-base",
                        isFilled && !isBase && "is-filled",
                        isNextCandidate && "is-empty",
                        pending && "is-pending",
                      )}
                      onClick={() => fill(row, col)}
                      disabled={disabled || pending || isBase || isFilled}
                      title={`${rowLabel}, ${puzzle.colLabels[col] ?? col}`}
                      role="gridcell"
                    >
                      {isFilled ? (value ?? "✓") : "·"}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="dp__footer">
        <div className="legend">
          <span>
            <i className="legend__dot legend__dot--base" /> Base case
          </span>
          <span>
            <i className="legend__dot legend__dot--filled" /> Computed
          </span>
          <span>
            <i className="legend__dot legend__dot--next" /> Available
          </span>
        </div>
        <p className={cn("round-note", done && "is-success")}>
          {done
            ? "Table complete — every subproblem resolved."
            : "Click a cell only after its dependencies are filled. Wrong order costs a life."}
        </p>
      </div>
    </div>
  );
}
