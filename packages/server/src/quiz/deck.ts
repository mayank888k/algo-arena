import { QUESTION_COUNT, QUIZ_TOPICS } from "@algo-arena/shared";
import type { MatchDifficulty, QuizDifficulty, QuizTopic } from "@algo-arena/shared";

import { QUESTION_BANK, questionsFor } from "./bank.js";
import { pick, shuffle } from "./rng.js";
import type { QuizQuestion } from "./types.js";

const RECENT_LIMIT = 72;

/**
 * Ring buffer of recently served question ids. Keeping roughly three matches
 * worth of ids makes back-to-back games feel fresh without starving a bucket.
 */
export class RecentQuestions {
  private ids: string[] = [];

  constructor(private readonly limit = RECENT_LIMIT) {}

  has(id: string): boolean {
    return this.ids.includes(id);
  }

  remember(id: string): void {
    this.ids.push(id);
    while (this.ids.length > this.limit) this.ids.shift();
  }

  rememberAll(ids: Iterable<string>): void {
    for (const id of ids) this.remember(id);
  }

  snapshot(): ReadonlySet<string> {
    return new Set(this.ids);
  }

  clear(): void {
    this.ids = [];
  }

  get size(): number {
    return this.ids.length;
  }
}

export interface BuildDeckOptions {
  difficulty: MatchDifficulty;
  random: () => number;
  recent?: ReadonlySet<string>;
  bank?: readonly QuizQuestion[];
}

/** Mixed decks use 7 easy, 7 medium, 6 hard; fixed decks use one level. */
function difficultyBag(difficulty: MatchDifficulty, random: () => number): QuizDifficulty[] {
  if (difficulty !== "mixed") return Array.from({ length: QUESTION_COUNT }, () => difficulty);
  return shuffle(
    [
      ...Array.from({ length: 7 }, () => "easy" as const),
      ...Array.from({ length: 7 }, () => "medium" as const),
      ...Array.from({ length: 6 }, () => "hard" as const),
    ],
    random,
  );
}

/** 20 slots across six topics: 4, 4, 3, 3, 3, 3 after shuffling topic order. */
function topicSlots(random: () => number): QuizTopic[] {
  const topics = shuffle([...QUIZ_TOPICS], random);
  const slots: QuizTopic[] = [];
  topics.forEach((topic, index) => {
    const quota = index < 2 ? 4 : 3;
    for (let count = 0; count < quota; count += 1) slots.push(topic);
  });
  return shuffle(slots, random);
}

function poolFor(
  bank: readonly QuizQuestion[],
  topic: QuizTopic,
  difficulty: QuizDifficulty,
): readonly QuizQuestion[] {
  if (bank === QUESTION_BANK) return questionsFor(topic, difficulty);
  return bank.filter((question) => question.topic === topic && question.difficulty === difficulty);
}

/**
 * Randomize option order per match so the correct letter cannot be predicted.
 * The bank authors lean heavily on option A; shuffling makes every slot equally
 * likely while keeping the same correct text and explanation.
 */
function shuffleOptions(question: QuizQuestion, random: () => number): QuizQuestion {
  const order = shuffle(
    question.options.map((_, index) => index),
    random,
  );
  const options = order.map((index) => question.options[index]) as [string, string, string, string];
  const answer = order.indexOf(question.answer) as QuizQuestion["answer"];
  return { ...question, options, answer };
}

export function buildDeck(options: BuildDeckOptions): QuizQuestion[] {
  const bank = options.bank ?? QUESTION_BANK;
  const recent = options.recent ?? new Set<string>();
  const slots = topicSlots(options.random);
  const difficulties = difficultyBag(options.difficulty, options.random);
  const used = new Set<string>();
  const deck: QuizQuestion[] = [];

  for (const [index, topic] of slots.entries()) {
    const preferredDifficulty = difficulties[index] ?? "medium";
    let candidates = poolFor(bank, topic, preferredDifficulty).filter(
      (question) => !used.has(question.id),
    );

    if (candidates.length === 0) {
      // Fallback for tiny custom banks only: any unused question in this topic.
      candidates = bank.filter((question) => question.topic === topic && !used.has(question.id));
    }
    if (candidates.length === 0) {
      candidates = bank.filter((question) => !used.has(question.id));
    }
    if (candidates.length === 0) {
      throw new Error(`question bank exhausted after ${deck.length} slots`);
    }

    const fresh = candidates.filter((question) => !recent.has(question.id));
    const chosen = pick(fresh.length > 0 ? fresh : candidates, options.random);
    used.add(chosen.id);
    deck.push(shuffleOptions(chosen, options.random));
  }

  return deck;
}
