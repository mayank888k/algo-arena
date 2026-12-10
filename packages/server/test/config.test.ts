import { describe, expect, it } from "vitest";

import { DEFAULT_SERVER_CONFIG, loadServerConfig } from "../src/config.js";

describe("loadServerConfig", () => {
  it("defaults the auth deadline to 60s", () => {
    expect(loadServerConfig({}).authTimeoutMs).toBe(60_000);
  });

  it("reads AUTH_TIMEOUT_MS and clamps out-of-range values", () => {
    expect(loadServerConfig({ AUTH_TIMEOUT_MS: "120000" }).authTimeoutMs).toBe(120_000);
    expect(loadServerConfig({ AUTH_TIMEOUT_MS: "999" }).authTimeoutMs).toBe(
      DEFAULT_SERVER_CONFIG.authTimeoutMs,
    );
    expect(loadServerConfig({ AUTH_TIMEOUT_MS: "abc" }).authTimeoutMs).toBe(
      DEFAULT_SERVER_CONFIG.authTimeoutMs,
    );
  });

  it("normalizes a comma-separated origin allowlist", () => {
    const config = loadServerConfig({
      CLIENT_ORIGIN: " http://localhost:5173/ , http://[::1]:5173 ,, ",
    });
    expect(config.clientOrigins).toEqual(["http://localhost:5173", "http://[::1]:5173"]);
  });

  it("defaults the reveal window and honors MATCH_REVEAL_MS", () => {
    expect(loadServerConfig({}).matchRevealMs).toBe(5_000);
    expect(loadServerConfig({ MATCH_REVEAL_MS: "2500" }).matchRevealMs).toBe(2_500);
    expect(loadServerConfig({ MATCH_REVEAL_MS: "-5" }).matchRevealMs).toBe(
      DEFAULT_SERVER_CONFIG.matchRevealMs,
    );
  });

  it("keeps MATCH_ROUND_END_MS working as a reveal alias", () => {
    expect(loadServerConfig({ MATCH_ROUND_END_MS: "1800" }).matchRevealMs).toBe(1_800);
    expect(
      loadServerConfig({ MATCH_REVEAL_MS: "900", MATCH_ROUND_END_MS: "1800" }).matchRevealMs,
    ).toBe(900);
  });

  it("defaults the question time override to null and reads its envs", () => {
    expect(loadServerConfig({}).matchQuestionTimeLimitMs).toBeNull();
    expect(
      loadServerConfig({ MATCH_QUESTION_TIME_LIMIT_MS: "15000" }).matchQuestionTimeLimitMs,
    ).toBe(15_000);
    // Legacy alias still works when the new name is absent.
    expect(loadServerConfig({ MATCH_ROUND_TIME_LIMIT_MS: "9000" }).matchQuestionTimeLimitMs).toBe(
      9_000,
    );
    // The new name wins over the legacy alias.
    expect(
      loadServerConfig({
        MATCH_QUESTION_TIME_LIMIT_MS: "12000",
        MATCH_ROUND_TIME_LIMIT_MS: "9000",
      }).matchQuestionTimeLimitMs,
    ).toBe(12_000);
    expect(
      loadServerConfig({ MATCH_QUESTION_TIME_LIMIT_MS: "10" }).matchQuestionTimeLimitMs,
    ).toBeNull();
  });

  it("parses proxy trust and hop count", () => {
    const config = loadServerConfig({ TRUST_PROXY: "yes", TRUST_PROXY_HOPS: "2" });
    expect(config.trustProxy).toBe(true);
    expect(config.trustProxyHops).toBe(2);
    expect(loadServerConfig({ TRUST_PROXY_HOPS: "0" }).trustProxyHops).toBe(
      DEFAULT_SERVER_CONFIG.trustProxyHops,
    );
  });
});
