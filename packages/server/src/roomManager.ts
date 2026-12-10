import { randomInt } from "node:crypto";

import {
  DEFAULT_MATCH_DIFFICULTY,
  MAX_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from "@algo-arena/shared";
import type { ErrorCode, MatchDifficulty } from "@algo-arena/shared";

import { DEFAULT_RATING, bumpRoom } from "./room.js";
import type { Room, RoomPlayer } from "./room.js";

export interface Identity {
  userId: string;
  name: string;
  isGuest: boolean;
  /** Persisted Elo for accounts; guests use the provisional default. */
  rating?: number;
}

export type RoomClosedReason = "empty" | "stale";

export interface RoomManagerHooks {
  onRoomState(room: Room): void;
  onRoomClosed(code: string, memberIds: string[], reason: RoomClosedReason): void;
  /** Called after a seat is permanently removed (leave or grace expiry). */
  onPlayerRemoved?(room: Room, userId: string): void;
}

export interface RoomManagerOptions {
  hooks: RoomManagerHooks;
  reconnectGraceMs: number;
  roomIdleTimeoutMs: number;
  now?: () => number;
  codeFactory?: () => string;
}

export type RoomError = { ok: false; error: ErrorCode; message: string };
export type RoomResult = { ok: true; room: Room } | RoomError;

function fail(error: ErrorCode, message: string): RoomError {
  return { ok: false, error, message };
}

function defaultCodeFactory(): string {
  let code = "";
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length));
  }
  return code;
}

