import { PROTOCOL_VERSION, QUESTION_COUNT, QUESTION_TIME_LIMITS_MS } from "@algo-arena/shared";
import type {
  AnswerResult,
  ErrorCode,
  PublicStanding,
  QuestionEndMessage,
  QuizDifficulty,
  QuizTopic,
  ServerMessage,
} from "@algo-arena/shared";

import { applyEloDelta, computeEloDeltas } from "./elo.js";
import { buildDeck, RecentQuestions } from "./quiz/deck.js";
import { createRng } from "./quiz/rng.js";
import { scoreAnswer } from "./quiz/scoring.js";
import type { QuizQuestion } from "./quiz/types.js";
import type { Room, RoomPlayer } from "./room.js";
import { bumpRoom, canStartMatch, resetPlayerForMatch } from "./room.js";

export interface MatchCompletionPlayer {
  userId: string;
  name: string;
  isGuest: boolean;
  score: number;
  correctCount: number;
  placement: number;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
}

export interface MatchCompletionQuestion {
  index: number;
  questionId: string;
  topic: QuizTopic;
  difficulty: QuizDifficulty;
  startsAt: number;
  endsAt: number;
}

/** Everything persistence needs to store one finished match, exactly once. */
export interface MatchCompletion {
  roomCode: string;
  startedAt: number;
  endedAt: number;
  questions: MatchCompletionQuestion[];
  players: MatchCompletionPlayer[];
  ratingDeltas: { playerId: string; delta: number }[];
}

export interface MatchHooks {
  /** Send one message to a single connected player. */
  send(userId: string, message: ServerMessage): void;
  /** Send one message to every connected player still in the room. */
  broadcast(room: Room, message: ServerMessage): void;
  /** Re-broadcast the authoritative room snapshot after score/answer mutations. */
  roomChanged(room: Room): void;
  /** Fired exactly once when a match ends, after ratings are applied. */
  onMatchComplete?(result: MatchCompletion): void;
}

export type DeckFactory = (room: Room, recent: ReadonlySet<string>) => QuizQuestion[];

export interface MatchOptions {
  countdownMs: number;
  revealMs: number;
  /** When set, every question uses this limit instead of the difficulty default. */
  questionTimeLimitMs?: number | null;
  now?: () => number;
  deckFactory?: DeckFactory;
  recent?: RecentQuestions;
}

interface StoredAnswer {
  choiceIndex: number;
  correct: boolean;
  scoreDelta: number;
  /** Streak value to apply once the question closes, so live scores stay hidden. */
  streakAfter: number;
}

interface ActiveQuestion {
  question: QuizQuestion;
  index: number;
  startsAt: number;
  endsAt: number;
  timeLimitMs: number;
  answers: Map<string, StoredAnswer>;
  /** True once pending answers have been added to player totals at reveal. */
  settled: boolean;
}

type MatchPhase = "countdown" | "playing" | "reveal" | "matchEnd";

interface MatchState {
  room: Room;
  phase: MatchPhase;
  deck: QuizQuestion[];
  questionIndex: number;
  active: ActiveQuestion | null;
  timers: Set<NodeJS.Timeout>;
  questionTimer: NodeJS.Timeout | null;
  transitionTimer: NodeJS.Timeout | null;
  /** Wall-clock start of the initial countdown, used to resync reconnecting clients. */
  countdownStartsAt: number | null;
  /** Wall-clock start of the match, persisted with the match record. */
  startedAt: number;
  /** Summary of every question that actually started. */
  questionSummaries: MatchCompletionQuestion[];
  /** Elo movement computed once at match end, reused for reconnecting clients. */
  ratingDeltas: { playerId: string; delta: number }[];
  /** Last reveal payload, replayed to a client that reconnects during reveal. */
  lastQuestionEnd: QuestionEndMessage | null;
  /** Number of players seated when the match started; losing a seat ends the match. */
  rosterSize: number;
}

function errorMessage(code: ErrorCode, message: string): ServerMessage {
  return { v: PROTOCOL_VERSION, type: "error", code, message };
}

/**
 * Authoritative quiz state machine. All questions, timers, answers, scores and
 * ratings live here; clients only receive projections and send answer intents.
 */
export class MatchManager {
  private readonly matches = new Map<string, MatchState>();
  private readonly hooks: MatchHooks;
  private readonly countdownMs: number;
  private readonly revealMs: number;
  private readonly questionTimeLimitOverrideMs: number | null;
  private readonly now: () => number;
  private readonly deckFactory: DeckFactory | null;
  private readonly recent: RecentQuestions;

