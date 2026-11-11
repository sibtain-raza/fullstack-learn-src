import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sqlIndexes: LessonSource = {
  id: 'sql-indexes',
  title: 'SQL, joins and indexes',
  level: 'Beginner',
  summary:
    'The database is where your application\'s truth lives, and SQL is how you ask it questions. This lesson covers tables and keys, the joins and aggregates you will write every week, and how an index turns a scan of a million rows into a handful of lookups.',
  objectives: [
    'Model data in tables with primary and foreign keys, and say what each constraint protects',
    'Write joins and aggregates, and predict the rows an inner or left join returns',
    'Explain how an index speeds up a query, when it is used, and how to check with EXPLAIN',
  ],
  sections: [
    {
      heading: 'Tables, keys and constraints',
      paragraphs: [
        'Frontend developers often picture a database as a place to keep JSON. A relational database is closer to a set of spreadsheets with strict rules. A **table** holds rows of one kind of thing. Each **column** has a type. And the database, not your code, enforces **constraints** on what may be stored. That last point is the one to hold on to: application code has bugs and gets bypassed, while a constraint in the schema applies to every writer, always.',
        'Every table has a **primary key**: a column whose value identifies exactly one row and never changes, normally a generated number or UUID called `id`. A **foreign key** is a column holding the primary key of a row in another table. `orders.customer_id` says which customer an order belongs to, and the foreign-key constraint means the database refuses an order for a customer that does not exist, and refuses to delete a customer who still has orders.',
        'Splitting data across tables linked by keys is called **normalisation**. The customer\'s email is stored once, in `customers`, and orders point at it. Had you copied the email into every order, changing it would mean updating many rows, and missing one would leave the data contradicting itself. The price of normalisation is that reading related data requires joining tables back together, which is what most of SQL is about.',
        'Three more constraints do a lot of work for little effort. `NOT NULL` makes a column mandatory. `UNIQUE` forbids duplicates, and it is the only reliable way to guarantee, for example, one account per email, because two simultaneous requests can both pass a "does it exist?" check in application code. `CHECK` enforces a condition such as `quantity > 0`.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'schema.sql',
          code: `CREATE TABLE customers (
    id     BIGINT PRIMARY KEY,
    name   VARCHAR(80)  NOT NULL,
    email  VARCHAR(255) NOT NULL UNIQUE,
    city   VARCHAR(80)
);

CREATE TABLE orders (
    id           BIGINT PRIMARY KEY,
    customer_id  BIGINT      NOT NULL REFERENCES customers(id),   -- foreign key
    status       VARCHAR(20) NOT NULL,
    total_cents  BIGINT      NOT NULL CHECK (total_cents >= 0),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL
);`,
        },
      ],
    },
    {
      heading: 'Asking questions: SELECT',
      paragraphs: [
        'A query describes the result you want, and the database works out how to produce it. The clauses are written in one order and evaluated in another, which explains several rules that otherwise look arbitrary. Logically the database starts with `FROM` (which tables), applies `WHERE` (which rows), then `GROUP BY` (collapse rows into groups), then `HAVING` (which groups), then `SELECT` (which columns and calculations), then `ORDER BY`, then `LIMIT`.',
        'That order is why `WHERE` cannot refer to an aggregate such as `COUNT(*)`: when `WHERE` runs, no groups exist yet. Conditions on rows go in `WHERE`; conditions on groups go in `HAVING`.',
        '**Aggregate functions** (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`) turn many rows into one value. With `GROUP BY`, you get one result row per group. The rule to remember: every column in `SELECT` must either appear in `GROUP BY` or be inside an aggregate, because otherwise the database would not know which of the group\'s many values to show.',
        'Two details cause real bugs. `NULL` means "unknown", and comparing anything with it using `=` yields unknown, never true. So `WHERE city = NULL` matches nothing; write `city IS NULL`. And without `ORDER BY`, rows come back in no guaranteed order, even if it looks stable today. Any query feeding a paginated endpoint needs an `ORDER BY` on a unique column.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'queries.sql',
          code: `-- Paid revenue per customer, only customers above 100.00, biggest first
SELECT   customer_id,
         COUNT(*)         AS orders,
         SUM(total_cents) AS revenue_cents
FROM     orders
WHERE    status = 'PAID'                 -- filters rows, before grouping
GROUP BY customer_id
HAVING   SUM(total_cents) > 10000        -- filters groups, after grouping
ORDER BY revenue_cents DESC
LIMIT    10;`,
        },
      ],
    },
    {
      heading: 'Joins',
      paragraphs: [
        'A **join** combines rows from two tables where a condition holds, nearly always "the foreign key equals the primary key". The two forms you will use constantly differ in what happens to rows without a match.',
        'An **inner join** (`JOIN`) returns only the pairs that match. A customer with no orders does not appear at all. A **left join** (`LEFT JOIN`) returns every row of the left table; where there is no match on the right, the right-hand columns are filled with `NULL`. Use a left join whenever "none" is a valid answer you want to see, such as customers and how many orders each has, including zero.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'joins.sql',
          code: `-- customers: (1, Asha) (2, Ben) (3, Chen)
-- orders:    (10, customer 1) (11, customer 1) (12, customer 2)

SELECT c.name, o.id
FROM   customers c
JOIN   orders o ON o.customer_id = c.id;        -- Asha/10, Asha/11, Ben/12

SELECT   c.name, COUNT(o.id) AS orders
FROM     customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.name;                                -- Asha 2, Ben 1, Chen 0`,
        },
      ],
      walkthrough: {
        title: 'How the left join produces "Chen 0"',
        steps: [
          'The database takes each customer in turn and looks for orders whose `customer_id` equals that customer\'s `id`.',
          'Asha (id 1) matches orders 10 and 11. The result so far has **two** rows for Asha: a join repeats the left row once per match.',
          'Ben (id 2) matches order 12: one row.',
          'Chen (id 3) matches nothing. An inner join would drop Chen here. A left join keeps one row for Chen with every `orders` column set to `NULL`.',
          '`GROUP BY c.name` collapses the four rows into three groups.',
          '`COUNT(o.id)` counts non-null values of `o.id` in each group: 2, 1 and **0** for Chen. `COUNT(*)` would have counted Chen\'s all-null row and reported 1, which is a classic off-by-one in reports.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A filter on the right table turns a left join into an inner join',
        body: 'Adding `WHERE o.status = \'PAID\'` to the left join above removes Chen again, because for Chen `o.status` is NULL and the comparison is not true. To keep unmatched rows, put the condition in the join: `LEFT JOIN orders o ON o.customer_id = c.id AND o.status = \'PAID\'`.',
      },
    },
    {
      heading: 'Indexes: how the database avoids reading everything',
      paragraphs: [
        'Without help, the only way to find the orders of customer 42 is to read every row in `orders` and test each one. That is a **full table scan**. With a thousand rows it is instant. With fifty million it takes seconds, and a busy endpoint that does it on every request will bring the database to its knees.',
        'An **index** is a separate, sorted structure (a B-tree) that maps the values of one or more columns to the rows containing them, much like the index at the back of a book. To find customer 42\'s orders, the database walks down the tree in a few steps, reads the matching entries, and fetches only those rows. The work grows with the logarithm of the table size: a billion rows need about four or five steps down the tree, not a billion comparisons.',
        'The primary key is indexed automatically, and so are `UNIQUE` columns. **Foreign keys are not indexed automatically** in most databases, and they are the columns you join and filter on most. Forgetting an index on `orders.customer_id` is one of the most common causes of a slow application.',
        'An index on several columns is sorted by the first, then the second within equal values of the first, like a phone book sorted by surname, then first name. An index on `(customer_id, created_at)` serves "orders of customer 42" and "orders of customer 42 in March, newest first" directly. It does **not** help "all orders in March", because without the leading column the entries for March are scattered across the whole index. This is the **leftmost prefix** rule, and it decides column order: equality filters first, then the range or sort column.',
        'Indexes are not free. Each one must be updated on every insert, update and delete, and takes disk space. Index the columns your real queries filter, join and sort on, not every column.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'indexes.sql',
          code: `CREATE INDEX idx_orders_customer_created ON orders (customer_id, created_at);

-- Uses the index: equality on the first column, sort on the second
SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;

-- Cannot use it: the leading column is missing
SELECT * FROM orders WHERE created_at >= '2026-03-01';

-- Cannot use an index on email: the function hides the column
SELECT * FROM customers WHERE LOWER(email) = 'asha@example.com';`,
        },
      ],
    },
    {
      heading: 'EXPLAIN: ask the database what it will do',
      paragraphs: [
        'You do not have to guess whether an index is used. Put `EXPLAIN` in front of a query and the database prints its **plan**: for each table, whether it scans the whole thing or uses an index, and which one. In PostgreSQL the words to look for are `Seq Scan` (reading everything) and `Index Scan` (using an index). `EXPLAIN ANALYZE` actually runs the query and adds real timings and row counts.',
        'Read a plan with two questions. Is any large table being scanned in full? And is the number of rows examined close to the number returned? A query that reads two million rows to return twenty needs an index, or a different query.',
        'Several ordinary-looking conditions defeat an index: wrapping the column in a function (`LOWER(email)`, `DATE(created_at)`), a pattern with a leading wildcard (`LIKE \'%son\'`), or comparing a column with a value of a different type. In each case the database can no longer use the sorted order. Either rewrite the condition so the bare column is compared (`created_at >= ... AND created_at < ...`) or create an index on the expression itself.',
        'One habit keeps you out of trouble: when you write a new query that will run often, run `EXPLAIN` on it against a realistic amount of data before it ships. A plan that scans is invisible with 50 rows of test data and an outage with 50 million.',
      ],
    },
  ],
  takeaways: [
    'Constraints (primary key, foreign key, NOT NULL, UNIQUE, CHECK) protect data from every writer.',
    '`WHERE` filters rows before grouping; `HAVING` filters groups after.',
    'An inner join drops rows without a match; a left join keeps them with NULLs.',
    'Compare with `IS NULL`, never `= NULL`, and always `ORDER BY` when order matters.',
    'An index is a sorted structure that replaces a full scan; foreign keys need one you create yourself.',
    'A multi-column index works from its leftmost column; check real usage with `EXPLAIN`.',
  ],
  exercises: [
    {
      title: 'Predict the rows',
      prompt:
        'Given the two tables below, write the exact result (rows and values) of each query. Do it on paper before revealing the answer; the third query is the one that catches people.',
      starter: {
        lang: 'sql',
        file: 'data-and-queries.sql',
        code: `-- customers(id, name):  (1, 'Asha')  (2, 'Ben')  (3, 'Chen')
-- orders(id, customer_id, status, total_cents):
--   (10, 1, 'PAID', 500)  (11, 1, 'NEW', 300)  (12, 2, 'PAID', 900)

-- A
SELECT c.name, o.total_cents
FROM customers c JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'PAID' ORDER BY c.name;

-- B
SELECT c.name, COUNT(o.id) AS n, SUM(o.total_cents) AS total
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.name ORDER BY c.name;

-- C
SELECT c.name, COUNT(o.id) AS n
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'PAID'
GROUP BY c.name ORDER BY c.name;`,
      },
      hints: [
        'For B, what does a left join put in the order columns for Chen, and what do COUNT and SUM make of that?',
        'For C, apply the WHERE to every joined row, including Chen\'s.',
        'Is `NULL = \'PAID\'` true?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `A   Asha  500
    Ben   900

B   Asha  2  800
    Ben   1  900
    Chen  0  NULL      (COUNT of no values is 0; SUM of no values is NULL)

C   Asha  1
    Ben   1
    (Chen is gone: his row had o.status NULL, and NULL = 'PAID' is not true.
     To keep him with a count of 0, move the condition into the ON clause.)`,
        },
      ],
      explanation:
        'B shows the two behaviours to remember about NULL in aggregates: COUNT(column) ignores it, and SUM over nothing is NULL, which is why reports often wrap it in COALESCE(SUM(...), 0). C shows a WHERE on the right-hand table silently cancelling the left join.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'Six SQL queries return the right rows from a small shop database, and one index makes a slow lookup use an index scan instead of reading the whole table.',
    minutes: 45,
    steps: [
      'Run `./lab sql-indexes`. The schema and sample data are in `data/src/main/resources/labs/sql_indexes/` (read `schema.sql` first). You write SQL in `Queries.java`, one text block per question.',
      'Queries 1 to 3 are a filter with ordering, an inner join, and an aggregate with GROUP BY and HAVING.',
      'Query 4 needs a left join: customers with no orders must appear with a count of 0.',
      'Query 5 finds customers who have never placed a PAID order. Mind where the status condition goes.',
      'Query 6 finds the most recent orders with a given status. Its second test runs EXPLAIN, shows that the plan scans the whole table, then applies your `CREATE INDEX` statement from `INDEX_FOR_RECENT_ORDERS` and expects the scan to be gone. Think about column order.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Customers: Asha, Ben, Chen. Only Asha (2 orders) and Ben (1 order) have orders. How many rows does this return?',
      ['2', '3', '4', '6'],
      2,
      'A left join keeps every customer and repeats a customer once per matching order: 2 rows for Asha, 1 for Ben, and 1 for Chen with NULLs. That is 4 rows.',
      `SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id;`,
    ),
    q(
      'Spot the bug',
      'This query is meant to list customers with no city on record, but it always returns nothing. Why?',
      [
        'Comparing with NULL is never true',
        'The table needs an alias here',
        '`city` must be listed in SELECT',
        'NULL has to be written in quotes',
      ],
      0,
      'NULL means unknown, so `city = NULL` evaluates to unknown for every row and no row passes. Use `WHERE city IS NULL`.',
      `SELECT name FROM customers WHERE city = NULL;`,
    ),
    q(
      'Spot the bug',
      'An index exists on `orders (customer_id, created_at)`. Which query cannot use it efficiently?',
      [
        '`WHERE customer_id = 7`',
        '`WHERE customer_id = 7 AND created_at > ?`',
        '`WHERE customer_id = 7 ORDER BY created_at`',
        '`WHERE created_at > ?`',
      ],
      3,
      'A multi-column index is sorted by its first column first. Without a condition on `customer_id`, matching entries are spread through the whole index, so the leftmost-prefix rule is not met.',
    ),
    q(
      'Which is better',
      'You need the customers whose paid orders total more than 1,000. Where does the condition `SUM(total_cents) > 100000` belong?',
      ['In WHERE', 'In HAVING', 'In ON', 'In ORDER BY'],
      1,
      '`HAVING` filters groups after aggregation. `WHERE` runs before grouping, when no sums exist yet, so an aggregate is not allowed there.',
    ),
    q(
      undefined,
      'Why should the uniqueness of `email` be a database constraint and not only a check in the service?',
      [
        'The constraint makes lookups faster',
        'Two requests can pass the check at once',
        'Services cannot run SQL queries',
        'Constraints are easier to change',
      ],
      1,
      'Two concurrent signups can both run "does it exist?" before either inserts, and both then insert. Only a `UNIQUE` constraint, enforced by the database for every writer, closes that gap.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the difference between an inner join and a left join, and the trap when filtering a left join.',
      answer:
        'An inner join returns only matching pairs, so left rows without a match disappear. A left join keeps every left row, with NULLs in the right-hand columns when nothing matches. A `WHERE` condition on a right-hand column removes those NULL rows and makes it behave like an inner join; put the condition in the `ON` clause to keep them.',
    },
    {
      prompt: 'What is an index, why does it make a lookup fast, and what does it cost?',
      answer:
        'A separate sorted structure (a B-tree) mapping column values to rows. The database walks the tree in a few steps instead of scanning every row, so the work grows with the logarithm of the table size. It costs disk space and extra work on every insert, update and delete, so index what queries actually filter, join and sort on.',
    },
    {
      prompt: 'State the leftmost-prefix rule and name three things in a WHERE clause that stop an index being used.',
      answer:
        'A multi-column index can be used only when the query constrains its leading column(s): `(a, b)` serves `a` and `a, b`, not `b` alone. An index is defeated by wrapping the column in a function, by a `LIKE` pattern with a leading wildcard, and by comparing with a mismatched type. Check with `EXPLAIN`.',
    },
  ],
};
