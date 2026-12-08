import { describe, expect, it } from "vitest";

import { SessionStore } from "../src/sessionStore.js";

describe("SessionStore", () => {
  it("creates sanitized guest sessions with unique tokens and users", () => {
    let token = 0;
    let user = 0;
    const store = new SessionStore({
      tokenFactory: () => `token_${(token += 1)}`,
      userIdFactory: () => `u_${(user += 1)}`,
    });

    const ada = store.createGuest("  Ada  ");
    const grace = store.createGuest("Grace");

    expect(ada).toMatchObject({ name: "Ada", isGuest: true, userId: "u_1", token: "token_1" });
    expect(grace.userId).not.toBe(ada.userId);
    expect(grace.token).not.toBe(ada.token);
    expect(store.size).toBe(2);
  });

  it("retries token collisions", () => {
    const tokens = ["same", "same", "different"];
    let index = 0;
    const store = new SessionStore({
      tokenFactory: () => tokens[Math.min(index++, tokens.length - 1)] ?? "fallback",
    });

    const first = store.createGuest("One");
    const second = store.createGuest("Two");
    expect(first.token).toBe("same");
    expect(second.token).toBe("different");
  });

  it("resumes live sessions with sliding expiry and rejects expired ones", () => {
    let now = 1_000;
    const store = new SessionStore({ ttlMs: 100, now: () => now, tokenFactory: () => "t1" });
    const session = store.createGuest("Ada");
    expect(session.expiresAt).toBe(1_100);

    now = 1_050;
    const resumed = store.resume("t1");
    expect(resumed?.userId).toBe(session.userId);
    expect(resumed?.expiresAt).toBe(1_150);

    now = 1_151;
    expect(store.resume("t1")).toBeNull();
    expect(store.size).toBe(0);
  });

  it("reuses one session per registered principal", () => {
    let now = 0;
    const store = new SessionStore({ ttlMs: 100, now: () => now, tokenFactory: () => "t1" });
    const first = store.createForPrincipal({ userId: "u_42", name: "Ada", isGuest: false });
    now = 50;
    const second = store.createForPrincipal({ userId: "u_42", name: "Ada L.", isGuest: false });

    expect(second.token).toBe(first.token);
    expect(second.name).toBe("Ada L.");
    expect(store.size).toBe(1);
  });

  it("sweeps expired sessions", () => {
    let now = 0;
    const store = new SessionStore({ ttlMs: 10, now: () => now });
    store.createGuest("Ada");
    now = 11;
    expect(store.sweep()).toBe(1);
    expect(store.size).toBe(0);
  });
});
