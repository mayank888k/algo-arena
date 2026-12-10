/**
 * Netlify Server entry file (optional same-site deployment).
 *
 * Netlify only detects a server at `netlify/server/index.{ts,mts,js,mjs}`.
 * Copy this file there when you want the client and authoritative WebSocket
 * server on one origin:
 *
 *   mkdir netlify\server
 *   copy deploy\netlify-server\index.mjs netlify\server\index.mjs
 *
 * Netlify calls `listen(process.env.PORT)` on the exported http.Server, so this
 * module must not listen itself. Persistence and the leaderboard refresh loop
 * are started before traffic arrives.
 *
 * The Free plan runs one instance, which is what keeps in-memory rooms
 * consistent. `scale.max` pins that behavior even if the team plan changes.
 */
import { loadServerConfig } from "../../packages/server/dist/config.js";
import { createGameServer } from "../../packages/server/dist/server.js";

const game = createGameServer(loadServerConfig(process.env));

await game.persistence.init();
game.leaderboard.start();

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  try {
    await game.close();
  } catch {
    // Netlify is already tearing the instance down; log-free shutdown is fine.
  }
  try {
    await game.persistence.close();
  } catch {
    // The instance is going away regardless.
  }
}

process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

// Netlify owns the listener; it adds this server to the site's routing.
export default game.httpServer;

export const config = {
  // One instance preserves authoritative in-memory room state.
  scale: { max: 1 },
};