  constructor(options: MatchOptions, hooks: MatchHooks) {
    this.hooks = hooks;
    this.countdownMs = Math.max(0, options.countdownMs);
    this.revealMs = Math.max(0, options.revealMs);
    this.questionTimeLimitOverrideMs = options.questionTimeLimitMs ?? null;
    this.now = options.now ?? Date.now;
    this.deckFactory = options.deckFactory ?? null;
    this.recent = options.recent ?? new RecentQuestions();
  }

  hasMatch(roomCode: string): boolean {
    return this.matches.has(roomCode);
  }

  /** Start a match exactly once when the host asks and two players are connected. */
  startMatch(room: Room): void {
    if (this.matches.has(room.code)) return;
    if (room.phase !== "lobby") return;
    if (!canStartMatch(room)) return;

    const deck = this.buildDeck(room);
    if (deck.length !== QUESTION_COUNT) {
      throw new Error(`deck must contain exactly ${QUESTION_COUNT} questions`);
    }
    this.recent.rememberAll(deck.map((question) => question.id));

    const now = this.now();
    const match: MatchState = {
      room,
      phase: "countdown",
      deck,
      questionIndex: 0,
      active: null,
      timers: new Set(),
      questionTimer: null,
      transitionTimer: null,
      countdownStartsAt: null,
      startedAt: now,
      questionSummaries: [],
      ratingDeltas: [],
      lastQuestionEnd: null,
      // Snapshot the roster: a match cannot continue if a starting seat empties.
      rosterSize: room.players.size,
    };

    for (const player of room.players.values()) resetPlayerForMatch(player);
    this.matches.set(room.code, match);
    this.beginCountdown(match);
  }

  /** Accept one answer intent. The client never sends correctness or points. */
  handleAnswer(room: Room, userId: string, questionId: string, choiceIndex: number): void {
    const match = this.matches.get(room.code);
    if (!match || match.phase !== "playing" || !match.active) {
      this.hooks.send(
        userId,
        errorMessage("question_not_active", "No question is active right now."),
      );
      return;
    }
    if (match.active.question.id !== questionId) {
      this.hooks.send(
        userId,
        errorMessage("question_not_active", "That question is not the active question."),
      );
      return;
    }

    const player = room.players.get(userId);
    if (!player) {
      this.hooks.send(userId, errorMessage("not_in_room", "You are not in this match."));
      return;
    }
    if (match.active.answers.has(userId)) {
      this.hooks.send(userId, errorMessage("already_answered", "You already answered this one."));
      return;
    }

    const now = this.now();
    if (now >= match.active.endsAt) {
      this.hooks.send(userId, errorMessage("question_not_active", "The answer window has closed."));
      return;
    }
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 3) {
      this.hooks.send(userId, errorMessage("invalid_answer", "Choose one of the four options."));
      return;
    }

    const question = match.active.question;
    const correct = choiceIndex === question.answer;
    const scored = scoreAnswer({
      difficulty: question.difficulty,
      correct,
      remainingMs: Math.max(0, match.active.endsAt - now),
      timeLimitMs: match.active.timeLimitMs,
      streakBefore: player.streak,
    });

    player.answered = true;

    match.active.answers.set(userId, {
      choiceIndex,
      correct,
      scoreDelta: scored.scoreDelta,
      streakAfter: scored.streakAfter,
    });

