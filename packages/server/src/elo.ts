export interface EloEntry {
  userId: string;
  rating: number;
  /** 1 = winner; equal placements count as a draw. */
  placement: number;
}

const DEFAULT_K = 32;
/** Ratings never fall below this floor. */
export const MIN_RATING = 100;

function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

/**
 * Multi-player Elo. Each player is compared pairwise with every opponent:
 * lower placement wins, equal placement draws. Deltas are rounded and then
 * adjusted so the table always sums to zero (no rating points are created).
 */
export function computeEloDeltas(entries: EloEntry[], k: number = DEFAULT_K): Map<string, number> {
  const deltas = new Map<string, number>();
  if (entries.length < 2 || k <= 0) {
    for (const entry of entries) deltas.set(entry.userId, 0);
    return deltas;
  }

  for (const entry of entries) {
    let expectedTotal = 0;
    let actualTotal = 0;
    for (const opponent of entries) {
      if (opponent.userId === entry.userId) continue;
      expectedTotal += expectedScore(entry.rating, opponent.rating);
      actualTotal +=
        entry.placement < opponent.placement ? 1 : entry.placement > opponent.placement ? 0 : 0.5;
    }
    const opponents = entries.length - 1;
    const raw = (k * (actualTotal - expectedTotal)) / opponents;
    deltas.set(entry.userId, Math.round(raw));
  }

  // Rounding can leave a few points on the table; remove them from the
  // strongest gainers so the rating pool stays zero-sum.
  let residual = [...deltas.values()].reduce((sum, delta) => sum + delta, 0);
  const ordered = [...entries].sort(
    (a, b) => (deltas.get(b.userId) ?? 0) - (deltas.get(a.userId) ?? 0),
  );
  let index = 0;
  while (residual !== 0 && ordered.length > 0) {
    const entry = ordered[index % ordered.length];
    if (!entry) break;
    const step = Math.sign(residual);
    deltas.set(entry.userId, (deltas.get(entry.userId) ?? 0) - step);
    residual -= step;
    index += 1;
  }

  return deltas;
}

export function applyEloDelta(rating: number, delta: number): number {
  return Math.max(MIN_RATING, rating + delta);
}
