import { useCallback, useEffect, useState } from "react";

import type { MoveResultMessage } from "@algo-arena/shared";

export interface RoundMove {
  pending: boolean;
  submit(move: unknown, apply: (result: MoveResultMessage) => void): void;
}

/** Serializes one move at a time so a late result cannot apply to a newer move. */
export function useRoundMove(
  send: (move: unknown, onResult: (result: MoveResultMessage) => void) => void,
): RoundMove {
  const [pending, setPending] = useState(false);

  const submit = useCallback(
    (move: unknown, apply: (result: MoveResultMessage) => void) => {
      setPending(true);
      send(move, (result) => {
        setPending(false);
        if (result.ok) apply(result);
      });
    },
    [send],
  );

  // A disconnect can swallow the result; never leave the board locked forever.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), 7_000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return { pending, submit };
}
