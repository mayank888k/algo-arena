import { useMemo, useState } from "react";

import type { MoveResultMessage, StackPuzzle, StackStructure } from "@algo-arena/shared";

import { useRoundMove } from "./useRoundMove";
import { cn } from "../lib/format";

interface Structures {
  stack: number[];
  queue: number[];
  deque: number[];
}

function removeFrom(
  values: number[],
  structure: StackStructure,
  side?: "front" | "back",
): { next: number[]; value: number | null } {
  if (values.length === 0) return { next: values, value: null };
  if (structure === "stack") {
    const value = values[values.length - 1] ?? null;
    return { next: values.slice(0, -1), value };
  }
  if (structure === "queue") {
    const value = values[0] ?? null;
    return { next: values.slice(1), value };
  }
  if (side === "front") {
    const value = values[0] ?? null;
    return { next: values.slice(1), value };
  }
  const value = values[values.length - 1] ?? null;
  return { next: values.slice(0, -1), value };
}

export function StackView({
  puzzle,
  onMove,
  disabled,
}: {
  puzzle: StackPuzzle;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
}) {
  const [state, setState] = useState<Structures>({ stack: [], queue: [], deque: [] });
  const [nextArrival, setNextArrival] = useState(0);
  const [output, setOutput] = useState<number[]>([]);
  const { pending, submit } = useRoundMove(onMove);

  const current = puzzle.arrivals[nextArrival] ?? null;
  const upcoming = puzzle.arrivals.slice(nextArrival + 1, nextArrival + 4);
  const nextTarget = puzzle.targetOutput[output.length] ?? null;
  const done = output.length >= puzzle.targetOutput.length && nextArrival >= puzzle.arrivals.length;

  const route = (structure: StackStructure) => {
    if (disabled || pending || !current) return;
    if (state[structure].length >= puzzle.capacities[structure]) return;
    submit({ action: "route", itemId: current.id, structure }, () => {
      setState((prev) => ({ ...prev, [structure]: [...prev[structure], current.value] }));
      setNextArrival((index) => index + 1);
    });
  };

  const pop = (structure: StackStructure, side?: "front" | "back") => {
    if (disabled || pending || state[structure].length === 0) return;
    if (structure === "deque" && !side) return;
    const move =
      side === undefined ? { action: "pop", structure } : { action: "pop", structure, side };
    const { next, value } = removeFrom(state[structure], structure, side);
    submit(move, () => {
      setState((prev) => ({ ...prev, [structure]: next }));
      if (value !== null) setOutput((currentOutput) => [...currentOutput, value]);
    });
  };

  const capacity = useMemo(
    () => ({
      stack: puzzle.capacities.stack,
      queue: puzzle.capacities.queue,
      deque: puzzle.capacities.deque,
    }),
    [puzzle.capacities],
  );

  return (
    <div className="round-body stack">
      <div className="round-instructions">
        <div className="round-instructions__main">
          <span className="badge badge--accent">LIFO · FIFO · DEQUE</span>
          <p>
            Route each arriving item into a structure, then release items in the exact{" "}
            <strong>target output</strong> order.
          </p>
        </div>
        <div className="round-instructions__trail">
          <span className="muted">Next target</span>
          <span className={cn("target-next", nextTarget === null && "is-done")}>
            {nextTarget ?? "complete"}
          </span>
        </div>
      </div>

      <div className="stack__arrivals panel panel--inset">
        <div className="arrivals__now">
          <span className="eyebrow">On the conveyor</span>
          {current ? (
            <strong className={cn("arrival-card", pending && "is-pending")}>
              <small>item {current.id}</small>
              {current.value}
            </strong>
          ) : (
            <span className="arrival-card arrival-card--empty">empty</span>
          )}
        </div>
        <div className="arrivals__next">
          <span className="eyebrow">Up next</span>
          <div className="arrivals__row">
            {upcoming.length === 0 ? (
              <span className="muted">—</span>
            ) : (
              upcoming.map((item) => (
                <span key={item.id} className="arrival-mini">
                  {item.value}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="arrivals__target">
          <span className="eyebrow">Target output</span>
          <div className="output-row">
            {puzzle.targetOutput.map((value, index) => (
              <span
                key={`${value}-${index}`}
                className={cn(
                  "output-chip",
                  index < output.length && "is-done",
                  index === output.length && "is-next",
                )}
              >
                {index < output.length ? output[index] : value}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="structures">
        <section className="structure structure--stack">
          <header>
            <span className="structure__glyph">▤</span>
            <div>
              <h3>Stack</h3>
              <small>LIFO · top releases last in</small>
            </div>
            <span className="structure__count">
              {state.stack.length}/{capacity.stack}
            </span>
          </header>
          <div className="structure__body">
            <div className="stack-lane">
              {state.stack.length === 0 ? (
                <span className="stack-lane__empty">empty</span>
              ) : (
                [...state.stack].reverse().map((value, index) => (
                  <span
                    key={`${value}-${index}`}
                    className={cn("stack-block", index === 0 && "is-top")}
                  >
                    {value}
                    {index === 0 ? <small>top</small> : null}
                  </span>
                ))
              )}
            </div>
          </div>
          <div className="structure__actions">
            <button
              className="button button--ghost button--sm"
              onClick={() => route("stack")}
              disabled={disabled || pending || !current || state.stack.length >= capacity.stack}
            >
              Route here
            </button>
            <button
              className="button button--secondary button--sm"
              onClick={() => pop("stack")}
              disabled={disabled || pending || state.stack.length === 0}
            >
              Pop top
            </button>
          </div>
        </section>

        <section className="structure structure--queue">
          <header>
            <span className="structure__glyph">↔</span>
            <div>
              <h3>Queue</h3>
              <small>FIFO · front releases first in</small>
            </div>
            <span className="structure__count">
              {state.queue.length}/{capacity.queue}
            </span>
          </header>
          <div className="structure__body">
            <div className="lane">
              {state.queue.length === 0 ? (
                <span className="stack-lane__empty">empty</span>
              ) : (
                state.queue.map((value, index) => (
                  <span
                    key={`${value}-${index}`}
                    className={cn("lane-block", index === 0 && "is-front")}
                  >
                    {value}
                    {index === 0 ? <small>front</small> : null}
                  </span>
                ))
              )}
            </div>
          </div>
          <div className="structure__actions">
            <button
              className="button button--ghost button--sm"
              onClick={() => route("queue")}
              disabled={disabled || pending || !current || state.queue.length >= capacity.queue}
            >
              Route here
            </button>
            <button
              className="button button--secondary button--sm"
              onClick={() => pop("queue")}
              disabled={disabled || pending || state.queue.length === 0}
            >
              Pop front
            </button>
          </div>
        </section>

        <section className="structure structure--deque">
          <header>
            <span className="structure__glyph">⇤⇥</span>
            <div>
              <h3>Deque</h3>
              <small>Double-ended · choose an end</small>
            </div>
            <span className="structure__count">
              {state.deque.length}/{capacity.deque}
            </span>
          </header>
          <div className="structure__body">
            <div className="lane">
              {state.deque.length === 0 ? (
                <span className="stack-lane__empty">empty</span>
              ) : (
                state.deque.map((value, index) => (
                  <span key={`${value}-${index}`} className="lane-block">
                    {index === 0 ? <small>front</small> : null}
                    {value}
                    {index === state.deque.length - 1 ? <small>back</small> : null}
                  </span>
                ))
              )}
            </div>
          </div>
          <div className="structure__actions">
            <button
              className="button button--ghost button--sm"
              onClick={() => route("deque")}
              disabled={disabled || pending || !current || state.deque.length >= capacity.deque}
            >
              Route here
            </button>
            <button
              className="button button--secondary button--sm"
              onClick={() => pop("deque", "front")}
              disabled={disabled || pending || state.deque.length === 0}
            >
              Pop front
            </button>
            <button
              className="button button--secondary button--sm"
              onClick={() => pop("deque", "back")}
              disabled={disabled || pending || state.deque.length === 0}
            >
              Pop back
            </button>
          </div>
        </section>
      </div>

      <p className={cn("round-note", done && "is-success")}>
        {done
          ? "Target output complete — nice routing."
          : "The target is fixed. Only the structure you pop from and the end you choose are up to you."}
      </p>
    </div>
  );
}
