import type { QuizQuestion } from "../types.js";

/** 36 agentic-AI questions: 12 easy, 12 medium, 12 hard. */
export const AGENTIC_AI_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "ai-e-01",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What most accurately describes an LLM agent?",
    options: [
      "An LLM that plans and uses tools in a loop toward a goal",
      "A model trained only on chat logs",
      "A static prompt template",
      "A database index",
    ],
    answer: 0,
    explanation:
      "Agents combine model reasoning with tool/environment feedback and iterate until the task is done or a stop condition is met.",
    source: "Anthropic, Building effective agents",
  },
  {
    id: "ai-e-02",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is tool calling (function calling)?",
    options: [
      "The model emits a structured request for an external function, whose result is fed back",
      "The model compiles C++ code directly",
      "A way to train a model from scratch",
      "A database migration",
    ],
    answer: 0,
    explanation:
      "The application declares tools; the model chooses one and supplies arguments; the host executes it and returns the observation.",
  },
  {
    id: "ai-e-03",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "In ReAct, what do the two parts stand for?",
    options: [
      "Reasoning and Acting",
      "Retrieval and Caching",
      "Routing and Evaluation",
      "Regression and Testing",
    ],
    answer: 0,
    explanation:
      "ReAct interleaves reasoning traces with actions and observations, letting the model revise its plan using real feedback.",
    source: "Yao et al., ReAct",
  },
  {
    id: "ai-e-04",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What does RAG stand for?",
    options: [
      "Retrieval-Augmented Generation",
      "Recursive Agent Graph",
      "Random Access Gradients",
      "Reinforcement Agent Guidance",
    ],
    answer: 0,
    explanation:
      "RAG retrieves relevant external context and injects it into the prompt before the model generates an answer.",
  },
  {
    id: "ai-e-05",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is an embedding?",
    options: [
      "A numeric vector representing semantic content",
      "A compressed image file",
      "A tool permission",
      "A prompt template",
    ],
    answer: 0,
    explanation:
      "Embeddings place similar meanings near each other in vector space, enabling semantic search and clustering.",
  },
  {
    id: "ai-e-06",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is a model's context window?",
    options: [
      "The maximum number of tokens it can attend to at once",
      "The time limit for one API call",
      "The number of tools it can call",
      "The size of its training dataset",
    ],
    answer: 0,
    explanation:
      "Prompts, retrieved context, tool results, and prior messages all consume the finite context budget.",
  },
  {
    id: "ai-e-07",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What does the temperature parameter control?",
    options: [
      "The randomness of token sampling",
      "The model's context length",
      "The number of tool calls",
      "The embedding dimension",
    ],
    answer: 0,
    explanation:
      "Lower temperature sharpens the distribution toward likely tokens; higher temperature increases diversity.",
  },
  {
    id: "ai-e-08",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is a hallucination?",
    options: [
      "Fluent output that is factually wrong or unsupported",
      "A model refusing to answer",
      "A tool timeout",
      "A very long prompt",
    ],
    answer: 0,
    explanation:
      "Models can produce plausible-sounding content without grounding; retrieval and verification reduce but do not eliminate it.",
  },
  {
    id: "ai-e-09",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is a token in an LLM?",
    options: [
      "A unit of text roughly representing a word piece or character sequence",
      "A user's password",
      "A type of database row",
      "A network packet",
    ],
    answer: 0,
    explanation:
      "Tokenizers split text into subword units; billing, limits, and context usage are measured in tokens.",
  },
  {
    id: "ai-e-10",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is a system prompt?",
    options: [
      "High-priority instructions that define the model's role and constraints",
      "The user's latest question",
      "A log file",
      "A model weight",
    ],
    answer: 0,
    explanation:
      "System-level instructions steer behavior and policies; they are separate from user turns and tool outputs.",
  },
  {
    id: "ai-e-11",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is the Model Context Protocol (MCP) for?",
    options: [
      "A standard way to connect LLM applications to tools and data sources",
      "Training foundation models",
      "Compressing model weights",
      "Benchmarking GPU speed",
    ],
    answer: 0,
    explanation:
      "MCP standardizes client-server integrations so hosts can discover and call tools, read resources, and use prompts.",
    source: "MCP specification 2025-06-18",
  },
  {
    id: "ai-e-12",
    topic: "agentic_ai",
    difficulty: "easy",
    prompt: "What is a vector database used for in an agent stack?",
    options: [
      "Storing embeddings and finding nearest neighbors",
      "Storing relational rows only",
      "Scheduling GPUs",
      "Rendering UI components",
    ],
    answer: 0,
    explanation:
      "Vector stores index embeddings so retrieval can find semantically similar chunks quickly.",
  },

  // Medium
  {
    id: "ai-m-01",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "In a ReAct loop, what happens immediately after the model chooses an action?",
    options: [
      "The tool runs and its observation is appended to the context",
      "The model is retrained",
      "The context window is cleared",
      "The user must approve every HTTP header",
    ],
    answer: 0,
    explanation:
      "The environment executes the action; the returned observation grounds the next reasoning step.",
  },
  {
    id: "ai-m-02",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "Why do tool descriptions matter so much for agent reliability?",
    options: [
      "They are the model's primary documentation for choosing and parameterizing tools",
      "They encrypt tool traffic",
      "They set the model's temperature",
      "They replace authentication",
    ],
    answer: 0,
    explanation:
      "Clear names, examples, edge cases, and boundaries reduce wrong-tool and malformed-argument errors.",
    source: "Anthropic, Appendix 2: Prompt engineering your tools",
  },
  {
    id: "ai-m-03",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "In a basic RAG pipeline, what happens before generation?",
    options: [
      "The query is embedded and relevant chunks are retrieved",
      "The answer is cached permanently",
      "The model is fine-tuned",
      "The vector index is deleted",
    ],
    answer: 0,
    explanation:
      "Retrieval selects context; generation conditions on the retrieved chunks. Reranking and citation can follow.",
  },
  {
    id: "ai-m-04",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "Why is chunking necessary when indexing documents for RAG?",
    options: [
      "Embeddings and context budgets work best on focused passages",
      "Databases cannot store long text",
      "Chunks eliminate hallucinations",
      "It encrypts the document",
    ],
    answer: 0,
    explanation:
      "Small overlapping chunks improve retrieval precision and fit more relevant evidence into the context window.",
  },
  {
    id: "ai-m-05",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "What does cosine similarity measure between two embeddings?",
    options: [
      "The angle between their vectors, independent of magnitude",
      "The Euclidean distance in bytes",
      "The number of shared tokens",
      "The model's confidence",
    ],
    answer: 0,
    explanation:
      "Cosine similarity is the dot product divided by vector norms, ranging from -1 to 1 for normalized vectors.",
  },
  {
    id: "ai-m-06",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "What is HNSW in a vector database?",
    options: [
      "A graph-based approximate nearest-neighbor index",
      "A SQL isolation level",
      "A tokenizer algorithm",
      "A prompt injection defense",
    ],
    answer: 0,
    explanation:
      "Hierarchical Navigable Small World graphs trade a little recall for fast approximate search at scale.",
  },
  {
    id: "ai-m-07",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "What is a direct prompt injection attack?",
    options: [
      "A user supplies text that tries to override the system's instructions",
      "A retrieved document contains hidden instructions",
      "A tool returns a 500 error",
      "The model runs out of context",
    ],
    answer: 0,
    explanation:
      "Direct injection comes from the user's own input; indirect injection arrives through retrieved content or tool output.",
  },
  {
    id: "ai-m-08",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "Why is indirect prompt injection especially dangerous for agents?",
    options: [
      "Malicious instructions can arrive inside web pages or tool results the agent trusts",
      "It only affects the login screen",
      "It requires physical access to the server",
      "It cannot influence tool calls",
    ],
    answer: 0,
    explanation:
      "Agents ingest untrusted external content; embedded instructions may hijack tool use unless content is treated as data, not commands.",
  },
  {
    id: "ai-m-09",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "What is human-in-the-loop approval used for?",
    options: [
      "Pausing high-impact actions for a person to confirm",
      "Retraining the model on every request",
      "Removing all guardrails",
      "Increasing temperature",
    ],
    answer: 0,
    explanation:
      "Approval checkpoints contain risk for irreversible actions such as payments, deletes, or production deploys.",
  },
  {
    id: "ai-m-10",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "What is the role of guardrails in an agent system?",
    options: [
      "Enforce policies and block unsafe inputs or outputs",
      "Increase model creativity",
      "Replace the vector database",
      "Guarantee zero latency",
    ],
    answer: 0,
    explanation:
      "Guardrails can validate content, constrain tools, enforce schemas, and route risky requests to review.",
  },
  {
    id: "ai-m-11",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "How does short-term agent memory differ from long-term memory?",
    options: [
      "Short-term lives in the current context; long-term persists across sessions in external storage",
      "Short-term is stored on disk; long-term is in RAM",
      "They are identical",
      "Long-term memory is the model's weights",
    ],
    answer: 0,
    explanation:
      "Working context is bounded and temporary; durable memory is retrieved from stores such as databases or summaries.",
  },
  {
    id: "ai-m-12",
    topic: "agentic_ai",
    difficulty: "medium",
    prompt: "In the orchestrator-workers pattern, who decides the subtasks?",
    options: [
      "A central LLM decomposes the task dynamically",
      "The user hardcodes every step",
      "The vector database",
      "The TLS handshake",
    ],
    answer: 0,
    explanation:
      "Unlike fixed parallelization, the orchestrator chooses subtasks based on the specific input, then synthesizes results.",
    source: "Anthropic, Building effective agents",
  },

  // Hard
  {
    id: "ai-h-01",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Which message format does MCP use on the wire?",
    options: ["JSON-RPC 2.0", "SOAP 1.2", "gRPC protobuf only", "XML-RPC"],
    answer: 0,
    explanation:
      "MCP defines stateful JSON-RPC 2.0 exchanges with capability negotiation between hosts, clients, and servers.",
    source: "MCP specification 2025-06-18",
  },
  {
    id: "ai-h-02",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Which trio is exposed by an MCP server?",
    options: [
      "Resources, prompts, and tools",
      "Sampling, roots, and elicitation",
      "Embeddings, indexes, and shards",
      "Pods, services, and ingress",
    ],
    answer: 0,
    explanation:
      "Servers offer resources (context), prompts (templates), and tools (callable functions); clients may offer sampling, roots, and elicitation.",
    source: "MCP specification 2025-06-18",
  },
  {
    id: "ai-h-03",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Which transport pair does MCP define for local and remote servers?",
    options: [
      "stdio and Streamable HTTP",
      "FTP and SMTP",
      "SOAP and CORBA",
      "UDP and raw sockets only",
    ],
    answer: 0,
    explanation:
      "Local servers commonly use stdio; remote servers use Streamable HTTP, which superseded the earlier HTTP+SSE transport.",
    source: "MCP specification 2025-06-18",
  },
  {
    id: "ai-h-04",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "What characterizes the evaluator-optimizer workflow?",
    options: [
      "One LLM generates while another critiques in a refinement loop",
      "Two models vote on every token",
      "A single model call with no feedback",
      "A database transaction",
    ],
    answer: 0,
    explanation:
      "It fits tasks with clear evaluation criteria where iterative feedback measurably improves the output.",
    source: "Anthropic, Building effective agents",
  },
  {
    id: "ai-h-05",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "How does orchestrator-workers differ from parallelization (sectioning)?",
    options: [
      "Subtasks are chosen dynamically at runtime rather than predefined",
      "It never uses multiple models",
      "It removes the need for an orchestrator",
      "It only works offline",
    ],
    answer: 0,
    explanation:
      "Parallelization runs pre-defined independent subtasks; orchestrator-workers let a central model decide the decomposition.",
  },
  {
    id: "ai-h-06",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "What is an important risk of using an LLM as a judge?",
    options: [
      "Systematic biases such as position, verbosity, or self-preference",
      "It cannot read text",
      "It always returns a numeric score",
      "It requires no evaluation data",
    ],
    answer: 0,
    explanation:
      "Judges should be validated against human labels, randomized for position, and paired with explicit rubrics.",
  },
  {
    id: "ai-h-07",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "What is a golden dataset used for in agent evaluation?",
    options: [
      "A fixed set of representative cases with expected outcomes for regression testing",
      "A dataset of only successful production runs",
      "The model's pretraining corpus",
      "A list of API keys",
    ],
    answer: 0,
    explanation:
      "Golden cases make prompt/tool/model changes comparable over time and catch regressions before deployment.",
  },
  {
    id: "ai-h-08",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Why should tool calls be idempotent where possible?",
    options: [
      "Retries after timeouts can repeat a call without duplicating side effects",
      "It makes prompts shorter",
      "It removes the need for authentication",
      "It guarantees lower latency",
    ],
    answer: 0,
    explanation:
      "Agents retry on transient failures; idempotency keys or upserts prevent double charges, duplicate emails, and so on.",
  },
  {
    id: "ai-h-09",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Why must agent-generated code run in a sandbox?",
    options: [
      "Untrusted code could read data, escalate privileges, or damage the host",
      "Sandboxes make code faster",
      "It is required for embeddings",
      "It reduces token usage",
    ],
    answer: 0,
    explanation:
      "Isolation limits filesystem/network access and blast radius; combined with resource limits and review for risky actions.",
  },
  {
    id: "ai-h-10",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "What does least-privilege tool design mean for an agent?",
    options: [
      "Each tool gets only the permissions and scope needed for its job",
      "Every tool can access every secret",
      "Tools run with admin rights by default",
      "Permissions are disabled after login",
    ],
    answer: 0,
    explanation:
      "Narrow credentials and scoped actions reduce the impact of prompt injection, bugs, and compromised tools.",
  },
  {
    id: "ai-h-11",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "What is context compaction in a long-running agent?",
    options: [
      "Summarizing or pruning older context to stay within the window",
      "Compressing the model's weights",
      "Deleting the vector database",
      "Reducing the temperature to zero",
    ],
    answer: 0,
    explanation:
      "Long trajectories exceed the context budget; summaries and selective retention preserve key facts while freeing tokens.",
  },
  {
    id: "ai-h-12",
    topic: "agentic_ai",
    difficulty: "hard",
    prompt: "Why does temperature 0 not guarantee identical agent output across runs?",
    options: [
      "Floating-point/batching differences and changing tool observations can still vary results",
      "Temperature 0 disables the model",
      "The prompt is always ignored",
      "Tool calls are never deterministic",
    ],
    answer: 0,
    explanation:
      "Greedy decoding reduces sampling randomness, but hardware nondeterminism and real-world tool state still change trajectories.",
  },
];
