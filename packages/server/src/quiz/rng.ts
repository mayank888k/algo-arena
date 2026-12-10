/** Deterministic pseudo-random helpers for seeded deck sampling. */

/** FNV-1a style hash; stable across processes and platforms. */
export function hashString(value: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

/** Small, fast, seedable generator (mulberry32). Returns floats in [0, 1). */
export function createRng(seed: string | number): () => number {
  let state = (typeof seed === "string" ? hashString(seed) : seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Fisher-Yates shuffle in place, using the supplied random source. */
export function shuffle<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const temporary = items[index] as T;
    items[index] = items[swap] as T;
    items[swap] = temporary;
  }
  return items;
}

/** Pick one random item from a non-empty list. */
export function pick<T>(items: readonly T[], random: () => number): T {
  const index = Math.floor(random() * items.length);
  return items[Math.min(items.length - 1, Math.max(0, index))] as T;
}
