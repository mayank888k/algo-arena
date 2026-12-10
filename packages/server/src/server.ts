import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";

import bcrypt from "bcryptjs";

import {
  GAME_NAME,
  PROTOCOL_VERSION,
  WS_CLOSE_AUTH_TIMEOUT,
  WS_CLOSE_SESSION_REPLACED,
  parseClientMessage,
  parseJsonMessage,
  readEnvelopeVersion,
  readRequestId,
} from "@algo-arena/shared";
import type { ClientMessage, ServerMessage } from "@algo-arena/shared";
import { WebSocketServer } from "ws";
import type { RawData, WebSocket } from "ws";

import type { ServerConfig } from "./config.js";
import { resolveServerConfig } from "./config.js";
import { Connection } from "./connection.js";
import { LeaderboardService } from "./leaderboard.js";
import { createLogger } from "./log.js";
import type { Logger } from "./log.js";
import { MatchManager } from "./matchManager.js";
import type { DeckFactory, MatchCompletion } from "./matchManager.js";
import { sanitizeDisplayName } from "./names.js";
import { createPersistence, DuplicateEmailError } from "./persistence.js";
import type { MatchRecord, Persistence, RatingUpdate } from "./persistence.js";
import { KeyedRateLimiter } from "./rateLimiter.js";
import { DEFAULT_RATING, canStartMatch, snapshotRoom } from "./room.js";
import type { Room } from "./room.js";
import { RoomManager } from "./roomManager.js";
import type { Identity, RoomClosedReason } from "./roomManager.js";
import { SessionStore } from "./sessionStore.js";
import type { Session, SessionPrincipal } from "./sessionStore.js";
import { TokenService } from "./token.js";

export interface GameServer {
  readonly httpServer: HttpServer;
  readonly wss: WebSocketServer;
  readonly roomManager: RoomManager;
  readonly matchManager: MatchManager;
  readonly sessions: SessionStore;
  readonly persistence: Persistence;
  readonly leaderboard: LeaderboardService;
  readonly logger: Logger;
  readonly config: ServerConfig;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
  /** Resolve once every in-flight match write has finished (used by tests/shutdown). */
  flushWrites(): Promise<void>;
  get connectionCount(): number;
}

