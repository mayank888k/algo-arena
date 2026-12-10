import type { QuizDifficulty } from "@algo-arena/shared";

/** Base points awarded for a correct answer, before speed and streak bonuses. */
export const BASE_POINTS: Record<QuizDifficulty, number> = {
  easy: 100,
  medium: 150,
  hard: 200,
};

/** A fast correct answer can add up to this many points. */
export const SPEED_BONUS_MAX = 60;

/** Each consecutive correct answer adds this many points, capped. */
export const STREAK_STEP_BONUS = 20;
export const STREAK_BONUS_CAP = 4;

export interface ScoreAnswerInput {
  difficulty: QuizDifficulty;
  correct: boolean;
  remainingMs: number;
  timeLimitMs: number;
  streakBefore: number;
}

export interface ScoreAnswerResult {
  correct: boolean;
  scoreDelta: number;
  streakAfter: number;
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Server-authoritative scoring. Only correctness, remaining time, and the
 * current streak are considered; clients cannot influence any of them.
 */
export function scoreAnswer(input: ScoreAnswerInput): ScoreAnswerResult {
  if (!input.correct) return { correct: false, scoreDelta: 0, streakAfter: 0 };

  const streakAfter = Math.max(0, Math.floor(input.streakBefore)) + 1;
  const speedBonus = Math.floor(
    SPEED_BONUS_MAX * clampRatio(input.remainingMs / input.timeLimitMs),
  );
  const streakBonus = Math.min(streakAfter - 1, STREAK_BONUS_CAP) * STREAK_STEP_BONUS;

  return {
    correct: true,
    scoreDelta: BASE_POINTS[input.difficulty] + speedBonus + streakBonus,
    streakAfter,
  };
}
