import { MAX_PLAYERS, PROTOCOL_VERSION, ROUND_COUNT, ROUND_KINDS } from "@algo-arena/shared";
import type {
  ErrorCode,
  PublicStanding,
  RoundKind,
  SabotageType,
  ServerMessage,
} from "@algo-arena/shared";

import type { Room, RoomPlayer } from "./room.js";
import { bumpRoom, resetPlayerForMatch } from "./room.js";
import type { RoundRuntime } from "./matchEngine.js";
import {
  createInitialProgress,
  createRoundRuntime,
  defaultMatchSeed,
  isRoundComplete,
  publicPuzzle,
  validateRoundMove,
} from "./matchEngine.js";
import { applyEloDelta, computeEloDeltas } from "./elo.js";
import { difficultyFromRating, timeLimitFor } from "./rounds/index.js";

export interface MatchCompletionPlayer {
  userId: string;
  name: string;
  isGuest: boolean;
  score: number;
  placement: number;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
}

export interface MatchCompletionRound {
  index: number;
  kind: RoundKind;
  difficulty: number;
  startsAt: number;
  endsAt: number;
}

/** Everything Phase 4 needs to persist one finished match, exactly once. */
export interface MatchCompletion {
  roomCode: string;
  startedAt: number;
  endedAt: number;
  rounds: MatchCompletionRound[];
  players: MatchCompletionPlayer[];
  ratingDeltas: { playerId: string; delta: number }[];
}

export interface MatchHooks {
  /** Send one message to a single connected player. */
  send(userId: string, message: ServerMessage): void;
  /** Send one message to every connected player still in the room. */
  broadcast(room: Room, message: ServerMessage): void;
  /** Re-broadcast the authoritative room snapshot after score/life mutations. */
  roomChanged(room: Room): void;
  /** Fired exactly once when a match ends, after ratings are applied. */
  onMatchComplete?(result: MatchCompletion): void;
}

export interface MatchOptions {
  countdownMs: number;
  roundEndMs: number;
  /** When set, every round uses this limit instead of the engine default. */
  timeLimitOverrideMs?: number | null;
  now?: () => number;
  seedFactory?: (roomCode: string, roundIndex: number, kind: RoundKind) => string;
}

interface ActiveEffect {
  sabotageType: SabotageType;
  byId: string;
  endsAt: number;
}

interface PlayerMatchState {
  progress: unknown;
  /** Points earned in the current round; can be reduced by memoryLeak. */
  roundPoints: number;
  /** Points banked from completed rounds. */
  baseScore: number;
  completedAt: number | null;
  sabotageUsed: boolean;
  effects: ActiveEffect[];
}

type MatchPhase = "countdown" | "playing" | "roundEnd" | "matchEnd";

interface MatchState {
  room: Room;
  phase: MatchPhase;
  roundIndex: number;
  round: RoundRuntime | null;
  players: Map<string, PlayerMatchState>;
  completionOrder: string[];
  timers: Set<NodeJS.Timeout>;
  roundTimeout: NodeJS.Timeout | null;
  transitionTimer: NodeJS.Timeout | null;
  /** Wall-clock start of the current countdown, used to resync reconnecting clients. */
  countdownStartsAt: number | null;
  /** Wall-clock start of the match, persisted with the match record. */
  startedAt: number;
  /** Summary of every round that actually started. */
  roundSummaries: MatchCompletionRound[];
  /** Elo movement computed once at match end, reused for reconnecting clients. */
  ratingDeltas: { playerId: string; delta: number }[];
}

/** Streak bonus grows by one step per consecutive correct move, capped. */
const STREAK_BONUS_CAP = 4;
/** Placement bonus, in difficulty units, for the first four finishers. */
const COMPLETION_PLACE_BONUS = [50, 30, 15, 0] as const;

/** 10 points per difficulty, plus a streak multiplier, per accepted move. */
const MOVE_POINTS_PER_DIFFICULTY = 10;
/** Completion is worth a base plus a time-remaining fraction, scaled by difficulty. */
const COMPLETION_BASE_PER_DIFFICULTY = 100;

const EFFECT_DURATION_MS: Record<SabotageType, number> = {
  fogOfWar: 10_000,
  hintShield: 10_000,
  complexityTax: 12_000,
  memoryLeak: 0,
};

