import { LEADERBOARD_REFRESH_MS, MAX_MESSAGE_BYTES, SESSION_TTL_MS } from "@algo-arena/shared";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface RateLimitConfig {
  /** Per-connection burst for all client messages. */
  messageBurst: number;
  messageRefillPerMs: number;
  /** Auth attempts per IP. */
  authBurst: number;
  authRefillPerMs: number;
  /** Rooms a session may create (including quickMatch-created rooms). */
  createRoomBurst: number;
  createRoomRefillPerMs: number;
  /** Rooms a session may join. */
  joinRoomBurst: number;
  joinRoomRefillPerMs: number;
}

export interface ServerConfig {
  host: string;
  port: number;
  wsPath: string;
  /** Empty means "allow any origin" (local dev). Set CLIENT_ORIGIN in production. */
  clientOrigins: string[];
  maxConnections: number;
  /** ws library hard limit; our JSON limit below is lower and friendlier. */
  maxPayloadBytes: number;
  maxJsonMessageBytes: number;
  heartbeatIntervalMs: number;
  authTimeoutMs: number;
  reconnectGraceMs: number;
  sessionTtlMs: number;
  roomIdleTimeoutMs: number;
  cleanupIntervalMs: number;
  /** Delay before each round turns from countdown to playing. */
  matchCountdownMs: number;
  /** How long standings stay on screen between rounds. */
  matchRoundEndMs: number;
  /** Test/tuning override for every round's time limit. Null uses the engine default. */
  matchRoundTimeLimitMs: number | null;
  /** HS256 signing secret. Empty means "generate an ephemeral secret" (dev only). */
  jwtSecret: string;
  /** Atlas connection string. Empty runs the in-memory persistence fallback. */
  mongodbUri: string;
  mongodbDbName: string;
  bcryptRounds: number;
  /** Leaderboard cache lifetime; refreshed in the background and on demand. */
  leaderboardRefreshMs: number;
  logLevel: LogLevel;
  rateLimits: RateLimitConfig;
}

const MINUTE = 60_000;

export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  host: "0.0.0.0",
  port: 8080,
  wsPath: "/ws",
  clientOrigins: [],
  maxConnections: 1_000,
  maxPayloadBytes: 32 * 1024,
  maxJsonMessageBytes: MAX_MESSAGE_BYTES,
  heartbeatIntervalMs: 30_000,
  authTimeoutMs: 10_000,
  reconnectGraceMs: 30_000,
  sessionTtlMs: SESSION_TTL_MS,
  roomIdleTimeoutMs: 30 * MINUTE,
  cleanupIntervalMs: 30_000,
  matchCountdownMs: 3_000,
  matchRoundEndMs: 4_000,
  matchRoundTimeLimitMs: null,
  jwtSecret: "",
  mongodbUri: "",
  mongodbDbName: "algo_arena",
  bcryptRounds: 10,
  leaderboardRefreshMs: LEADERBOARD_REFRESH_MS,
  logLevel: "info",
  rateLimits: {
    messageBurst: 40,
    messageRefillPerMs: 25 / 1_000,
    authBurst: 10,
    authRefillPerMs: 10 / MINUTE,
    createRoomBurst: 5,
    createRoomRefillPerMs: 5 / MINUTE,
    joinRoomBurst: 30,
    joinRoomRefillPerMs: 30 / MINUTE,
  },
};

function intFromEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function nullableIntFromEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  min: number,
  max: number,
): number | null {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function logLevelFromEnv(env: NodeJS.ProcessEnv): LogLevel {
  const raw = env.LOG_LEVEL?.trim().toLowerCase();
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error" || raw === "silent") {
    return raw;
  }
  return DEFAULT_SERVER_CONFIG.logLevel;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const origins = (env.CLIENT_ORIGIN ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);

  const wsPathRaw = env.WS_PATH?.trim() || DEFAULT_SERVER_CONFIG.wsPath;
  const wsPath = wsPathRaw.startsWith("/") ? wsPathRaw : `/${wsPathRaw}`;

  return {
    ...DEFAULT_SERVER_CONFIG,
    host: env.HOST?.trim() || DEFAULT_SERVER_CONFIG.host,
    port: intFromEnv(env, "PORT", DEFAULT_SERVER_CONFIG.port, 0, 65_535),
    wsPath,
    clientOrigins: origins,
    matchCountdownMs: intFromEnv(
      env,
      "MATCH_COUNTDOWN_MS",
      DEFAULT_SERVER_CONFIG.matchCountdownMs,
      0,
      60_000,
    ),
    matchRoundEndMs: intFromEnv(
      env,
      "MATCH_ROUND_END_MS",
      DEFAULT_SERVER_CONFIG.matchRoundEndMs,
      0,
      60_000,
    ),
    matchRoundTimeLimitMs: nullableIntFromEnv(env, "MATCH_ROUND_TIME_LIMIT_MS", 1_000, 600_000),
    jwtSecret: env.JWT_SECRET?.trim() ?? "",
    mongodbUri: env.MONGODB_URI?.trim() ?? "",
    mongodbDbName: env.MONGODB_DB?.trim() || DEFAULT_SERVER_CONFIG.mongodbDbName,
    bcryptRounds: intFromEnv(env, "BCRYPT_ROUNDS", DEFAULT_SERVER_CONFIG.bcryptRounds, 4, 15),
    leaderboardRefreshMs: intFromEnv(
      env,
      "LEADERBOARD_REFRESH_MS",
      DEFAULT_SERVER_CONFIG.leaderboardRefreshMs,
      1_000,
      600_000,
    ),
    logLevel: logLevelFromEnv(env),
  };
}

/** Merge partial overrides (used heavily by tests) including nested rate limits. */
export function resolveServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    ...DEFAULT_SERVER_CONFIG,
    ...overrides,
    rateLimits: {
      ...DEFAULT_SERVER_CONFIG.rateLimits,
      ...overrides.rateLimits,
    },
  };
}
