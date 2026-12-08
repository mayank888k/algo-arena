import { describe, expect, it } from "vitest";

import { createLogger } from "../src/log.js";
import type { LogSink } from "../src/log.js";

function captureSink(): { lines: string[]; sink: LogSink } {
  const lines: string[] = [];
  return {
    lines,
    sink: {
      debug: (message) => lines.push(`debug:${message}`),
      info: (message) => lines.push(`info:${message}`),
      warn: (message) => lines.push(`warn:${message}`),
      error: (message) => lines.push(`error:${message}`),
    },
  };
}

describe("logger", () => {
  it("filters by level", () => {
    const { lines, sink } = captureSink();
    const logger = createLogger("warn", sink);
    logger.debug("nope");
    logger.info("nope");
    logger.warn("yes");
    logger.error("yes");
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.startsWith("warn:") || line.startsWith("error:"))).toBe(true);
  });

  it("redacts secret-looking fields", () => {
    const { lines, sink } = captureSink();
    const logger = createLogger("debug", sink);
    logger.info("session_issued", {
      userId: "u_1",
      token: "super-secret-token",
      passwordHash: "bcrypt-hash",
      jwtSecret: "nope",
    });

    const line = lines.join("\n");
    expect(line).toContain("u_1");
    expect(line).toContain("[redacted]");
    expect(line).not.toContain("super-secret-token");
    expect(line).not.toContain("bcrypt-hash");
    expect(line).not.toContain("nope");
  });

  it("supports silent mode", () => {
    const { lines, sink } = captureSink();
    const logger = createLogger("silent", sink);
    logger.error("nothing");
    expect(lines).toHaveLength(0);
  });
});
