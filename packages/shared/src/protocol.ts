import { z } from "zod";

import {
  LEADERBOARD_SIZE,
  MAX_LIVES,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  ROOM_CODE_LENGTH,
  ROUND_KINDS,
  SABOTAGE_TYPES,
} from "./constants.js";

/* -------------------------------------------------------------------------- */
/* Primitives                                                                  */
/* -------------------------------------------------------------------------- */

export const protocolVersionSchema = z.literal(PROTOCOL_VERSION);

export const roundKindSchema = z.enum(ROUND_KINDS);
export const sabotageTypeSchema = z.enum(SABOTAGE_TYPES);

/** Stable machine-readable error codes shared by client and server. */
export const ERROR_CODES = [
  "bad_message",
  "unsupported_version",
  "not_authenticated",
  "already_authenticated",
  "auth_failed",
  "session_expired",
  "rate_limited",
  "message_too_large",
  "room_not_found",
  "room_full",
  "room_in_progress",
  "already_in_room",
  "not_in_room",
  "not_host",
  "round_not_active",
  "invalid_move",
  "sabotage_unavailable",
  "sabotage_blocked",
  "email_taken",
  "invalid_credentials",
  "weak_password",
  "room_closed",
  "internal",
] as const;
export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

const idSchema = z.string().min(1).max(64);
const timestampSchema = z.number().int().nonnegative();
const shortTextSchema = z.string().min(1).max(200);

/* -------------------------------------------------------------------------- */
/* Public game shapes (safe to send to every client)                           */
/* -------------------------------------------------------------------------- */

export const roomPhaseSchema = z.enum([
  "lobby",
  "countdown",
  "playing",
  "roundEnd",
  "matchEnd",
  "closed",
]);
export type RoomPhase = z.infer<typeof roomPhaseSchema>;

export const publicPlayerSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1).max(MAX_NAME_LENGTH),
    isGuest: z.boolean(),
    ready: z.boolean(),
    connected: z.boolean(),
    isHost: z.boolean(),
    score: z.number().nonnegative(),
    streak: z.number().int().nonnegative(),
    lives: z.number().int().min(0).max(MAX_LIVES),
    placement: z.number().int().positive().nullable(),
  })
  .strict();
export type PublicPlayer = z.infer<typeof publicPlayerSchema>;

export const publicRoundSchema = z
  .object({
    id: idSchema,
    /** Zero-based round index; the UI displays index + 1. */
    index: z.number().int().nonnegative(),
    kind: roundKindSchema,
    startsAt: timestampSchema,
    endsAt: timestampSchema,
    timeLimitMs: z.number().int().positive(),
  })
  .strict();
export type PublicRound = z.infer<typeof publicRoundSchema>;

export const publicRoomSchema = z
  .object({
    code: z.string().length(ROOM_CODE_LENGTH),
    phase: roomPhaseSchema,
    /** Monotonic per-room counter so clients can discard stale snapshots. */
    revision: z.number().int().positive(),
    maxPlayers: z.literal(MAX_PLAYERS),
    players: z.array(publicPlayerSchema).max(MAX_PLAYERS),
    allReady: z.boolean(),
    round: publicRoundSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type PublicRoomState = z.infer<typeof publicRoomSchema>;

export const publicStandingSchema = z
  .object({
    playerId: idSchema,
    name: z.string().min(1).max(MAX_NAME_LENGTH),
    score: z.number().nonnegative(),
    placement: z.number().int().positive(),
  })
  .strict();
export type PublicStanding = z.infer<typeof publicStandingSchema>;

/* -------------------------------------------------------------------------- */
/* Client -> server                                                            */
/* -------------------------------------------------------------------------- */

const clientBase = {
  v: protocolVersionSchema,
  requestId: z.string().min(1).max(64).optional(),
};

export const authMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("auth"),
    /** Reconnect token issued by the server (JWT guest or account session). */
    token: z.string().min(1).max(2048).optional(),
    /**
     * Guest display name. With an email and password it registers an account;
     * without credentials it starts a guest session.
     */
    name: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
    email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address").optional(),
    /** Plain text only in transit; hashed with bcrypt before storage. */
    password: z.string().min(1).max(72).optional(),
  })
  .strict();

export const createRoomMessageSchema = z
  .object({ ...clientBase, type: z.literal("createRoom") })
  .strict();

