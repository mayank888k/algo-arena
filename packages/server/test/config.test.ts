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

  it("parses proxy trust and hop count", () => {
    const config = loadServerConfig({ TRUST_PROXY: "yes", TRUST_PROXY_HOPS: "2" });
    expect(config.trustProxy).toBe(true);
    expect(config.trustProxyHops).toBe(2);
    expect(loadServerConfig({ TRUST_PROXY_HOPS: "0" }).trustProxyHops).toBe(
      DEFAULT_SERVER_CONFIG.trustProxyHops,
    );
  });
});
