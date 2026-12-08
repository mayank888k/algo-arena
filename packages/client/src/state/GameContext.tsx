import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { PROTOCOL_VERSION, parseJsonMessage, parseServerMessage } from "@algo-arena/shared";
import type {
  ClientMessageInput,
  ErrorCode,
  LeaderboardMessage,
  MoveResultMessage,
  PublicRoomState,
  RoundStartMessage,
  SabotageType,
  ServerMessage,
  SessionMessage,
} from "@algo-arena/shared";

import { SABOTAGE_META } from "../lib/game";
import { resolveSocketUrl } from "../lib/socketUrl";

const TOKEN_STORAGE_KEY = "algo-arena:token";

type WithoutVersion<T> = T extends unknown ? Omit<T, "v"> : never;
type OutgoingMessage = WithoutVersion<ClientMessageInput>;

export interface PlayerSession {
  token: string;
  user: SessionMessage["user"];
  expiresAt: number;
}

export interface AuthInput {
  token?: string;
  name?: string;
  email?: string;
  password?: string;
}

export type ConnectionStatus = "connecting" | "online" | "reconnecting" | "offline";

export interface Toast {
  id: number;
  tone: "info" | "success" | "error" | "warning" | "sabotage";
  title: string;
  message?: string;
}

export interface FeedItem {
  id: number;
  text: string;
  tone: "info" | "accent" | "danger" | "success";
  at: number;
}

export interface ActiveEffect {
  type: SabotageType;
  endsAt: number;
  byId: string;
}

export interface PlayerScore {
  score: number;
  roundScore: number;
  streak: number;
  delta: number;
}

export interface ScoreFlash {
  id: number;
  playerId: string;
  delta: number;
}

export interface MoveFeedback {
  message: MoveResultMessage;
  at: number;
}

export interface CountdownState {
  roundIndex: number;
  startsAt: number;
  durationMs: number;
}

export interface GameContextValue {
  status: ConnectionStatus;
  busy: string | null;
  session: PlayerSession | null;
  restoring: boolean;
  authError: string | null;
  room: PublicRoomState | null;
  countdown: CountdownState | null;
  round: RoundStartMessage | null;
  scores: Record<string, PlayerScore>;
  roundEnd: Extract<ServerMessage, { type: "roundEnd" }> | null;
  matchEnd: Extract<ServerMessage, { type: "matchEnd" }> | null;
  leaderboard: LeaderboardMessage | null;
  leaderboardLoading: boolean;
  effects: ActiveEffect[];
  sabotageUsed: boolean;
  feed: FeedItem[];
  toasts: Toast[];
  moveFeedback: MoveFeedback | null;
  scoreFlash: ScoreFlash | null;
  serverOffset: number;
  authenticate(input: AuthInput): void;
  logout(): void;
  createRoom(): void;
  joinRoom(code: string): void;
  quickMatch(): void;
  setReady(ready: boolean): void;
  leaveRoom(): void;
  leaveAndQuickMatch(): void;
  requestLeaderboard(): void;
  submitMove(move: unknown, onResult: (result: MoveResultMessage) => void): void;
  useSabotage(type: SabotageType, targetId: string): void;
  dismissToast(id: number): void;
  clearAuthError(): void;
}

const GameContext = createContext<GameContextValue | null>(null);

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private modes; the session still works in memory.
  }
}

const AUTH_ERROR_CODES = new Set<ErrorCode>([
  "auth_failed",
  "invalid_credentials",
  "weak_password",
  "email_taken",
  "session_expired",
]);

const ERROR_TITLES: Partial<Record<ErrorCode, string>> = {
  room_not_found: "Room not found",
  room_full: "Room is full",
  room_in_progress: "Match already started",
  not_host: "Host only",
  not_in_room: "Not in a room",
  already_in_room: "Already in a room",
  rate_limited: "Slow down",
  message_too_large: "Message too large",
  unsupported_version: "Update required",
  invalid_move: "Invalid move",
  sabotage_unavailable: "Sabotage unavailable",
  sabotage_blocked: "Sabotage blocked",
  round_not_active: "Round not active",
  internal: "Server error",
  room_closed: "Room closed",
};