export const joinRoomMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("joinRoom"),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{6}$/, "Room codes are 6 letters or digits")
      .transform((code) => code.toUpperCase()),
  })
  .strict();

export const quickMatchMessageSchema = z
  .object({ ...clientBase, type: z.literal("quickMatch") })
  .strict();

export const readyMessageSchema = z
  .object({ ...clientBase, type: z.literal("ready"), ready: z.boolean() })
  .strict();

export const submitMoveMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("submitMove"),
    roundId: idSchema,
    /** Validated per round engine on the server; never trusted as a score. */
    move: z.unknown(),
  })
  .strict();

export const useSabotageMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("useSabotage"),
    sabotageType: sabotageTypeSchema,
    targetId: idSchema,
  })
  .strict();

export const leaveMessageSchema = z.object({ ...clientBase, type: z.literal("leave") }).strict();

/** Requests the cached public leaderboard plus the caller's own standing. */
export const leaderboardRequestMessageSchema = z
  .object({ ...clientBase, type: z.literal("leaderboard") })
  .strict();

export const clientMessageSchema = z.discriminatedUnion("type", [
  authMessageSchema,
  createRoomMessageSchema,
  joinRoomMessageSchema,
  quickMatchMessageSchema,
  readyMessageSchema,
  submitMoveMessageSchema,
  useSabotageMessageSchema,
  leaveMessageSchema,
  leaderboardRequestMessageSchema,
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientMessageInput = z.input<typeof clientMessageSchema>;
export type ClientMessageType = ClientMessage["type"];

/* -------------------------------------------------------------------------- */
/* Server -> client                                                            */
/* -------------------------------------------------------------------------- */

const serverBase = { v: protocolVersionSchema };

export const sessionMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("session"),
    token: z.string().min(1).max(2048),
    user: z
      .object({
        id: idSchema,
        name: z.string().min(1).max(MAX_NAME_LENGTH),
        isGuest: z.boolean(),
        /** Current Elo rating; guests start at 1200 but are not persisted. */
        rating: z.number().nonnegative(),
      })
      .strict(),
    expiresAt: timestampSchema,
  })
  .strict();

export const roomStateMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("roomState"),
    room: publicRoomSchema.nullable(),
    serverTime: timestampSchema,
  })
  .strict();

export const countdownMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("countdown"),
    roundIndex: z.number().int().nonnegative(),
    startsAt: timestampSchema,
    durationMs: z.number().int().nonnegative(),
  })
  .strict();

export const roundStartMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("roundStart"),
    roundId: idSchema,
    roundIndex: z.number().int().nonnegative(),
    kind: roundKindSchema,
    /** Public puzzle data only. Seeds and solutions never leave the server. */
    puzzle: z.record(z.string(), z.unknown()),
    startsAt: timestampSchema,
    endsAt: timestampSchema,
    timeLimitMs: z.number().int().positive(),
  })
  .strict();

export const moveResultMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("moveResult"),
    roundId: idSchema,
    ok: z.boolean(),
    reason: shortTextSchema.optional(),
    explanation: z.string().min(1).max(500).optional(),
    lifeLost: z.boolean().optional(),
    scoreDelta: z.number().optional(),
  })
  .strict();

export const scorePlayerSchema = z
  .object({
    id: idSchema,
    score: z.number().nonnegative(),
    roundScore: z.number().nonnegative(),
    streak: z.number().int().nonnegative(),
    delta: z.number(),
  })
  .strict();

export const scoreUpdateMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("scoreUpdate"),
    players: z.array(scorePlayerSchema).max(MAX_PLAYERS),
    reason: shortTextSchema.optional(),
  })
  .strict();

export const sabotageAppliedMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("sabotageApplied"),
    sabotageType: sabotageTypeSchema,
    byId: idSchema,
    targetId: idSchema,
    endsAt: timestampSchema,
  })
  .strict();

export const roundEndMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("roundEnd"),
    roundId: idSchema,
    roundIndex: z.number().int().nonnegative(),
    kind: roundKindSchema,
    standings: z.array(publicStandingSchema).max(MAX_PLAYERS),
    nextRoundStartsAt: timestampSchema.nullable(),
  })
  .strict();

export const matchEndMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("matchEnd"),
    standings: z.array(publicStandingSchema).max(MAX_PLAYERS),
    ratingDeltas: z
      .array(
        z
          .object({
            playerId: idSchema,
            delta: z.number(),
          })
          .strict(),
      )
      .max(MAX_PLAYERS),
  })
  .strict();

