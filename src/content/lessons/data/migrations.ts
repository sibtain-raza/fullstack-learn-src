import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const migrations: LessonSource = {
  id: 'migrations',
  title: 'Schema migrations that do not break production',
  level: 'Intermediate',
  summary:
    'The schema changes as the application does, and production cannot be stopped while it happens. Versioned migration files, and the expand-and-contract pattern that lets old and new code run against the same database during a deploy.',
  objectives: [
    'Version the schema with Flyway: naming, ordering, checksums and why applied files are never edited',
    'Split a risky change into expand, migrate and contract steps that are each safe to deploy',
    'Recognise operations that lock a large table and choose the safe alternative',
  ],
  sections: [
    {
      heading: 'The schema has a history',
      paragraphs: [
        'Your code lives in Git, so you can recreate any past version. The database schema needs the same treatment. Without it, the production schema is whatever people typed into it over the years, your laptop has a different one, and the staging server a third. A bug that exists only against production\'s schema cannot be reproduced anywhere else.',
        'A **migration tool** fixes this by making schema changes into files. **Flyway** is the simplest: you put SQL files in a folder, named `V1__create_customers.sql`, `V2__add_display_name.sql`, and so on. The number gives the order and the text after the double underscore describes it. On startup Flyway looks at a table it keeps in the database, `flyway_schema_history`, to see which versions have run, and applies the missing ones in order, each exactly once. A new developer gets the current schema by starting the application against an empty database. Production gets only the migrations it has not seen. **Liquibase** does the same job with changesets written in XML, YAML or SQL.',
        'Flyway also stores a **checksum** of every applied file. If you edit a migration that has already run anywhere, the checksum no longer matches and the next startup refuses to continue. This is deliberate and is the most important rule of the tool: **an applied migration is history, never edited.** A mistake in V3 is corrected by a new V4, however embarrassing, because some database somewhere has already run V3.',
        'This replaces the Hibernate option mentioned in the mapping lesson. `spring.jpa.hibernate.ddl-auto=update` guesses a change from your annotations and cannot rename a column without losing its contents. With migrations the schema is changed only by reviewed SQL, and `ddl-auto=validate` makes Hibernate check at startup that your mappings still match.',
      ],
      code: [
        {
          lang: 'text',
          file: 'src/main/resources/db/migration/',
          code: `V1__create_customers.sql
V2__create_orders.sql
V3__add_orders_status.sql
V4__index_orders_customer.sql

flyway_schema_history
 version | description         | checksum    | success
 1       | create customers    | 1281742036  | true
 2       | create orders       | -203920111  | true`,
        },
        {
          lang: 'yaml',
          file: 'application.yml',
          code: `spring:
  jpa:
    hibernate:
      ddl-auto: validate        # mappings must match the migrated schema, or startup fails
  flyway:
    enabled: true               # default with flyway-core on the classpath`,
        },
      ],
    },
    {
      heading: 'The deployment overlap',
      paragraphs: [
        'There is a second problem, and it is the reason migrations need more thought than "write the new SQL". A deployment is not instantaneous. With several copies of your service behind a load balancer, a rolling update replaces them one at a time, so for some minutes **old code and new code run together against one database**. Whichever migration runs, the old code must keep working against it, and so must the new code.',
        'That rules out a whole class of "obvious" changes. Renaming a column in one step breaks every old instance the moment the migration runs: its queries still say the old name. Adding a `NOT NULL` column without a default breaks old instances, which do not know to set it. Dropping a column breaks old instances that still read it. Each change is safe only if the code **before** and the code **after** can both live with the schema in between.',
        'The technique that achieves this is **expand and contract** (also called parallel change). Split the dangerous change into steps that are each backward compatible, and deploy the code in between them.',
      ],
      walkthrough: {
        title: 'Renaming `customers.name` to `display_name` with no downtime',
        steps: [
          '**Expand.** Migration V2 adds a new, nullable column: `ALTER TABLE customers ADD COLUMN display_name VARCHAR(80)`. Old code ignores a column it does not know about, so it keeps working. Nothing breaks.',
          '**Deploy code that writes both.** The new version writes the name to `name` **and** `display_name`, and still reads from `name`. Old and new instances can run together: whichever one writes, both columns stay consistent.',
          '**Migrate the existing rows.** Migration V3 copies the old data across: `UPDATE customers SET display_name = name WHERE display_name IS NULL`. On a large table this runs in batches, as described below. Now every row has both values.',
          '**Deploy code that reads the new column.** The application now reads `display_name`. It can write both columns for one more release, in case a rollback is needed.',
          '**Tighten.** Migration V4 can now safely add the constraint: `ALTER COLUMN display_name SET NOT NULL`, because every row has a value and every writer sets it.',
          '**Contract.** Once no running code refers to `name`, and the release that stopped using it has been live long enough that you will not roll back, migration V5 drops it: `ALTER TABLE customers DROP COLUMN name`. The rename took five small safe steps over several deployments instead of one dangerous one.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Rollback means "roll forward"',
        body: 'Flyway\'s free edition has no automatic undo, and dropped data cannot be un-dropped. The practical rollback is to deploy the previous application version, which works because the schema was only expanded. The destructive contract step goes last, a release or more later, when you are sure.',
      },
    },
    {
      heading: 'Operations that hurt on large tables',
      paragraphs: [
        'On a table with ten rows every migration is instant. On one with a hundred million rows some statements take minutes, and while they run they can **lock the table**, so every request that touches it queues up behind the migration and your application effectively goes down. The rule of thumb is to ask, for each statement, "does this rewrite or scan the whole table, and does it lock out readers or writers while it does?"',
        'A few cases cover most of what you will meet in PostgreSQL. Adding a nullable column, or one with a constant default, is fast in modern versions. Adding a `NOT NULL` column to an existing table needs a default or a backfill first, which is why the walkthrough adds it nullable and tightens later. A plain `CREATE INDEX` blocks writes to the table while it builds; `CREATE INDEX CONCURRENTLY` does not, at the cost of taking longer, and it cannot run inside a transaction (Flyway needs that migration marked as non-transactional). Adding a foreign key or a `CHECK` constraint validates every existing row; PostgreSQL lets you add it as `NOT VALID` and validate afterwards without blocking writes. Changing a column\'s type usually rewrites the table.',
        'The **backfill** deserves care. `UPDATE customers SET display_name = name` on a hundred million rows is one enormous transaction: it holds locks on every row until it finishes, bloats the database with old row versions, and if it fails, all the work is rolled back. Do large data changes in **batches**: update a few thousand rows by primary-key range, commit, repeat. A batch is short, releases its locks quickly, can be paused, and can be resumed after a failure. Large backfills are usually a job run by the application or a script rather than a Flyway migration, because a migration blocks the deployment until it completes.',
        'Finally, **test migrations like code.** Run the whole sequence from an empty database in your build, and run the newest migrations against a copy of production data when you can. The two failures this catches, a migration that cannot run from scratch and one that is far slower on real data than on your ten-row test table, both look like routine changes in review.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'safe versions',
          code: `-- Index without blocking writes (PostgreSQL). Must not run inside a transaction.
CREATE INDEX CONCURRENTLY idx_orders_customer ON orders (customer_id);

-- Constraint without scanning under a long lock
ALTER TABLE orders ADD CONSTRAINT orders_total_positive CHECK (total_cents >= 0) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_total_positive;   -- scans, but does not block writes

-- Backfill in batches, repeated until 0 rows are updated
UPDATE customers SET display_name = name
WHERE id IN (SELECT id FROM customers WHERE display_name IS NULL ORDER BY id LIMIT 5000);`,
        },
      ],
    },
  ],
  takeaways: [
    'Schema changes are versioned SQL files applied in order, once each, by a tool such as Flyway.',
    'Never edit an applied migration: its checksum is recorded. Correct mistakes with a new migration.',
    'During a rolling deploy old and new code share the database, so every step must work for both.',
    'Expand and contract: add, write both, backfill, switch reads, tighten, and only then drop.',
    'Large tables need concurrent index builds, `NOT VALID` constraints and batched backfills.',
    'Use `ddl-auto=validate` with migrations, and test the full sequence from an empty database.',
  ],
  exercises: [
    {
      title: 'Is this migration safe to deploy first?',
      prompt:
        'The service runs as 6 instances, updated one at a time, so old and new code coexist. For each migration, say whether it is safe to apply **before** the new code is rolled out, and if not, how to split it.\n\n(a) `ALTER TABLE orders ADD COLUMN note VARCHAR(200);` (b) `ALTER TABLE orders RENAME COLUMN total TO total_cents;` (c) `ALTER TABLE users ADD COLUMN country VARCHAR(2) NOT NULL;` (d) `ALTER TABLE users DROP COLUMN legacy_flag;` while the current release still selects `legacy_flag`. (e) `CREATE INDEX idx_orders_created ON orders (created_at);` on a table of 200 million rows.',
      hints: [
        'Ask: can the currently running code still work against the schema after this runs?',
        'For (c), what does the old code do when it inserts a row without knowing about the new column?',
        'For (e), the statement itself is fine in a small database. What changes at 200 million rows?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Safe. A new nullable column is ignored by old code.
(b) NOT safe. Old instances query "total" and fail the moment it is renamed.
    Expand: add total_cents, write both, backfill, switch reads, then drop total later.
(c) NOT safe. Old code inserts rows without country, which now violates NOT NULL.
    Add it nullable (or with a DEFAULT), deploy code that sets it, backfill,
    then SET NOT NULL in a later migration.
(d) NOT safe. The running release still reads the column. First deploy code that no
    longer uses legacy_flag, and drop it in a later release.
(e) Safe logically, but a plain CREATE INDEX blocks writes while it builds on a huge
    table. Use CREATE INDEX CONCURRENTLY (outside a transaction).`,
        },
      ],
      explanation:
        'Only (a) can run as written. Each of the others has the same fix in spirit: change the schema in a way both versions of the code tolerate, and make the incompatible step last.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A column rename is carried out as five Flyway migrations, and the tests check the database after each step to prove that old code keeps working until the final contract step.',
    minutes: 40,
    steps: [
      'Run `./lab migrations`. Open `data/src/main/resources/labs/migrations/db/`. `V1` is given and has already "run in production": do not touch it. `V2` to `V5` contain only comments describing what each must do.',
      'Write V2 (expand): add `display_name`, nullable. The test migrates to version 2 and then runs a query written for the OLD schema to prove it still works.',
      'Write V3 (backfill): copy `name` into `display_name` for existing rows only where it is not yet set.',
      'Write V4 (tighten): make `display_name` NOT NULL and add an index on it. Then V5 (contract): drop `name`.',
      'The last tests migrate the whole way from an empty database and check the final schema. If the first test fails with a checksum error, you edited V1.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The service is deployed by a rolling update, so old and new instances run together for a few minutes. Which problem does this single migration cause?',
      [
        'Old instances fail after the rename',
        'The new column cannot be indexed',
        'Flyway rejects the file name',
        'The rename locks the whole database',
      ],
      0,
      'Old instances still query the old column name and fail the moment the migration runs. A rename must be split into expand, write both, backfill, switch, and contract.',
      `-- V7__rename_total.sql
ALTER TABLE orders RENAME COLUMN total TO total_cents;`,
    ),
    q(
      'Predict the output',
      'V3 was already applied in production. A developer fixes a typo inside `V3__add_status.sql` and deploys. What happens at startup?',
      [
        'Flyway re-runs V3 with the fix',
        'Flyway silently ignores the change',
        'Flyway deletes and recreates V3',
        'Flyway fails: checksum mismatch',
      ],
      3,
      'Flyway stores a checksum for each applied file and compares it at startup. A changed file stops the application, which protects against silently diverging schemas. Add a new migration instead.',
    ),
    q(
      'Which is better',
      'You must add a required `country` column to a table of 80 million rows in a live service. Which first step is safest?',
      [
        'Add it as `NOT NULL` without a default',
        'Add it nullable, backfill, then tighten',
        'Drop and recreate the table with it',
        'Switch `ddl-auto` to `update` instead',
      ],
      1,
      'A nullable column is compatible with old code. After the new code writes it and a batched backfill fills the old rows, a later migration can add the NOT NULL constraint.',
    ),
    q(
      undefined,
      'Why is a single `UPDATE` of 100 million rows a poor backfill?',
      [
        'It holds locks and is all-or-nothing',
        'UPDATE cannot change many rows',
        'It skips the primary key index',
        'Flyway forbids data changes',
      ],
      0,
      'One huge transaction holds row locks until it ends, bloats the database, and rolls back entirely if it fails. Batching by key range keeps each step short and restartable.',
    ),
    q(
      undefined,
      'What does `spring.jpa.hibernate.ddl-auto=validate` do when migrations manage the schema?',
      [
        'It creates any missing tables',
        'It checks mappings match the schema',
        'It deletes unused columns on start',
        'It runs the migrations for you',
      ],
      1,
      'Hibernate compares your entity mappings with the real tables at startup and refuses to start on a mismatch, without changing anything.',
    ),
    q(
      'Spot the bug',
      'This migration is fine in staging and causes an outage in production, where `orders` has 200 million rows. Why?',
      [
        'The index name is too long',
        'It blocks writes while building',
        'Flyway cannot create indexes',
        'The column must be NOT NULL first',
      ],
      1,
      'A plain `CREATE INDEX` holds a lock that blocks writes to the table for the whole build, which takes minutes on a huge table. Use `CREATE INDEX CONCURRENTLY` (outside a transaction).',
      `-- V12__index_orders_created.sql
CREATE INDEX idx_orders_created ON orders (created_at);`,
    ),
  ],
  recall: [
    {
      prompt: 'How does Flyway decide what to run, and why must an applied migration never be edited?',
      answer:
        'Versioned files (`V1__name.sql`, `V2__...`) are compared with the `flyway_schema_history` table and the missing ones run in order, once each. A checksum of every applied file is stored; an edited file fails the checksum at startup. Fix mistakes with a new, later migration.',
    },
    {
      prompt: 'Walk through renaming a column with expand and contract, saying what is deployed between the steps.',
      answer:
        'Add the new nullable column (old code ignores it). Deploy code that writes both columns. Backfill existing rows in batches. Deploy code that reads the new column. Add NOT NULL and indexes. Finally, in a later release when no code uses the old column, drop it. Every step is compatible with both the old and the new code.',
    },
    {
      prompt: 'Name three operations that are risky on very large tables and the safer alternative to each.',
      answer:
        'A plain `CREATE INDEX` blocks writes: use `CREATE INDEX CONCURRENTLY` outside a transaction. Adding a constraint that scans the table under a lock: add it `NOT VALID`, then `VALIDATE CONSTRAINT`. One huge `UPDATE` backfill: update in small batches by key range, committing between them. Adding `NOT NULL` without a default: add nullable, backfill, then tighten.',
    },
  ],
};