export function GameProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [busy, setBusy] = useState<string | null>(null);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [restoring, setRestoring] = useState<boolean>(() => Boolean(readStoredToken()));
  const [authError, setAuthError] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [countdown, setCountdown] = useState<CountdownState | null>(null);
  const [round, setRound] = useState<RoundStartMessage | null>(null);
  const [scores, setScores] = useState<Record<string, PlayerScore>>({});
  const [roundEnd, setRoundEnd] = useState<Extract<ServerMessage, { type: "roundEnd" }> | null>(
    null,
  );
  const [matchEnd, setMatchEnd] = useState<Extract<ServerMessage, { type: "matchEnd" }> | null>(
    null,
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardMessage | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [effects, setEffects] = useState<ActiveEffect[]>([]);
  const [sabotageUsed, setSabotageUsed] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [moveFeedback, setMoveFeedback] = useState<MoveFeedback | null>(null);
  const [scoreFlash, setScoreFlash] = useState<ScoreFlash | null>(null);
  const [serverOffset, setServerOffset] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const manualCloseRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const tokenRef = useRef<string | null>(readStoredToken());
  const sessionRef = useRef<PlayerSession | null>(null);
  const roomRef = useRef<PublicRoomState | null>(null);
  const roundRef = useRef<RoundStartMessage | null>(null);
  const authPayloadRef = useRef<AuthInput | null>(null);
  const authFlowRef = useRef(false);
  const pendingMoveRef = useRef<{
    roundId: string;
    handler: (result: MoveResultMessage) => void;
  } | null>(null);
  const pendingAfterLeaveRef = useRef<"quickMatch" | null>(null);
  const toastSeqRef = useRef(0);
  const feedSeqRef = useRef(0);
  const flashSeqRef = useRef(0);
  const timersRef = useRef<Set<number>>(new Set());
  const mountedRef = useRef(true);

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = (toastSeqRef.current += 1);
    setToasts((current) => [...current.slice(-3), { ...toast, id }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((entry) => entry.id !== id));
      timersRef.current.delete(timer);
    }, 5_200);
    timersRef.current.add(timer);
  }, []);

  const pushFeed = useCallback((text: string, tone: FeedItem["tone"] = "info") => {
    const item: FeedItem = { id: (feedSeqRef.current += 1), text, tone, at: Date.now() };
    setFeed((current) => [...current.slice(-7), item]);
  }, []);

  const sendMessage = useCallback((message: OutgoingMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
    return true;
  }, []);

  const sendAuthNow = useCallback((input: AuthInput) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: "auth", ...input }));
  }, []);

  const resetTransient = useCallback(() => {
    setCountdown(null);
    setRound(null);
    setRoundEnd(null);
    setMatchEnd(null);
    setScores({});
    setEffects([]);
    setSabotageUsed(false);
    setMoveFeedback(null);
    setScoreFlash(null);
    pendingMoveRef.current = null;
    roundRef.current = null;
  }, []);

  const applyRoomScores = useCallback((nextRoom: PublicRoomState) => {
    setScores((current) => {
      const next: Record<string, PlayerScore> = {};
      for (const player of nextRoom.players) {
        const existing = current[player.id];
        next[player.id] = {
          score: player.score,
          roundScore: existing?.roundScore ?? 0,
          streak: player.streak,
          delta: existing?.delta ?? 0,
        };
      }
      return next;
    });
    if (nextRoom.phase === "lobby") {
      setCountdown(null);
      setRound(null);
      setRoundEnd(null);
      setMatchEnd(null);
      setMoveFeedback(null);
      setEffects([]);
      setSabotageUsed(false);
      roundRef.current = null;
    }
  }, []);

  const handleServerMessage = useCallback(
    (message: ServerMessage) => {
      switch (message.type) {
        case "session": {
          const next: PlayerSession = {
            token: message.token,
            user: message.user,
            expiresAt: message.expiresAt,
          };
          sessionRef.current = next;
          tokenRef.current = message.token;
          writeStoredToken(message.token);
          authFlowRef.current = false;
          setSession(next);
          setRestoring(false);
          setBusy(null);
          setAuthError(null);
          return;
        }
        case "roomState": {
          roomRef.current = message.room;
          setRoom(message.room);
          setServerOffset(message.serverTime - Date.now());
          if (message.room) {
            setBusy(null);
            applyRoomScores(message.room);
            return;
          }
          // Null room: a leave, a closed room, or a completed teardown.
          resetTransient();
          setLeaderboard(null);
          const pending = pendingAfterLeaveRef.current;
          pendingAfterLeaveRef.current = null;
          if (pending === "quickMatch") {
            setBusy("quick");
            sendMessage({ type: "quickMatch" });
          } else {
            setBusy(null);
          }
          return;
        }
        case "countdown": {
          setServerOffset(message.startsAt - message.durationMs - Date.now());
          setCountdown({
            roundIndex: message.roundIndex,
            startsAt: message.startsAt,
            durationMs: message.durationMs,
          });
          setRoundEnd(null);
          setRound(null);
          roundRef.current = null;
          setMoveFeedback(null);
          setEffects([]);
          setSabotageUsed(false);
          return;
        }
        case "roundStart": {
          setServerOffset(message.startsAt - Date.now());
          setRound(message);
          roundRef.current = message;
          setCountdown(null);
          setRoundEnd(null);
          setMoveFeedback(null);
          setEffects([]);
          setSabotageUsed(false);
          setScores((current) => {
            const next: Record<string, PlayerScore> = {};
            for (const [id, value] of Object.entries(current)) {
              next[id] = { ...value, roundScore: 0, delta: 0 };
            }
            for (const player of roomRef.current?.players ?? []) {
              if (!next[player.id]) {
                next[player.id] = {
                  score: player.score,
                  roundScore: 0,
                  streak: player.streak,
                  delta: 0,
                };
              }
            }
            return next;
          });
          return;
        }
        case "moveResult": {
          setMoveFeedback({ message, at: Date.now() });
          const pending = pendingMoveRef.current;
          if (pending && pending.roundId === message.roundId) {
            pendingMoveRef.current = null;
            pending.handler(message);
          }
          if (!message.ok) {
            pushToast({
              tone: "error",
              title: message.reason ?? "Invalid move",
              message: message.explanation,
            });
          }
          return;
        }
        case "scoreUpdate": {
          setScores((current) => {
            const next = { ...current };
            for (const player of message.players) {
              next[player.id] = {
                score: player.score,
                roundScore: player.roundScore,
                streak: player.streak,
                delta: player.delta,
              };
            }
            return next;
          });
          const actor = message.players.find((player) => player.delta !== 0);
          if (actor) {
            const id = (flashSeqRef.current += 1);
            setScoreFlash({ id, playerId: actor.id, delta: actor.delta });
            const timer = window.setTimeout(() => {
              setScoreFlash((current) => (current?.id === id ? null : current));
              timersRef.current.delete(timer);
            }, 1_800);
            timersRef.current.add(timer);
          }
          return;
        }
        case "sabotageApplied": {
          const meta = SABOTAGE_META[message.sabotageType];
          const selfId = sessionRef.current?.user.id;
          const byName =
            roomRef.current?.players.find((player) => player.id === message.byId)?.name ??
            "A player";
          const targetName =
            roomRef.current?.players.find((player) => player.id === message.targetId)?.name ??
            "a player";
          pushFeed(`${byName} hit ${targetName} with ${meta.label}`, "accent");
          if (message.targetId === selfId) {
            setEffects((current) => [
              ...current.filter((effect) => effect.type !== message.sabotageType),
              {
                type: message.sabotageType,
                endsAt: message.endsAt,
                byId: message.byId,
              },
            ]);
            pushToast({
              tone: "sabotage",
              title: `Incoming: ${meta.label}`,
              message: meta.description,
            });
          } else if (message.byId === selfId) {
            pushToast({
              tone: "success",
              title: "Sabotage deployed",
              message: `${meta.label} → ${targetName}`,
            });
          }
          if (message.byId === selfId) setSabotageUsed(true);
          return;
        }
        case "roundEnd": {
          setRoundEnd(message);
          setCountdown(null);
          setMoveFeedback(null);
          setEffects([]);
          setSabotageUsed(false);
          pushFeed(`Round ${message.roundIndex + 1} complete`, "info");
          return;
        }
        case "matchEnd": {
          setMatchEnd(message);
          setRoundEnd(null);
          setCountdown(null);
          setEffects([]);
          setMoveFeedback(null);
          const selfId = sessionRef.current?.user.id;
          const delta = message.ratingDeltas.find((entry) => entry.playerId === selfId)?.delta ?? 0;
          const current = sessionRef.current;
          if (current && !current.user.isGuest && delta !== 0) {
            const next: PlayerSession = {
              ...current,
              user: { ...current.user, rating: current.user.rating + delta },
            };
            sessionRef.current = next;
            setSession(next);
          }
          pushFeed("Match complete — ratings settled", "success");
          window.setTimeout(() => {
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ v: PROTOCOL_VERSION, type: "leaderboard" }));
            }
          }, 1_200);
          return;
        }
        case "leaderboard": {
          setLeaderboard(message);
          setLeaderboardLoading(false);
          return;
        }
        case "error": {
          setBusy(null);
          setLeaderboardLoading(false);
          const isAuthError = AUTH_ERROR_CODES.has(message.code);
          if (message.code === "session_expired") {
            tokenRef.current = null;
            writeStoredToken(null);
            sessionRef.current = null;
            setSession(null);
            setRestoring(false);
            resetTransient();
          }
          if (isAuthError) {
            setAuthError(message.message);
            if (authFlowRef.current) return;
          }
          pushToast({
            tone: "error",
            title: ERROR_TITLES[message.code] ?? "Request failed",
            message: message.message,
          });
          return;
        }
        default: {
          const exhaustive: never = message;
          void exhaustive;
        }
      }
    },
    [applyRoomScores, pushFeed, pushToast, resetTransient, sendMessage],
  );

  const scheduleReconnect = useCallback(() => {
    if (manualCloseRef.current || !mountedRef.current) return;
    const attempt = reconnectAttemptRef.current;
    reconnectAttemptRef.current = attempt + 1;
    setStatus(attempt >= 6 ? "offline" : "reconnecting");
    // Never give up while the page is open: cap the backoff and keep probing so
    // a server restart, laptop wake, or temporary network loss self-heals.
    const delay = Math.min(800 * 2 ** Math.min(attempt, 4), 8_000);
    const timer = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      connectInternal();
    }, delay);
    reconnectTimerRef.current = timer;
  }, []);

  const connectInternal = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    manualCloseRef.current = false;
    setStatus(reconnectAttemptRef.current > 0 ? "reconnecting" : "connecting");
    const ws = new WebSocket(resolveSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      reconnectAttemptRef.current = 0;
      setStatus("online");
      const queued = authPayloadRef.current;
      authPayloadRef.current = null;
      if (queued) sendAuthNow(queued);
      else if (tokenRef.current) sendAuthNow({ token: tokenRef.current });
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      const json = parseJsonMessage(event.data);
      if (!json.ok) return;
      const parsed = parseServerMessage(json.value);
      if (!parsed.ok) return;
      handleServerMessage(parsed.data);
    };

    ws.onclose = (event) => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      if (manualCloseRef.current) {
        setStatus("offline");
        return;
      }
      if (event.code === 4002) {
        // A newer socket resumed this session. Reconnecting would steal it back.
        tokenRef.current = null;
        writeStoredToken(null);
        sessionRef.current = null;
        setSession(null);
        setRestoring(false);
        resetTransient();
        setStatus("offline");
        pushToast({
          tone: "warning",
          title: "Session opened elsewhere",
          message: "This tab was disconnected because the same account connected again.",
        });
        return;
      }
      if (event.code === 4001) {
        // The server closes unauthenticated sockets after AUTH_TIMEOUT_MS.
        // Reconnect so an idle sign-in screen is ready when the user submits.
        setStatus("reconnecting");
        scheduleReconnect();
        return;
      }
      setStatus("reconnecting");
      scheduleReconnect();
    };
  }, [handleServerMessage, pushToast, resetTransient, scheduleReconnect, sendAuthNow]);

  useEffect(() => {
    mountedRef.current = true;
    connectInternal();
    const timeout = window.setTimeout(() => setRestoring(false), 7_000);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timeout);
      manualCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close(1000, "unmount");
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, [connectInternal]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);
  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  const authenticate = useCallback(
    (input: AuthInput) => {
      authFlowRef.current = true;
      setAuthError(null);
      setBusy("auth");
      authPayloadRef.current = input;
      if (sendMessage({ type: "auth", ...input })) {
        authPayloadRef.current = null;
        return;
      }
      connectInternal();
    },
    [connectInternal, sendMessage],
  );

  const logout = useCallback(() => {
    if (roomRef.current) sendMessage({ type: "leave" });
    manualCloseRef.current = true;
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close(1000, "logout");
    tokenRef.current = null;
    writeStoredToken(null);
    sessionRef.current = null;
    authFlowRef.current = false;
    setSession(null);
    setRestoring(false);
    setAuthError(null);
    setBusy(null);
    setRoom(null);
    roomRef.current = null;
    setLeaderboard(null);
    resetTransient();
    setStatus("offline");
    const timer = window.setTimeout(() => {
      manualCloseRef.current = false;
      connectInternal();
    }, 120);
    timersRef.current.add(timer);
  }, [connectInternal, resetTransient, sendMessage]);

  const withAction = useCallback(
    (name: string, message: OutgoingMessage) => {
      setBusy(name);
      if (!sendMessage(message)) {
        setBusy(null);
        pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
        connectInternal();
      }
    },
    [connectInternal, pushToast, sendMessage],
  );

  const createRoom = useCallback(() => withAction("create", { type: "createRoom" }), [withAction]);
  const joinRoom = useCallback(
    (code: string) => withAction("join", { type: "joinRoom", code: code.trim().toUpperCase() }),
    [withAction],
  );
  const quickMatch = useCallback(() => withAction("quick", { type: "quickMatch" }), [withAction]);
  const setReady = useCallback(
    (ready: boolean) => {
      if (!sendMessage({ type: "ready", ready })) {
        pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
      }
    },
    [pushToast, sendMessage],
  );

  const leaveRoom = useCallback(() => {
    setBusy("leave");
    sendMessage({ type: "leave" });
  }, [sendMessage]);

  const leaveAndQuickMatch = useCallback(() => {
    pendingAfterLeaveRef.current = "quickMatch";
    setBusy("leave");
    if (!sendMessage({ type: "leave" })) {
      pendingAfterLeaveRef.current = null;
      setBusy(null);
      pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
      connectInternal();
    }
  }, [connectInternal, pushToast, sendMessage]);

  const requestLeaderboard = useCallback(() => {
    setLeaderboardLoading(true);
    if (!sendMessage({ type: "leaderboard" })) {
      setLeaderboardLoading(false);
      pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
    }
  }, [pushToast, sendMessage]);

  const submitMove = useCallback(
    (move: unknown, onResult: (result: MoveResultMessage) => void) => {
      const current = roundRef.current;
      if (!current) return;
      pendingMoveRef.current = { roundId: current.roundId, handler: onResult };
      if (!sendMessage({ type: "submitMove", roundId: current.roundId, move })) {
        pendingMoveRef.current = null;
        // Release the round UI immediately with a synthetic failure.
        onResult({
          v: PROTOCOL_VERSION,
          type: "moveResult",
          roundId: current.roundId,
          ok: false,
          reason: "Not connected",
          explanation: "Your move was not sent. Reconnecting to the arena…",
        });
        pushToast({ tone: "error", title: "Not connected", message: "Your move was not sent." });
      }
    },
    [pushToast, sendMessage],
  );

  const useSabotage = useCallback(
    (type: SabotageType, targetId: string) => {
      if (!sendMessage({ type: "useSabotage", sabotageType: type, targetId })) {
        pushToast({ tone: "error", title: "Not connected", message: "Sabotage was not sent." });
      }
    },
    [pushToast, sendMessage],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<GameContextValue>(
    () => ({
      status,
      busy,
      session,
      restoring,
      authError,
      room,
      countdown,
      round,
      scores,
      roundEnd,
      matchEnd,
      leaderboard,
      leaderboardLoading,
      effects,
      sabotageUsed,
      feed,
      toasts,
      moveFeedback,
      scoreFlash,
      serverOffset,
      authenticate,
      logout,
      createRoom,
      joinRoom,
      quickMatch,
      setReady,
      leaveRoom,
      leaveAndQuickMatch,
      requestLeaderboard,
      submitMove,
      useSabotage,
      dismissToast,
      clearAuthError,
    }),
    [
      status,
      busy,
      session,
      restoring,
      authError,
      room,
      countdown,
      round,
      scores,
      roundEnd,
      matchEnd,
      leaderboard,
      leaderboardLoading,
      effects,
      sabotageUsed,
      feed,
      toasts,
      moveFeedback,
      scoreFlash,
      serverOffset,
      authenticate,
      logout,
      createRoom,
      joinRoom,
      quickMatch,
      setReady,
      leaveRoom,
      leaveAndQuickMatch,
      requestLeaderboard,
      submitMove,
      useSabotage,
      dismissToast,
      clearAuthError,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const value = useContext(GameContext);
  if (!value) throw new Error("useGame must be used inside GameProvider");
  return value;
}

/** A ticking server clock for countdowns and round timers. */
export function useServerNow(intervalMs = 100): number {
  const { serverOffset } = useGame();
  const [now, setNow] = useState(() => Date.now() + serverOffset);
  useEffect(() => {
    setNow(Date.now() + serverOffset);
    const timer = window.setInterval(() => setNow(Date.now() + serverOffset), intervalMs);
    return () => window.clearInterval(timer);
  }, [serverOffset, intervalMs]);
  return now;
}
