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

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  game.logger.info("shutdown_requested", { signal });
  await game.close();
  process.exit(0);
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});
process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});
