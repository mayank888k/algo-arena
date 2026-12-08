/** Wire-protocol version. Bump whenever a message shape changes incompatibly. */
export const PROTOCOL_VERSION = 1;

export const GAME_NAME = "Algo Arena";

/** A match is exactly four players and five rounds. */
export const MAX_PLAYERS = 4;
export const ROUND_COUNT = 5;

/** Every player starts a match with three lives; a wrong move costs one. */
export const MAX_LIVES = 3;

/** Room codes are 6 uppercase alphanumeric characters (no ambiguous glyphs). */
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A disconnected player may rejoin with the same session for this long. */
export const RECONNECT_GRACE_MS = 30_000;

/** Display names are sanitized server-side before they are stored or broadcast. */
export const MAX_NAME_LENGTH = 24;

/** Guest sessions live for 24h; a socket may resume them until then. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/** Server closes an unauthenticated socket with this code after the auth timeout. */
export const WS_CLOSE_AUTH_TIMEOUT = 4001;
/** Server closes an older socket when a newer socket resumes the same session. */
export const WS_CLOSE_SESSION_REPLACED = 4002;

/** Largest JSON text accepted from a client. Enforced before parsing. */
export const MAX_MESSAGE_BYTES = 8 * 1024;

/** Public leaderboard size and cache lifetime (no per-request database scans). */
export const LEADERBOARD_SIZE = 100;
export const LEADERBOARD_REFRESH_MS = 45_000;

/** The five round kinds, in play order. */
export const ROUND_KINDS = ["maze", "stack", "tree", "dp", "sort"] as const;
export type RoundKind = (typeof ROUND_KINDS)[number];

export const SABOTAGE_TYPES = ["fogOfWar", "memoryLeak", "hintShield", "complexityTax"] as const;
export type SabotageType = (typeof SABOTAGE_TYPES)[number];

export type Topic = "graphs" | "stacks_queues" | "trees" | "dp" | "sorting";

export const ROUND_TOPICS: Record<RoundKind, Topic> = {
  maze: "graphs",
  stack: "stacks_queues",
  tree: "trees",
  dp: "dp",
  sort: "sorting",
};
