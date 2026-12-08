import type { CSSProperties, ReactNode } from "react";

import type {
  DpPuzzle,
  MazePuzzle,
  MoveResultMessage,
  RoundStartMessage,
  SortPuzzle,
  StackPuzzle,
  TreePuzzle,
} from "@algo-arena/shared";

import type { ActiveEffect } from "../state/GameContext";
import { DpView } from "./DpView";
import { MazeView } from "./MazeView";
import { SortView } from "./SortView";
import { StackView } from "./StackView";
import { TreeView } from "./TreeView";
import { ROUND_META } from "../lib/game";
import { formatSeconds } from "../lib/format";
import { EyeIcon } from "../components/Icons";

export function RoundView({
  round,
  onMove,
  disabled,
  effects,
  serverNow,
}: {
  round: RoundStartMessage;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
  effects: ActiveEffect[];
  serverNow: number;
}) {
  const active = effects.filter((effect) => effect.endsAt > serverNow);
  const fog = active.find((effect) => effect.type === "fogOfWar");
  const hintsDisabled = active.some((effect) => effect.type === "hintShield");
  const meta = ROUND_META[round.kind];

  let body: ReactNode;
  switch (round.kind) {
    case "maze":
      body = (
        <MazeView
          key={round.roundId}
          puzzle={round.puzzle as unknown as MazePuzzle}
          onMove={onMove}
          disabled={disabled}
          hintsDisabled={hintsDisabled}
        />
      );
      break;
    case "stack":
      body = (
        <StackView
          key={round.roundId}
          puzzle={round.puzzle as unknown as StackPuzzle}
          onMove={onMove}
          disabled={disabled}
        />
      );
      break;
    case "tree":
      body = (
        <TreeView
          key={round.roundId}
          puzzle={round.puzzle as unknown as TreePuzzle}
          onMove={onMove}
          disabled={disabled}
          hintsDisabled={hintsDisabled}
        />
      );
      break;
    case "dp":
      body = (
        <DpView
          key={round.roundId}
          puzzle={round.puzzle as unknown as DpPuzzle}
          onMove={onMove}
          disabled={disabled}
          hintsDisabled={hintsDisabled}
        />
      );
      break;
    case "sort":
      body = (
        <SortView
          key={round.roundId}
          puzzle={round.puzzle as unknown as SortPuzzle}
          onMove={onMove}
          disabled={disabled}
        />
      );
      break;
    default:
      body = null;
  }

  return (
    <div
      className={`round-view round-view--${round.kind}`}
      style={{ "--accent": meta.accent } as CSSProperties}
    >
      {body}
      {fog ? (
        <div className="fog-overlay" aria-live="polite">
          <span className="fog-overlay__icon">
            <EyeIcon size={30} />
          </span>
          <strong>Fog of war</strong>
          <p>The puzzle is obscured for {formatSeconds(fog.endsAt - serverNow)}s. Keep going.</p>
        </div>
      ) : null}
    </div>
  );
}
