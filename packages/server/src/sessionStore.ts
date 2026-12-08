import { randomBytes, randomUUID } from "node:crypto";

import { SESSION_TTL_MS } from "@algo-arena/shared";

import { sanitizeDisplayName } from "./names.js";

export interface Session {
  token: string;
  userId: string;
  name: string;
  isGuest: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface SessionPrincipal {
  userId: string;
  name: string;
  isGuest: boolean;
}

export interface SessionStoreOptions {
  ttlMs?: number;
  now?: () => number;
  tokenFactory?: () => string;
  userIdFactory?: () => string;
}

/**
 * In-memory session registry. Tokens are opaque, high-entropy reconnect
 * credentials; they are never logged and never leave the server except in the
 * `session` message to their owner. Phase 4 layers JWT/DB authentication on top.
 */
export class SessionStore {
  private readonly byToken = new Map<string, Session>();
  private readonly byUserId = new Map<string, Session>();
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly tokenFactory: () => string;
  private readonly userIdFactory: () => string;

  constructor(options: SessionStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? SESSION_TTL_MS;
    this.now = options.now ?? Date.now;
    this.tokenFactory = options.tokenFactory ?? (() => randomBytes(32).toString("base64url"));
    this.userIdFactory = options.userIdFactory ?? (() => `u_${randomUUID()}`);
  }

  private issue(principal: SessionPrincipal): Session {
    const now = this.now();
    const session: Session = {
      token: this.uniqueToken(),
      userId: principal.userId,
      name: sanitizeDisplayName(principal.name),
      isGuest: principal.isGuest,
      createdAt: now,
      expiresAt: now + this.ttlMs,
    };
    const previous = this.byUserId.get(session.userId);
    if (previous) this.byToken.delete(previous.token);
    this.byToken.set(session.token, session);
    this.byUserId.set(session.userId, session);
    return session;
  }

  private uniqueToken(): string {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const token = this.tokenFactory();
      if (token.length > 0 && !this.byToken.has(token)) return token;
    }
    throw new Error("Unable to allocate a unique session token");
  }

  createGuest(rawName: string): Session {
    return this.issue({
      userId: this.userIdFactory(),
      name: rawName,
      isGuest: true,
    });
  }

  /** Used by Phase 4 once a JWT has been verified into a stable principal. */
  createForPrincipal(principal: SessionPrincipal): Session {
    const existing = this.byUserId.get(principal.userId);
    if (existing && existing.expiresAt > this.now()) {
      existing.expiresAt = this.now() + this.ttlMs;
      existing.name = sanitizeDisplayName(principal.name);
      return existing;
    }
    if (existing) this.deleteSession(existing);
    return this.issue({ ...principal, name: sanitizeDisplayName(principal.name) });
  }

  resume(token: string): Session | null {
    const session = this.byToken.get(token);
    if (!session) return null;
    if (session.expiresAt <= this.now()) {
      this.deleteSession(session);
      return null;
    }
    // Sliding expiry: active clients do not get logged out mid-session.
    session.expiresAt = this.now() + this.ttlMs;
    return session;
  }

  getByUserId(userId: string): Session | null {
    const session = this.byUserId.get(userId);
    if (!session) return null;
    if (session.expiresAt <= this.now()) {
      this.deleteSession(session);
      return null;
    }
    return session;
  }

  private deleteSession(session: Session): void {
    this.byToken.delete(session.token);
    if (this.byUserId.get(session.userId) === session) {
      this.byUserId.delete(session.userId);
    }
  }

  sweep(): number {
    const now = this.now();
    let removed = 0;
    for (const session of this.byToken.values()) {
      if (session.expiresAt <= now) {
        this.deleteSession(session);
        removed += 1;
      }
    }
    return removed;
  }

  get size(): number {
    return this.byToken.size;
  }
}
