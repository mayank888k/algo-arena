import type { QuizDifficulty, QuizTopic } from "@algo-arena/shared";

/** One multiple-choice question. `answer` is the zero-based index of the correct option. */
export interface QuizQuestion {
  id: string;
  topic: QuizTopic;
  difficulty: QuizDifficulty;
  prompt: string;
  options: readonly [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  explanation: string;
  /** Short provenance note shown in the review panel, e.g. a standard or doc name. */
  source?: string;
}