    this.hooks.send(userId, {
      v: PROTOCOL_VERSION,
      type: "answerAck",
      questionId: question.id,
      choiceIndex,
    });

    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    if (this.allPlayersAnswered(room, match)) this.endQuestion(match);
  }

  /** A seat was removed (leave or reconnect grace expired). */
  handlePlayerRemoved(room: Room, userId: string): void {
    const match = this.matches.get(room.code);
    if (!match) return;

    match.active?.answers.delete(userId);
    if (match.phase === "matchEnd" || room.players.size === 0) return;

    // A started match cannot meaningfully continue with an empty seat.
    if (room.players.size < match.rosterSize) {
      this.finishMatch(match);
      return;
    }
    if (match.phase === "playing" && this.allPlayersAnswered(room, match)) {
      this.endQuestion(match);
    }
  }

  /** Re-send the minimal authoritative state a reconnecting client needs. */
  resume(room: Room, userId: string): void {
    const match = this.matches.get(room.code);
    if (!match) return;

    if (match.phase === "countdown" && match.countdownStartsAt !== null) {
      this.hooks.send(userId, {
        v: PROTOCOL_VERSION,
        type: "countdown",
        startsAt: match.countdownStartsAt,
        durationMs: this.countdownMs,
      });
      return;
    }

    if (match.phase === "playing" && match.active) {
      this.hooks.send(userId, this.questionStartMessage(match.active));
      return;
    }

    if (match.phase === "reveal" && match.lastQuestionEnd) {
      this.hooks.send(userId, match.lastQuestionEnd);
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

  private buildDeck(room: Room): QuizQuestion[] {
    if (this.deckFactory) return this.deckFactory(room, this.recent.snapshot());
    const random = createRng(`${room.code}:${room.createdAt}:${room.difficulty}`);
    return buildDeck({
      difficulty: room.difficulty,
      random,
      recent: this.recent.snapshot(),
    });
  }

  private beginCountdown(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match) return;
    if (room.players.size < match.rosterSize) {
      this.finishMatch(match);
      return;
    }

    const now = this.now();
    match.phase = "countdown";
    match.questionIndex = 0;
    match.active = null;
    match.lastQuestionEnd = null;

    room.phase = "countdown";
    room.question = null;
    room.questionIndex = 0;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    const startsAt = now + this.countdownMs;
    match.countdownStartsAt = startsAt;
    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "countdown",
      startsAt,
      durationMs: this.countdownMs,
    });

    match.transitionTimer = this.schedule(match, this.countdownMs, () => {
      match.transitionTimer = null;
      this.startQuestion(match);
    });
  }

  private startQuestion(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match) return;
    if (match.phase !== "countdown" && match.phase !== "reveal") return;
    if (match.questionIndex >= QUESTION_COUNT) {
      this.finishMatch(match);
      return;
    }

    const question = match.deck[match.questionIndex];
    if (!question) {
      this.finishMatch(match);
      return;
    }

    const now = this.now();
    const timeLimitMs = Math.max(
      1,
      this.questionTimeLimitOverrideMs ?? QUESTION_TIME_LIMITS_MS[question.difficulty],
    );
    const startsAt = now;
    const endsAt = now + timeLimitMs;

    match.phase = "playing";
    match.countdownStartsAt = null;
    match.lastQuestionEnd = null;
    match.active = {
      question,
      index: match.questionIndex,
      startsAt,
      endsAt,
      timeLimitMs,
      answers: new Map(),
      settled: false,
    };
    match.questionSummaries.push({
      index: match.questionIndex,
      questionId: question.id,
      topic: question.topic,
      difficulty: question.difficulty,
      startsAt,
      endsAt,
    });

    for (const player of room.players.values()) player.answered = false;

    room.phase = "playing";
    room.questionIndex = match.questionIndex;
    room.question = this.publicQuestion(match.active);
    bumpRoom(room, now);
    this.hooks.roomChanged(room);
    this.hooks.broadcast(room, this.questionStartMessage(match.active));

    match.questionTimer = this.schedule(match, timeLimitMs, () => {
      match.questionTimer = null;
      this.endQuestion(match);
    });
  }

  private endQuestion(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match || match.phase !== "playing") return;
    const active = match.active;
    if (!active) return;

    this.clearTimer(match, match.questionTimer);
    match.questionTimer = null;

    const now = this.now();
    this.settleAnswers(room, match);
    const results = this.buildResults(room, match);
    const ranked = this.rankPlayers(room);
    const lastQuestion = active.index >= QUESTION_COUNT - 1;
    const nextQuestionStartsAt = lastQuestion ? null : now + this.revealMs;

    const message: QuestionEndMessage = {
      v: PROTOCOL_VERSION,
      type: "questionEnd",
      questionId: active.question.id,
      questionIndex: active.index,
      questionCount: QUESTION_COUNT,
      topic: active.question.topic,
      difficulty: active.question.difficulty,
      correctIndex: active.question.answer,
      explanation: active.question.explanation,
      results,
      standings: this.standings(room, ranked),
      nextQuestionStartsAt,
    };
    match.lastQuestionEnd = message;
    match.phase = "reveal";

    for (const player of room.players.values()) player.answered = false;
    room.phase = "reveal";
    room.question = null;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);
    this.hooks.broadcast(room, message);

    match.transitionTimer = this.schedule(match, this.revealMs, () => {
      match.transitionTimer = null;
      if (lastQuestion) {
        this.finishMatch(match);
      } else {
        match.questionIndex += 1;
        this.startQuestion(match);
      }
    });
  }

  private finishMatch(match: MatchState): void {
    const room = match.room;
    if (this.matches.get(room.code) !== match || match.phase === "matchEnd") return;

    this.clearTimer(match, match.questionTimer);
    this.clearTimer(match, match.transitionTimer);
    match.questionTimer = null;
    match.transitionTimer = null;

    const now = this.now();
    this.settleAnswers(room, match);
    const ranked = this.rankPlayers(room);
    match.phase = "matchEnd";
    match.active = null;
    match.countdownStartsAt = null;
    match.lastQuestionEnd = null;

    room.phase = "matchEnd";
    room.question = null;
    bumpRoom(room, now);
    this.hooks.roomChanged(room);

    if (room.players.size === 0) return;

    const entries = ranked.map((player) => ({
      userId: player.userId,
      rating: player.rating,
      placement: player.placement ?? ranked.length,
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
        correctCount: player.correctCount,
        placement: player.placement ?? ranked.length,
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
      questions: match.questionSummaries.map((question) => ({ ...question })),
      players: completionPlayers,
      ratingDeltas: match.ratingDeltas.map((entry) => ({ ...entry })),
    });

    this.hooks.broadcast(room, {
      v: PROTOCOL_VERSION,
      type: "matchEnd",
      standings: this.standings(room, ranked),
      ratingDeltas: match.ratingDeltas,
    });
  }

  private publicQuestion(active: ActiveQuestion) {
    return {
      id: active.question.id,
      index: active.index,
      topic: active.question.topic,
      difficulty: active.question.difficulty,
      startsAt: active.startsAt,
      endsAt: active.endsAt,
      timeLimitMs: active.timeLimitMs,
    };
  }

  private questionStartMessage(active: ActiveQuestion): ServerMessage {
    return {
      v: PROTOCOL_VERSION,
      type: "questionStart",
      questionId: active.question.id,
      questionIndex: active.index,
      questionCount: QUESTION_COUNT,
      topic: active.question.topic,
      difficulty: active.question.difficulty,
      prompt: active.question.prompt,
      options: [...active.question.options],
      startsAt: active.startsAt,
      endsAt: active.endsAt,
      timeLimitMs: active.timeLimitMs,
    };
  }

  /**
   * Add locked-in answers to the public totals once, when the question closes.
   * Scores, streaks, and correct counts stay frozen while the clock runs.
   */
  private settleAnswers(room: Room, match: MatchState): void {
    const active = match.active;
    if (!active || active.settled) return;
    active.settled = true;
    for (const [userId, answer] of active.answers) {
      const player = room.players.get(userId);
      if (!player) continue;
      player.score += answer.scoreDelta;
      player.streak = answer.streakAfter;
      if (answer.correct) player.correctCount += 1;
    }
  }

  private buildResults(room: Room, match: MatchState): AnswerResult[] {
    const active = match.active;
    if (!active) return [];
    return [...room.players.values()]
      .sort((a, b) => a.seat - b.seat)
      .map((player) => {
        const stored = active.answers.get(player.userId);
        if (!stored) player.streak = 0;
        return {
          playerId: player.userId,
          choiceIndex: stored?.choiceIndex ?? null,
          correct: stored?.correct ?? false,
          scoreDelta: stored?.scoreDelta ?? 0,
          score: player.score,
          streak: player.streak,
          correctCount: player.correctCount,
        };
      });
  }

  private allPlayersAnswered(room: Room, match: MatchState): boolean {
    if (!match.active || room.players.size === 0) return false;
    return [...room.players.values()].every((player) => match.active?.answers.has(player.userId));
  }

  private rankPlayers(room: Room): RoomPlayer[] {
    const ranked = [...room.players.values()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.seat - b.seat;
    });
    ranked.forEach((player, position) => {
      player.placement = position + 1;
    });
    return ranked;
  }

  private standings(room: Room, ranked = this.rankPlayers(room)): PublicStanding[] {
    return ranked.map((player) => ({
      playerId: player.userId,
      name: player.name,
      score: player.score,
      correctCount: player.correctCount,
      placement: player.placement ?? room.players.size,
    }));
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
    match.questionTimer = null;
    match.transitionTimer = null;
  }
}
