import type { QuizQuestion } from "../types.js";

/** 36 SQL questions: 12 easy, 12 medium, 12 hard. */
export const SQL_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "sql-e-01",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which SQL clause chooses the columns returned by a query?",
    options: ["SELECT", "WHERE", "GROUP BY", "ORDER BY"],
    answer: 0,
    explanation:
      "SELECT lists the expressions/columns in the result set; WHERE filters rows instead.",
  },
  {
    id: "sql-e-02",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which clause filters individual rows before grouping?",
    options: ["HAVING", "WHERE", "ORDER BY", "LIMIT"],
    answer: 1,
    explanation: "WHERE runs on rows; HAVING runs later on aggregated groups.",
  },
  {
    id: "sql-e-03",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which clause sorts the final result set?",
    options: ["GROUP BY", "ORDER BY", "WHERE", "JOIN"],
    answer: 1,
    explanation: "ORDER BY sorts rows by one or more expressions, ascending by default.",
  },
  {
    id: "sql-e-04",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which clause groups rows so aggregate functions can run per group?",
    options: ["GROUP BY", "ORDER BY", "WHERE", "DISTINCT"],
    answer: 0,
    explanation:
      "GROUP BY forms groups of rows sharing key values; aggregates then compute one value per group.",
  },
  {
    id: "sql-e-05",
    topic: "sql",
    difficulty: "easy",
    prompt: "What does SELECT DISTINCT do?",
    options: [
      "Removes duplicate result rows",
      "Sorts the result",
      "Counts all rows",
      "Deletes duplicate table rows",
    ],
    answer: 0,
    explanation: "DISTINCT collapses duplicate projected rows after evaluation.",
  },
  {
    id: "sql-e-06",
    topic: "sql",
    difficulty: "easy",
    prompt: "What does an INNER JOIN return?",
    options: [
      "Only rows with a match on both sides",
      "All left rows plus matches",
      "All rows from both tables",
      "Only unmatched rows",
    ],
    answer: 0,
    explanation:
      "INNER JOIN discards rows that have no matching counterpart under the join condition.",
  },
  {
    id: "sql-e-07",
    topic: "sql",
    difficulty: "easy",
    prompt: "What does COUNT(*) count?",
    options: [
      "All rows, including those with NULLs",
      "Only non-null values in the first column",
      "Only distinct rows",
      "Only rows matching NULL",
    ],
    answer: 0,
    explanation: "COUNT(*) counts rows; COUNT(column) counts non-null values of that column.",
  },
  {
    id: "sql-e-08",
    topic: "sql",
    difficulty: "easy",
    prompt: "A PRIMARY KEY constraint implies which two properties?",
    options: [
      "UNIQUE and NOT NULL",
      "DEFAULT and CHECK",
      "FOREIGN KEY and INDEX",
      "NULL and UNIQUE",
    ],
    answer: 0,
    explanation: "A primary key uniquely identifies rows and cannot be NULL.",
  },
  {
    id: "sql-e-09",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which statement adds new rows to a table?",
    options: ["INSERT", "SELECT", "UPDATE", "ALTER"],
    answer: 0,
    explanation: "INSERT creates rows; UPDATE changes existing rows and DELETE removes them.",
  },
  {
    id: "sql-e-10",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which statement changes values in existing rows?",
    options: ["UPDATE", "INSERT", "SELECT", "DROP"],
    answer: 0,
    explanation: "UPDATE modifies rows that match its WHERE clause (or all rows if omitted).",
  },
  {
    id: "sql-e-11",
    topic: "sql",
    difficulty: "easy",
    prompt: "Which statement removes rows from a table?",
    options: ["DELETE", "DROP", "TRUNCATE COLUMN", "ALTER"],
    answer: 0,
    explanation: "DELETE removes matching rows; DROP removes the entire table definition.",
  },
  {
    id: "sql-e-12",
    topic: "sql",
    difficulty: "easy",
    prompt: "What is the LIKE operator used for?",
    options: [
      "Pattern matching with % and _ wildcards",
      "Numeric equality",
      "Joining tables",
      "Sorting rows",
    ],
    answer: 0,
    explanation: "LIKE matches text patterns; % matches any sequence and _ matches one character.",
  },

  // Medium
  {
    id: "sql-m-01",
    topic: "sql",
    difficulty: "medium",
    prompt: "What does a LEFT JOIN keep that an INNER JOIN discards?",
    options: [
      "Left rows with no matching right row, padded with NULL",
      "Right rows with no matching left row",
      "Duplicate rows",
      "Rows with NULL primary keys",
    ],
    answer: 0,
    explanation:
      "LEFT JOIN preserves every row from the left input; missing right-side values become NULL.",
  },
  {
    id: "sql-m-02",
    topic: "sql",
    difficulty: "medium",
    prompt: "Which clause filters aggregated groups?",
    options: ["HAVING", "WHERE", "LIMIT", "ORDER BY"],
    answer: 0,
    explanation:
      "HAVING is evaluated after GROUP BY, so it can test aggregate results such as COUNT(*) > 5.",
  },
  {
    id: "sql-m-03",
    topic: "sql",
    difficulty: "medium",
    prompt: "How does COUNT(column_name) differ from COUNT(*)?",
    options: [
      "It ignores NULL values in that column",
      "It counts only distinct values",
      "It counts only NULL values",
      "It is invalid SQL",
    ],
    answer: 0,
    explanation: "COUNT(expr) counts rows where expr is not NULL; COUNT(*) counts rows regardless.",
  },
  {
    id: "sql-m-04",
    topic: "sql",
    difficulty: "medium",
    prompt: "What is the difference between UNION and UNION ALL?",
    options: [
      "UNION removes duplicates; UNION ALL keeps them",
      "UNION ALL sorts; UNION does not",
      "UNION works only on three tables",
      "There is no difference",
    ],
    answer: 0,
    explanation:
      "UNION performs a duplicate-elimination step; UNION ALL concatenates results and is usually faster.",
  },
  {
    id: "sql-m-05",
    topic: "sql",
    difficulty: "medium",
    prompt: "What does COALESCE(a, b, c) return?",
    options: [
      "The first non-NULL argument",
      "The sum of the arguments",
      "The last argument always",
      "NULL if any argument is NULL",
    ],
    answer: 0,
    explanation: "COALESCE evaluates arguments left to right and returns the first non-NULL value.",
  },
  {
    id: "sql-m-06",
    topic: "sql",
    difficulty: "medium",
    prompt: "What does a CASE expression do in SQL?",
    options: [
      "Returns a value based on conditional branches",
      "Creates a new table",
      "Drops a constraint",
      "Joins two queries",
    ],
    answer: 0,
    explanation:
      "CASE WHEN ... THEN ... ELSE ... END evaluates conditions and produces a value usable in SELECT/WHERE.",
  },
  {
    id: "sql-m-07",
    topic: "sql",
    difficulty: "medium",
    prompt: "How do RANK and DENSE_RANK differ for tied values?",
    options: [
      "RANK skips numbers after ties; DENSE_RANK does not",
      "DENSE_RANK skips numbers after ties; RANK does not",
      "They are identical",
      "Only DENSE_RANK can be used with ORDER BY",
    ],
    answer: 0,
    explanation: "With a two-way tie at rank 1, RANK gives 1,1,3 while DENSE_RANK gives 1,1,2.",
  },
  {
    id: "sql-m-08",
    topic: "sql",
    difficulty: "medium",
    prompt: "How do you list each employee with their manager's name using one employees table?",
    options: [
      "Self join on employee.manager_id = manager.id",
      "A CROSS JOIN with no condition",
      "GROUP BY manager_id only",
      "UNION of two unrelated tables",
    ],
    answer: 0,
    explanation:
      "Aliasing the same table twice lets one alias act as the employee and the other as the manager.",
  },
  {
    id: "sql-m-09",
    topic: "sql",
    difficulty: "medium",
    prompt: "What is a subquery in the FROM clause called?",
    options: ["Derived table / inline view", "Correlated column", "Window frame", "Savepoint"],
    answer: 0,
    explanation:
      "A subquery in FROM produces a temporary relation the outer query can select from and join.",
  },
  {
    id: "sql-m-10",
    topic: "sql",
    difficulty: "medium",
    prompt: "Why can EXISTS be safer than IN when the subquery may return NULLs?",
    options: [
      "EXISTS tests row presence and is unaffected by NULL comparison semantics",
      "EXISTS always returns NULL",
      "IN cannot use indexes",
      "EXISTS sorts the subquery",
    ],
    answer: 0,
    explanation:
      "NOT IN with a NULL in the list yields UNKNOWN for every row, while NOT EXISTS still behaves predictably.",
  },
  {
    id: "sql-m-11",
    topic: "sql",
    difficulty: "medium",
    prompt: "What does a FOREIGN KEY constraint enforce?",
    options: [
      "Referenced values exist in the parent table",
      "All values are unique",
      "The column is indexed automatically in every engine",
      "Values are positive",
    ],
    answer: 0,
    explanation:
      "The constraint requires the child value to match a parent key (or be NULL, unless disallowed).",
  },
  {
    id: "sql-m-12",
    topic: "sql",
    difficulty: "medium",
    prompt:
      "In standard SQL, what must happen to a non-aggregated column listed in SELECT alongside GROUP BY?",
    options: [
      "It must appear in the GROUP BY clause",
      "It must be cast to text",
      "It must be wrapped in COUNT",
      "Nothing; any column is allowed",
    ],
    answer: 0,
    explanation:
      "Each output column must be functionally determined by the grouping keys; most engines require it in GROUP BY.",
  },

  // Hard
  {
    id: "sql-h-01",
    topic: "sql",
    difficulty: "hard",
    prompt: "How does ROW_NUMBER differ from RANK?",
    options: [
      "ROW_NUMBER assigns unique consecutive numbers even for ties",
      "ROW_NUMBER skips numbers after ties",
      "ROW_NUMBER only works without ORDER BY",
      "ROW_NUMBER aggregates rows",
    ],
    answer: 0,
    explanation:
      "ROW_NUMBER is 1,2,3,4 regardless of ties; RANK gives tied rows the same rank and then skips.",
  },
  {
    id: "sql-h-02",
    topic: "sql",
    difficulty: "hard",
    prompt: "What is a correlated subquery?",
    options: [
      "A subquery that references columns from the outer query and may run per outer row",
      "A subquery inside a CTE",
      "A subquery that returns no columns",
      "A subquery that must return one row",
    ],
    answer: 0,
    explanation:
      "Correlation makes the subquery depend on the current outer row, so it is evaluated repeatedly (or rewritten by the optimizer).",
  },
  {
    id: "sql-h-03",
    topic: "sql",
    difficulty: "hard",
    prompt: "Why can `WHERE id NOT IN (SELECT nullable_col FROM t)` return no rows?",
    options: [
      "If the subquery contains NULL, NOT IN evaluates to UNKNOWN for every row",
      "NOT IN ignores the WHERE clause",
      "NULLs are converted to zero",
      "The subquery must be empty",
    ],
    answer: 0,
    explanation:
      "x NOT IN (1, NULL) is UNKNOWN, not TRUE, so the filter rejects every candidate. Use NOT EXISTS instead.",
  },
  {
    id: "sql-h-04",
    topic: "sql",
    difficulty: "hard",
    prompt: "Why does `WHERE column = NULL` usually return no rows?",
    options: [
      "Comparison with NULL yields UNKNOWN, so use IS NULL",
      "NULL equals every value",
      "NULL is always zero",
      "The syntax is forbidden",
    ],
    answer: 0,
    explanation:
      "NULL represents an unknown value; equality with it is UNKNOWN. IS NULL / IS NOT NULL test nullness.",
  },
  {
    id: "sql-h-05",
    topic: "sql",
    difficulty: "hard",
    prompt: "What is a common table expression (CTE) introduced by WITH?",
    options: [
      "A named temporary result set scoped to one statement",
      "A permanent table",
      "A type of index",
      "A transaction isolation level",
    ],
    answer: 0,
    explanation:
      "WITH names a query that later parts of the statement can reference, improving readability and enabling recursion.",
  },
  {
    id: "sql-h-06",
    topic: "sql",
    difficulty: "hard",
    prompt: "What is required for a recursive CTE to terminate?",
    options: [
      "A base case plus a recursive member that eventually produces no new rows",
      "A DISTINCT in every SELECT",
      "A FOREIGN KEY on the CTE",
      "A window function",
    ],
    answer: 0,
    explanation:
      "The recursive member repeatedly adds rows; without a shrinking/finite termination condition it runs forever (or hits a limit).",
  },
  {
    id: "sql-h-07",
    topic: "sql",
    difficulty: "hard",
    prompt: "What does `ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` define?",
    options: [
      "A window frame covering the current row and the two before it",
      "A filter on the table",
      "A join range",
      "A transaction boundary",
    ],
    answer: 0,
    explanation:
      "Window frames control which rows an aggregate/window function sees relative to the current row.",
  },
  {
    id: "sql-h-08",
    topic: "sql",
    difficulty: "hard",
    prompt: "What do the LAG and LEAD window functions return?",
    options: [
      "Values from a previous or following row in the window order",
      "The min and max of the partition",
      "The first and last rows only",
      "A running total",
    ],
    answer: 0,
    explanation:
      "LAG looks backward and LEAD looks forward by a configurable offset within the ordered window.",
  },
  {
    id: "sql-h-09",
    topic: "sql",
    difficulty: "hard",
    prompt: "What is the difference between INTERSECT and EXCEPT?",
    options: [
      "INTERSECT returns common rows; EXCEPT returns rows only in the first query",
      "INTERSECT returns only the first query; EXCEPT returns common rows",
      "Both remove duplicates only",
      "Both are joins",
    ],
    answer: 0,
    explanation:
      "INTERSECT is set intersection; EXCEPT (MINUS in Oracle) is set difference. Both eliminate duplicates by default.",
  },
  {
    id: "sql-h-10",
    topic: "sql",
    difficulty: "hard",
    prompt: "Why can `WHERE UPPER(email) = 'A@X.COM'` fail to use a normal index on email?",
    options: [
      "Wrapping the indexed column in a function makes the predicate non-sargable",
      "UPPER is not valid in WHERE",
      "Indexes only store integers",
      "The index is always ignored for strings",
    ],
    answer: 0,
    explanation:
      "The index is ordered by the raw column, not UPPER(column). Use a function/expression index or normalize on write.",
  },
  {
    id: "sql-h-11",
    topic: "sql",
    difficulty: "hard",
    prompt: "What is EXPLAIN used for?",
    options: [
      "Inspecting the query plan and estimated costs",
      "Encrypting a query",
      "Creating a backup",
      "Granting permissions",
    ],
    answer: 0,
    explanation:
      "EXPLAIN shows join order, access methods, and cost estimates so you can diagnose slow queries.",
  },
  {
    id: "sql-h-12",
    topic: "sql",
    difficulty: "hard",
    prompt: "Which statement performs an atomic insert-or-update in PostgreSQL?",
    options: [
      "INSERT ... ON CONFLICT ... DO UPDATE",
      "INSERT OR REPLACE without a key",
      "UPDATE ... INSERT",
      "SELECT ... FOR UPDATE",
    ],
    answer: 0,
    explanation:
      "ON CONFLICT handles a unique violation by updating the existing row atomically; MERGE is the SQL-standard analogue.",
  },
];
