import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const scalingDatabases: LessonSource = {
  id: 'scaling-databases',
  title: 'Scaling databases: replicas, sharding and SQL tuning',
  level: 'Advanced',
  summary:
    'The order in which to reach for each tool when one database is not enough: tune, cache, add read replicas, partition, split by function, and only last shard. For each, what it buys, what it costs, and the one detail that goes wrong in practice.',
  objectives: [
    'Order the scaling tools from cheapest to most disruptive and justify each step',
    'Use keyset pagination, and route reads to replicas while keeping read-your-writes',
    'Explain why a shard key must spread load, and why consistent hashing moves fewer keys than modulo',
  ],
  sections: [
    {
      heading: 'Tune first',
      paragraphs: [
        'A slow database is rarely a database that needs more machines. A single well-configured PostgreSQL server handles thousands of queries a second and hundreds of gigabytes, which is more than most applications ever reach. The cheapest improvements come first, and they are reversible: correct the schema (proper types, `NOT NULL`, sensible lengths), add the indexes your actual queries need, stop selecting columns you do not use, remove the N+1 patterns from the fetching lesson, and cache the answers that are asked for again and again.',
        'Always measure before and after. `EXPLAIN ANALYZE` shows what a query really did and how long each step took. A query that scans a million rows to return twenty is a missing index, not a hardware problem.',
        'One tuning mistake deserves a section of its own because it is so common. **OFFSET pagination** (`LIMIT 20 OFFSET 100000`) makes the database find and discard the first 100,000 rows before returning twenty, so page 5,000 is thousands of times slower than page 1. It is also unstable: if a row is inserted while a user pages, every later row shifts by one, and an item is shown twice or skipped. **Keyset pagination** fixes both. Instead of "skip N", the client sends the sort key of the last row it saw, and the query asks for rows after it. With an index on that key, the cost is the same for every page.',
        'A subtlety makes or breaks keyset pagination: the sort key must be **unique**. If many rows share a `created_at`, "after this timestamp" skips or repeats rows with the same value. Add the primary key as a tiebreaker: sort by `(created_at, id)` and compare both together.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'keyset.sql',
          code: `-- First page
SELECT id, created_at, total_cents FROM orders
ORDER BY created_at DESC, id DESC
LIMIT 50;

-- Next page: the client sends the last row it saw: (created_at, id) = ('2026-03-01 10:00', 98122)
SELECT id, created_at, total_cents FROM orders
WHERE (created_at, id) < ('2026-03-01 10:00', 98122)     -- row comparison: both columns together
ORDER BY created_at DESC, id DESC
LIMIT 50;
-- supported by: CREATE INDEX ON orders (created_at DESC, id DESC)`,
        },
      ],
    },
    {
      heading: 'Read replicas',
      paragraphs: [
        'Most applications read far more than they write. A **read replica** is a copy of the primary database that receives every change and serves queries. Writes still go to the primary; reads can be spread across any number of replicas. This is usually the first real scaling step because it needs no change to your data model, and the replicas double as a standby that can replace a failed primary.',
        'The catch is **replication lag**. A replica applies changes a moment after the primary, typically milliseconds and occasionally seconds or more under load. A user who saves a profile and immediately reloads the page may be sent to a replica that has not yet received the change, and sees their old data. They conclude the save failed, and they will save again.',
        'The fix is **read-your-writes** consistency, which only needs to hold for the user who just wrote. After a write, send that user\'s reads to the primary for a short window, longer than the lag you normally see, and let everyone else use replicas. In Spring this is done by routing at the data-source level: transactions marked `readOnly = true` go to a replica, everything else to the primary, with an extra rule for recent writers.',
        'Two further points. Replicas multiply read capacity, but every one of them must still apply **every** write, so they do nothing for a write bottleneck. And a replica can be wrong for a moment after a failover, which makes critical reads (checking a balance before a payment) belong on the primary regardless.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ReplicaRouting.java',
          code: `class ReplicaRoutingDataSource extends AbstractRoutingDataSource {
    @Override
    protected Object determineCurrentLookupKey() {
        return TransactionSynchronizationManager.isCurrentTransactionReadOnly() ? "replica" : "primary";
    }
}
// Wrap it in LazyConnectionDataSourceProxy so the connection is chosen after the
// transaction has declared whether it is read-only.

@Transactional(readOnly = true)      // served by a replica
public Profile profile(long userId) { ... }

@Transactional                       // goes to the primary
public void rename(long userId, String name) { ... }`,
        },
      ],
    },
    {
      heading: 'Partitioning and splitting by function',
      paragraphs: [
        '**Partitioning** divides one large table into smaller physical pieces inside the same database, usually by a range such as a month. The table still looks like one table to queries, but the database can skip pieces that cannot contain the answer, and removing old data becomes dropping a whole piece, which is instant, instead of a slow `DELETE` of millions of rows. It suits tables that grow without end and are mostly queried by recent time: events, logs, measurements.',
        '**Federation** (splitting by function) gives each part of the application its own database: users in one, orders in another, the catalogue in a third. Each is smaller, has its own connection pool, and can be scaled and tuned separately, and a problem in one is contained. The price is that joins and transactions across databases are no longer available. Anything that used to be a `JOIN` between users and orders becomes two queries combined in your service, and a change that must update both becomes the distributed consistency problem from the transactions lesson. Make this split along lines your code already respects.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'partition.sql',
          code: `CREATE TABLE events (
    id         BIGINT GENERATED ALWAYS AS IDENTITY,
    created_at TIMESTAMPTZ NOT NULL,
    payload    JSONB,
    PRIMARY KEY (id, created_at)            -- the key must include the partition column
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2026_03 PARTITION OF events FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');

-- Retention: removing a month is instant, with no row-by-row delete
DROP TABLE events_2025_03;`,
        },
      ],
    },
    {
      heading: 'Sharding',
      paragraphs: [
        '**Sharding** splits one logical table across several database servers: each **shard** holds a subset of the rows. It is the only one of these tools that scales **writes** and total storage beyond one machine, and it is the most expensive by a wide margin. Joins across shards, transactions across shards, and any query that does not include the shard key (which must then ask every shard) all become difficult or impossible. Adding a shard means moving data. Nearly every team that can avoid sharding does, for as long as it can.',
        'If you do shard, the **shard key** is the decision that matters, and it is very hard to change later. It determines which shard holds a row, and so it must satisfy two requirements. It must **spread load evenly**: a key such as `created_at` sends every new write to the newest shard, a hot spot that defeats the purpose. A well-spread key such as a hash of the user id gives each shard a similar share. And it must match the **dominant query**: if almost every query is "this user\'s data", sharding by user means each query touches one shard.',
        'The simplest way to place a key is `hash(key) % numberOfShards`. It spreads evenly, and it has a serious flaw that shows up the day you add a shard. Going from 4 shards to 5 changes the result of the modulo for most keys, so roughly 80% of all rows now belong on a different shard and have to be moved at once.',
        '**Consistent hashing** fixes this. Imagine the hash space as a circle. Each shard is placed at several points on the circle (many **virtual nodes** per shard, to even out the spread). A key is hashed to a point and belongs to the first shard point found going clockwise. When a shard is added, it takes over only the arcs just before its own points, so only about 1/N of the keys move, and they move to the new shard only, not between the old ones. It is the technique behind most distributed caches and databases.',
      ],
      walkthrough: {
        title: 'Adding a fifth shard, two ways',
        steps: [
          'The cluster has four shards and a million keys, evenly spread. Each shard holds about 250,000.',
          '**With modulo.** A key moves if `hash % 4` differs from `hash % 5`. For a random hash that is the case for about four keys in five. The cluster must move around 800,000 rows, mostly between the existing shards, while serving traffic. Many lookups meanwhile go to the wrong shard.',
          '**With a ring.** Each of the four shards owns many small arcs. The new shard is inserted at its own set of points on the circle. Each point takes over the arc between itself and the previous point.',
          'Only keys inside those new arcs change owner: about one key in five, roughly 200,000 rows, and every one of them moves **to the new shard**. No data moves between the old shards.',
          'The new shard immediately holds about its fair share, 1/5 of the data, and the old shards each give up an equal slice.',
          'The same ring handles removal: when a shard leaves, only its own arcs are handed to their clockwise neighbours.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'The order of cost',
        body: 'Tune and index, then cache, then read replicas, then partition, then federate, then shard. Each step is more disruptive than the one before and removes a capability (joins, simple transactions, ad hoc queries). State the cheapest step that fixes the problem you can measure.',
      },
    },
  ],
  takeaways: [
    'Tune first: indexes, query shape, caching. Measure with `EXPLAIN ANALYZE`.',
    'Keyset pagination costs the same for every page; its key must be unique (add the id as tiebreaker).',
    'Read replicas scale reads and lag behind: give recent writers read-your-writes by sending them to the primary.',
    'Partitioning makes old data cheap to drop; federation splits by function and loses cross-database joins.',
    'Sharding scales writes and storage at great cost; the shard key must spread load and match the main query.',
    'Consistent hashing moves about 1/N of keys when a shard is added; modulo moves most of them.',
  ],
  exercises: [
    {
      title: 'Choose the cheapest step that works',
      prompt:
        'For each situation choose the **cheapest effective step** (tune/index, cache, read replica, partition, federate, or shard) and give one sentence of reasoning.\n\n(a) 95% reads; the product page query takes 400 ms and `EXPLAIN` shows a sequential scan. (b) 95% reads; the same 200 popular rows are fetched on every page view. (c) A 2 TB events table where only the last 30 days are ever queried. (d) Orders, users and catalogue share one database and compete for connections. (e) One tuned primary cannot keep up with write volume. (f) Page 8,000 of an admin list takes 6 seconds, and page 1 takes 20 ms.',
      hints: [
        'A sequential scan on a hot query is a tuning problem before it is a scaling problem.',
        'Dropping a whole partition is far cheaper than deleting rows.',
        'Only one of these genuinely needs the most expensive option.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Tune/index   Fix the plan; no new infrastructure needed.
(b) Cache        A small, hot, repeated result set is exactly what a cache is for.
(c) Partition    Range-partition by date and drop old partitions instantly.
(d) Federate     Give each domain its own database and connection pool.
(e) Shard        Write capacity beyond one primary is what sharding is for.
(f) Tune         Switch OFFSET to keyset pagination: the cost no longer grows with depth.`,
        },
      ],
      explanation:
        'Only (e) needs the expensive tool. Naming the cheapest step that works, and the measurement that justifies it, is the discipline reviewers look for.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'Keyset pagination that stays correct while rows are inserted, a router that gives writers read-your-writes, and a consistent hash ring that moves only about a fifth of the keys when a fifth shard is added.',
    minutes: 50,
    steps: [
      'Run `./lab scaling-databases`. Start with `OrderPages` and `KeysetPaging.nextPage`: write the SQL for "the rows after this cursor" with a row comparison on `(created_at, id)`. The tests include rows with identical timestamps and an insert between two page requests.',
      '`ReplicaRouter.choose` decides primary or replica from the injected clock: writes always go to the primary, reads go to a replica unless this user wrote within the last 5 seconds.',
      '`HashRing`: place each shard at 100 virtual points, hash with the given `hash` function, and find the owner by walking clockwise (`TreeMap.ceilingEntry` with wrap-around).',
      'Check the numbers the tests print: the spread across 4 shards, and the share of keys that move when a fifth is added. Compare it with `ModuloRouter`, given as the baseline.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Ten orders share the same `created_at`. A client reads page 1 (5 rows), then asks for the rows after the last one using only `created_at`. What goes wrong?',
      [
        'The other five are skipped',
        'The first five repeat again',
        'The query fails to run',
        'Every row is returned twice',
      ],
      0,
      '`created_at < ?` excludes every row with the same timestamp as the last one seen, including the five not yet shown. Add the unique id to the sort and the cursor.',
      `SELECT id, created_at FROM orders
WHERE created_at < :lastCreatedAt
ORDER BY created_at DESC
LIMIT 5;`,
    ),
    q(
      'Spot the bug',
      'A user saves their profile and the page reloads showing the old name. Reads go to a replica. What is the standard fix?',
      [
        'Disable replication for good',
        'Send recent writers to the primary',
        'Retry the save three times',
        'Add a second replica instead',
      ],
      1,
      'The replica has not yet received the write (replication lag). Route that user\'s reads to the primary for a short window after they write, so they always see their own changes.',
    ),
    q(
      'Which is better',
      'A key-based store grows from 4 shards to 5. Which placement strategy moves the fewest keys?',
      [
        '`hash(key) % shardCount`',
        'A consistent hash ring',
        'Round-robin across shards',
        'Sorting keys alphabetically',
      ],
      1,
      'A ring moves only the keys in the new shard\'s arcs, about 1/N, and all of them go to the new shard. Modulo changes the owner of most keys when the count changes.',
    ),
    q(
      'Which is better',
      'Which shard key will concentrate all new writes on one shard?',
      [
        'A hash of the user id',
        'A random UUID',
        'The creation timestamp',
        'A hash of the order id',
      ],
      2,
      'A monotonically increasing key sends every new row to the shard that owns the newest range, a hot spot. Hashed or random keys spread writes evenly.',
    ),
    q(
      undefined,
      'You add three read replicas to a database whose primary is saturated by writes. What is the likely effect?',
      [
        'Writes become three times faster',
        'Little: replicas apply every write too',
        'Reads become slower on the primary',
        'The primary no longer needs backups',
      ],
      1,
      'Replicas add read capacity only. Each one must still apply every write, so a write bottleneck remains. Scaling writes needs partitioning, tuning or sharding.',
    ),
    q(
      'Spot the bug',
      'Page 1 of this admin list takes 20 ms and page 8,000 takes six seconds. Why?',
      [
        'It reads and discards the skipped rows',
        'The ORDER BY column has no index',
        'Large page numbers overflow an int',
        'The page size is too small for it',
      ],
      0,
      'OFFSET makes the database find and throw away every row before the requested page, so cost grows with depth. Keyset pagination continues from the last seen key with an index.',
      `SELECT id, created_at, total_cents
FROM orders
ORDER BY created_at DESC, id DESC
LIMIT 50 OFFSET 400000;`,
    ),
  ],
  recall: [
    {
      prompt: 'Why is keyset pagination better than OFFSET, and what must its sort key look like?',
      answer:
        'OFFSET makes the database read and discard all skipped rows, so deep pages are slow, and inserts shift later rows so items repeat or vanish. Keyset asks for rows after the last seen sort key, using an index, so every page costs the same and the position is stable. The key must be unique: sort and compare on a column plus the primary key as a tiebreaker.',
    },
    {
      prompt: 'What is replication lag, what bug does it cause, and how do you avoid it?',
      answer:
        'A replica applies changes shortly after the primary, so a read right after a write can return old data. A user who just saved something sees the old value. Give read-your-writes: for a short window after a user writes, send that user\'s reads to the primary (or return the written value in the response); everyone else keeps using replicas.',
    },
    {
      prompt: 'Compare adding a shard under modulo placement and under a consistent hash ring.',
      answer:
        'With `hash % N`, changing N changes the owner of most keys (about 80% going from 4 to 5), forcing a massive rebalance between existing shards. With a ring, each shard owns many virtual arcs; a new shard takes over only the arcs just before its own points, so about 1/N of the keys move, all of them to the new shard.',
    },
  ],
};
