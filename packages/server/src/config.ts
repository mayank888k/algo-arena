import {
  LEADERBOARD_REFRESH_MS,
  MATCH_COUNTDOWN_MS,
  MAX_MESSAGE_BYTES,
  QUESTION_REVEAL_MS,
  SESSION_TTL_MS,
} from "@algo-arena/shared";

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
  /** Simultaneous sockets allowed per client IP. 0 disables the per-IP cap. */
  maxConnectionsPerIp: number;
  /** Outbound bytes queued to one socket before it is dropped as a slow consumer. 0 disables. */
  maxBufferedBytes: number;
  /**
   * Trust `X-Forwarded-For`. Enable only behind a proxy you control; otherwise a
   * client can spoof its address and dodge per-IP limits.
   */
  trustProxy: boolean;
  /** Number of trusted reverse proxies in front of the server (1 for most PaaS). */
  trustProxyHops: number;
  /** ws library hard limit; our JSON limit below is lower and friendlier. */
  maxPayloadBytes: number;
  maxJsonMessageBytes: number;
  heartbeatIntervalMs: number;
  authTimeoutMs: number;
  reconnectGraceMs: number;
  sessionTtlMs: number;
  roomIdleTimeoutMs: number;
  cleanupIntervalMs: number;
  /** Delay before question one begins after the lobby locks. */
  matchCountdownMs: number;
  /** How long the correct answer stays on screen between questions. */
  matchRevealMs: number;
  /** Test/tuning override for every question's time limit. Null uses the difficulty default. */
  matchQuestionTimeLimitMs: number | null;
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
  maxConnectionsPerIp: 50,
  maxBufferedBytes: 1024 * 1024,
  trustProxy: false,
  trustProxyHops: 1,
  maxPayloadBytes: 32 * 1024,
  maxJsonMessageBytes: MAX_MESSAGE_BYTES,
  heartbeatIntervalMs: 30_000,
  /** An unauthenticated socket is closed after this deadline (bounded resource use). */
  authTimeoutMs: 60_000,
  reconnectGraceMs: 30_000,
  sessionTtlMs: SESSION_TTL_MS,
  roomIdleTimeoutMs: 30 * MINUTE,
  cleanupIntervalMs: 30_000,
  matchCountdownMs: MATCH_COUNTDOWN_MS,
  matchRevealMs: QUESTION_REVEAL_MS,
  matchQuestionTimeLimitMs: null,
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

function boolFromEnv(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const raw = env[key]?.trim().toLowerCase();
  if (raw === undefined || raw === "") return fallback;
  if (raw === "1" || raw === "true" || raw === "yes" || raw === "on") return true;
  if (raw === "0" || raw === "false" || raw === "no" || raw === "off") return false;
  return fallback;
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
    maxConnections: intFromEnv(
      env,
      "MAX_CONNECTIONS",
      DEFAULT_SERVER_CONFIG.maxConnections,
      1,
      100_000,
    ),
    maxConnectionsPerIp: intFromEnv(
      env,
      "MAX_CONNECTIONS_PER_IP",
      DEFAULT_SERVER_CONFIG.maxConnectionsPerIp,
      0,
      10_000,
    ),
    maxBufferedBytes: intFromEnv(
      env,
      "MAX_BUFFERED_BYTES",
      DEFAULT_SERVER_CONFIG.maxBufferedBytes,
      0,
      64 * 1024 * 1024,
    ),
    trustProxy: boolFromEnv(env, "TRUST_PROXY", DEFAULT_SERVER_CONFIG.trustProxy),
    trustProxyHops: intFromEnv(
      env,
      "TRUST_PROXY_HOPS",
      DEFAULT_SERVER_CONFIG.trustProxyHops,
      1,
      10,
    ),
    authTimeoutMs: intFromEnv(
      env,
      "AUTH_TIMEOUT_MS",
      DEFAULT_SERVER_CONFIG.authTimeoutMs,
      1_000,
      600_000,
    ),
    matchCountdownMs: intFromEnv(
      env,
      "MATCH_COUNTDOWN_MS",
      DEFAULT_SERVER_CONFIG.matchCountdownMs,
      0,
      60_000,
    ),
    matchRevealMs: intFromEnv(
      env,
      "MATCH_REVEAL_MS",
      intFromEnv(env, "MATCH_ROUND_END_MS", DEFAULT_SERVER_CONFIG.matchRevealMs, 0, 60_000),
      0,
      60_000,
    ),
    matchQuestionTimeLimitMs:
      nullableIntFromEnv(env, "MATCH_QUESTION_TIME_LIMIT_MS", 1_000, 600_000) ??
      nullableIntFromEnv(env, "MATCH_ROUND_TIME_LIMIT_MS", 1_000, 600_000),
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
