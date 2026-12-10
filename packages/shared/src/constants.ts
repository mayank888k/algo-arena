/** Wire-protocol version. Bump whenever a message shape changes incompatibly. */
export const PROTOCOL_VERSION = 2;

export const GAME_NAME = "Algo Arena";

/** Every match is twenty questions. A room starts once two players are ready. */
export const MIN_PLAYERS = 2;
/** Lobby seat ceiling; the match starts with however many are ready (2+). */
export const MAX_PLAYERS = 8;
export const QUESTION_COUNT = 20;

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

/** The six subjects every match can draw from. */
export const QUIZ_TOPICS = ["dsa", "databases", "sql", "networks", "os", "agentic_ai"] as const;
export type QuizTopic = (typeof QUIZ_TOPICS)[number];

export const QUIZ_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

/** Mixed is the default; a host may lock the lobby to one fixed level. */
export const MATCH_DIFFICULTIES = ["mixed", ...QUIZ_DIFFICULTIES] as const;
export type MatchDifficulty = (typeof MATCH_DIFFICULTIES)[number];
export const DEFAULT_MATCH_DIFFICULTY: MatchDifficulty = "mixed";

/** Server-authoritative answer window. Easy questions give less reading time. */
export const QUESTION_TIME_LIMITS_MS: Record<QuizDifficulty, number> = {
  easy: 12_000,
  medium: 15_000,
  hard: 18_000,
};

/** How long the correct answer and explanation stay on screen between questions. */
export const QUESTION_REVEAL_MS = 5_000;

/** Initial "get ready" countdown before question one. */
export const MATCH_COUNTDOWN_MS = 3_000;
