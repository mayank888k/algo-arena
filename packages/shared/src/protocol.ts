import { z } from "zod";

import {
  LEADERBOARD_SIZE,
  MATCH_DIFFICULTIES,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  QUESTION_COUNT,
  QUIZ_DIFFICULTIES,
  QUIZ_TOPICS,
  ROOM_CODE_LENGTH,
} from "./constants.js";

/* -------------------------------------------------------------------------- */
/* Primitives                                                                  */
/* -------------------------------------------------------------------------- */

export const protocolVersionSchema = z.literal(PROTOCOL_VERSION);

export const quizTopicSchema = z.enum(QUIZ_TOPICS);
export const quizDifficultySchema = z.enum(QUIZ_DIFFICULTIES);
export const matchDifficultySchema = z.enum(MATCH_DIFFICULTIES);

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
  "not_enough_players",
  "question_not_active",
  "already_answered",
  "invalid_answer",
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

/* -------------------------------------------------------------------------- */
/* Public game shapes (safe to send to every client)                           */
/* -------------------------------------------------------------------------- */

export const roomPhaseSchema = z.enum([
  "lobby",
  "countdown",
  "playing",
  "reveal",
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
    correctCount: z.number().int().nonnegative(),
    /** True once this player has locked an answer for the active question. */
    answered: z.boolean(),
    placement: z.number().int().positive().nullable(),
  })
  .strict();
export type PublicPlayer = z.infer<typeof publicPlayerSchema>;

/** Metadata only: the prompt and options travel in `questionStart`. */
export const publicQuestionSchema = z
  .object({
    id: idSchema,
    /** Zero-based question index; the UI displays index + 1. */
    index: z.number().int().nonnegative(),
    topic: quizTopicSchema,
    difficulty: quizDifficultySchema,
    startsAt: timestampSchema,
    endsAt: timestampSchema,
    timeLimitMs: z.number().int().positive(),
  })
  .strict();
export type PublicQuestion = z.infer<typeof publicQuestionSchema>;

export const publicRoomSchema = z
  .object({
    code: z.string().length(ROOM_CODE_LENGTH),
    phase: roomPhaseSchema,
    /** Monotonic per-room counter so clients can discard stale snapshots. */
    revision: z.number().int().positive(),
    maxPlayers: z.literal(MAX_PLAYERS),
    players: z.array(publicPlayerSchema).max(MAX_PLAYERS),
    allReady: z.boolean(),
    difficulty: matchDifficultySchema,
    question: publicQuestionSchema.nullable(),
    questionIndex: z.number().int().nonnegative(),
    questionCount: z.literal(QUESTION_COUNT),
    createdAt: timestampSchema,
  })
  .strict();
export type PublicRoomState = z.infer<typeof publicRoomSchema>;

export const publicStandingSchema = z
  .object({
    playerId: idSchema,
    name: z.string().min(1).max(MAX_NAME_LENGTH),
    score: z.number().nonnegative(),
    correctCount: z.number().int().nonnegative(),
    placement: z.number().int().positive(),
  })
  .strict();
export type PublicStanding = z.infer<typeof publicStandingSchema>;

export const answerResultSchema = z
  .object({
    playerId: idSchema,
    /** Null when the player did not answer before the timer expired. */
    choiceIndex: z.number().int().min(0).max(3).nullable(),
    correct: z.boolean(),
    scoreDelta: z.number().nonnegative(),
    score: z.number().nonnegative(),
    streak: z.number().int().nonnegative(),
    correctCount: z.number().int().nonnegative(),
  })
  .strict();
export type AnswerResult = z.infer<typeof answerResultSchema>;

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
  .object({
    ...clientBase,
    type: z.literal("createRoom"),
    difficulty: matchDifficultySchema.optional(),
  })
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
  .object({
    ...clientBase,
    type: z.literal("quickMatch"),
    difficulty: matchDifficultySchema.optional(),
  })
  .strict();

export const setDifficultyMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("setDifficulty"),
    difficulty: matchDifficultySchema,
  })
  .strict();

export const readyMessageSchema = z
  .object({ ...clientBase, type: z.literal("ready"), ready: z.boolean() })
  .strict();

/** Host-only: starts the lobby's match without waiting for every seat to fill. */
export const startMatchMessageSchema = z
  .object({ ...clientBase, type: z.literal("startMatch") })
  .strict();

export const answerMessageSchema = z
  .object({
    ...clientBase,
    type: z.literal("answer"),
    questionId: idSchema,
    /** Index into the four options; the server never trusts a score. */
    choiceIndex: z.number().int().min(0).max(3),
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
  setDifficultyMessageSchema,
  readyMessageSchema,
  startMatchMessageSchema,
  answerMessageSchema,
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
    startsAt: timestampSchema,
    durationMs: z.number().int().nonnegative(),
  })
  .strict();

export const questionStartMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("questionStart"),
    questionId: idSchema,
    questionIndex: z.number().int().nonnegative(),
    questionCount: z.literal(QUESTION_COUNT),
    topic: quizTopicSchema,
    difficulty: quizDifficultySchema,
    prompt: z.string().min(1).max(400),
    /** Exactly four options. The correct index never leaves the server. */
    options: z.array(z.string().min(1).max(200)).length(4),
    startsAt: timestampSchema,
    endsAt: timestampSchema,
    timeLimitMs: z.number().int().positive(),
  })
  .strict();

export const answerAckMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("answerAck"),
    questionId: idSchema,
    choiceIndex: z.number().int().min(0).max(3),
  })
  .strict();

export const questionEndMessageSchema = z
  .object({
    ...serverBase,
    type: z.literal("questionEnd"),
    questionId: idSchema,
    questionIndex: z.number().int().nonnegative(),
    questionCount: z.literal(QUESTION_COUNT),
    topic: quizTopicSchema,
    difficulty: quizDifficultySchema,
    correctIndex: z.number().int().min(0).max(3),
    explanation: z.string().min(1).max(500),
    results: z.array(answerResultSchema).max(MAX_PLAYERS),
    standings: z.array(publicStandingSchema).max(MAX_PLAYERS),
    nextQuestionStartsAt: timestampSchema.nullable(),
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
  questionStartMessageSchema,
  answerAckMessageSchema,
  questionEndMessageSchema,
  matchEndMessageSchema,
  leaderboardMessageSchema,
  errorMessageSchema,
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type ServerMessageType = ServerMessage["type"];

export type SessionMessage = Extract<ServerMessage, { type: "session" }>;
export type RoomStateMessage = Extract<ServerMessage, { type: "roomState" }>;
export type ErrorMessage = Extract<ServerMessage, { type: "error" }>;
export type QuestionStartMessage = Extract<ServerMessage, { type: "questionStart" }>;
export type AnswerAckMessage = Extract<ServerMessage, { type: "answerAck" }>;
export type QuestionEndMessage = Extract<ServerMessage, { type: "questionEnd" }>;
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
