import { QUESTION_COUNT, QUIZ_DIFFICULTIES, QUIZ_TOPICS } from "@algo-arena/shared";
import type { QuizDifficulty, QuizTopic } from "@algo-arena/shared";

import { AGENTIC_AI_QUESTIONS } from "./questions/agentic-ai.js";
import { DATABASE_QUESTIONS } from "./questions/databases.js";
import { DSA_QUESTIONS } from "./questions/dsa.js";
import { NETWORK_QUESTIONS } from "./questions/networks.js";
import { OS_QUESTIONS } from "./questions/os.js";
import { SQL_QUESTIONS } from "./questions/sql.js";
import type { QuizQuestion } from "./types.js";

/** Every question the server can draw from. Never bundled into the client. */
export const QUESTION_BANK: readonly QuizQuestion[] = [
  ...DSA_QUESTIONS,
  ...DATABASE_QUESTIONS,
  ...SQL_QUESTIONS,
  ...NETWORK_QUESTIONS,
  ...OS_QUESTIONS,
  ...AGENTIC_AI_QUESTIONS,
];

/** Per topic+difficulty minimum used by validation and deck construction. */
export const MIN_QUESTIONS_PER_BUCKET = 12;

/** Protocol limits mirrored here so content mistakes fail before they reach a client. */
const MAX_PROMPT_LENGTH = 400;
const MAX_OPTION_LENGTH = 200;
const MAX_EXPLANATION_LENGTH = 500;

export type QuestionBucket = `${QuizTopic}:${QuizDifficulty}`;

function bucketKey(topic: QuizTopic, difficulty: QuizDifficulty): QuestionBucket {
  return `${topic}:${difficulty}`;
}

const buckets = new Map<QuestionBucket, QuizQuestion[]>();
for (const topic of QUIZ_TOPICS) {
  for (const difficulty of QUIZ_DIFFICULTIES) {
    buckets.set(bucketKey(topic, difficulty), []);
  }
}
for (const question of QUESTION_BANK) {
  buckets.get(bucketKey(question.topic, question.difficulty))?.push(question);
}

export function questionsFor(
  topic: QuizTopic,
  difficulty: QuizDifficulty,
): readonly QuizQuestion[] {
  return buckets.get(bucketKey(topic, difficulty)) ?? [];
}

export interface BankValidation {
  ok: boolean;
  errors: string[];
  counts: Record<QuestionBucket, number>;
}

/** Structural validation, run by tests and optionally at boot. */
export function validateQuestionBank(
  bank: readonly QuizQuestion[] = QUESTION_BANK,
): BankValidation {
  const errors: string[] = [];
  const counts = new Map<QuestionBucket, number>();
  for (const topic of QUIZ_TOPICS) {
    for (const difficulty of QUIZ_DIFFICULTIES) {
      counts.set(bucketKey(topic, difficulty), 0);
    }
  }

  const ids = new Set<string>();
  const prompts = new Set<string>();

  for (const [index, question] of bank.entries()) {
    const label = `question[${index}] (${question.id || "no id"})`;
    if (!question.id || question.id.length > 64) {
      errors.push(`${label}: id must be 1-64 characters`);
    } else if (ids.has(question.id)) {
      errors.push(`${label}: duplicate id`);
    } else {
      ids.add(question.id);
    }

    if (!QUIZ_TOPICS.includes(question.topic)) errors.push(`${label}: unknown topic`);
    if (!QUIZ_DIFFICULTIES.includes(question.difficulty))
      errors.push(`${label}: unknown difficulty`);

    if (!question.prompt.trim() || question.prompt.length > MAX_PROMPT_LENGTH) {
      errors.push(`${label}: prompt must be 1-${MAX_PROMPT_LENGTH} characters`);
    } else {
      const key = question.prompt.trim().toLowerCase();
      if (prompts.has(key)) errors.push(`${label}: duplicate prompt`);
      else prompts.add(key);
    }

    if (question.options.length !== 4) {
      errors.push(`${label}: exactly four options are required`);
    }
    question.options.forEach((option, optionIndex) => {
      if (!option.trim() || option.length > MAX_OPTION_LENGTH) {
        errors.push(`${label}: option ${optionIndex} must be 1-${MAX_OPTION_LENGTH} characters`);
      }
    });
    if (new Set(question.options.map((option) => option.trim())).size !== 4) {
      errors.push(`${label}: options must be distinct`);
    }

    if (!Number.isInteger(question.answer) || question.answer < 0 || question.answer > 3) {
      errors.push(`${label}: answer must be 0, 1, 2, or 3`);
    }

    if (!question.explanation.trim() || question.explanation.length > MAX_EXPLANATION_LENGTH) {
      errors.push(`${label}: explanation must be 1-${MAX_EXPLANATION_LENGTH} characters`);
    }

    const key = bucketKey(question.topic, question.difficulty);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  for (const [key, count] of counts) {
    if (count < MIN_QUESTIONS_PER_BUCKET) {
      errors.push(`${key}: has ${count} questions, needs at least ${MIN_QUESTIONS_PER_BUCKET}`);
    }
  }

  if (bank.length < QUESTION_COUNT) {
    errors.push(`bank has ${bank.length} questions, needs at least ${QUESTION_COUNT}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: Object.fromEntries(counts) as Record<QuestionBucket, number>,
  };
}

export type { QuizQuestion };
