import { createServer } from "node:http";

import { GAME_NAME, PROTOCOL_VERSION } from "@algo-arena/shared";

/**
 * Phase 0 placeholder: a health endpoint only. Phase 1 replaces this with the
 * authoritative WebSocket server (same HTTP server, upgraded on /ws).
 */
const port = Number(process.env.PORT ?? 8080);

const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, game: GAME_NAME, protocol: PROTOCOL_VERSION }));
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ ok: false, error: "not_found" }));
});

server.listen(port, () => {
  console.log(`${GAME_NAME} server listening on http://localhost:${port} (protocol v${PROTOCOL_VERSION})`);
});
