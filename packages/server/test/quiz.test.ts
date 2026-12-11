import { describe, expect, it } from "vitest";

import { QUESTION_COUNT, QUIZ_DIFFICULTIES, QUIZ_TOPICS } from "@algo-arena/shared";

import {
  MIN_QUESTIONS_PER_BUCKET,
  QUESTION_BANK,
  questionsFor,
  validateQuestionBank,
} from "../src/quiz/bank.js";
import { buildDeck, RecentQuestions } from "../src/quiz/deck.js";
import { createRng } from "../src/quiz/rng.js";
import {
  BASE_POINTS,
  scoreAnswer,
  SPEED_BONUS_MAX,
  STREAK_STEP_BONUS,
} from "../src/quiz/scoring.js";

describe("question bank", () => {
  it("passes structural validation", () => {
    const report = validateQuestionBank();
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("has at least twelve questions per topic and difficulty", () => {
    expect(QUESTION_BANK.length).toBeGreaterThanOrEqual(216);
    for (const topic of QUIZ_TOPICS) {
      for (const difficulty of QUIZ_DIFFICULTIES) {
        const count = questionsFor(topic, difficulty).length;
        expect(count, `${topic}:${difficulty}`).toBeGreaterThanOrEqual(MIN_QUESTIONS_PER_BUCKET);
      }
    }
  });

  it("keeps ids and prompts unique", () => {
    const ids = new Set(QUESTION_BANK.map((question) => question.id));
    const prompts = new Set(QUESTION_BANK.map((question) => question.prompt.trim().toLowerCase()));
    expect(ids.size).toBe(QUESTION_BANK.length);
    expect(prompts.size).toBe(QUESTION_BANK.length);
  });

  it("rejects a malformed question", () => {
    const report = validateQuestionBank([
      {
        id: "broken",
        topic: "sql",
        difficulty: "easy",
        prompt: "Pick one",
        options: ["a", "a", "b", "c"],
        answer: 9,
        explanation: "",
      },
    ]);
    expect(report.ok).toBe(false);
    expect(report.errors.length).toBeGreaterThan(0);
  });
});

describe("deck sampler", () => {
  it("builds a twenty-question mixed deck across every topic", () => {
    const deck = buildDeck({
      difficulty: "mixed",
      random: createRng("mixed-deck"),
    });
    expect(deck).toHaveLength(QUESTION_COUNT);
    expect(new Set(deck.map((question) => question.id)).size).toBe(QUESTION_COUNT);
    expect(new Set(deck.map((question) => question.topic)).size).toBe(QUIZ_TOPICS.length);

    const counts = { easy: 0, medium: 0, hard: 0 };
    for (const question of deck) counts[question.difficulty] += 1;
    expect(counts).toEqual({ easy: 7, medium: 7, hard: 6 });
  });

  it("keeps a fixed level while still mixing topics", () => {
    for (const difficulty of QUIZ_DIFFICULTIES) {
      const deck = buildDeck({ difficulty, random: createRng(`fixed-${difficulty}`) });
      expect(deck).toHaveLength(QUESTION_COUNT);
      expect(deck.every((question) => question.difficulty === difficulty)).toBe(true);
      expect(new Set(deck.map((question) => question.topic)).size).toBe(QUIZ_TOPICS.length);
    }
  });

  it("avoids recently used questions on the next deck", () => {
    const recent = new RecentQuestions();
    const first = buildDeck({ difficulty: "mixed", random: createRng("game-one") });
    recent.rememberAll(first.map((question) => question.id));

    const second = buildDeck({
      difficulty: "mixed",
      random: createRng("game-two"),
      recent: recent.snapshot(),
    });
    const overlap = second.filter((question) => recent.has(question.id));
    expect(overlap).toEqual([]);
    expect(second).toHaveLength(QUESTION_COUNT);
  });

  it("is deterministic for the same seed and differs across seeds", () => {
    const one = buildDeck({ difficulty: "medium", random: createRng("seed-a") });
    const two = buildDeck({ difficulty: "medium", random: createRng("seed-a") });
    const three = buildDeck({ difficulty: "medium", random: createRng("seed-b") });
    expect(one.map((question) => question.id)).toEqual(two.map((question) => question.id));
    expect(one.map((question) => question.id)).not.toEqual(three.map((question) => question.id));
  });

  it("shuffles options so the correct letter is not always A", () => {
    const byId = new Map(QUESTION_BANK.map((question) => [question.id, question]));
    const seen = new Set<number>();
    for (let seed = 0; seed < 40; seed += 1) {
      const deck = buildDeck({ difficulty: "mixed", random: createRng(`letters-${seed}`) });
      for (const question of deck) {
        const source = byId.get(question.id);
        expect(source).toBeDefined();
        if (!source) continue;
        // Same four choices, just reordered, and the correct text still matches.
        expect([...question.options].sort()).toEqual([...source.options].sort());
        expect(question.options[question.answer]).toBe(source.options[source.answer]);
        seen.add(question.answer);
      }
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  it("never repeats a question inside one deck", () => {
    for (let seed = 0; seed < 20; seed += 1) {
      const deck = buildDeck({ difficulty: "mixed", random: createRng(`fuzz-${seed}`) });
      expect(new Set(deck.map((question) => question.id)).size).toBe(QUESTION_COUNT);
    }
  });
});

describe("quiz scoring", () => {
  it("awards base points plus a full speed and streak bonus", () => {
    const scored = scoreAnswer({
      difficulty: "medium",
      correct: true,
      remainingMs: 15_000,
      timeLimitMs: 15_000,
      streakBefore: 0,
    });
    expect(scored.correct).toBe(true);
    expect(scored.streakAfter).toBe(1);
    expect(scored.scoreDelta).toBe(BASE_POINTS.medium + SPEED_BONUS_MAX);
  });

  it("scales the speed bonus with the remaining time", () => {
    const scored = scoreAnswer({
      difficulty: "easy",
      correct: true,
      remainingMs: 0,
      timeLimitMs: 12_000,
      streakBefore: 0,
    });
    expect(scored.scoreDelta).toBe(BASE_POINTS.easy);
  });

  it("caps the streak bonus at four steps", () => {
    const scored = scoreAnswer({
      difficulty: "hard",
      correct: true,
      remainingMs: 0,
      timeLimitMs: 18_000,
      streakBefore: 10,
    });
    expect(scored.scoreDelta).toBe(BASE_POINTS.hard + 4 * STREAK_STEP_BONUS);
    expect(scored.streakAfter).toBe(11);
  });

  it("resets the streak and awards nothing on a miss", () => {
    const scored = scoreAnswer({
      difficulty: "hard",
      correct: false,
      remainingMs: 18_000,
      timeLimitMs: 18_000,
      streakBefore: 5,
    });
    expect(scored).toEqual({ correct: false, scoreDelta: 0, streakAfter: 0 });
  });
});
