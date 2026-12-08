/** Wire-protocol version. Bump whenever a message shape changes incompatibly. */
export const PROTOCOL_VERSION = 1;

export const GAME_NAME = "Algo Arena";

/** A match is exactly four players and five rounds. */
export const MAX_PLAYERS = 4;
export const ROUND_COUNT = 5;

/** Room codes are 6 uppercase alphanumeric characters (no ambiguous glyphs). */
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A disconnected player may rejoin with the same session for this long. */
export const RECONNECT_GRACE_MS = 30_000;
