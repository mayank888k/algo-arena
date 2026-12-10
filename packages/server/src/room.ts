import {
  DEFAULT_MATCH_DIFFICULTY,
  MAX_PLAYERS,
  MIN_PLAYERS,
  QUESTION_COUNT,
} from "@algo-arena/shared";
import type {
  MatchDifficulty,
  PublicPlayer,
  PublicQuestion,
  PublicRoomState,
  RoomPhase,
} from "@algo-arena/shared";

/** Everyone starts at the provisional rating; Phase 4 loads persisted ratings. */
export const DEFAULT_RATING = 1_200;

export interface RoomPlayer {
  userId: string;
  name: string;
  isGuest: boolean;
  /** Stable 0..MAX_PLAYERS-1 seat used for player ordering in every snapshot. */
  seat: number;
  ready: boolean;
  connected: boolean;
  score: number;
  streak: number;
  correctCount: number;
  /** True once this player has locked an answer for the active question. */
  answered: boolean;
  rating: number;
  placement: number | null;
  joinedAt: number;
  disconnectedAt: number | null;
}

export interface Room {
  code: string;
  phase: RoomPhase;
  /** Monotonic revision, incremented on every observable mutation. */
  revision: number;
  hostId: string;
  players: Map<string, RoomPlayer>;
  /** Host-selected match difficulty; locked once the match starts. */
  difficulty: MatchDifficulty;
  question: PublicQuestion | null;
  questionIndex: number;
  createdAt: number;
  updatedAt: number;
  /** Pending reconnect-grace removal timers, keyed by userId. */
  removeTimers: Map<string, NodeJS.Timeout>;
}

/** Shared revision helper so match code mutates rooms exactly like the lobby does. */
export function bumpRoom(room: Room, now: number): void {
  room.revision += 1;
  room.updatedAt = now;
}

/** Informational: every connected player has readied up (two or more). */
export function isAllReady(room: Room): boolean {
  const players = [...room.players.values()];
  return (
    players.length >= MIN_PLAYERS && players.every((player) => player.ready && player.connected)
  );
}

/** The host may start once at least two players are connected. */
export function canStartMatch(room: Room): boolean {
  return [...room.players.values()].filter((player) => player.connected).length >= MIN_PLAYERS;
}

/** Public projection: no session tokens, no seeds, no answers. */
export function snapshotRoom(room: Room, _now: number): PublicRoomState {
  const players = [...room.players.values()]
    .sort((a, b) => a.seat - b.seat)
    .map<PublicPlayer>((player) => ({
      id: player.userId,
      name: player.name,
      isGuest: player.isGuest,
      ready: player.ready,
      connected: player.connected,
      isHost: player.userId === room.hostId,
      score: player.score,
      streak: player.streak,
      correctCount: player.correctCount,
      answered: player.answered,
      placement: player.placement,
    }));

  return {
    code: room.code,
    phase: room.phase,
    revision: room.revision,
    maxPlayers: MAX_PLAYERS,
    players,
    allReady: isAllReady(room),
    difficulty: room.difficulty,
    question: room.question,
    questionIndex: room.questionIndex,
    questionCount: QUESTION_COUNT,
    createdAt: room.createdAt,
  };
}

/** Reset per-match player stats without touching identity or connection state. */
export function resetPlayerForMatch(player: RoomPlayer): void {
  player.score = 0;
  player.streak = 0;
  player.correctCount = 0;
  player.answered = false;
  player.placement = null;
}

export { DEFAULT_MATCH_DIFFICULTY };
