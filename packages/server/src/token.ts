import { randomUUID } from "node:crypto";

import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";

import type { SessionPrincipal } from "./sessionStore.js";

export interface TokenServiceOptions {
  /** HS256 signing secret. Must be at least 32 characters in production. */
  secret: string;
  ttlMs: number;
}

interface SessionClaims extends JwtPayload {
  name?: unknown;
  guest?: unknown;
}

/**
 * Signs and verifies short-lived session JWTs. The token carries only identity
 * claims (never a rating, password hash, or email), so its contents cannot be
 * used to infer or tamper with game state.
 */
export class TokenService {
  private readonly secret: string;
  private readonly ttlMs: number;

  constructor(options: TokenServiceOptions) {
    this.secret = options.secret;
    this.ttlMs = options.ttlMs;
  }

  sign(principal: SessionPrincipal): string {
    return jwt.sign({ name: principal.name, guest: principal.isGuest }, this.secret, {
      algorithm: "HS256",
      subject: principal.userId,
      jwtid: randomUUID(),
      expiresIn: Math.ceil(this.ttlMs / 1_000),
    });
  }

  verify(token: string): SessionPrincipal | null {
    try {
      const payload = jwt.verify(token, this.secret, {
        algorithms: ["HS256"],
      }) as SessionClaims;
      if (
        typeof payload.sub !== "string" ||
        payload.sub.length === 0 ||
        typeof payload.name !== "string" ||
        payload.name.length === 0 ||
        typeof payload.guest !== "boolean"
      ) {
        return null;
      }
      return { userId: payload.sub, name: payload.name, isGuest: payload.guest };
    } catch {
      return null;
    }
  }
}