export interface GameServerOverrides extends Partial<ServerConfig> {
  logger?: Logger;
  persistence?: Persistence;
  /** Test hook: inject a deterministic deck instead of seeded sampling. */
  matchDeckFactory?: DeckFactory;
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function clientIp(req: IncomingMessage, trustProxy: boolean, hops: number): string {
  // Rate limiting only; spoofing this header cannot corrupt game state.
  if (trustProxy) {
    const forwarded = headerValue(req.headers["x-forwarded-for"]);
    if (forwarded) {
      const parts = forwarded
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      if (parts.length > 0) {
        // The right-most hop is the address appended by the proxy closest to us.
        const index = Math.max(0, parts.length - Math.max(1, hops));
        return parts[index] ?? parts[parts.length - 1] ?? "unknown";
      }
    }
  }
  return req.socket.remoteAddress || "unknown";
}

function rawDataToBuffer(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  if (Buffer.isBuffer(data)) return data;
  return Buffer.from(data);
}

/** Minimum password length enforced by the server (schema allows up to 72 bytes). */
const MIN_PASSWORD_LENGTH = 8;

/** Creates the authoritative HTTP + WS server without listening. */
export function createGameServer(overrides: GameServerOverrides = {}): GameServer {
  const {
    logger: providedLogger,
    persistence: providedPersistence,
    matchDeckFactory,
    ...configOverrides
  } = overrides;
  const config = resolveServerConfig(configOverrides);
  const logger = providedLogger ?? createLogger(config.logLevel);

  const persistence =
    providedPersistence ??
    createPersistence({
      mongodbUri: config.mongodbUri,
      mongodbDbName: config.mongodbDbName,
    });
  const tokenService = new TokenService({
    // An ephemeral dev secret keeps local runs working; production sets JWT_SECRET.
    secret: config.jwtSecret || randomBytes(48).toString("hex"),
    ttlMs: config.sessionTtlMs,
  });
  const sessions = new SessionStore({
    ttlMs: config.sessionTtlMs,
    tokenIssuer: (principal) => tokenService.sign(principal),
  });
  const leaderboard = new LeaderboardService({
    persistence,
    logger,
    refreshMs: config.leaderboardRefreshMs,
  });

  const httpServer = createServer(handleHttpRequest);
  // Tight defaults: slowloris-style clients cannot pin a socket for minutes.
  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 15_000;
  httpServer.keepAliveTimeout = 5_000;
  const wss = new WebSocketServer({ noServer: true, maxPayload: config.maxPayloadBytes });
  const sockets = new Set<Connection>();
  const connections = new Map<string, Connection>();
  const connectionsByIp = new Map<string, number>();
  const pendingWrites = new Set<Promise<void>>();

  function releaseIp(ip: string): void {
    const count = connectionsByIp.get(ip);
    if (count === undefined) return;
    if (count <= 1) connectionsByIp.delete(ip);
    else connectionsByIp.set(ip, count - 1);
  }

  const authLimiter = new KeyedRateLimiter({
    capacity: config.rateLimits.authBurst,
    refillPerMs: config.rateLimits.authRefillPerMs,
    ttlMs: 10 * 60_000,
  });

  const matchManager = new MatchManager(
    {
      countdownMs: config.matchCountdownMs,
      revealMs: config.matchRevealMs,
      questionTimeLimitMs: config.matchQuestionTimeLimitMs,
      deckFactory: matchDeckFactory,
    },
    {
      send(userId, message) {
        connections.get(userId)?.send(message);
      },
      broadcast(room, message) {
        for (const player of room.players.values()) {
          if (!player.connected) continue;
          connections.get(player.userId)?.send(message);
        }
      },
      roomChanged(room) {
        broadcastRoomState(room);
      },
      onMatchComplete(result) {
        persistMatch(result);
      },
    },
  );

  const roomManager = new RoomManager({
    reconnectGraceMs: config.reconnectGraceMs,
    roomIdleTimeoutMs: config.roomIdleTimeoutMs,
    hooks: {
      onRoomState(room) {
        broadcastRoomState(room);
      },
      onPlayerRemoved(room, userId) {
        matchManager.handlePlayerRemoved(room, userId);
      },
      onRoomClosed(code, memberIds, reason: RoomClosedReason) {
        matchManager.handleRoomClosed(code);
        logger.debug("room_closed", { code, members: memberIds.length, reason });
        for (const userId of memberIds) {
          connections.get(userId)?.send(roomStateMessage(null));
        }
      },
    },
  });

  function roomStateMessage(room: Room | null): ServerMessage {
    return {
      v: PROTOCOL_VERSION,
      type: "roomState",
      room: room ? snapshotRoom(room, Date.now()) : null,
      serverTime: Date.now(),
    };
  }

  function broadcastRoomState(room: Room): void {
    const message = roomStateMessage(room);
    for (const player of room.players.values()) {
      if (!player.connected) continue;
      connections.get(player.userId)?.send(message);
    }
  }

  function sendRoomState(conn: Connection, room: Room | null): void {
    conn.send(roomStateMessage(room));
  }

  /**
   * Persist one finished match: one match insert plus one ratings bulkWrite.
   * Registered accounts only — guests appear in match history but keep no rating.
   */
  function persistMatch(result: MatchCompletion): void {
    // Keep registered sessions in step so a follow-up match uses the new rating.
    for (const player of result.players) {
      if (player.isGuest) continue;
      const session = sessions.getByUserId(player.userId);
      if (session) session.rating = player.ratingAfter;
    }

    const ratingUpdates: RatingUpdate[] = result.players
      .filter((player) => !player.isGuest)
      .map((player) => ({
        userId: player.userId,
        rating: player.ratingAfter,
        win: player.placement === 1,
        updatedAt: result.endedAt,
      }));

    const match: MatchRecord = {
      matchId: `${result.roomCode}-${result.startedAt}-${randomUUID()}`,
      roomCode: result.roomCode,
      startedAt: result.startedAt,
      endedAt: result.endedAt,
      questions: result.questions.map((question) => ({ ...question })),
      players: result.players.map((player) => ({
        userId: player.userId,
        name: player.name,
        isGuest: player.isGuest,
        score: player.score,
        correctCount: player.correctCount,
        placement: player.placement,
        ratingBefore: player.ratingBefore,
        ratingAfter: player.ratingAfter,
        delta: player.delta,
      })),
    };

    const write = persistence
      .recordMatch(match, ratingUpdates)
      .then(() => {
        // Ratings changed: let the next leaderboard request reload the page.
        leaderboard.markDirty();
      })
      .catch((error: unknown) => {
        logger.error("match_persist_failed", {
          code: result.roomCode,
          error: error instanceof Error ? error.message : "unknown",
        });
      })
      .then(() => undefined);
    pendingWrites.add(write);
    void write.finally(() => pendingWrites.delete(write));
  }

  async function flushWrites(): Promise<void> {
    while (pendingWrites.size > 0) {
      await Promise.allSettled([...pendingWrites]);
    }
  }

  function isOriginAllowed(origin: string | undefined): boolean {
    if (!origin) return true;
    if (config.clientOrigins.length === 0) return true;
    return config.clientOrigins.includes(origin);
  }

  function applyCors(req: IncomingMessage, res: ServerResponse): void {
    const origin = headerValue(req.headers.origin);
    if (origin && isOriginAllowed(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "Origin");
    }
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type,authorization");
  }

  function jsonResponse(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(body));
  }

