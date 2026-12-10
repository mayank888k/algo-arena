import type { QuizQuestion } from "../types.js";

/** 36 database-concept questions: 12 easy, 12 medium, 12 hard. */
export const DATABASE_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "db-e-01",
    topic: "databases",
    difficulty: "easy",
    prompt: "What does the 'A' in ACID stand for?",
    options: ["Atomicity", "Availability", "Aggregation", "Asynchrony"],
    answer: 0,
    explanation:
      "Atomicity means a transaction is all-or-nothing: either every change commits or none does.",
  },
  {
    id: "db-e-02",
    topic: "databases",
    difficulty: "easy",
    prompt: "What does a primary key guarantee about a row?",
    options: [
      "It is unique and not null",
      "It is always an integer",
      "It is encrypted",
      "It is indexed only for writes",
    ],
    answer: 0,
    explanation:
      "A primary key uniquely identifies each row and cannot contain NULL; most engines also index it.",
  },
  {
    id: "db-e-03",
    topic: "databases",
    difficulty: "easy",
    prompt: "What is a foreign key used for?",
    options: [
      "Referencing a key in another table",
      "Sorting rows automatically",
      "Compressing a table",
      "Hashing passwords",
    ],
    answer: 0,
    explanation:
      "A foreign key enforces that a value matches a candidate key in another (or the same) table.",
  },
  {
    id: "db-e-04",
    topic: "databases",
    difficulty: "easy",
    prompt: "How does adding an index typically affect a table?",
    options: [
      "Speeds up reads but adds write overhead",
      "Speeds up writes but slows reads",
      "Reduces storage use",
      "Removes the need for a primary key",
    ],
    answer: 0,
    explanation:
      "The index must be maintained on every insert/update/delete, trading write cost for faster lookups.",
  },
  {
    id: "db-e-05",
    topic: "databases",
    difficulty: "easy",
    prompt: "In relational terminology, what is a row in a table?",
    options: ["A tuple/record", "A column", "An index", "A schema"],
    answer: 0,
    explanation: "A row is a tuple of values, one per column, representing one entity instance.",
  },
  {
    id: "db-e-06",
    topic: "databases",
    difficulty: "easy",
    prompt: "What does committing a transaction guarantee?",
    options: [
      "Its changes are durable",
      "Its changes can still be rolled back",
      "All indexes are dropped",
      "The connection is closed",
    ],
    answer: 0,
    explanation:
      "Once commit returns, the database promises the changes survive a crash (subject to durability settings).",
  },
  {
    id: "db-e-07",
    topic: "databases",
    difficulty: "easy",
    prompt: "What does rolling back a transaction do?",
    options: [
      "Undoes its uncommitted changes",
      "Deletes the whole table",
      "Commits half the changes",
      "Creates a backup",
    ],
    answer: 0,
    explanation: "Rollback aborts the transaction and restores the state before it began.",
  },
  {
    id: "db-e-08",
    topic: "databases",
    difficulty: "easy",
    prompt:
      "Which normal form removes repeating groups so each column holds a single atomic value?",
    options: [
      "First normal form (1NF)",
      "Second normal form (2NF)",
      "Third normal form (3NF)",
      "BCNF",
    ],
    answer: 0,
    explanation: "1NF requires atomic column values and no repeating groups or nested tables.",
  },
  {
    id: "db-e-09",
    topic: "databases",
    difficulty: "easy",
    prompt: "MongoDB is best described as which kind of database?",
    options: ["Document-oriented", "Relational", "Key-value only", "Graph only"],
    answer: 0,
    explanation:
      "MongoDB stores BSON documents in collections; it is a document database with secondary indexes.",
  },
  {
    id: "db-e-10",
    topic: "databases",
    difficulty: "easy",
    prompt: "What is a database schema?",
    options: [
      "The structure and constraints of the data",
      "A backup file",
      "A query execution plan",
      "A network protocol",
    ],
    answer: 0,
    explanation:
      "The schema defines tables/collections, columns, types, keys, and constraints for the database.",
  },
  {
    id: "db-e-11",
    topic: "databases",
    difficulty: "easy",
    prompt: "What is the main job of a database management system (DBMS)?",
    options: [
      "Store, query, and manage data safely",
      "Compile application code",
      "Route network packets",
      "Render user interfaces",
    ],
    answer: 0,
    explanation:
      "A DBMS handles storage, concurrency, recovery, indexing, and access control for the data.",
  },
  {
    id: "db-e-12",
    topic: "databases",
    difficulty: "easy",
    prompt: "What does a UNIQUE constraint prevent?",
    options: [
      "Duplicate non-null values in the column",
      "Any NULL values",
      "Foreign key references",
      "Index creation",
    ],
    answer: 0,
    explanation:
      "UNIQUE rejects duplicate values; in many engines multiple NULLs are still allowed because NULL is not equal to itself.",
  },

  // Medium
  {
    id: "db-m-01",
    topic: "databases",
    difficulty: "medium",
    prompt: "Second normal form (2NF) primarily removes which problem?",
    options: [
      "Partial dependency on part of a composite key",
      "Transitive dependency between non-key columns",
      "Duplicate rows",
      "Missing indexes",
    ],
    answer: 0,
    explanation:
      "2NF requires 1NF and no non-key column to depend on only part of a composite candidate key.",
  },
  {
    id: "db-m-02",
    topic: "databases",
    difficulty: "medium",
    prompt: "Third normal form (3NF) primarily removes which problem?",
    options: [
      "Transitive dependency of a non-key column on another non-key column",
      "Repeating groups",
      "Partial dependency on a composite key",
      "Foreign keys",
    ],
    answer: 0,
    explanation:
      "3NF requires 2NF and no non-key attribute to determine another non-key attribute.",
  },
  {
    id: "db-m-03",
    topic: "databases",
    difficulty: "medium",
    prompt:
      "Why are B-tree indexes well suited to range queries such as WHERE price BETWEEN 10 AND 20?",
    options: [
      "Keys are kept in sorted order with linked leaf pages",
      "They store every row in a hash bucket",
      "They compress the whole table",
      "They only index NULL values",
    ],
    answer: 0,
    explanation:
      "A B-tree can seek to the low end and scan ordered leaves until the high end instead of scanning the table.",
  },
  {
    id: "db-m-04",
    topic: "databases",
    difficulty: "medium",
    prompt:
      "For a composite index on (last_name, first_name), which query can use the index efficiently?",
    options: [
      "WHERE last_name = 'Ng'",
      "WHERE first_name = 'Ada'",
      "WHERE first_name = 'Ada' AND age = 30",
      "WHERE UPPER(last_name) = 'NG' without a matching expression index",
    ],
    answer: 0,
    explanation:
      "Composite indexes follow the leftmost-prefix rule: a query must constrain the leading column(s).",
  },
  {
    id: "db-m-05",
    topic: "databases",
    difficulty: "medium",
    prompt: "What is the main purpose of a write-ahead log (WAL)?",
    options: [
      "Crash recovery by replaying committed changes",
      "Encrypting data at rest",
      "Caching query results",
      "Sharding tables",
    ],
    answer: 0,
    explanation:
      "Changes are logged before data pages are written, so recovery can redo committed work after a crash.",
  },
  {
    id: "db-m-06",
    topic: "databases",
    difficulty: "medium",
    prompt: "What does multi-version concurrency control (MVCC) let readers do?",
    options: [
      "Read a consistent snapshot without blocking writers",
      "Bypass all constraints",
      "Write without a transaction",
      "Ignore indexes",
    ],
    answer: 0,
    explanation:
      "MVCC keeps multiple row versions so readers see a stable snapshot while writers create new versions.",
  },
  {
    id: "db-m-07",
    topic: "databases",
    difficulty: "medium",
    prompt: "Which isolation level prevents dirty reads but still allows non-repeatable reads?",
    options: ["Read uncommitted", "Read committed", "Repeatable read", "Serializable"],
    answer: 1,
    explanation:
      "Read committed only exposes committed data, but a second read can see another transaction's new commit.",
  },
  {
    id: "db-m-08",
    topic: "databases",
    difficulty: "medium",
    prompt: "Which standard SQL isolation level is the strongest?",
    options: ["Read uncommitted", "Read committed", "Repeatable read", "Serializable"],
    answer: 3,
    explanation:
      "Serializable makes concurrent transactions behave as if they ran one at a time, preventing all standard anomalies.",
  },
  {
    id: "db-m-09",
    topic: "databases",
    difficulty: "medium",
    prompt: "What is a database deadlock?",
    options: [
      "Two transactions each wait for a lock the other holds",
      "A query returns too many rows",
      "An index grows too large",
      "A backup finishes early",
    ],
    answer: 0,
    explanation:
      "A cycle of lock waits means no participant can proceed; the DBMS must abort one transaction.",
  },
  {
    id: "db-m-10",
    topic: "databases",
    difficulty: "medium",
    prompt: "What is sharding?",
    options: [
      "Splitting data horizontally across multiple nodes",
      "Duplicating every row on every node",
      "Adding more columns to a table",
      "Compressing a single index",
    ],
    answer: 0,
    explanation:
      "A shard key routes subsets of rows to different nodes, spreading storage and write load.",
  },
  {
    id: "db-m-11",
    topic: "databases",
    difficulty: "medium",
    prompt: "What is a common benefit of database replication?",
    options: [
      "Read scaling and failover copies",
      "Automatic schema normalization",
      "Guaranteed zero latency",
      "Removal of foreign keys",
    ],
    answer: 0,
    explanation:
      "Replicas can serve read traffic and take over if the primary fails, at the cost of replication lag.",
  },
  {
    id: "db-m-12",
    topic: "databases",
    difficulty: "medium",
    prompt:
      "According to the CAP theorem, what must a distributed system sacrifice during a network partition?",
    options: ["Either consistency or availability", "Durability only", "Indexes", "SQL support"],
    answer: 0,
    explanation:
      "Partition tolerance is unavoidable in a network; under a partition you must choose strong consistency or availability.",
  },

  // Hard
  {
    id: "db-h-01",
    topic: "databases",
    difficulty: "hard",
    prompt:
      "Which anomaly occurs when a repeated range query sees newly inserted rows from another transaction?",
    options: ["Dirty read", "Non-repeatable read", "Phantom read", "Lost update"],
    answer: 2,
    explanation:
      "A phantom is a new row matching the predicate that appears between two reads of the same range.",
  },
  {
    id: "db-h-02",
    topic: "databases",
    difficulty: "hard",
    prompt: "Which anomaly can snapshot isolation still allow?",
    options: ["Write skew", "Dirty reads", "Phantom reads within one snapshot", "Lost updates"],
    answer: 0,
    explanation:
      "Two transactions can read overlapping data and write disjoint rows; their combined effect violates a constraint.",
  },
  {
    id: "db-h-03",
    topic: "databases",
    difficulty: "hard",
    prompt: "What distinguishes a B+ tree from a classic B-tree index?",
    options: [
      "All keys live in leaves, which are linked for range scans",
      "It stores data only in the root",
      "It cannot be used for equality lookups",
      "It requires a hash function",
    ],
    answer: 0,
    explanation:
      "B+ tree internal nodes only route; leaves hold keys/pointers and are chained, making ordered scans efficient.",
  },
  {
    id: "db-h-04",
    topic: "databases",
    difficulty: "hard",
    prompt: "What is a covering index?",
    options: [
      "An index that contains every column the query needs",
      "An index that covers all tables in the schema",
      "A unique constraint",
      "A partial index on NULLs",
    ],
    answer: 0,
    explanation:
      "If all referenced columns are in the index, the engine can answer from the index without visiting the table.",
  },
  {
    id: "db-h-05",
    topic: "databases",
    difficulty: "hard",
    prompt: "In two-phase locking (2PL), what characterizes the shrinking phase?",
    options: [
      "Only lock releases are allowed, no new acquisitions",
      "Only reads are allowed",
      "Locks are acquired but never released",
      "Transactions are rolled back",
    ],
    answer: 0,
    explanation:
      "2PL has a growing phase (acquire) and a shrinking phase (release); acquiring after releasing breaks the protocol.",
  },
  {
    id: "db-h-06",
    topic: "databases",
    difficulty: "hard",
    prompt: "How does optimistic concurrency control handle conflicting writes?",
    options: [
      "It detects a version conflict at commit and retries or aborts",
      "It locks every row for the whole transaction",
      "It ignores conflicts",
      "It serializes all reads through one thread",
    ],
    answer: 0,
    explanation:
      "Transactions validate that the versions they read are unchanged; a mismatch means abort/retry.",
  },
  {
    id: "db-h-07",
    topic: "databases",
    difficulty: "hard",
    prompt:
      "In a replicated store with N replicas, which quorum condition guarantees a read sees the latest write?",
    options: ["R + W > N", "R + W = N", "R = 1", "W = 1"],
    answer: 0,
    explanation:
      "If the read and write quorums overlap (R + W > N), at least one node in the read set has the newest value.",
  },
  {
    id: "db-h-08",
    topic: "databases",
    difficulty: "hard",
    prompt: "What does eventual consistency promise?",
    options: [
      "Replicas converge to the same value once updates stop",
      "Every read sees the latest write immediately",
      "Writes are always rejected during partitions",
      "Transactions are serializable",
    ],
    answer: 0,
    explanation:
      "It accepts temporary staleness in exchange for availability, with convergence when communication resumes.",
  },
  {
    id: "db-h-09",
    topic: "databases",
    difficulty: "hard",
    prompt: "Why is columnar storage often faster for analytical queries?",
    options: [
      "It reads only the referenced columns and compresses similar values",
      "It stores rows contiguously for point lookups",
      "It avoids all disk I/O",
      "It requires no indexes",
    ],
    answer: 0,
    explanation:
      "Analytics usually scans a few columns over many rows; columnar layout and compression cut I/O dramatically.",
  },
  {
    id: "db-h-10",
    topic: "databases",
    difficulty: "hard",
    prompt: "In a star schema, what does the central fact table contain?",
    options: [
      "Measures plus foreign keys to dimension tables",
      "Only dimension attributes",
      "A copy of every dimension row",
      "Unstructured documents",
    ],
    answer: 0,
    explanation:
      "Facts hold numeric measures and keys; dimensions provide descriptive context for slicing those measures.",
  },
  {
    id: "db-h-11",
    topic: "databases",
    difficulty: "hard",
    prompt:
      "What does ON DELETE CASCADE do to child rows when the referenced parent row is deleted?",
    options: [
      "Deletes the matching child rows",
      "Sets child keys to zero",
      "Rejects the parent delete",
      "Copies the child rows",
    ],
    answer: 0,
    explanation:
      "CASCADE propagates the delete to referencing rows; alternatives include RESTRICT, NO ACTION, and SET NULL.",
  },
  {
    id: "db-h-12",
    topic: "databases",
    difficulty: "hard",
    prompt: "When is a hash join usually preferable to a nested-loop join?",
    options: [
      "Large equi-joins where the build side fits in memory",
      "Joins with no equality condition",
      "When the outer table has one row",
      "When every row must be preserved",
    ],
    answer: 0,
    explanation:
      "Hash join builds a hash table on one input and probes it, running near O(n + m) for equi-joins; without equality it cannot be used.",
  },
];
