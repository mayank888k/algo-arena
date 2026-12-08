import { randomUUID } from "node:crypto";

import { PROTOCOL_VERSION } from "@algo-arena/shared";
import type { ErrorCode, ServerMessage } from "@algo-arena/shared";
import { WebSocket } from "ws";

import type { RateLimitConfig } from "./config.js";
import { TokenBucket } from "./rateLimiter.js";
import type { Session } from "./sessionStore.js";

export interface ConnectionOptions {
  ip: string;
  rateLimits: RateLimitConfig;
}

export interface SendErrorOptions {
  requestId?: string;
  details?: string[];
  serverVersion?: number;
}

/**
 * One client socket. Owns per-connection rate limiters and the auth deadline.
 * Never stores or logs raw payloads; only typed messages leave this class.
 */
export class Connection {
  readonly id = randomUUID();
  readonly ip: string;
  session: Session | null = null;
  /** Set while an async (bcrypt/JWT/DB) auth attempt is in flight. */
  authPending = false;
  /** Set when a newer socket takes over this session; suppresses disconnect handling. */
  superseded = false;
  isAlive = true;

  readonly messageBucket: TokenBucket;
  readonly createRoomBucket: TokenBucket;
  readonly joinRoomBucket: TokenBucket;

  private authTimer: NodeJS.Timeout | null = null;

  constructor(
    readonly socket: WebSocket,
    options: ConnectionOptions,
  ) {
    this.ip = options.ip;
    const limits = options.rateLimits;
    this.messageBucket = new TokenBucket({
      capacity: limits.messageBurst,
      refillPerMs: limits.messageRefillPerMs,
    });
    this.createRoomBucket = new TokenBucket({
      capacity: limits.createRoomBurst,
      refillPerMs: limits.createRoomRefillPerMs,
    });
    this.joinRoomBucket = new TokenBucket({
      capacity: limits.joinRoomBurst,
      refillPerMs: limits.joinRoomRefillPerMs,
    });
  }

  bind(session: Session): void {
    this.session = session;
    this.clearAuthTimer();
  }

  setAuthTimer(timer: NodeJS.Timeout): void {
    this.clearAuthTimer();
    this.authTimer = timer;
  }

  clearAuthTimer(): void {
    if (this.authTimer) {
      clearTimeout(this.authTimer);
      this.authTimer = null;
    }
  }

  get isOpen(): boolean {
    return this.socket.readyState === WebSocket.OPEN;
  }

  send(message: ServerMessage): boolean {
    if (!this.isOpen) return false;
    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  sendError(code: ErrorCode, message: string, options: SendErrorOptions = {}): boolean {
    return this.send({
      v: PROTOCOL_VERSION,
      type: "error",
      code,
      message,
      ...(options.requestId ? { requestId: options.requestId } : {}),
      ...(options.details && options.details.length > 0 ? { details: options.details } : {}),
      ...(options.serverVersion ? { serverVersion: options.serverVersion } : {}),
    });
  }

  close(code: number, reason: string): void {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.close(code, reason);
    } else if (this.socket.readyState === WebSocket.CONNECTING) {
      this.socket.terminate();
    }
  }

  terminate(): void {
    this.clearAuthTimer();
    this.socket.terminate();
  }
}