const MEMORY_LEAK_COST_PER_DIFFICULTY = 20;

function errorMessage(code: ErrorCode, message: string): ServerMessage {
  return { v: PROTOCOL_VERSION, type: "error", code, message };
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

/**
 * Authoritative match state machine. All clocks, scores, lives, streaks and
 * sabotage effects live here; clients only receive projections and send intents.
 */
export class MatchManager {
  private readonly matches = new Map<string, MatchState>();
  private readonly hooks: MatchHooks;
  private readonly countdownMs: number;
  private readonly roundEndMs: number;
  private readonly timeLimitOverrideMs: number | null;
  private readonly now: () => number;
  private readonly seedFactory: (roomCode: string, roundIndex: number, kind: RoundKind) => string;

  constructor(options: MatchOptions, hooks: MatchHooks) {
    this.hooks = hooks;
    this.countdownMs = Math.max(0, options.countdownMs);
    this.roundEndMs = Math.max(0, options.roundEndMs);
    this.timeLimitOverrideMs = options.timeLimitOverrideMs ?? null;
    this.now = options.now ?? Date.now;
    this.seedFactory = options.seedFactory ?? defaultMatchSeed;
  }

  hasMatch(roomCode: string): boolean {
    return this.matches.has(roomCode);
  }

  /** Start a match exactly once when a lobby has four ready, connected players. */
  startMatch(room: Room): void {
    if (this.matches.has(room.code)) return;
    if (room.phase !== "lobby") return;
    if (room.players.size !== MAX_PLAYERS) return;
    if (![...room.players.values()].every((player) => player.ready && player.connected)) return;

    const match: MatchState = {
      room,
      phase: "countdown",
      roundIndex: -1,
      round: null,
      players: new Map(),
      completionOrder: [],
      timers: new Set(),
      roundTimeout: null,
      transitionTimer: null,
      countdownStartsAt: null,
      startedAt: this.now(),
      roundSummaries: [],
      ratingDeltas: [],
    };

    for (const player of room.players.values()) {
      resetPlayerForMatch(player);
      match.players.set(player.userId, {
        progress: null,
        roundPoints: 0,
        baseScore: 0,
        completedAt: null,
        sabotageUsed: false,
        effects: [],
      });
    }

    this.matches.set(room.code, match);
    this.beginCountdown(match, 0);
  }

  handleMove(room: Room, userId: string, roundId: string, move: unknown): void {
    const match = this.matches.get(room.code);
    if (!match || match.phase !== "playing" || !match.round) {
      this.hooks.send(userId, errorMessage("round_not_active", "No round is active right now."));
      return;
    }
    if (match.round.id !== roundId) {
      this.hooks.send(
        userId,
        errorMessage("round_not_active", "That round is not the active round."),
      );
      return;
    }

    const player = room.players.get(userId);
    const state = match.players.get(userId);
    if (!player || !state) {
      this.hooks.send(userId, errorMessage("not_in_room", "You are not in this match."));
      return;
    }
    if (player.lives <= 0) {
      this.sendMoveResult(userId, match.round.id, false, "Eliminated", "You are out of lives.");
      return;
    }
    if (state.completedAt !== null) {
      this.sendMoveResult(userId, match.round.id, false, "Round complete", "You already finished.");
      return;
    }

    const result = validateRoundMove(match.round, state.progress, move);
    if (!result.ok) {
      this.handleWrongMove(room, player, state, match, userId, result.reason, result.explanation);
      return;
    }

    state.progress = result.nextProgress;
    const now = this.now();
    const difficulty = match.round.difficulty;
    const streakAfter = player.streak + 1;
    let delta =
      MOVE_POINTS_PER_DIFFICULTY * difficulty +
      Math.min(streakAfter - 1, STREAK_BONUS_CAP) * difficulty;
    delta = this.applyComplexityTax(state, delta, now);

    player.streak = streakAfter;
    state.roundPoints += delta;
    player.score = state.baseScore + state.roundPoints;

    const completed = isRoundComplete(match.round, state.progress);
    if (completed && state.completedAt === null) {
      const completionGain = this.completionBonus(
        match.round,
        match.completionOrder.length + 1,
        now,
      );
      const taxed = this.applyComplexityTax(state, completionGain, now);
      state.completedAt = now;
      match.completionOrder.push(userId);
      state.roundPoints += taxed;
      player.score = state.baseScore + state.roundPoints;
      delta += taxed;
    }

    bumpRoom(room, now);
    this.sendMoveResult(userId, match.round.id, true, undefined, result.explanation, delta);
    this.broadcastScore(room, match, userId, delta, "move");
    this.hooks.roomChanged(room);

    if (this.allPlayersDone(room, match)) this.endRound(match);
  }

  handleSabotage(room: Room, userId: string, sabotageType: SabotageType, targetId: string): void {
    const match = this.matches.get(room.code);
    if (!match || match.phase !== "playing" || !match.round) {
      this.hooks.send(
        userId,
        errorMessage("sabotage_unavailable", "Sabotage is only available during a round."),
      );
      return;
    }

    const attacker = room.players.get(userId);
    const attackerState = match.players.get(userId);
    if (!attacker || !attackerState) {
      this.hooks.send(userId, errorMessage("not_in_room", "You are not in this match."));
      return;
    }
    if (attacker.lives <= 0 || attackerState.completedAt !== null) {
      this.hooks.send(
        userId,
        errorMessage("sabotage_unavailable", "You cannot sabotage right now."),
      );
      return;
    }
    if (attackerState.sabotageUsed) {
      this.hooks.send(
        userId,
        errorMessage("sabotage_unavailable", "You already used sabotage this round."),
      );
      return;
    }
    if (targetId === userId) {
      this.hooks.send(userId, errorMessage("sabotage_blocked", "You cannot target yourself."));
      return;
    }

    const target = room.players.get(targetId);
    const targetState = match.players.get(targetId);
    if (!target || !targetState || target.lives <= 0) {
      this.hooks.send(userId, errorMessage("sabotage_blocked", "That player cannot be targeted."));
      return;
    }

    const now = this.now();
    attackerState.sabotageUsed = true;
    const duration = EFFECT_DURATION_MS[sabotageType];
    const endsAt = now + duration;

    if (sabotageType === "memoryLeak") {
      const cost = MEMORY_LEAK_COST_PER_DIFFICULTY * match.round.difficulty;
      const before = target.score;
      targetState.roundPoints = Math.max(0, targetState.roundPoints - cost);
      target.score = targetState.baseScore + targetState.roundPoints;
      bumpRoom(room, now);
      this.hooks.broadcast(room, {
        v: PROTOCOL_VERSION,
        type: "sabotageApplied",
        sabotageType,
        byId: userId,
        targetId,
        endsAt: now,
      });
      this.broadcastScore(room, match, targetId, target.score - before, "memory_leak");
      this.hooks.roomChanged(room);
      return;
    }

    const existing = targetState.effects.findIndex(
      (effect) => effect.sabotageType === sabotageType,
    );
    const effect: ActiveEffect = { sabotageType, byId: userId, endsAt };
    if (existing >= 0) targetState.effects[existing] = effect;
    else targetState.effects.push(effect);

    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "sabotageApplied",
      sabotageType,
      byId: userId,
      targetId,
      endsAt,
    });
  }

  /** A seat was removed (leave or reconnect grace expired). */
  handlePlayerRemoved(room: Room, userId: string): void {
    const match = this.matches.get(room.code);
    if (!match) return;

    match.players.delete(userId);
    if (match.phase === "matchEnd" || room.players.size === 0) return;

    // A four-player match cannot meaningfully continue with an empty seat.
    if (room.players.size < MAX_PLAYERS) {
      this.finishMatch(match);
      return;
    }
    if (match.phase === "playing" && this.allPlayersDone(room, match, userId)) {
      this.endRound(match);
    }
  }

  /** Re-send the minimal authoritative state a reconnecting client needs. */
  resume(room: Room, userId: string): void {
    const match = this.matches.get(room.code);
    if (!match) return;
    const now = this.now();

    if (match.phase === "countdown" && match.countdownStartsAt !== null) {
      this.hooks.send(userId, {
        v: PROTOCOL_VERSION,
        type: "countdown",
        roundIndex: match.roundIndex,
        startsAt: match.countdownStartsAt,
        durationMs: this.countdownMs,
      });
      return;
    }

    if (match.phase === "playing" && match.round) {
      this.hooks.send(userId, this.roundStartMessage(match.round));
      this.hooks.send(userId, this.scoreUpdateMessage(room, match, userId, 0, "resync"));
      const state = match.players.get(userId);
      for (const effect of state?.effects ?? []) {
        if (effect.endsAt <= now) continue;
        this.hooks.send(userId, {
          v: PROTOCOL_VERSION,
          type: "sabotageApplied",
          sabotageType: effect.sabotageType,
          byId: effect.byId,
          targetId: userId,
          endsAt: effect.endsAt,
        });
      }
      return;
    }

    if (match.phase === "matchEnd") {
      this.hooks.send(userId, {
        v: PROTOCOL_VERSION,
        type: "matchEnd",
        standings: this.standings(room),
        ratingDeltas: match.ratingDeltas,
      });
    }
  }

  handleRoomClosed(roomCode: string): void {
    const match = this.matches.get(roomCode);
    if (!match) return;
    this.cancelTimers(match);
    this.matches.delete(roomCode);
  }

  close(): void {
    for (const match of this.matches.values()) this.cancelTimers(match);
    this.matches.clear();
  }

  stats(): { matches: number; playing: number } {
    let playing = 0;
    for (const match of this.matches.values()) {
      if (match.phase === "playing") playing += 1;
    }
    return { matches: this.matches.size, playing };
  }

  private beginCountdown(match: MatchState, roundIndex: number): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match) return;
    if (room.players.size < 2) {
      this.finishMatch(match);
      return;
    }
    if (roundIndex >= ROUND_COUNT) {
      this.finishMatch(match);
      return;
    }
    if (![...room.players.values()].some((player) => player.lives > 0)) {
      this.finishMatch(match);
      return;
    }

    const now = this.now();
    match.phase = "countdown";
    match.roundIndex = roundIndex;
    match.round = null;

    room.phase = "countdown";
    room.round = null;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    const startsAt = now + this.countdownMs;
    match.countdownStartsAt = startsAt;
    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "countdown",
      roundIndex,
      startsAt,
      durationMs: this.countdownMs,
    });

    match.transitionTimer = this.schedule(match, this.countdownMs, () => {
      match.transitionTimer = null;
      this.startRound(match);
    });
  }

  private startRound(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match || match.phase !== "countdown") return;

    const index = match.roundIndex;
    const kind = ROUND_KINDS[index];
    if (!kind) {
      this.finishMatch(match);
      return;
    }

    const now = this.now();
    const difficulty = this.difficultyFor(room);
    const timeLimitMs = this.timeLimitOverrideMs ?? timeLimitFor(kind, difficulty);
    const runtime = createRoundRuntime({
      id: `${room.code}-R${index + 1}`,
      index,
      kind,
      seed: this.seedFactory(room.code, index, kind),
      difficulty,
      startsAt: now,
      timeLimitMs,
    });

    match.phase = "playing";
    match.round = runtime;
    match.completionOrder = [];
    match.countdownStartsAt = null;
    match.roundSummaries.push({
      index: runtime.index,
      kind: runtime.kind,
      difficulty: runtime.difficulty,
      startsAt: runtime.startsAt,
      endsAt: runtime.endsAt,
    });

    for (const state of match.players.values()) {
      state.progress = createInitialProgress(runtime);
      state.roundPoints = 0;
      state.completedAt = null;
      state.sabotageUsed = false;
      state.effects = [];
    }

    room.phase = "playing";
    room.round = {
      id: runtime.id,
      index,
      kind,
      startsAt: runtime.startsAt,
      endsAt: runtime.endsAt,
      timeLimitMs: runtime.timeLimitMs,
    };
    bumpRoom(room, now);
    this.hooks.roomChanged(room);
    this.hooks.broadcast(room, this.roundStartMessage(runtime));

    match.roundTimeout = this.schedule(match, timeLimitMs, () => {
      match.roundTimeout = null;
      this.endRound(match);
    });
  }

  private endRound(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match || match.phase !== "playing") return;
    const round = match.round;
    if (!round) return;

    this.clearTimer(match, match.roundTimeout);
    match.roundTimeout = null;

    const now = this.now();
    const ranked = this.rankPlayers(room, match);
    ranked.forEach((player, position) => {
      player.placement = position + 1;
      const state = match.players.get(player.userId);
      if (state) {
        state.baseScore += state.roundPoints;
        state.roundPoints = 0;
        player.score = state.baseScore;
      }
    });

    match.phase = "roundEnd";
    match.countdownStartsAt = null;
    room.phase = "roundEnd";
    room.round = null;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    const lastRound = round.index >= ROUND_COUNT - 1;
    const nextRoundStartsAt = lastRound ? null : now + this.roundEndMs + this.countdownMs;
    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "roundEnd",
      roundId: round.id,
      roundIndex: round.index,
      kind: round.kind,
      standings: this.standings(room),
      nextRoundStartsAt,
    });

    match.transitionTimer = this.schedule(match, this.roundEndMs, () => {
      match.transitionTimer = null;
      if (lastRound) this.finishMatch(match);
      else this.beginCountdown(match, round.index + 1);
    });
  }

  private finishMatch(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match || match.phase === "matchEnd") return;

    this.clearTimer(match, match.roundTimeout);
    this.clearTimer(match, match.transitionTimer);
    match.roundTimeout = null;
    match.transitionTimer = null;

    const now = this.now();
    const ranked = this.rankPlayers(room, match);
    ranked.forEach((player, position) => {
      player.placement = position + 1;
      const state = match.players.get(player.userId);
      if (state) {
        state.baseScore += state.roundPoints;
        state.roundPoints = 0;
        player.score = state.baseScore;
      }
    });

    match.phase = "matchEnd";
    match.round = null;
    match.countdownStartsAt = null;
    room.phase = "matchEnd";
    room.round = null;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    if (room.players.size === 0) return;

    const entries = ranked.map((player) => ({
      userId: player.userId,
      rating: player.rating,
      placement: player.placement ?? MAX_PLAYERS,
    }));
    const deltas = computeEloDeltas(entries);

    const completionPlayers: MatchCompletionPlayer[] = ranked.map((player) => {
      const ratingBefore = player.rating;
      const delta = deltas.get(player.userId) ?? 0;
      const ratingAfter = applyEloDelta(ratingBefore, delta);
      player.rating = ratingAfter;
      return {
        userId: player.userId,
        name: player.name,
        isGuest: player.isGuest,
        score: player.score,
        placement: player.placement ?? MAX_PLAYERS,
        ratingBefore,
        ratingAfter,
        delta,
      };
    });

    match.ratingDeltas = ranked.map((player) => ({
      playerId: player.userId,
      delta: deltas.get(player.userId) ?? 0,
    }));

    this.hooks.onMatchComplete?.({
      roomCode: room.code,
      startedAt: match.startedAt,
      endedAt: now,
      rounds: match.roundSummaries.map((round) => ({ ...round })),
      players: completionPlayers,
      ratingDeltas: match.ratingDeltas.map((entry) => ({ ...entry })),
    });

    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "matchEnd",
      standings: this.standings(room),
      ratingDeltas: match.ratingDeltas,
    });
  }

  private handleWrongMove(
    room: Room,
    player: RoomPlayer,
    state: PlayerMatchState,
    match: MatchState,
    userId: string,
    reason: string | undefined,
    explanation: string | undefined,
  ): void {
    const now = this.now();
    const roundId = match.round?.id ?? "";
    player.streak = 0;
    const hadLife = player.lives > 0;
    if (hadLife) player.lives = Math.max(0, player.lives - 1);

    bumpRoom(room, now);
    this.sendMoveResult(
      userId,
      roundId,
      false,
      reason ?? "Invalid move",
      explanation ?? "That move is not valid. Streak reset.",
      undefined,
      hadLife,
    );
    this.broadcastScore(room, match, userId, 0, "wrong_move");
    this.hooks.roomChanged(room);

    if (this.allPlayersDone(room, match)) this.endRound(match);
  }

  private sendMoveResult(
    userId: string,
    roundId: string,
    ok: boolean,
    reason?: string,
    explanation?: string,
    scoreDelta?: number,
    lifeLost?: boolean,
  ): void {
    const message: ServerMessage = {
      v: PROTOCOL_VERSION,
      type: "moveResult",
      roundId,
      ok,
      ...(reason ? { reason: truncate(reason, 200) } : {}),
      ...(explanation ? { explanation: truncate(explanation, 500) } : {}),
      ...(scoreDelta !== undefined ? { scoreDelta } : {}),
      ...(lifeLost !== undefined ? { lifeLost } : {}),
    };
    this.hooks.send(userId, message);
  }

  private roundStartMessage(runtime: RoundRuntime): ServerMessage {
    return {
      v: PROTOCOL_VERSION,
      type: "roundStart",
      roundId: runtime.id,
      roundIndex: runtime.index,
      kind: runtime.kind,
      puzzle: publicPuzzle(runtime),
      startsAt: runtime.startsAt,
      endsAt: runtime.endsAt,
      timeLimitMs: runtime.timeLimitMs,
    };
  }

  private scoreUpdateMessage(
    room: Room,
    match: MatchState,
    actorId: string,
    delta: number,
    reason: string,
  ): ServerMessage {
    const players = [...room.players.values()]
      .sort((a, b) => a.seat - b.seat)
      .map((player) => {
        const state = match.players.get(player.userId);
        return {
          id: player.userId,
          score: player.score,
          roundScore: state?.roundPoints ?? 0,
          streak: player.streak,
          delta: player.userId === actorId ? delta : 0,
        };
      });
    return { v: PROTOCOL_VERSION, type: "scoreUpdate", players, reason };
  }

  private broadcastScore(
    room: Room,
    match: MatchState,
    actorId: string,
    delta: number,
    reason: string,
  ): void {
    this.hooks.broadcast(room, this.scoreUpdateMessage(room, match, actorId, delta, reason));
  }

  private completionBonus(round: RoundRuntime, place: number, now: number): number {
    const remaining = Math.max(0, round.endsAt - now);
    const ratio = round.timeLimitMs > 0 ? remaining / round.timeLimitMs : 0;
    const placeBonus = COMPLETION_PLACE_BONUS[place - 1] ?? 0;
    return (
      Math.round(
        COMPLETION_BASE_PER_DIFFICULTY * round.difficulty +
          ratio * COMPLETION_BASE_PER_DIFFICULTY * round.difficulty,
      ) +
      placeBonus * round.difficulty
    );
  }

  private applyComplexityTax(state: PlayerMatchState, points: number, now: number): number {
    const taxed = state.effects.some(
      (effect) => effect.sabotageType === "complexityTax" && effect.endsAt > now,
    );
    return taxed ? Math.floor(points / 2) : points;
  }

  private allPlayersDone(room: Room, match: MatchState, ignoreUserId?: string): boolean {
    const players = [...room.players.values()].filter((player) => player.userId !== ignoreUserId);
    if (players.length === 0) return false;
    return players.every((player) => {
      if (player.lives <= 0) return true;
      const state = match.players.get(player.userId);
      return state ? state.completedAt !== null : true;
    });
  }

  private rankPlayers(room: Room, match: MatchState): RoomPlayer[] {
    return [...room.players.values()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aFinished = match.players.get(a.userId)?.completedAt ?? Number.POSITIVE_INFINITY;
      const bFinished = match.players.get(b.userId)?.completedAt ?? Number.POSITIVE_INFINITY;
      if (aFinished !== bFinished) return aFinished - bFinished;
      return a.seat - b.seat;
    });
  }

  private standings(room: Room): PublicStanding[] {
    return [...room.players.values()]
      .sort((a, b) => (a.placement ?? MAX_PLAYERS) - (b.placement ?? MAX_PLAYERS))
      .map((player) => ({
        playerId: player.userId,
        name: player.name,
        score: player.score,
        placement: player.placement ?? MAX_PLAYERS,
      }));
  }

  private difficultyFor(room: Room): ReturnType<typeof difficultyFromRating> {
    const players = [...room.players.values()];
    if (players.length === 0) return difficultyFromRating(0);
    const average = players.reduce((sum, player) => sum + player.rating, 0) / players.length;
    return difficultyFromRating(average);
  }

  private schedule(match: MatchState, delayMs: number, run: () => void): NodeJS.Timeout {
    const timer = setTimeout(
      () => {
        match.timers.delete(timer);
        run();
      },
      Math.max(0, delayMs),
    );
    timer.unref();
    match.timers.add(timer);
    return timer;
  }

  private clearTimer(match: MatchState, timer: NodeJS.Timeout | null): void {
    if (!timer) return;
    clearTimeout(timer);
    match.timers.delete(timer);
  }

  private cancelTimers(match: MatchState): void {
    for (const timer of match.timers) clearTimeout(timer);
    match.timers.clear();
    match.roundTimeout = null;
    match.transitionTimer = null;
  }
}
