import { GAME_NAME, PROTOCOL_VERSION } from "@algo-arena/shared";

export function App() {
  return (
    <main className="shell">
      <h1>{GAME_NAME}</h1>
      <p>Perform algorithms. Don&apos;t memorize answers.</p>
      <p className="muted">Scaffold ready · protocol v{PROTOCOL_VERSION}</p>
    </main>
  );
}
