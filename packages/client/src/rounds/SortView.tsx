import { useState } from "react";

import type { MoveResultMessage, SortAlgorithm, SortPuzzle } from "@algo-arena/shared";

import { useRoundMove } from "./useRoundMove";
import { cn } from "../lib/format";

export function SortView({
  puzzle,
  onMove,
  disabled,
}: {
  puzzle: SortPuzzle;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
}) {
  const [chosen, setChosen] = useState<SortAlgorithm | null>(null);
  const [prediction, setPrediction] = useState<number[]>(() => [...puzzle.array]);
  const [selected, setSelected] = useState<number | null>(null);
  const [predicted, setPredicted] = useState(false);
  const { pending, submit } = useRoundMove(onMove);

  const max = Math.max(1, ...puzzle.array);

  function choose(algorithm: SortAlgorithm) {
    if (disabled || pending || chosen) return;
    submit({ action: "choose", algorithm }, () => setChosen(algorithm));
  }

  function swap(index: number) {
    if (predicted) return;
    if (selected === null) {
      setSelected(index);
      return;
    }
    if (selected === index) {
      setSelected(null);
      return;
    }
    setPrediction((current) => {
      const next = [...current];
      const first = next[selected];
      const second = next[index];
      if (first === undefined || second === undefined) return current;
      next[selected] = second;
      next[index] = first;
      return next;
    });
    setSelected(null);
  }

  function predict() {
    if (disabled || pending || !chosen || predicted) return;
    submit({ action: "predict", array: prediction }, () => setPredicted(true));
  }

  return (
    <div className="round-body sort">
      <div className="round-instructions">
        <div className="round-instructions__main">
          <span className="badge badge--accent">{puzzle.profileLabel}</span>
          <p>
            Choose the algorithm that fits this input. Then predict the array after{" "}
            <strong>
              {puzzle.steps} step{puzzle.steps === 1 ? "" : "s"}
            </strong>
            .
          </p>
        </div>
        <div className="round-instructions__trail">
          <span className="muted">Steps</span>
          <span className="value-next">{puzzle.steps}</span>
        </div>
      </div>

      <div className="sort__profile">
        <span className="eyebrow">Input profile</span>
        <strong>{puzzle.profileLabel}</strong>
        <div className="bars" aria-hidden="true">
          {puzzle.array.map((value, index) => (
            <span
              key={`${value}-${index}`}
              className="bars__bar"
              style={{ height: `${(value / max) * 100}%` }}
            >
              <small>{value}</small>
            </span>
          ))}
        </div>
        <div className="sort__array" aria-label="Input array">
          {puzzle.array.map((value, index) => (
            <span key={`${value}-${index}`}>{value}</span>
          ))}
        </div>
      </div>

      {!chosen ? (
        <section className="sort__choices">
          <p className="sort__prompt">
            Which algorithm is the best fit? The wrong choice costs a life and resets your streak.
          </p>
          <div className="algorithm-grid">
            {puzzle.options.map((option) => (
              <button
                key={option.id}
                className="algorithm-card"
                onClick={() => choose(option.id)}
                disabled={disabled || pending}
              >
                <span className="algorithm-card__glyph">
                  {option.id === "insertion" ? "⇥" : option.id === "merge" ? "⑃" : "◫"}
                </span>
                <strong>{option.label}</strong>
                <small>{option.complexity}</small>
                <span className="algorithm-card__cta">Choose</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="sort__predict">
          <div className="sort__predict-head">
            <div>
              <span className="eyebrow">Prediction phase</span>
              <h3>
                State after {puzzle.steps} step{puzzle.steps === 1 ? "" : "s"}
              </h3>
            </div>
            <span className="badge badge--accent">
              {puzzle.options.find((option) => option.id === chosen)?.label ?? chosen}
            </span>
          </div>

          <p className="sort__step-def">{puzzle.stepDefinition}</p>

          <div className="prediction" aria-label="Predicted array">
            {prediction.map((value, index) => (
              <button
                key={`${value}-${index}`}
                className={cn("prediction__chip", selected === index && "is-selected")}
                onClick={() => swap(index)}
                disabled={disabled || pending || predicted}
                aria-label={`Position ${index + 1}: ${value}`}
              >
                <small>{index + 1}</small>
                {value}
              </button>
            ))}
          </div>

          <div className="sort__predict-actions">
            <button
              className="button button--ghost"
              onClick={() => {
                setPrediction([...puzzle.array]);
                setSelected(null);
              }}
              disabled={disabled || pending || predicted}
            >
              Reset to input
            </button>
            <button
              className="button button--primary"
              onClick={predict}
              disabled={disabled || pending || predicted}
            >
              {predicted ? "Prediction accepted" : "Submit prediction"}
            </button>
          </div>
          <p className="round-note">
            {predicted
              ? "Prediction locked in."
              : "Tap two chips to swap them. Every algorithm moves more than one element per step."}
          </p>
        </section>
      )}
    </div>
  );
}