  function applySecurityHeaders(res: ServerResponse): void {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
  }

  function handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
    applySecurityHeaders(res);
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "GET" && url.pathname === "/health") {
      jsonResponse(res, 200, {
        ok: true,
        game: GAME_NAME,
        protocol: PROTOCOL_VERSION,
        serverTime: Date.now(),
        uptimeMs: Math.round(process.uptime() * 1_000),
        rooms: roomManager.stats(),
        matches: matchManager.stats(),
        sessions: sessions.size,
        connections: sockets.size,
        limits: {
          maxConnections: config.maxConnections,
          maxConnectionsPerIp: config.maxConnectionsPerIp,
          maxBufferedBytes: config.maxBufferedBytes,
        },
        leaderboard: leaderboard.stats(),
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/") {
      jsonResponse(res, 200, {
        ok: true,
        game: GAME_NAME,
        protocol: PROTOCOL_VERSION,
        websocket: config.wsPath,
      });
      return;
    }
    jsonResponse(res, 404, { ok: false, error: "not_found" });
  }

  httpServer.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== config.wsPath) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }
    if (!isOriginAllowed(headerValue(req.headers.origin))) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }
    if (sockets.size >= config.maxConnections) {
      socket.write(
        "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
      );
      socket.destroy();
      return;
    }
    const ip = clientIp(req, config.trustProxy, config.trustProxyHops);
    if (
      config.maxConnectionsPerIp > 0 &&
      (connectionsByIp.get(ip) ?? 0) >= config.maxConnectionsPerIp
    ) {
      socket.write(
        "HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nRetry-After: 30\r\nContent-Length: 0\r\n\r\n",
      );
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const ip = clientIp(req, config.trustProxy, config.trustProxyHops);
    connectionsByIp.set(ip, (connectionsByIp.get(ip) ?? 0) + 1);
    const conn = new Connection(ws, {
      ip,
      rateLimits: config.rateLimits,
      maxBufferedBytes: config.maxBufferedBytes,
      onSlowConsumer(connection) {
        logger.warn("slow_consumer_disconnected", { connectionId: connection.id });
      },
    });
    sockets.add(conn);

    const authTimer = setTimeout(() => {
      if (conn.session) return;
      conn.sendError("auth_failed", "Authentication timed out.");
      conn.close(WS_CLOSE_AUTH_TIMEOUT, "auth_timeout");
    }, config.authTimeoutMs);
    authTimer.unref();
    conn.setAuthTimer(authTimer);

    ws.on("pong", () => {
      conn.isAlive = true;
    });

    ws.on("message", (data, isBinary) => {
      try {
        handleRawMessage(conn, data, isBinary);
      } catch (error) {
        logger.error("message_handler_failed", {
          connectionId: conn.id,
          error: error instanceof Error ? error.message : "unknown",
        });
        conn.sendError("internal", "Something went wrong on the server.");
      }
    });

    ws.on("error", (error) => {
      logger.debug("socket_error", { connectionId: conn.id, error: error.message });
    });

    ws.on("close", () => {
      conn.clearAuthTimer();
      sockets.delete(conn);
      releaseIp(conn.ip);
      if (conn.superseded) return;
      const userId = conn.session?.userId;
      if (!userId) return;
      // A newer socket may already own this session; never mark it disconnected.
      if (connections.get(userId) !== conn) return;
      connections.delete(userId);
      roomManager.markDisconnected(userId);
    });
  });

  function handleRawMessage(conn: Connection, data: RawData, isBinary: boolean): void {
    if (isBinary) {
      conn.sendError("bad_message", "Binary frames are not supported.");
      return;
    }

    const buffer = rawDataToBuffer(data);
    if (buffer.byteLength > config.maxJsonMessageBytes) {
      conn.sendError("message_too_large", "Message exceeds the size limit.");
      return;
    }
    if (!conn.messageBucket.tryTake()) {
      conn.sendError("rate_limited", "Too many messages. Slow down.");
      return;
    }

    const json = parseJsonMessage(buffer.toString("utf8"));
    if (!json.ok) {
      conn.sendError("bad_message", "Message must be valid JSON.");
      return;
    }

    const requestId = readRequestId(json.value);
    const version = readEnvelopeVersion(json.value);
    if (version !== PROTOCOL_VERSION) {
      conn.sendError("unsupported_version", "Protocol version mismatch.", {
        requestId,
        serverVersion: PROTOCOL_VERSION,
      });
      return;
    }

    const parsed = parseClientMessage(json.value);
    if (!parsed.ok) {
      conn.sendError("bad_message", "Message failed validation.", {
        requestId,
        details: parsed.details,
      });
      return;
    }

    dispatch(conn, parsed.data);
  }

  function dispatch(conn: Connection, message: ClientMessage): void {
    const requestId = message.requestId;

    if (message.type === "auth") {
      void handleAuth(conn, message, requestId);
      return;
    }

    const session = conn.session;
    if (!session) {
      conn.sendError(
        "not_authenticated",
        conn.authPending
          ? "Authentication is still in progress."
          : "Authenticate before sending game messages.",
        { requestId },
      );
      return;
    }
    const identity = identityOf(session);

    switch (message.type) {
      case "createRoom": {
        if (!conn.createRoomBucket.tryTake()) {
          conn.sendError("rate_limited", "Too many rooms created. Try again shortly.", {
            requestId,
          });
          return;
        }
        const result = roomManager.createRoom(identity, message.difficulty);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "joinRoom": {
        if (!conn.joinRoomBucket.tryTake()) {
          conn.sendError("rate_limited", "Too many join attempts. Try again shortly.", {
            requestId,
          });
          return;
        }
        const result = roomManager.joinRoom(identity, message.code);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "quickMatch": {
        if (!conn.createRoomBucket.tryTake()) {
          conn.sendError("rate_limited", "Too many matchmaking attempts. Try again shortly.", {
            requestId,
          });
          return;
        }
        const result = roomManager.quickMatch(identity, message.difficulty);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "setDifficulty": {
        const result = roomManager.setDifficulty(identity, message.difficulty);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "ready": {
        const result = roomManager.setReady(identity, message.ready);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "startMatch": {
        const room = roomManager.getRoomForUser(session.userId);
        if (!room) {
          conn.sendError("not_in_room", "Join a room before starting a match.", { requestId });
          return;
        }
        if (room.hostId !== session.userId) {
          conn.sendError("not_host", "Only the host can start the match.", { requestId });
          return;
        }
        if (room.phase !== "lobby") {
          conn.sendError("room_in_progress", "That match has already started.", { requestId });
          return;
        }
        if (!canStartMatch(room)) {
          conn.sendError(
            "not_enough_players",
            "At least two connected players are needed to start.",
            { requestId },
          );
          return;
        }
        matchManager.startMatch(room);
        return;
      }
      case "leave": {
        roomManager.leave(session.userId);
        sendRoomState(conn, null);
        return;
      }
      case "leaderboard": {
        void sendLeaderboard(conn, session, requestId);
        return;
      }
      case "answer": {
        const room = roomManager.getRoomForUser(session.userId);
        if (!room) {
          conn.sendError("not_in_room", "Join a room before answering questions.", { requestId });
          return;
        }
        matchManager.handleAnswer(room, session.userId, message.questionId, message.choiceIndex);
        return;
      }
      default: {
        const exhaustive: never = message;
        throw new Error(`Unhandled message type: ${String(exhaustive)}`);
      }
    }
  }

  /** Resume from the in-memory registry first, then a verified JWT (survives restarts). */
  async function resumeSession(token: string): Promise<Session | null> {
    const existing = sessions.resume(token);
    if (existing) return existing;

    const principal: SessionPrincipal | null = tokenService.verify(token);
    if (!principal) return null;
    if (principal.isGuest) {
      return sessions.createForPrincipal({ ...principal, rating: DEFAULT_RATING });
    }
    // Accounts are authoritative in the database; never trust the token's name/rating.
    const user = await persistence.findUserById(principal.userId);
    if (!user) return null;
    return sessions.createForPrincipal({
      userId: user.userId,
      name: user.name,
      isGuest: false,
      rating: user.rating,
    });
  }

  async function registerAccount(
    email: string,
    name: string,
    password: string,
  ): Promise<Session | null> {
    const displayName = sanitizeDisplayName(name);
    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    try {
      const user = await persistence.createUser({
        userId: `u_${randomUUID()}`,
        email,
        name: displayName,
        passwordHash,
        rating: DEFAULT_RATING,
      });
      return sessions.createForPrincipal({
        userId: user.userId,
        name: user.name,
        isGuest: false,
        rating: user.rating,
      });
    } catch (error) {
      if (error instanceof DuplicateEmailError) return null;
      throw error;
    }
  }

  async function loginAccount(email: string, password: string): Promise<Session | null> {
    const user = await persistence.findUserByEmail(email);
    if (!user || user.isGuest || !user.passwordHash) return null;
    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) return null;
    return sessions.createForPrincipal({
      userId: user.userId,
      name: user.name,
      isGuest: false,
      rating: user.rating,
    });
  }

  function completeAuth(conn: Connection, session: Session): void {
    const previous = connections.get(session.userId);
    connections.set(session.userId, conn);
    if (previous && previous !== conn) {
      previous.superseded = true;
      previous.close(WS_CLOSE_SESSION_REPLACED, "session_replaced");
    }
    conn.bind(session);

    conn.send({
      v: PROTOCOL_VERSION,
      type: "session",
      token: session.token,
      user: {
        id: session.userId,
        name: session.name,
        isGuest: session.isGuest,
        rating: session.rating,
      },
      expiresAt: session.expiresAt,
    });

    // If the session still owns a room seat inside the grace window, resync it.
    const room = roomManager.reconnect(session.userId);
    if (room) matchManager.resume(room, session.userId);
  }

  async function sendLeaderboard(
    conn: Connection,
    session: Session,
    requestId: string | undefined,
  ): Promise<void> {
    try {
      const snapshot = await leaderboard.get();
      const you = session.isGuest ? null : await leaderboard.standingFor(session.userId, snapshot);
      conn.send({
        v: PROTOCOL_VERSION,
        type: "leaderboard",
        entries: snapshot.entries,
        you,
        refreshedAt: snapshot.refreshedAt,
        nextRefreshAt: snapshot.nextRefreshAt,
      });
    } catch (error) {
      logger.error("leaderboard_request_failed", {
        connectionId: conn.id,
        error: error instanceof Error ? error.message : "unknown",
      });
      conn.sendError("internal", "Could not load the leaderboard.", { requestId });
    }
  }

  async function handleAuth(
    conn: Connection,
    message: Extract<ClientMessage, { type: "auth" }>,
    requestId: string | undefined,
  ): Promise<void> {
    if (!authLimiter.tryTake(conn.ip)) {
      conn.sendError("rate_limited", "Too many authentication attempts. Try again shortly.", {
        requestId,
      });
      return;
    }
    if (conn.session) {
      conn.sendError("already_authenticated", "This connection is already authenticated.", {
        requestId,
      });
      return;
    }
    if (conn.authPending) {
      conn.sendError("auth_failed", "Authentication is already in progress.", { requestId });
      return;
    }

    conn.authPending = true;
    try {
      const wantsAccount = message.email !== undefined || message.password !== undefined;
      if (wantsAccount && !(message.email && message.password)) {
        conn.sendError("auth_failed", "Provide both an email and a password.", { requestId });
        return;
      }

      let session: Session | null;
      if (message.token) {
        session = await resumeSession(message.token);
        if (!session) {
          conn.sendError("session_expired", "This session has expired. Sign in again.", {
            requestId,
          });
          return;
        }
      } else if (message.email && message.password) {
        if (message.password.length < MIN_PASSWORD_LENGTH) {
          conn.sendError(
            "weak_password",
            `Passwords must be at least ${MIN_PASSWORD_LENGTH} characters.`,
            { requestId },
          );
          return;
        }
        if (message.name) {
          session = await registerAccount(message.email, message.name, message.password);
          if (!session) {
            conn.sendError("email_taken", "That email is already registered.", { requestId });
            return;
          }
        } else {
          session = await loginAccount(message.email, message.password);
          if (!session) {
            conn.sendError("invalid_credentials", "Email or password is incorrect.", {
              requestId,
            });
            return;
          }
        }
      } else if (message.name) {
        session = sessions.createGuest(message.name);
      } else {
        conn.sendError("auth_failed", "Provide a session token or a guest name.", { requestId });
        return;
      }

      completeAuth(conn, session);
    } catch (error) {
      logger.error("auth_failed", {
        connectionId: conn.id,
        error: error instanceof Error ? error.message : "unknown",
      });
      conn.sendError("internal", "Could not complete authentication.", { requestId });
    } finally {
      conn.authPending = false;
    }
  }

  function identityOf(session: Session): Identity {
    return {
      userId: session.userId,
      name: session.name,
      isGuest: session.isGuest,
      rating: session.rating,
    };
  }

  const heartbeat = setInterval(() => {
    for (const conn of sockets) {
      if (!conn.isAlive) {
        logger.debug("heartbeat_timeout", { connectionId: conn.id });
        conn.terminate();
        sockets.delete(conn);
        continue;
      }
      conn.isAlive = false;
      try {
        conn.socket.ping();
      } catch {
        conn.terminate();
        sockets.delete(conn);
      }
    }
  }, config.heartbeatIntervalMs);
  heartbeat.unref();

  const maintenance = setInterval(() => {
    roomManager.cleanup();
    sessions.sweep();
    authLimiter.sweep();
  }, config.cleanupIntervalMs);
  maintenance.unref();

  let closed = false;
  let persistenceReady = false;

  /**
   * Loud in production, quiet locally. Names only: never log secret values,
   * connection strings, or anything derived from them.
   */
  function warnOnUnsafeDefaults(): void {
    const missing: string[] = [];
    if (!config.jwtSecret) missing.push("JWT_SECRET");
    if (config.clientOrigins.length === 0) missing.push("CLIENT_ORIGIN");
    if (!config.mongodbUri) missing.push("MONGODB_URI");
    if (missing.length === 0) return;
    const production = process.env.NODE_ENV === "production";
    const fields = {
      settings: missing.join(","),
      environment: production ? "production" : "development",
    };
    if (production) logger.warn("insecure_config", fields);
    else logger.debug("insecure_config", fields);
  }

  async function listen(port: number = config.port): Promise<number> {
    warnOnUnsafeDefaults();
    if (!persistenceReady) {
      await persistence.init();
      persistenceReady = true;
    }
    leaderboard.start();
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        httpServer.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        httpServer.off("error", onError);
        resolve();
      };
      httpServer.once("error", onError);
      httpServer.once("listening", onListening);
      httpServer.listen(port, config.host);
    });

    const address = httpServer.address();
    const actualPort = typeof address === "object" && address !== null ? address.port : port;
    logger.info("server_listening", {
      port: actualPort,
      wsPath: config.wsPath,
      protocol: PROTOCOL_VERSION,
      origins: config.clientOrigins.length === 0 ? "any" : config.clientOrigins.join(","),
    });
    return actualPort;
  }

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearInterval(maintenance);
    leaderboard.stop();

    for (const conn of [...sockets]) conn.terminate();
    sockets.clear();
    connections.clear();
    connectionsByIp.clear();

    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });

    if (httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }

    matchManager.close();
    roomManager.destroy();
    sessions.sweep();

    await flushWrites();
    if (persistenceReady) {
      try {
        await persistence.close();
      } catch (error) {
        logger.warn("persistence_close_failed", {
          error: error instanceof Error ? error.message : "unknown",
        });
      }
      persistenceReady = false;
    }
  }

  return {
    httpServer,
    wss,
    roomManager,
    matchManager,
    sessions,
    persistence,
    leaderboard,
    logger,
    config,
    listen,
    close,
    flushWrites,
    get connectionCount() {
      return sockets.size;
    },
  };
}
