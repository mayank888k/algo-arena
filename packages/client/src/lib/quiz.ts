import type { MatchDifficulty, QuizDifficulty, QuizTopic } from "@algo-arena/shared";

export interface TopicMeta {
  label: string;
  short: string;
  tagline: string;
  accent: string;
  glyph: string;
}

/** Presentation metadata for the six subjects a match can draw from. */
export const TOPIC_META: Record<QuizTopic, TopicMeta> = {
  dsa: {
    label: "Data Structures & Algorithms",
    short: "DSA",
    tagline: "Arrays, trees, graphs, and complexity analysis.",
    accent: "#60a5fa",
    glyph: "⑂",
  },
  databases: {
    label: "Databases",
    short: "Databases",
    tagline: "Schema design, indexing, transactions, and storage models.",
    accent: "#34d399",
    glyph: "▤",
  },
  sql: {
    label: "SQL",
    short: "SQL",
    tagline: "Joins, aggregates, predicates, and query semantics.",
    accent: "#fbbf24",
    glyph: "⌗",
  },
  networks: {
    label: "Computer Networks",
    short: "Networks",
    tagline: "Layers, protocols, addressing, and packet flow.",
    accent: "#22d3ee",
    glyph: "⇄",
  },
  os: {
    label: "Operating Systems",
    short: "OS",
    tagline: "Processes, scheduling, memory, and concurrency.",
    accent: "#c084fc",
    glyph: "▦",
  },
  agentic_ai: {
    label: "Agentic AI",
    short: "Agentic AI",
    tagline: "Agents, tool use, orchestration, and MCP.",
    accent: "#fb7185",
    glyph: "✧",
  },
};

export const TOPIC_ORDER: QuizTopic[] = ["dsa", "databases", "sql", "networks", "os", "agentic_ai"];

export interface DifficultyMeta {
  label: string;
  short: string;
  description: string;
  accent: string;
}

export const DIFFICULTY_META: Record<QuizDifficulty, DifficultyMeta> = {
  easy: {
    label: "Easy",
    short: "Easy",
    description: "Definitions, core concepts, and quick reads.",
    accent: "#a3e635",
  },
  medium: {
    label: "Medium",
    short: "Medium",
    description: "Applied reasoning and multi-step problems.",
    accent: "#fbbf24",
  },
  hard: {
    label: "Hard",
    short: "Hard",
    description: "Tricky edge cases and expert-level depth.",
    accent: "#fb7185",
  },
};

export interface MatchDifficultyMeta {
  label: string;
  short: string;
  description: string;
  accent: string;
}

export const MATCH_DIFFICULTY_ORDER: MatchDifficulty[] = ["mixed", "easy", "medium", "hard"];

export const MATCH_DIFFICULTY_META: Record<MatchDifficulty, MatchDifficultyMeta> = {
  mixed: {
    label: "Mixed",
    short: "Mixed",
    description: "Easy, medium, and hard questions in one deck.",
    accent: "#8b7cff",
  },
  easy: {
    label: "Easy only",
    short: "Easy",
    description: "Every question is easy. Good for a warm-up.",
    accent: "#a3e635",
  },
  medium: {
    label: "Medium only",
    short: "Medium",
    description: "Every question is medium. The balanced default.",
    accent: "#fbbf24",
  },
  hard: {
    label: "Hard only",
    short: "Hard",
    description: "Every question is hard. For the brave.",
    accent: "#fb7185",
  },
};
