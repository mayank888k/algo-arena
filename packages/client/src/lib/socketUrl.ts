/**
 * Resolve the game server WebSocket URL.
 *
 * - `VITE_WS_URL` wins (set this when the client and server are on different
 *   origins, e.g. a static host + Render backend).
 * - Otherwise use the current origin. Vite proxies `/ws` to the local server in
 *   development, and same-origin deployments need no configuration.
 */
export function resolveSocketUrl(): string {
  const explicit = import.meta.env.VITE_WS_URL;
  if (typeof explicit === "string" && explicit.trim().length > 0) {
    return explicit.trim();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}
