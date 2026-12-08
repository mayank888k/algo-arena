import { useEffect, useRef } from "react";

import { Toasts } from "./components/Toasts";
import { AuthScreen, BootScreen } from "./screens/AuthScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { LobbyScreen } from "./screens/LobbyScreen";
import { MatchScreen } from "./screens/MatchScreen";
import { ResultsScreen } from "./screens/ResultsScreen";
import { GameProvider, useGame } from "./state/GameContext";

function readInviteCode(): string | null {
  try {
    const code = new URLSearchParams(window.location.search).get("room");
    if (!code) return null;
    const normalized = code.trim().toUpperCase();
    return /^[A-Z0-9]{6}$/.test(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

function stripInviteParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("room")) return;
    url.searchParams.delete("room");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // A malformed URL is not worth failing the app over.
  }
}

function GameRoutes() {
  const { restoring, session, room, matchEnd, joinRoom } = useGame();
  const inviteRef = useRef<string | null>(readInviteCode());
  const joinAttemptedRef = useRef(false);

  useEffect(() => {
    if (!session || room || joinAttemptedRef.current) return;
    const code = inviteRef.current;
    if (!code) return;
    joinAttemptedRef.current = true;
    inviteRef.current = null;
    stripInviteParam();
    joinRoom(code);
  }, [joinRoom, room, session]);

  if (restoring) return <BootScreen />;
  if (!session) return <AuthScreen />;

  if (room) {
    if (room.phase === "matchEnd" && matchEnd) return <ResultsScreen />;
    if (room.phase === "lobby") return <LobbyScreen />;
    return <MatchScreen />;
  }

  return <HomeScreen />;
}

export function App() {
  return (
    <GameProvider>
      <GameRoutes />
      <Toasts />
    </GameProvider>
  );
}