export const leaderboardEntrySchema = z
  .object({
    playerId: idSchema,
    name: z.string().min(1).max(MAX_NAME_LENGTH),
    /** 1-based rank; ties share a rank. */
    rank: z.number().int().positive(),
    rating: z.number().nonnegative(),
    gamesPlayed: z.number().int().nonnegative(),
    wins: z.number().int().nonnegative(),
  })
  .strict();
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const leaderboardMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("leaderboard"),
    /** Top registered players, already ranked and sorted. */
    entries: z.array(leaderboardEntrySchema).max(LEADERBOARD_SIZE),
    /** The caller's rank even when outside the top 100; null for guests. */
    you: leaderboardEntrySchema.nullable(),
    refreshedAt: timestampSchema,
    nextRefreshAt: timestampSchema,
  })
  .strict();

export const errorMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("error"),
    code: errorCodeSchema,
    message: z.string().min(1).max(300),
    requestId: z.string().min(1).max(64).optional(),
    details: z.array(z.string().max(200)).max(8).optional(),
    serverVersion: z.number().int().positive().optional(),
  })
  .strict();

export const serverMessageSchema = z.discriminatedUnion("type", [
  sessionMessageSchema,
  roomStateMessageSchema,
  countdownMessageSchema,
  roundStartMessageSchema,
  moveResultMessageSchema,
  scoreUpdateMessageSchema,
  sabotageAppliedMessageSchema,
  roundEndMessageSchema,
  matchEndMessageSchema,
  leaderboardMessageSchema,
  errorMessageSchema,
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type ServerMessageType = ServerMessage["type"];

export type SessionMessage = Extract<ServerMessage, { type: "session" }>;
export type RoomStateMessage = Extract<ServerMessage, { type: "roomState" }>;
export type ErrorMessage = Extract<ServerMessage, { type: "error" }>;
export type RoundStartMessage = Extract<ServerMessage, { type: "roundStart" }>;
export type MoveResultMessage = Extract<ServerMessage, { type: "moveResult" }>;
export type ScoreUpdateMessage = Extract<ServerMessage, { type: "scoreUpdate" }>;
export type SabotageAppliedMessage = Extract<ServerMessage, { type: "sabotageApplied" }>;
export type RoundEndMessage = Extract<ServerMessage, { type: "roundEnd" }>;
export type MatchEndMessage = Extract<ServerMessage, { type: "matchEnd" }>;
export type CountdownMessage = Extract<ServerMessage, { type: "countdown" }>;
export type LeaderboardMessage = Extract<ServerMessage, { type: "leaderboard" }>;

/* -------------------------------------------------------------------------- */
/* Parsing helpers                                                             */
/* -------------------------------------------------------------------------- */

export type ProtocolParseResult<T> =
  { ok: true; data: T } | { ok: false; error: "invalid_message"; details: string[] };

function formatIssues(error: z.ZodError): string[] {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "message"}: ${issue.message}`);
}

export function parseClientMessage(input: unknown): ProtocolParseResult<ClientMessage> {
  const result = clientMessageSchema.safeParse(input);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return { ok: false, error: "invalid_message", details: formatIssues(result.error) };
}

export function parseServerMessage(input: unknown): ProtocolParseResult<ServerMessage> {
  const result = serverMessageSchema.safeParse(input);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return { ok: false, error: "invalid_message", details: formatIssues(result.error) };
}

export type JsonParseResult = { ok: true; value: unknown } | { ok: false; error: "invalid_json" };

export function parseJsonMessage(text: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, error: "invalid_json" };
  }
}

/** Read `v` from an untrusted envelope without validating the rest. */
export function readEnvelopeVersion(input: unknown): number | null {
  if (typeof input !== "object" || input === null || !("v" in input)) return null;
  const version = (input as { v: unknown }).v;
  return typeof version === "number" && Number.isInteger(version) ? version : null;
}

/** Read `requestId` from an untrusted envelope so errors can be correlated. */
export function readRequestId(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null || !("requestId" in input)) return undefined;
  const requestId = (input as { requestId: unknown }).requestId;
  return typeof requestId === "string" && requestId.length > 0 && requestId.length <= 64
    ? requestId
    : undefined;
}
