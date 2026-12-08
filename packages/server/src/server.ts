import { createServer } from "node:http";
import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";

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
import { createLogger } from "./log.js";
import type { Logger } from "./log.js";
import { MatchManager } from "./matchManager.js";
import { KeyedRateLimiter } from "./rateLimiter.js";
import { isAllReady, snapshotRoom } from "./room.js";
import type { Room } from "./room.js";
import { RoomManager } from "./roomManager.js";
import type { Identity, RoomClosedReason } from "./roomManager.js";
import { SessionStore } from "./sessionStore.js";
import type { Session } from "./sessionStore.js";

export interface GameServer {
  readonly httpServer: HttpServer;
  readonly wss: WebSocketServer;
  readonly roomManager: RoomManager;
  readonly matchManager: MatchManager;
  readonly sessions: SessionStore;
  readonly logger: Logger;
  readonly config: ServerConfig;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
  get connectionCount(): number;
}

export interface GameServerOverrides extends Partial<ServerConfig> {
  logger?: Logger;
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function clientIp(req: IncomingMessage): string {
  // Rate limiting only; spoofing this header cannot corrupt game state.
  const forwarded = headerValue(req.headers["x-forwarded-for"]);
  const first = forwarded?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "unknown";
}

function rawDataToBuffer(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  if (Buffer.isBuffer(data)) return data;
  return Buffer.from(data);
}

/** Creates the authoritative HTTP + WS server without listening. */
export function createGameServer(overrides: GameServerOverrides = {}): GameServer {
  const { logger: providedLogger, ...configOverrides } = overrides;
  const config = resolveServerConfig(configOverrides);
  const logger = providedLogger ?? createLogger(config.logLevel);

  const httpServer = createServer(handleHttpRequest);
  const wss = new WebSocketServer({ noServer: true, maxPayload: config.maxPayloadBytes });
  const sessions = new SessionStore({ ttlMs: config.sessionTtlMs });
  const sockets = new Set<Connection>();
  const connections = new Map<string, Connection>();

  const authLimiter = new KeyedRateLimiter({
    capacity: config.rateLimits.authBurst,
    refillPerMs: config.rateLimits.authRefillPerMs,
    ttlMs: 10 * 60_000,
  });

  const matchManager = new MatchManager(
    {
      countdownMs: config.matchCountdownMs,
      roundEndMs: config.matchRoundEndMs,
      timeLimitOverrideMs: config.matchRoundTimeLimitMs,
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
    },
  );

  const roomManager = new RoomManager({
    reconnectGraceMs: config.reconnectGraceMs,
    roomIdleTimeoutMs: config.roomIdleTimeoutMs,
    hooks: {
      onRoomState(room) {
        broadcastRoomState(room);
        if (room.phase === "lobby" && isAllReady(room)) {
          matchManager.startMatch(room);
        }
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

  function handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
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
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const conn = new Connection(ws, {
      ip: clientIp(req),
      rateLimits: config.rateLimits,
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
      handleAuth(conn, message, requestId);
      return;
    }

    const session = conn.session;
    if (!session) {
      conn.sendError("not_authenticated", "Authenticate before sending game messages.", {
        requestId,
      });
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
        const result = roomManager.createRoom(identity);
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
        const result = roomManager.quickMatch(identity);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "ready": {
        const result = roomManager.setReady(identity, message.ready);
        if (!result.ok) conn.sendError(result.error, result.message, { requestId });
        return;
      }
      case "leave": {
        roomManager.leave(session.userId);
        sendRoomState(conn, null);
        return;
      }
      case "submitMove": {
        const room = roomManager.getRoomForUser(session.userId);
        if (!room) {
          conn.sendError("not_in_room", "Join a room before submitting moves.", { requestId });
          return;
        }
        matchManager.handleMove(room, session.userId, message.roundId, message.move);
        return;
      }
      case "useSabotage": {
        const room = roomManager.getRoomForUser(session.userId);
        if (!room) {
          conn.sendError("not_in_room", "Join a room before using sabotage.", { requestId });
          return;
        }
        matchManager.handleSabotage(room, session.userId, message.sabotageType, message.targetId);
        return;
      }
      default: {
        const exhaustive: never = message;
        throw new Error(`Unhandled message type: ${String(exhaustive)}`);
      }
    }
  }

  function handleAuth(
    conn: Connection,
    message: Extract<ClientMessage, { type: "auth" }>,
    requestId: string | undefined,
  ): void {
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

    let session: Session;
    if (message.token) {
      const resumed = sessions.resume(message.token);
      if (!resumed) {
        conn.sendError("session_expired", "This session has expired. Sign in again.", {
          requestId,
        });
        return;
      }
      session = resumed;
    } else if (message.name) {
      session = sessions.createGuest(message.name);
    } else {
      conn.sendError("auth_failed", "Provide a session token or a guest name.", { requestId });
      return;
    }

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
      },
      expiresAt: session.expiresAt,
    });

    // If the session still owns a room seat inside the grace window, resync it.
    const room = roomManager.reconnect(session.userId);
    if (room) matchManager.resume(room, session.userId);
  }

  function identityOf(session: Session): Identity {
    return { userId: session.userId, name: session.name, isGuest: session.isGuest };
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

  async function listen(port: number = config.port): Promise<number> {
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

    for (const conn of [...sockets]) conn.terminate();
    sockets.clear();
    connections.clear();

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
  }

  return {
    httpServer,
    wss,
    roomManager,
    matchManager,
    sessions,
    logger,
    config,
    listen,
    close,
    get connectionCount() {
      return sockets.size;
    },
  };
}
