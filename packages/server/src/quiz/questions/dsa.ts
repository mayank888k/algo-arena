import type { QuizQuestion } from "../types.js";

/** 36 DSA questions: 12 easy, 12 medium, 12 hard. */
export const DSA_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "dsa-e-01",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which data structure follows last-in, first-out (LIFO) order?",
    options: ["Stack", "Queue", "Linked list", "Hash table"],
    answer: 0,
    explanation:
      "A stack pushes and pops at the same end, so the most recently added item is removed first.",
    source: "CLRS, stacks and queues",
  },
  {
    id: "dsa-e-02",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which data structure follows first-in, first-out (FIFO) order?",
    options: ["Stack", "Queue", "Binary search tree", "Heap"],
    answer: 1,
    explanation:
      "A queue adds at the rear and removes from the front, so the earliest item leaves first.",
  },
  {
    id: "dsa-e-03",
    topic: "dsa",
    difficulty: "easy",
    prompt: "What is the worst-case time complexity of binary search on a sorted array of n items?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answer: 1,
    explanation:
      "Each comparison halves the remaining search range, so at most log2(n) steps occur.",
  },
  {
    id: "dsa-e-04",
    topic: "dsa",
    difficulty: "easy",
    prompt: "What is the average-case time complexity of a lookup in a hash table?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answer: 0,
    explanation:
      "With a good hash function and bounded load factor, keys distribute across buckets and lookup is constant on average.",
  },
  {
    id: "dsa-e-05",
    topic: "dsa",
    difficulty: "easy",
    prompt: "What is the time complexity of accessing an array element by index?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answer: 0,
    explanation: "Array elements sit in contiguous memory, so the address is computed directly.",
  },
  {
    id: "dsa-e-06",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which traversal visits a tree node before its children?",
    options: ["Inorder", "Postorder", "Preorder", "Level order"],
    answer: 2,
    explanation:
      "Preorder processes the root, then the left subtree, then the right subtree. Inorder and postorder visit children first.",
  },
  {
    id: "dsa-e-07",
    topic: "dsa",
    difficulty: "easy",
    prompt: "In a binary search tree, where are all keys smaller than the root stored?",
    options: ["In the left subtree", "In the right subtree", "At the root", "In a leaf only"],
    answer: 0,
    explanation:
      "The BST invariant places smaller keys in the left subtree and larger keys in the right subtree.",
  },
  {
    id: "dsa-e-08",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which data structure is normally used to implement breadth-first search?",
    options: ["Stack", "Queue", "Heap", "Hash set"],
    answer: 1,
    explanation: "BFS explores vertices in the order they are discovered, which is FIFO: a queue.",
  },
  {
    id: "dsa-e-09",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which data structure is normally used to implement depth-first search iteratively?",
    options: ["Queue", "Stack", "Priority queue", "Bloom filter"],
    answer: 1,
    explanation: "DFS backtracks to the most recently discovered vertex, so a LIFO stack fits.",
  },
  {
    id: "dsa-e-10",
    topic: "dsa",
    difficulty: "easy",
    prompt: "In a max-heap, where is the largest element always located?",
    options: ["At the root", "In the last leaf", "In the leftmost leaf", "At a random position"],
    answer: 0,
    explanation: "The heap property requires every parent to be at least as large as its children.",
  },
  {
    id: "dsa-e-11",
    topic: "dsa",
    difficulty: "easy",
    prompt: "Which structure does a recursive function call use to track pending calls?",
    options: ["Heap", "Call stack", "Queue", "Graph"],
    answer: 1,
    explanation:
      "Each active call gets a stack frame; returning pops the frame and resumes the caller.",
  },
  {
    id: "dsa-e-12",
    topic: "dsa",
    difficulty: "easy",
    prompt: "What does a linked list node store in addition to its value?",
    options: [
      "A hash of the value",
      "A pointer to another node",
      "The array index",
      "A copy of the list",
    ],
    answer: 1,
    explanation:
      "Nodes are linked by references/pointers, which is why inserts do not shift elements.",
  },

  // Medium
  {
    id: "dsa-m-01",
    topic: "dsa",
    difficulty: "medium",
    prompt: "What is the worst-case time complexity of merge sort?",
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
    answer: 1,
    explanation:
      "Merge sort always splits into a recursion tree of depth log n and merges O(n) work per level.",
  },
  {
    id: "dsa-m-02",
    topic: "dsa",
    difficulty: "medium",
    prompt: "What is the worst-case time complexity of quicksort?",
    options: ["O(n log n)", "O(n^2)", "O(n)", "O(2^n)"],
    answer: 1,
    explanation:
      "Adversarial or already-sorted input with a poor pivot choice produces maximally unbalanced partitions.",
  },
  {
    id: "dsa-m-03",
    topic: "dsa",
    difficulty: "medium",
    prompt:
      "Dijkstra's algorithm can give incorrect shortest paths when which condition is violated?",
    options: [
      "The graph is undirected",
      "Edge weights are negative",
      "The graph is connected",
      "The graph has cycles",
    ],
    answer: 1,
    explanation:
      "Dijkstra assumes a settled vertex cannot later improve; negative edges break that greedy guarantee. Use Bellman-Ford instead.",
  },
  {
    id: "dsa-m-04",
    topic: "dsa",
    difficulty: "medium",
    prompt: "Topological sorting is defined only for which kind of graph?",
    options: ["Undirected graph", "Directed acyclic graph", "Complete graph", "Bipartite graph"],
    answer: 1,
    explanation:
      "A topological order respects every directed edge, which is impossible if the graph contains a cycle.",
  },
  {
    id: "dsa-m-05",
    topic: "dsa",
    difficulty: "medium",
    prompt:
      "Which structure is commonly used to detect cycles while building a minimum spanning tree with Kruskal's algorithm?",
    options: ["Trie", "Disjoint-set union (union-find)", "Segment tree", "Bloom filter"],
    answer: 1,
    explanation:
      "Union-find answers 'are these two vertices already connected?' in near-constant amortized time.",
  },
  {
    id: "dsa-m-06",
    topic: "dsa",
    difficulty: "medium",
    prompt: "In a zero-indexed binary heap stored as an array, what is the parent index of node i?",
    options: ["i / 2", "(i - 1) / 2 (floor)", "2i + 1", "2i + 2"],
    answer: 1,
    explanation:
      "Children of i are 2i+1 and 2i+2, so the parent is floor((i-1)/2). Index 0 is the root.",
  },
  {
    id: "dsa-m-07",
    topic: "dsa",
    difficulty: "medium",
    prompt: "Why does BFS find shortest paths in an unweighted graph?",
    options: [
      "It visits vertices in nondecreasing distance from the source",
      "It sorts all edges by weight first",
      "It uses a priority queue keyed by edge weight",
      "It explores the deepest path first",
    ],
    answer: 0,
    explanation:
      "BFS expands the frontier one edge-layer at a time, so the first time a vertex is reached is via a shortest path.",
  },
  {
    id: "dsa-m-08",
    topic: "dsa",
    difficulty: "medium",
    prompt: "What is the purpose of a rotation in an AVL tree?",
    options: [
      "To sort the keys",
      "To restore the height-balance invariant",
      "To reduce the number of leaves",
      "To convert the tree into a heap",
    ],
    answer: 1,
    explanation:
      "Rotations restructure a locally unbalanced subtree while preserving BST order, keeping height O(log n).",
  },
  {
    id: "dsa-m-09",
    topic: "dsa",
    difficulty: "medium",
    prompt: "What is the time complexity of looking up a key of length L in a trie?",
    options: ["O(1)", "O(L)", "O(log L)", "O(n) where n is the alphabet size"],
    answer: 1,
    explanation: "The lookup follows one edge per character, so it is proportional to key length.",
  },
  {
    id: "dsa-m-10",
    topic: "dsa",
    difficulty: "medium",
    prompt: "Which two properties justify using dynamic programming?",
    options: [
      "Random access and contiguous memory",
      "Optimal substructure and overlapping subproblems",
      "Greedy choice and no cycles",
      "Sorted input and unique keys",
    ],
    answer: 1,
    explanation:
      "Optimal substructure lets an optimum be built from sub-optima; overlap means caching sub-results pays off.",
  },
  {
    id: "dsa-m-11",
    topic: "dsa",
    difficulty: "medium",
    prompt: "Counting sort runs in O(n + k). What does k represent?",
    options: [
      "The number of comparisons",
      "The range of input values",
      "The recursion depth",
      "The number of edges",
    ],
    answer: 1,
    explanation:
      "It allocates counts across the value range k, so it is linear only when k is not much larger than n.",
  },
  {
    id: "dsa-m-12",
    topic: "dsa",
    difficulty: "medium",
    prompt:
      "Which technique efficiently finds the maximum sum of a contiguous subarray of fixed length k?",
    options: ["Binary search", "Sliding window", "Topological sort", "Union-find"],
    answer: 1,
    explanation:
      "A sliding window adds the entering element and removes the leaving one, giving O(n) total work.",
  },

  // Hard
  {
    id: "dsa-h-01",
    topic: "dsa",
    difficulty: "hard",
    prompt:
      "What is the amortized cost of appending to a dynamically resized array that doubles capacity?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answer: 0,
    explanation:
      "Doubling makes the total copying work over n appends O(n), so the amortized cost per append is constant.",
  },
  {
    id: "dsa-h-02",
    topic: "dsa",
    difficulty: "hard",
    prompt: "Using the master theorem, what is the solution to T(n) = 2T(n/2) + O(n)?",
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
    answer: 1,
    explanation:
      "This is the balanced case: a = 2, b = 2, and f(n) = n matches n^(log_b a), giving O(n log n).",
    source: "CLRS, master theorem",
  },
  {
    id: "dsa-h-03",
    topic: "dsa",
    difficulty: "hard",
    prompt: "Which algorithm can detect a negative-weight cycle reachable from the source?",
    options: ["Dijkstra", "Bellman-Ford", "Prim", "Kruskal"],
    answer: 1,
    explanation:
      "Bellman-Ford relaxes all edges V-1 times; a further relaxation that still improves a distance proves a negative cycle.",
  },
  {
    id: "dsa-h-04",
    topic: "dsa",
    difficulty: "hard",
    prompt: "Which pair correctly matches MST algorithms to their core data structures?",
    options: [
      "Kruskal: union-find; Prim: priority queue",
      "Kruskal: priority queue; Prim: union-find",
      "Both: hash table",
      "Both: segment tree",
    ],
    answer: 0,
    explanation:
      "Kruskal sorts edges and uses union-find to avoid cycles; Prim grows a tree using a min-priority queue of frontier edges.",
  },
  {
    id: "dsa-h-05",
    topic: "dsa",
    difficulty: "hard",
    prompt: "What is the worst-case lookup time in a hash table with n keys?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n^2)"],
    answer: 2,
    explanation:
      "If every key collides into one bucket, lookup degrades to scanning a list of n entries.",
  },
  {
    id: "dsa-h-06",
    topic: "dsa",
    difficulty: "hard",
    prompt: "What is the time complexity of a range query on a segment tree over n elements?",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answer: 1,
    explanation:
      "A range decomposes into O(log n) canonical nodes, so both range queries and point updates are logarithmic.",
  },
  {
    id: "dsa-h-07",
    topic: "dsa",
    difficulty: "hard",
    prompt:
      "Which algorithm finds the strongly connected components of a directed graph in O(V + E)?",
    options: ["Dijkstra", "Tarjan's algorithm", "Prim's algorithm", "Floyd-Warshall"],
    answer: 1,
    explanation:
      "Tarjan's single DFS tracks discovery times and low links to identify components in linear time. Kosaraju also achieves it with two DFS passes.",
  },
  {
    id: "dsa-h-08",
    topic: "dsa",
    difficulty: "hard",
    prompt:
      "What is the optimal asymptotic time to find the median of two sorted arrays of sizes m and n?",
    options: ["O(m + n)", "O(log(min(m, n)))", "O(log(max(m, n)))", "O(m log n)"],
    answer: 1,
    explanation:
      "Binary-search the smaller array for a partition where the left halves contain exactly the lower half of all elements.",
  },
  {
    id: "dsa-h-09",
    topic: "dsa",
    difficulty: "hard",
    prompt: "Why is the 0/1 knapsack dynamic program called pseudo-polynomial?",
    options: [
      "Its running time depends on the numeric capacity W, not just the input bit length",
      "It only works for small weights",
      "It uses floating point arithmetic",
      "It always runs in exponential time",
    ],
    answer: 0,
    explanation:
      "O(nW) is polynomial in the capacity value, but W can be exponential in the number of bits used to encode it.",
  },
  {
    id: "dsa-h-10",
    topic: "dsa",
    difficulty: "hard",
    prompt: "Which combination gives O(1) average get and put for an LRU cache?",
    options: [
      "Hash map plus doubly linked list",
      "Array plus binary search",
      "Min-heap plus trie",
      "Stack plus queue",
    ],
    answer: 0,
    explanation:
      "The map finds nodes in O(1); the linked list moves a node to the front or evicts the tail in O(1).",
  },
  {
    id: "dsa-h-11",
    topic: "dsa",
    difficulty: "hard",
    prompt: "What are the average and worst-case time complexities of quickselect?",
    options: [
      "Average O(n), worst O(n^2)",
      "Average O(n log n), worst O(n log n)",
      "Average O(log n), worst O(n)",
      "Average O(n), worst O(n log n)",
    ],
    answer: 0,
    explanation:
      "Good pivots halve the candidate set on average; consistently bad pivots shrink it by only one element.",
  },
  {
    id: "dsa-h-12",
    topic: "dsa",
    difficulty: "hard",
    prompt: "What is the maximum height of a red-black tree with n internal nodes?",
    options: ["O(1)", "O(log n)", "O(sqrt n)", "O(n)"],
    answer: 1,
    explanation:
      "Red-black invariants bound height by 2 log2(n + 1), so all tree operations stay logarithmic.",
  },
];
