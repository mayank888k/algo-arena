import { randomBytes, randomUUID } from "node:crypto";

import { SESSION_TTL_MS } from "@algo-arena/shared";

import { sanitizeDisplayName } from "./names.js";
import { DEFAULT_RATING } from "./room.js";

export interface Session {
  token: string;
  userId: string;
  name: string;
  isGuest: boolean;
  rating: number;
  createdAt: number;
  expiresAt: number;
}

export interface SessionPrincipal {
  userId: string;
  name: string;
  isGuest: boolean;
  rating?: number;
}

export interface SessionStoreOptions {
  ttlMs?: number;
  now?: () => number;
  tokenFactory?: () => string;
  /** Production issuer (JWT). Tests can keep using `tokenFactory`. */
  tokenIssuer?: (principal: SessionPrincipal) => string;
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
  private readonly tokenIssuer: ((principal: SessionPrincipal) => string) | null;
  private readonly userIdFactory: () => string;

  constructor(options: SessionStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? SESSION_TTL_MS;
    this.now = options.now ?? Date.now;
    this.tokenFactory = options.tokenFactory ?? (() => randomBytes(32).toString("base64url"));
    this.tokenIssuer = options.tokenIssuer ?? null;
    this.userIdFactory = options.userIdFactory ?? (() => `u_${randomUUID()}`);
  }

  private issue(principal: SessionPrincipal): Session {
    const now = this.now();
    const normalized: SessionPrincipal = {
      ...principal,
      name: sanitizeDisplayName(principal.name),
      rating: principal.rating ?? DEFAULT_RATING,
    };
    const session: Session = {
      token: this.tokenIssuer ? this.tokenIssuer(normalized) : this.uniqueToken(),
      userId: normalized.userId,
      name: normalized.name,
      isGuest: normalized.isGuest,
      rating: normalized.rating ?? DEFAULT_RATING,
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
      rating: DEFAULT_RATING,
    });
  }

  /** Issue or refresh the in-memory session for a verified JWT principal. */
  createForPrincipal(principal: SessionPrincipal): Session {
    const normalizedName = sanitizeDisplayName(principal.name);
    const existing = this.byUserId.get(principal.userId);
    if (existing && existing.expiresAt > this.now()) {
      existing.expiresAt = this.now() + this.ttlMs;
      existing.name = normalizedName;
      existing.isGuest = principal.isGuest;
      if (principal.rating !== undefined) existing.rating = principal.rating;
      return existing;
    }
    if (existing) this.deleteSession(existing);
    return this.issue({ ...principal, name: normalizedName });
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
