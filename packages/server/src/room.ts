import { MAX_LIVES, MAX_PLAYERS } from "@algo-arena/shared";
import type { PublicPlayer, PublicRoomState, PublicRound, RoomPhase } from "@algo-arena/shared";

/** Everyone starts at the provisional rating; Phase 4 loads persisted ratings. */
export const DEFAULT_RATING = 1_200;

export interface RoomPlayer {
  userId: string;
  name: string;
  isGuest: boolean;
  /** Stable 0..3 seat used for player ordering in every snapshot. */
  seat: number;
  ready: boolean;
  connected: boolean;
  score: number;
  streak: number;
  lives: number;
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
  round: PublicRound | null;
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

/** A match may only start when all four seats are filled, connected, and ready. */
export function isAllReady(room: Room): boolean {
  const players = [...room.players.values()];
  return (
    players.length === MAX_PLAYERS && players.every((player) => player.ready && player.connected)
  );
}

/** Public projection: no session tokens, no seeds, no solutions. */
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
      lives: player.lives,
      placement: player.placement,
    }));

  return {
    code: room.code,
    phase: room.phase,
    revision: room.revision,
    maxPlayers: MAX_PLAYERS,
    players,
    allReady: isAllReady(room),
    round: room.round,
    createdAt: room.createdAt,
  };
}

/** Reset per-match player stats without touching identity or connection state. */
export function resetPlayerForMatch(player: RoomPlayer): void {
  player.score = 0;
  player.streak = 0;
  player.lives = MAX_LIVES;
  player.placement = null;
}
