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
  AnswerAckMessage,
  ClientMessageInput,
  ErrorCode,
  LeaderboardMessage,
  MatchDifficulty,
  MatchEndMessage,
  PublicRoomState,
  QuestionEndMessage,
  QuestionStartMessage,
  ServerMessage,
  SessionMessage,
} from "@algo-arena/shared";

import { TOPIC_META } from "../lib/quiz";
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
  tone: "info" | "success" | "error" | "warning";
  title: string;
  message?: string;
}

export interface FeedItem {
  id: number;
  text: string;
  tone: "info" | "accent" | "danger" | "success";
  at: number;
}

export interface CountdownState {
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
  question: QuestionStartMessage | null;
  questionEnd: QuestionEndMessage | null;
  matchEnd: MatchEndMessage | null;
  /** The option this player locked for the active question, if any. */
  answeredChoice: number | null;
  answerAck: AnswerAckMessage | null;
  leaderboard: LeaderboardMessage | null;
  leaderboardLoading: boolean;
  feed: FeedItem[];
  toasts: Toast[];
  serverOffset: number;
  authenticate(input: AuthInput): void;
  logout(): void;
  createRoom(difficulty?: MatchDifficulty): void;
  joinRoom(code: string): void;
  quickMatch(difficulty?: MatchDifficulty): void;
  setDifficulty(difficulty: MatchDifficulty): void;
  setReady(ready: boolean): void;
  /** Host-only: begins the lobby match once two players are connected. */
  startMatch(): void;
  leaveRoom(): void;
  leaveAndQuickMatch(): void;
  requestLeaderboard(): void;
  answer(questionId: string, choiceIndex: number): void;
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
  question_not_active: "Question closed",
  already_answered: "Already answered",
  invalid_answer: "Invalid answer",
  rate_limited: "Slow down",
  message_too_large: "Message too large",
  unsupported_version: "Update required",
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
  const [question, setQuestion] = useState<QuestionStartMessage | null>(null);
  const [questionEnd, setQuestionEnd] = useState<QuestionEndMessage | null>(null);
  const [matchEnd, setMatchEnd] = useState<MatchEndMessage | null>(null);
  const [answeredChoice, setAnsweredChoice] = useState<number | null>(null);
  const [answerAck, setAnswerAck] = useState<AnswerAckMessage | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardMessage | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [serverOffset, setServerOffset] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const manualCloseRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const tokenRef = useRef<string | null>(readStoredToken());
  const sessionRef = useRef<PlayerSession | null>(null);
  const roomRef = useRef<PublicRoomState | null>(null);
  const questionRef = useRef<QuestionStartMessage | null>(null);
  const authPayloadRef = useRef<AuthInput | null>(null);
  const authFlowRef = useRef(false);
  const pendingAfterLeaveRef = useRef<"quickMatch" | null>(null);
  const toastSeqRef = useRef(0);
  const feedSeqRef = useRef(0);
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
    setQuestion(null);
    setQuestionEnd(null);
    setMatchEnd(null);
    setAnsweredChoice(null);
    setAnswerAck(null);
    questionRef.current = null;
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
            if (message.room.phase === "lobby") {
              setCountdown(null);
              setQuestion(null);
              setQuestionEnd(null);
              setMatchEnd(null);
              setAnsweredChoice(null);
              setAnswerAck(null);
              questionRef.current = null;
            }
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
          setCountdown({ startsAt: message.startsAt, durationMs: message.durationMs });
          setQuestion(null);
          setQuestionEnd(null);
          setAnsweredChoice(null);
          setAnswerAck(null);
          questionRef.current = null;
          return;
        }
        case "questionStart": {
          setServerOffset(message.startsAt - Date.now());
          setQuestion(message);
          questionRef.current = message;
          setCountdown(null);
          setQuestionEnd(null);
          setAnsweredChoice(null);
          setAnswerAck(null);
          return;
        }
        case "answerAck": {
          setAnswerAck(message);
          if (questionRef.current?.questionId === message.questionId) {
            setAnsweredChoice(message.choiceIndex);
          }
          return;
        }
        case "questionEnd": {
          setQuestionEnd(message);
          setCountdown(null);
          const topic = TOPIC_META[message.topic]?.short ?? message.topic;
          const correct = message.results.filter((result) => result.correct).length;
          pushFeed(
            `Q${message.questionIndex + 1} · ${topic} · ${correct}/${message.results.length} correct`,
            correct > 0 ? "accent" : "info",
          );
          return;
        }
        case "matchEnd": {
          setMatchEnd(message);
          setQuestion(null);
          setQuestionEnd(null);
          setCountdown(null);
          setAnsweredChoice(null);
          questionRef.current = null;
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
          const timer = window.setTimeout(() => {
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ v: PROTOCOL_VERSION, type: "leaderboard" }));
            }
            timersRef.current.delete(timer);
          }, 1_200);
          timersRef.current.add(timer);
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
    [pushFeed, pushToast, resetTransient, sendMessage],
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

  const createRoom = useCallback(
    (difficulty?: MatchDifficulty) =>
      withAction(
        "create",
        difficulty ? { type: "createRoom", difficulty } : { type: "createRoom" },
      ),
    [withAction],
  );
  const joinRoom = useCallback(
    (code: string) => withAction("join", { type: "joinRoom", code: code.trim().toUpperCase() }),
    [withAction],
  );
  const quickMatch = useCallback(
    (difficulty?: MatchDifficulty) =>
      withAction("quick", difficulty ? { type: "quickMatch", difficulty } : { type: "quickMatch" }),
    [withAction],
  );
  const setDifficulty = useCallback(
    (difficulty: MatchDifficulty) => {
      if (!sendMessage({ type: "setDifficulty", difficulty })) {
        pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
      }
    },
    [pushToast, sendMessage],
  );
  const setReady = useCallback(
    (ready: boolean) => {
      if (!sendMessage({ type: "ready", ready })) {
        pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
      }
    },
    [pushToast, sendMessage],
  );

  const startMatch = useCallback(() => {
    if (!sendMessage({ type: "startMatch" })) {
      pushToast({ tone: "error", title: "Not connected", message: "Reconnecting to the arena…" });
    }
  }, [pushToast, sendMessage]);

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

  const answer = useCallback(
    (questionId: string, choiceIndex: number) => {
      // Lock the UI immediately; the server ack is authoritative.
      setAnsweredChoice(choiceIndex);
      if (!sendMessage({ type: "answer", questionId, choiceIndex })) {
        setAnsweredChoice(null);
        pushToast({ tone: "error", title: "Not connected", message: "Your answer was not sent." });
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
      question,
      questionEnd,
      matchEnd,
      answeredChoice,
      answerAck,
      leaderboard,
      leaderboardLoading,
      feed,
      toasts,
      serverOffset,
      authenticate,
      logout,
      createRoom,
      joinRoom,
      quickMatch,
      setDifficulty,
      setReady,
      startMatch,
      leaveRoom,
      leaveAndQuickMatch,
      requestLeaderboard,
      answer,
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
      question,
      questionEnd,
      matchEnd,
      answeredChoice,
      answerAck,
      leaderboard,
      leaderboardLoading,
      feed,
      toasts,
      serverOffset,
      authenticate,
      logout,
      createRoom,
      joinRoom,
      quickMatch,
      setDifficulty,
      setReady,
      startMatch,
      leaveRoom,
      leaveAndQuickMatch,
      requestLeaderboard,
      answer,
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

/** A ticking server clock for countdowns and question timers. */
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
