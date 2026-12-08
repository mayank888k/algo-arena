import { createGameServer } from "../../src/server.js";
import type { GameServer, GameServerOverrides } from "../../src/server.js";

export interface TestServer {
  game: GameServer;
  port: number;
  url: string;
  httpUrl: string;
}

/** Poll until a condition holds; used by lifecycle/leak tests to observe async close paths. */
export async function waitFor(
  predicate: () => boolean,
  label = "condition",
  timeoutMs = 2_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  if (predicate()) return;
  throw new Error(`Timed out waiting for ${label}`);
}

/** Ephemeral test server with noisy/timing-sensitive features dialed down. */
export async function startTestServer(overrides: GameServerOverrides = {}): Promise<TestServer> {
  const game = createGameServer({
    host: "127.0.0.1",
    port: 0,
    logLevel: "silent",
    heartbeatIntervalMs: 60_000,
    cleanupIntervalMs: 60_000,
    // Deterministic JWT secret so tests can resume tokens across server restarts.
    jwtSecret: "test-jwt-secret-00000000000000000000000000000000",
    // Fast hashing keeps account tests quick; production units stay at 10.
    bcryptRounds: 4,
    ...overrides,
  });
  const port = await game.listen();
  return {
    game,
    port,
    url: `ws://127.0.0.1:${port}/ws`,
    httpUrl: `http://127.0.0.1:${port}`,
  };
}
