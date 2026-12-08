import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { GAME_NAME } from "@algo-arena/shared";

import { loadServerConfig } from "./config.js";
import { createGameServer } from "./server.js";

function loadEnvFiles(): void {
  if (typeof process.loadEnvFile !== "function") return;
  const candidates = [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      process.loadEnvFile(candidate);
    } catch {
      // A malformed .env should not stop the server; missing vars fall back to defaults.
    }
  }
}

loadEnvFiles();

const config = loadServerConfig(process.env);
const game = createGameServer(config);
const port = await game.listen();

game.logger.info("startup", { game: GAME_NAME, port });

const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Keep log fields to a short message; never echo arbitrary objects that may carry secrets. */
function describeError(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  return "unknown";
}

let shuttingDown = false;
async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  game.logger.info("shutdown_requested", { signal });

  const force = setTimeout(() => {
    game.logger.error("shutdown_timeout", { afterMs: SHUTDOWN_TIMEOUT_MS });
    process.exit(exitCode === 0 ? 1 : exitCode);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();

  try {
    await game.close();
  } catch (error) {
    game.logger.error("shutdown_failed", { error: describeError(error) });
    exitCode = 1;
  } finally {
    clearTimeout(force);
  }
  process.exit(exitCode);
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});
process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

// A rejected promise or thrown error leaves state unknown: log once, then drain.
process.on("unhandledRejection", (reason) => {
  game.logger.error("unhandled_rejection", { error: describeError(reason) });
  void shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  game.logger.error("uncaught_exception", { error: describeError(error) });
  void shutdown("uncaughtException", 1);
});