/**
 * Authoritative in-memory room state. Every mutation bumps the room revision and
 * notifies the transport layer; transports only serialize snapshots.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly userRoom = new Map<string, string>();
  private readonly hooks: RoomManagerHooks;
  private readonly reconnectGraceMs: number;
  private readonly roomIdleTimeoutMs: number;
  private readonly now: () => number;
  private readonly codeFactory: () => string;

  constructor(options: RoomManagerOptions) {
    this.hooks = options.hooks;
    this.reconnectGraceMs = options.reconnectGraceMs;
    this.roomIdleTimeoutMs = options.roomIdleTimeoutMs;
    this.now = options.now ?? Date.now;
    this.codeFactory = options.codeFactory ?? defaultCodeFactory;
  }

  createRoom(
    identity: Identity,
    difficulty: MatchDifficulty = DEFAULT_MATCH_DIFFICULTY,
  ): RoomResult {
    if (this.userRoom.has(identity.userId)) {
      return fail("already_in_room", "You are already in a room. Leave it first.");
    }

    const code = this.generateRoomCode();
    const now = this.now();
    const room: Room = {
      code,
      phase: "lobby",
      revision: 1,
      hostId: identity.userId,
      players: new Map(),
      difficulty,
      question: null,
      questionIndex: 0,
      createdAt: now,
      updatedAt: now,
      removeTimers: new Map(),
    };

    this.addPlayer(room, identity, now);
    this.rooms.set(code, room);
    this.userRoom.set(identity.userId, code);
    this.hooks.onRoomState(room);
    return { ok: true, room };
  }

  joinRoom(identity: Identity, rawCode: string): RoomResult {
    const code = rawCode.trim().toUpperCase();
    const currentCode = this.userRoom.get(identity.userId);
    if (currentCode) {
      const current = this.rooms.get(currentCode);
      if (currentCode === code && current) return { ok: true, room: current };
      return fail("already_in_room", "You are already in a room. Leave it first.");
    }

    const room = this.rooms.get(code);
    if (!room) return fail("room_not_found", "That room code does not exist.");
    if (room.phase !== "lobby") {
      return fail("room_in_progress", "That match has already started.");
    }
    if (room.players.size >= MAX_PLAYERS) {
      return fail("room_full", "That room is full.");
    }

    const now = this.now();
    this.addPlayer(room, identity, now);
    this.userRoom.set(identity.userId, code);
    this.bump(room, now);
    this.hooks.onRoomState(room);
    return { ok: true, room };
  }

  quickMatch(
    identity: Identity,
    difficulty: MatchDifficulty = DEFAULT_MATCH_DIFFICULTY,
  ): RoomResult {
    const existingCode = this.userRoom.get(identity.userId);
    if (existingCode) {
      const existing = this.rooms.get(existingCode);
      if (existing) return { ok: true, room: existing };
    }

    const candidates = [...this.rooms.values()]
      .filter(
        (room) =>
          room.phase === "lobby" &&
          room.difficulty === difficulty &&
          room.players.size < MAX_PLAYERS &&
          [...room.players.values()].every((player) => player.connected),
      )
      .sort((a, b) => b.players.size - a.players.size || a.createdAt - b.createdAt);

    const candidate = candidates[0];
    if (candidate) return this.joinRoom(identity, candidate.code);
    return this.createRoom(identity, difficulty);
  }

  setDifficulty(identity: Identity, difficulty: MatchDifficulty): RoomResult {
    const room = this.getRoomForUser(identity.userId);
    if (!room) return fail("not_in_room", "Join a room before choosing a difficulty.");
    if (room.phase !== "lobby") {
      return fail("room_in_progress", "The match has already started.");
    }
    if (room.hostId !== identity.userId) {
      return fail("not_host", "Only the host can change the difficulty.");
    }
    if (room.difficulty === difficulty) return { ok: true, room };

    room.difficulty = difficulty;
    this.bump(room, this.now());
    this.hooks.onRoomState(room);
    return { ok: true, room };
  }

  setReady(identity: Identity, ready: boolean): RoomResult {
    const room = this.getRoomForUser(identity.userId);
    if (!room) return fail("not_in_room", "Join a room before readying up.");
    if (room.phase !== "lobby") {
      return fail("room_in_progress", "The match has already started.");
    }
    const player = room.players.get(identity.userId);
    if (!player) return fail("not_in_room", "Join a room before readying up.");
    if (player.ready === ready) return { ok: true, room };

    player.ready = ready;
    this.bump(room, this.now());
    this.hooks.onRoomState(room);
    return { ok: true, room };
  }

  /** Explicit leave. Returns the room that was left, or null if none. */
  leave(userId: string): Room | null {
    const room = this.getRoomForUser(userId);
    if (!room) return null;
    this.removePlayer(room, userId);
    return room;
  }

  markDisconnected(userId: string): Room | null {
    const room = this.getRoomForUser(userId);
    if (!room) return null;
    const player = room.players.get(userId);
    if (!player || !player.connected) return room;

    const now = this.now();
    player.connected = false;
    player.disconnectedAt = now;
    player.ready = false;

    const existingTimer = room.removeTimers.get(userId);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => this.onGraceExpired(room.code, userId), this.reconnectGraceMs);
    timer.unref();
    room.removeTimers.set(userId, timer);

    this.bump(room, now);
    this.hooks.onRoomState(room);
    return room;
  }

  /** Called after authentication. Always re-broadcasts so a replacement socket syncs. */
  reconnect(userId: string): Room | null {
    const room = this.getRoomForUser(userId);
    if (!room) return null;
    const player = room.players.get(userId);
    if (!player) return null;

    const timer = room.removeTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      room.removeTimers.delete(userId);
    }
    player.connected = true;
    player.disconnectedAt = null;

    this.bump(room, this.now());
    this.hooks.onRoomState(room);
    return room;
  }

  private onGraceExpired(code: string, userId: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const player = room.players.get(userId);
    if (!player || player.connected) return;
    this.removePlayer(room, userId);
  }

  private removePlayer(room: Room, userId: string): void {
    if (!room.players.has(userId)) return;
    room.players.delete(userId);
    this.userRoom.delete(userId);

    const timer = room.removeTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      room.removeTimers.delete(userId);
    }

    this.bump(room, this.now());

    if (room.hostId === userId) {
      room.hostId = this.electHost(room);
    }

    // Notify the match layer only after the room's own invariants are updated.
    this.hooks.onPlayerRemoved?.(room, userId);

    if (room.players.size === 0) {
      this.closeRoom(room, "empty");
      return;
    }
    this.hooks.onRoomState(room);
  }

  private electHost(room: Room): string {
    const bySeat = [...room.players.values()].sort((a, b) => a.seat - b.seat);
    const connected = bySeat.find((player) => player.connected);
    return (connected ?? bySeat[0])?.userId ?? "";
  }

  private closeRoom(room: Room, reason: RoomClosedReason): void {
    const memberIds = [...room.players.keys()];
    for (const timer of room.removeTimers.values()) clearTimeout(timer);
    room.removeTimers.clear();
    for (const userId of memberIds) this.userRoom.delete(userId);
    room.players.clear();
    room.phase = "closed";
    this.rooms.delete(room.code);
    this.hooks.onRoomClosed(room.code, memberIds, reason);
  }

  private addPlayer(room: Room, identity: Identity, now: number): void {
    const usedSeats = new Set([...room.players.values()].map((player) => player.seat));
    let seat = 0;
    while (usedSeats.has(seat) && seat < MAX_PLAYERS) seat += 1;

    const player: RoomPlayer = {
      userId: identity.userId,
      name: identity.name,
      isGuest: identity.isGuest,
      seat,
      ready: false,
      connected: true,
      score: 0,
      streak: 0,
      correctCount: 0,
      answered: false,
      rating: identity.rating ?? DEFAULT_RATING,
      placement: null,
      joinedAt: now,
      disconnectedAt: null,
    };
    room.players.set(identity.userId, player);
  }

  private bump(room: Room, now: number): void {
    bumpRoom(room, now);
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const code = this.codeFactory().trim().toUpperCase();
      if (code.length === ROOM_CODE_LENGTH && !this.rooms.has(code)) return code;
    }
    throw new Error("Unable to allocate a unique room code");
  }

  getRoomForUser(userId: string): Room | null {
    const code = this.userRoom.get(userId);
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  getRoom(code: string): Room | null {
    return this.rooms.get(code.trim().toUpperCase()) ?? null;
  }

  /** Close empty/abandoned lobbies. Called by the server's maintenance loop. */
  cleanup(now: number = this.now()): number {
    let closed = 0;
    for (const room of [...this.rooms.values()]) {
      if (room.players.size === 0) {
        this.closeRoom(room, "empty");
        closed += 1;
        continue;
      }
      const idleFor = now - room.updatedAt;
      const idleCloseable = room.phase === "lobby" || room.phase === "matchEnd";
      if (idleCloseable && idleFor >= this.roomIdleTimeoutMs) {
        this.closeRoom(room, "stale");
        closed += 1;
      }
    }
    return closed;
  }

  /** Release every timer without firing hooks (used during server shutdown). */
  destroy(): void {
    for (const room of this.rooms.values()) {
      for (const timer of room.removeTimers.values()) clearTimeout(timer);
    }
    this.rooms.clear();
    this.userRoom.clear();
  }

  stats(): { rooms: number; players: number; lobbies: number } {
    let players = 0;
    let lobbies = 0;
    for (const room of this.rooms.values()) {
      players += room.players.size;
      if (room.phase === "lobby") lobbies += 1;
    }
    return { rooms: this.rooms.size, players, lobbies };
  }

  isInRoom(userId: string): boolean {
    return this.userRoom.has(userId);
  }
}
