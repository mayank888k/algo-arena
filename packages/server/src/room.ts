import { MAX_PLAYERS } from "@algo-arena/shared";
import type { PublicPlayer, PublicRoomState, PublicRound, RoomPhase } from "@algo-arena/shared";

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
      placement: player.placement,
    }));

  const allReady =
    players.length === MAX_PLAYERS && players.every((player) => player.ready && player.connected);

  return {
    code: room.code,
    phase: room.phase,
    revision: room.revision,
    maxPlayers: MAX_PLAYERS,
    players,
    allReady,
    round: room.round,
    createdAt: room.createdAt,
  };
}
