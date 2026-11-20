import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const normalizationAcid: LessonSource = {
  id: 'mk-normalization-acid',
  title: 'Designing tables that cannot lie: normalization, the three anomalies, deliberate copies and ACID',
  level: 'Intermediate',
  summary:
    'Learn why one wide table contradicts itself and how normalization gives every fact exactly one home. Reproduce the update, delete and insert anomalies on a real PostgreSQL, fix them with keys and foreign keys, decide when a stored copy such as an order total is worth keeping, and see atomicity, consistency and isolation demonstrated by tests.',
  objectives: [
    'Define first, second and third normal form in plain language and apply them to an order table',
    'Reproduce update, insert and delete anomalies and show how normalization removes each one',
    'Decide when to denormalize, and protect a stored copy with a check that finds drift',
    'Explain atomicity, consistency, isolation and durability and demonstrate the first three on PostgreSQL',
  ],
  sections: [
    {
      heading: 'One fact, one home',
      paragraphs: [
        'A schema is a set of promises about what can be true. The simplest design a beginner reaches for is one wide table: every line of every order, with the seller\'s name and city repeated on each row. It is easy to write and easy to read, and it is wrong in a specific way: the same fact is stored many times, so the copies can disagree. **Normalization** is the discipline of storing each fact in exactly one place and pointing to it from everywhere else, so there is nothing to disagree with.',
        'The rules come in steps called **normal forms**. **First normal form** says each cell holds one value, not a list: a column called `tags` containing `red,large,sale` cannot be searched, constrained or joined properly, so tags belong in their own rows. **Second normal form** says that when a table\'s key has several columns, every other column must depend on the whole key, not part of it: in an `order_lines(order_id, product_id, product_name, qty)` table the product name depends only on `product_id`, so it belongs in `products`. **Third normal form** says a column must depend on the key and **nothing but the key**: in `addresses(id, postcode, city)` the city is determined by the postcode, a dependency between two non-key columns, so the pair belongs in a separate table. A useful memory aid is "the key, the whole key, and nothing but the key".',
        'These are not academic labels. Each one prevents a concrete bug, and the package `internal/normaldemo` reproduces them on a real database using temporary tables, so we will watch the bugs happen before we fix them.',
      ],
    },
    {
      heading: 'The three anomalies, reproduced',
      paragraphs: [
        'The test creates `wide(line_id, product, seller_id, seller_name, seller_city)` and inserts three lines for seller 7 ("Acme", Pune). The **update anomaly** appears when Acme moves: someone updates the city on one row and not the others. A query for the distinct cities of seller 7 now returns **two**, and the table contradicts itself with no way to know which is right. The **delete anomaly** appears when the only lines of a seller are deleted: the rows go, and with them the knowledge that Acme exists and where it is. The **insert anomaly** appears when a new seller registers before any order: there is no line to attach it to, so inserting a row with a NULL line id fails. All three come from the same cause, a fact (the seller) that is stored inside a row about something else (an order line).',
        'The normalized version has `sellers(id, name, city)` and `lines(id, product, seller_id REFERENCES sellers(id))`. The same operations behave correctly. Updating the city is **one** statement and every line agrees, because every line reads it through the key. Deleting all of Acme\'s lines leaves the seller row, and a seller with no lines is perfectly storable. A **foreign key** adds a guarantee the wide table never had: inserting a line for seller 99 fails with error code `23503` (foreign key violation), and deleting a seller who still has lines is refused. The database itself now rejects an orphan, so no application bug can create one. This is the practical meaning of **referential integrity**.',
        'The third-normal-form test shows the subtler case. A table of `(id, postcode, city)` with three rows for postcode 411001 and city Pune accepts an update that changes the city on one row to "Poona". Now one postcode has two cities. The city depends on the postcode, not on the row id, so storing it per row invites exactly this contradiction. The fix is a `postcodes(postcode PRIMARY KEY, city)` table referenced from addresses. In practice you also use **constraints** as the second line of defence: `NOT NULL`, `UNIQUE`, `CHECK (stock >= 0)`, and foreign keys state rules once, in the database, where every writer must obey them, including the script someone runs at 2 am.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'internal/normaldemo/normaldemo_test.go',
          code: `-- wide: the seller's facts repeat on every line
CREATE TEMP TABLE wide (line_id int PRIMARY KEY, product text, seller_id int, seller_name text, seller_city text);

-- normalized: each fact has one home, and the foreign key refuses orphans
CREATE TEMP TABLE sellers (id int PRIMARY KEY, name text NOT NULL, city text NOT NULL);
CREATE TEMP TABLE lines (
  id int PRIMARY KEY,
  product text NOT NULL,
  seller_id int NOT NULL REFERENCES sellers(id)
);
UPDATE sellers SET city = 'Delhi' WHERE id = 7;   -- one edit, every line agrees`,
        },
      ],
      walkthrough: {
        title: 'Normalizing the wide order table',
        steps: [
          'Start from `wide`, where each row repeats the seller name and city. Write down the facts it holds: a line has a product; a seller has a name and a city; a line belongs to a seller.',
          'Move the seller facts to `sellers` with `id` as the primary key, and keep only `seller_id` on the line. Add `REFERENCES sellers(id)` so a line cannot name a seller that does not exist.',
          'Check for lists in a cell (first normal form) and for columns that depend on part of a composite key (second normal form); move product names to `products`, keeping the price on the line if it must not change after the sale.',
          'Look for a column that depends on another non-key column (third normal form), such as city from postcode, and give the pair its own table if the dependency is real.',
          'Run the three anomaly operations again against the new tables: the update is one statement, deleting lines keeps the seller, a seller without lines is allowed, and an orphan insert fails with 23503.',
        ],
      },
    },
    {
      heading: 'When a copy is worth keeping, and ACID',
      paragraphs: [
        'Normalization is the default, not a law. Joins cost time, and some copies are the right design. An order must record the price **at the time of purchase**; reading the live product price later would change the history when a seller edits the listing. That is not a normalization failure but a different fact: "the price charged" is not the same as "the current price". Similarly an `orders.total_cents` column stores a sum that could be computed from the lines. It is a **deliberate copy** that makes listing orders fast. A copy is a promise that two things stay equal, so you need a way to find out when they do not. The test inserts an order with total 500 and two lines that really sum to 500, then changes one line and runs an audit query, `WHERE total_cents <> (SELECT sum(qty*price_cents) ...)`, which now finds the drifted order. In production you run such a query on a schedule and alert on any result, or compute the copy inside the same transaction as the change.',
        'A rule of thumb: **normalize first, measure, and denormalize only a hot path where a measurement shows a join is the problem**, writing down what keeps the copy true. Read models, caches and search indexes are all deliberate copies, which is why earlier phases gave each one an owner and a way to rebuild it.',
        'The guarantees a transaction gives are summarised as **ACID**. **Atomicity**: all of the changes happen or none do. The test moves money between two accounts: it credits account 2 by 150, then debits account 1, which holds 100. A `CHECK (cents >= 0)` constraint refuses the debit, the transaction rolls back, and account 2 is back to 0 and the total across both accounts is still 100: no half-applied transfer. **Consistency**: a transaction takes the database from one state that satisfies all constraints to another; here the CHECK is what enforced it. **Isolation**: concurrent transactions do not see each other\'s unfinished work. The test starts a transaction that updates a value from 10 to 99 without committing, reads from a second connection and still sees 10, then commits and sees 99. **Durability**: once commit returns, the change survives a crash, because PostgreSQL writes the change to its write-ahead log and flushes it to disk before acknowledging.',
        'Isolation has levels, and the earlier Orders phase showed what they cost: under READ COMMITTED, two overlapping read-modify-write sequences can silently lose an update, while REPEATABLE READ turns the same case into a loud serialization failure you retry. ACID describes what one database can promise; the moment you cross two services, or a database and a message broker, you no longer have a single transaction, which is why the outbox and saga patterns exist.',
      ],
      callout: {
        tone: 'tip',
        title: 'Constraints are documentation that runs',
        body: 'Every rule you can state as NOT NULL, UNIQUE, CHECK or a foreign key is a rule no application bug can break. Write the rules in the schema first, then let the application handle the friendly error messages.',
      },
    },
  ],
  takeaways: [
    'Normalize so each fact has exactly one home: the key, the whole key, and nothing but the key.',
    'A wide table produces update, delete and insert anomalies; we reproduced all three on PostgreSQL, including two cities for one seller.',
    'Foreign keys and constraints make the database refuse orphans and nonsense, so no application bug can create them.',
    'Keep a copy only for a measured reason (such as the price at purchase or a stored total) and add an audit query that detects drift.',
    'ACID: atomicity (a failed transfer left no half), consistency (the CHECK), isolation (uncommitted writes invisible), durability (the write-ahead log).',
  ],
  recall: [
    {
      prompt: 'What do the three normal forms require, in one phrase?',
      answer: 'The key, the whole key, and nothing but the key: single values per cell, no dependence on part of a key, no dependence on non-key columns.',
    },
    {
      prompt: 'Which anomaly is it when the seller moves and only one row is edited?',
      answer: 'The update anomaly: the same fact stored in several rows ends up with two different values.',
    },
    {
      prompt: 'Why is the price stored on an order line not a normalization failure?',
      answer: 'It is a different fact, the price charged at that moment, which must not change when the live product price changes.',
    },
    {
      prompt: 'What did the failed transfer test prove about atomicity?',
      answer: 'When the debit was refused, the earlier credit rolled back too, so the total across accounts stayed 100.',
    },
  ],
  exercises: [
    {
      title: 'Find and fix a second-normal-form problem',
      prompt:
        'Create a temp table `order_lines(order_id, product_id, product_name, qty, PRIMARY KEY(order_id, product_id))`. Insert two orders that both contain product 5 named "Desk", then rename the product on only one row and show that a query for the distinct names of product 5 returns two. Then normalize into `products` and `order_lines` with a foreign key, show a single UPDATE fixes the name everywhere, and show that inserting a line for a missing product fails with code 23503.',
      hints: [
        'The name depends on product_id alone, which is part of the composite key: that is the second normal form violation.',
        'Use `count(DISTINCT product_name)` to expose the contradiction.',
        'Check the error with `errors.As(err, &pgErr)` and compare `pgErr.Code` with "23503".',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/normaldemo/normaldemo_test.go',
          code: `func TestAColumnThatDependsOnPartOfTheKeyBelongsInItsOwnTable(t *testing.T) {
	c, ctx := conn(t)
	c.Exec(ctx, \`CREATE TEMP TABLE ol (order_id int, product_id int, product_name text, qty int, PRIMARY KEY (order_id, product_id))\`)
	c.Exec(ctx, \`INSERT INTO ol VALUES (1,5,'Desk',1),(2,5,'Desk',3)\`)
	c.Exec(ctx, \`UPDATE ol SET product_name='Standing desk' WHERE order_id=1\`)
	if n := count(t, c, \`SELECT count(DISTINCT product_name) FROM ol WHERE product_id=5\`); n != 2 {
		t.Fatalf("expected two names for one product, got %d", n)
	}
	c.Exec(ctx, \`CREATE TEMP TABLE prod (id int PRIMARY KEY, name text NOT NULL)\`)
	c.Exec(ctx, \`CREATE TEMP TABLE ol2 (order_id int, product_id int REFERENCES prod(id), qty int, PRIMARY KEY (order_id, product_id))\`)
	c.Exec(ctx, \`INSERT INTO prod VALUES (5,'Desk')\`)
	c.Exec(ctx, \`INSERT INTO ol2 VALUES (1,5,1),(2,5,3)\`)
	c.Exec(ctx, \`UPDATE prod SET name='Standing desk' WHERE id=5\`) // one edit, every line agrees
	_, err := c.Exec(ctx, \`INSERT INTO ol2 VALUES (3,99,1)\`)
	var pe *pgconn.PgError
	if !errors.As(err, &pe) || pe.Code != "23503" {
		t.Fatalf("expected a foreign key violation, got %v", err)
	}
}`,
        },
      ],
      explanation:
        'The product name is a fact about the product, not about the order line, so storing it per line lets the lines disagree. Giving it a home in products and referring to it by key removes the possibility.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A set of PostgreSQL tests in your marketplace that reproduce the update, delete and insert anomalies on a wide table, show the normalized schema fixing each with a foreign key, expose a transitive dependency, audit a stored order total for drift, and demonstrate atomicity and isolation on real transactions.',
    minutes: 80,
    steps: [
      'Write the wide table, the three anomaly operations and assertions that show the contradiction, the vanished seller and the failed insert.',
      'Write the normalized tables and re-run the operations; assert the single update, the surviving seller, and error code 23503 for an orphan.',
      'Write the audit query for `orders.total_cents` against the sum of its lines and show it finds a drifted order; decide how you will run it in production.',
      'Write the atomicity test (a transfer refused by a CHECK rolls back fully) and the isolation test (an uncommitted update is invisible to a second connection).',
    ],
  },
  quiz: [
    q(
      undefined,
      'A seller moves and only one of three rows is updated. What problem is this?',
      [
        'An update anomaly, because one fact is stored in several rows that can disagree',
        'A delete anomaly, because the information about the seller was removed with a row',
        'An insert anomaly, because a new seller cannot be added without an order line',
        'A deadlock, because two updates tried to change the same seller row at once',
      ],
      0,
      'The seller\'s city is stored once per line, so editing some of the copies leaves the table contradicting itself.',
    ),
    q(
      undefined,
      'In order_lines(order_id, product_id, product_name, qty) with a key of (order_id, product_id), what breaks second normal form?',
      [
        'product_name depends on product_id alone, which is only part of the key',
        'qty depends on both order_id and product_id, which is the whole of the key',
        'order_id and product_id are both numbers, which a key is not allowed to be',
        'The table has four columns, which is too many for second normal form here',
      ],
      0,
      'A non-key column must depend on the whole key. The name belongs with the product.',
    ),
    q(
      undefined,
      'Why does a foreign key reject a line for seller 99 when no such seller exists?',
      [
        'The database enforces referential integrity, so no orphan can be created by any writer',
        'The application checks the seller first, and the database error is only a fallback',
        'Foreign keys only apply to lines that are inserted through the primary application',
        'The seller table is locked while the line is inserted so the lookup always fails',
      ],
      0,
      'The constraint lives in the database, so every writer, including scripts, must obey it.',
    ),
    q(
      'Predict the output',
      'After the transaction is rolled back, what is the balance of account 2?',
      [
        '0, because the credit was undone together with the refused debit',
        '150, because the credit statement succeeded before the debit failed',
        '100, because rolling back moves the money back into the first account',
        'It is unknown, because the result depends on which statement ran first',
      ],
      0,
      'Atomicity: the CHECK refuses the debit, the whole transaction rolls back, and the credit is undone with it.',
      `-- accounts: (1, 100), (2, 0), CHECK (cents >= 0)
BEGIN;
UPDATE acct SET cents = cents + 150 WHERE id = 2;
UPDATE acct SET cents = cents - 150 WHERE id = 1;  -- violates the CHECK
ROLLBACK;
SELECT cents FROM acct WHERE id = 2;`,
    ),
    q(
      undefined,
      'An order stores total_cents even though it could be computed from its lines. What should you add?',
      [
        'An audit query that finds orders whose stored total differs from the sum of the lines',
        'A second total column that holds the same value, to be sure that one of them is right',
        'A comment in the schema that says the total must always be kept equal to the lines',
        'Nothing, because a stored copy is always kept equal to its source by the database',
      ],
      0,
      'A copy is a promise that two values stay equal, so you need a check that detects when the promise breaks.',
    ),
    q(
      undefined,
      'Which ACID property does the write-ahead log provide?',
      [
        'Durability, because a committed change is flushed to disk before commit returns',
        'Isolation, because it hides the unfinished work of other transactions from readers',
        'Atomicity, because it is the log that decides which statements run in which order',
        'Consistency, because it checks every constraint again when the server restarts',
      ],
      0,
      'PostgreSQL writes the change to the log and flushes it before acknowledging the commit, so it survives a crash.',
    ),
  ],
};
