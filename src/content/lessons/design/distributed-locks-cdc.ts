import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const distributedLocksCdc: LessonSource = {
  id: 'distributed-locks-cdc',
  title: 'Distributed locks, fencing tokens and change data capture',
  level: 'Advanced',
  summary:
    'When one machine must act at a time across a cluster: leases and why a lock with a timeout is only a hint, fencing tokens, ZooKeeper and etcd versus Redis, and how change data capture (Debezium reading the database log) keeps caches, search indexes and other services in sync without dual writes.',
  objectives: [
    'Explain why a distributed lock with a TTL cannot guarantee mutual exclusion on its own',
    'Use a fencing token or a conditional write to make a protected operation safe',
    'Choose between a database lock, Redis, and a consensus store such as ZooKeeper or etcd',
    'Explain log-based change data capture, its guarantees, and how it replaces dual writes',
  ],
  sections: [
    {
      heading: 'When you need a lock across machines, and when you do not',
      paragraphs: [
        'A **distributed lock** makes sure that only one process across a cluster performs some action at a time: running a nightly job on one instance, electing one worker as the leader of a partition, or protecting a shared resource that has no transactions. It is the right tool for **coordination**, and far too often the wrong tool for **correctness**. Before reaching for one, ask whether the problem can be turned into something the database or the queue already guarantees: a unique constraint, a conditional update, an idempotent operation, or one consumer per partition. Those fail safely. A lock adds a new service to run, new failure modes, and a temptation to believe it is stronger than it is.',
        'Two reasons for locking are worth separating, because the answer depends on which you have. **Efficiency**: you lock so that two machines do not both do expensive work. If the lock occasionally fails and both run, you waste money but the result is still right. **Correctness**: two machines acting at once corrupts data or double-charges a customer. In the second case a best-effort lock is not enough, and you need the protected resource itself to reject the stale actor. Most real "lock" requirements, such as running a scheduled job once, are in the first category, and that is where a simple Redis or database lock is fine.',
      ],
    },
    {
      heading: 'Leases, the TTL problem and fencing tokens',
      paragraphs: [
        'Distributed locks are **leases**: they expire automatically, because a process that crashes while holding a permanent lock would block everyone forever. A Redis lock is `SET lock:report <token> NX PX 30000`: acquire only if absent, expire after 30 seconds. That expiry is the weak point. Suppose process A takes the lock, then freezes for 40 seconds (a long garbage collection pause, a stalled VM, a slow network call). The lease expires, process B acquires the lock and starts working, and then A wakes up, still **believing it holds the lock**, and writes. Both are now acting. No amount of care in the lock service fixes this, because A cannot know that time has passed: clocks drift, pauses are invisible to the paused process, and the network delays messages unpredictably.',
        'The fix, described by Martin Kleppmann in his well-known analysis, is a **fencing token**. Each time the lock is granted, the lock service also returns a number that **only increases** (33, then 34, then 35). The client sends this token along with every write to the protected resource, and the resource **remembers the highest token it has seen and rejects anything lower**. A, resuming with token 33, finds the storage has already accepted a write from B with token 34, and its write is refused. Safety now comes from the resource, which must be able to check the token, and not from the lock service. A database row can do it with a conditional update: `UPDATE resource SET data = ?, token = ? WHERE id = ? AND token < ?`. This is exactly an optimistic version check, which is why the principle "keep a database check underneath" appears throughout these lessons.',
        'Where do monotonically increasing tokens come from? **ZooKeeper** gives a transaction id (`zxid`) or the version of a znode, and **etcd** exposes a revision number and offers leases with keep-alive. These systems use a **consensus protocol** (ZAB in ZooKeeper, Raft in etcd), so they stay consistent when a minority of nodes fail, which a single Redis instance does not guarantee. Redis with replication can lose a lock when the primary fails before the replica receives the write. The **Redlock** algorithm tries to fix that by acquiring locks on several independent Redis nodes, but its safety argument depends on timing assumptions that Kleppmann disputed and the Redis author defended. The practical reading is: Redis locks are fine for efficiency, and for correctness use fencing or a consensus store.',
        'Most teams do not run ZooKeeper just for locks. Common alternatives are a **database advisory lock** or a row with a lease (`UPDATE lock SET owner = ?, until = now() + 30s WHERE name = ? AND (owner IS NULL OR until < now())`, used by libraries such as ShedLock for scheduled jobs), Kubernetes **leader election** through a `Lease` object, and cloud services such as DynamoDB conditional writes. Pick the one your system already runs, and always add a **lease renewal** (heartbeat) for long tasks, a **timeout** shorter than the lease for the protected work, and a log line recording who held the lock.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Fencing.java',
          code: `// A lease stored in the database: acquire returns a fencing token (it only ever increases)
@Repository
class LeaseRepository {
  private final JdbcTemplate jdbc;
  LeaseRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

  /** Returns the new token if we got the lease, or empty if someone else holds an unexpired one. */
  Optional<Long> acquire(String name, String owner, Duration ttl) {
    return jdbc.query("""
        UPDATE lease SET owner = ?, token = token + 1, expires_at = now() + (? * interval '1 second')
        WHERE name = ? AND (owner IS NULL OR expires_at < now())
        RETURNING token
        """, rs -> rs.next() ? Optional.of(rs.getLong(1)) : Optional.<Long>empty(),
        owner, ttl.toSeconds(), name);
  }
}

// The protected resource rejects a stale holder. This is what makes the lock SAFE, not the lease.
@Repository
class ReportStore {
  private final JdbcTemplate jdbc;
  ReportStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

  boolean write(long reportId, String body, long fencingToken) {
    int rows = jdbc.update("""
        UPDATE report SET body = ?, last_token = ?
        WHERE id = ? AND last_token < ?          -- only a newer token may overwrite
        """, body, fencingToken, reportId, fencingToken);
    return rows == 1;                            // 0 rows: a newer holder already wrote, we are stale, stop
  }
}

// Usage: a paused-then-resumed holder with token 33 loses to the new holder with token 34
//   long token = leases.acquire("nightly-report", myId, Duration.ofSeconds(30)).orElseThrow();
//   ... long work ...
//   if (!store.write(7, body, token)) { log.warn("lost the lease, abandoning"); }`,
        },
      ],
      walkthrough: {
        title: 'A paused worker wakes up after its lease has expired',
        steps: [
          'Worker A acquires the lease `nightly-report` and receives **token 33**. The lease lasts 30 seconds. A starts computing the report.',
          'A hits a 40-second garbage-collection pause. A cannot observe the pause, so when it resumes it will still believe that it holds the lease.',
          'During the pause the lease expires. Worker B calls `acquire`, finds the lease expired, and receives **token 34**. B computes the report and writes it with `WHERE last_token < 34`, which succeeds and stores token 34.',
          'A wakes up and writes with token 33. The statement `WHERE last_token < 33` finds `last_token` is already 34, so **0 rows are affected**. The stale write is refused.',
          'A sees the failed write, logs that it lost the lease, and abandons the task. The report written by B is intact.',
          'Without the token check, A\'s late write would have overwritten B\'s result. With it, correctness holds even though the lease timing failed, and that is the whole point of fencing.',
        ],
      },
    },
    {
      heading: 'Change data capture: the database log as an event source',
      paragraphs: [
        'A second coordination problem appears in nearly every large system: the database is the source of truth, but other things must follow it. A search index, a cache, an analytics warehouse, another team\'s service. The naive solution is a **dual write**: the application writes to the database and then also updates Elasticsearch or publishes an event. It is wrong in the same way as the outbox lesson described: if the process dies between the two writes, or the second fails, the systems disagree forever, and concurrent writers can apply the two updates in different orders.',
        '**Change data capture** (CDC) solves it by reading the changes **from the database\'s own transaction log**, which already records every committed change in order: PostgreSQL\'s write-ahead log through logical replication, MySQL\'s binlog. A CDC tool, most commonly **Debezium** running on Kafka Connect, tails that log and publishes one event per row change (insert, update, delete, with the old and new values and the position in the log) to a Kafka topic, typically one topic per table. The application is not modified: it writes to its database as it always did, and consumers react to the stream. Because the log is the commit order, events for a given row arrive **in order**, and nothing is published for a rolled-back transaction.',
        'Typical uses are **keeping a search index or cache in sync** (a consumer updates Elasticsearch or invalidates a Redis key on each change), **feeding an analytics pipeline** without querying the production database, **replicating data to other services** that own a read copy, and the **outbox pattern**, where the application writes events to an outbox table in the same transaction and CDC publishes them, giving reliable messaging without polling. Amazon and Dream11 interview reports mention Debezium for exactly these cases, and the main alternative approaches have clear drawbacks: **polling** with an `updated_at` column misses deletes and burns queries, and **triggers** add load and complexity inside the database.',
        'CDC has its own rules. Delivery is **at-least-once**, so consumers must be idempotent (apply an update by key and version, not blindly). Ordering holds **per row** (per Kafka key), not globally across tables. A new connector needs an **initial snapshot** of existing rows before it streams changes. **Schema changes** flow through, so a new column must be handled by consumers and a registry. And the database keeps log segments until the connector has read them, so a **stalled connector makes the log grow and can fill the disk** on the primary; monitor replication slot lag. Events carry row data, so treat the topics as sensitive and mask personal fields. Finally, a CDC event describes a **row change**, not a business event ("column status changed" rather than "order shipped"), so for domain events prefer the outbox pattern on top of it.',
      ],
      code: [
        {
          lang: 'json',
          file: 'debezium-connector.json',
          code: `{
  "name": "orders-connector",
  "config": {
    "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
    "database.hostname": "orders-db",
    "database.port": "5432",
    "database.user": "debezium",
    "database.password": "\${file:/secrets/db.properties:password}",
    "database.dbname": "orders",
    "topic.prefix": "orders",
    "table.include.list": "public.orders,public.outbox",
    "plugin.name": "pgoutput",
    "slot.name": "debezium_orders",
    "snapshot.mode": "initial"
  }
}
// Each change arrives on topic orders.public.orders as { before, after, op: c|u|d, ts_ms, source: { lsn } }.
// A consumer upserts into Elasticsearch keyed by order id, ignoring events whose lsn is older than the last seen.`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Name the failure case',
        body: 'In an interview, when you add a lock say what happens after a pause beyond the TTL, and when you add CDC say what happens when the connector is down for an hour (the log grows, the index lags, and consumers must be idempotent on replay).',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read Martin Kleppmann\'s [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) and the Redis reply on [Redlock](https://redis.io/docs/latest/develop/use/patterns/distributed-locks/) side by side. The [Debezium documentation](https://debezium.io/documentation/) covers connectors, snapshots and the outbox event router, and *Designing Data-Intensive Applications* has chapters 8 and 9 on the trouble with clocks and on consensus, and chapter 11 on change data capture. For the lease-in-a-table approach see the [ShedLock](https://github.com/lukas-krecan/ShedLock) library. These links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Use a lock for coordination or efficiency; for correctness make the protected resource reject stale actors.',
    'Distributed locks are leases: a paused holder can outlive its TTL and still believe it holds the lock.',
    'A fencing token only increases, and the resource refuses any write carrying a lower token.',
    'Redis locks are fine for efficiency; ZooKeeper or etcd (consensus) or a database row with a conditional update suit stronger needs.',
    'CDC reads the database log, so it avoids dual writes, preserves per-row order and publishes nothing for rolled-back transactions.',
    'CDC is at-least-once with per-row ordering, needs an initial snapshot, and a stalled connector makes the log grow.',
  ],
  recall: [
    {
      prompt: 'Why can a distributed lock with a TTL fail to give mutual exclusion?',
      answer: 'A holder can pause longer than the TTL (garbage collection, stall) and resume believing it still holds the lock while another process has acquired it, so both act.',
    },
    {
      prompt: 'How does a fencing token fix this?',
      answer: 'The lock service returns an increasing token with each grant. The protected resource remembers the highest token seen and rejects writes with a lower one, so a stale holder\'s write is refused.',
    },
    {
      prompt: 'Compare Redis, a database row lease and ZooKeeper or etcd for locking.',
      answer: 'Redis is fast and fine for efficiency but can lose locks on failover. A database lease reuses what you run and works with conditional updates. ZooKeeper and etcd use consensus and give tokens, at the cost of running them.',
    },
    {
      prompt: 'What problem does CDC solve, and how?',
      answer: 'It removes dual writes. It reads committed changes from the database\'s transaction log (for example with Debezium) and publishes them in order, so downstream systems follow the source of truth.',
    },
    {
      prompt: 'Name two operational risks of CDC.',
      answer: 'A stalled connector keeps log segments and can fill the primary\'s disk; events are at-least-once, so consumers must be idempotent. Schema changes and sensitive data in topics also need handling.',
    },
  ],
  exercises: [
    {
      title: 'Choose and defend the mechanism',
      prompt:
        'For each situation pick a mechanism and say what happens when it fails. (1) A nightly report must run on exactly one of five instances; a rare double run only wastes CPU. (2) Two workers may both try to charge a customer for the same invoice; a double charge is unacceptable. (3) A product table must stay in sync with Elasticsearch, including deletes, with no application changes. (4) A leader must be elected for each Kafka-like partition of your own service, and a stale leader must not write.',
      hints: [
        'Case 1 is about efficiency, so a lease row or Redis lock is enough.',
        'Case 2 is about correctness, so think of an idempotency key and a conditional update, not just a lock.',
        'Case 3 needs deletes, which polling cannot see.',
        'Case 4 needs a consensus store or a lease with fencing tokens that the data store checks.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'choices.md',
          code: `1. Nightly report on one instance: ShedLock-style lease row (UPDATE ... WHERE owner IS NULL OR expires_at < now()).
   Failure: a paused holder overlaps with the next one and the report runs twice. Acceptable: only CPU is wasted.
   The report job itself is idempotent (it overwrites the day's report), so a repeat is harmless.

2. Charging an invoice: do NOT rely on a lock. Use an idempotency key per invoice (unique constraint on charge(invoice_id))
   and a conditional update (UPDATE invoice SET status = 'PAID' WHERE id = ? AND status = 'DUE'), and pass the same
   idempotency key to the payment provider. Failure: a duplicate attempt hits the constraint and does nothing.

3. Product table to Elasticsearch: Debezium CDC on the products table to Kafka, and a consumer that upserts and deletes by id,
   ignoring events older than the last seen log position. Failure: connector down for an hour means the index lags and the log
   grows; monitor replication slot lag; consumers are idempotent so replay is safe. Polling would miss deletes.

4. Partition leaders: etcd or ZooKeeper (or a Kubernetes Lease) for election, and the fencing token (lease revision)
   sent with every write and checked by the data store (UPDATE ... WHERE token < ?). Failure: a paused old leader resumes with
   a lower token and its writes are rejected.`,
        },
      ],
      explanation:
        'Efficiency-only needs get a simple lease, correctness needs get an idempotency key and conditional update (or fencing), deletes rule out polling and point to log-based CDC, and a stale leader is stopped by a fencing token checked by the resource. Each answer names the failure case, which is the part interviewers score.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A database-backed lease with fencing tokens that rejects a stale holder, plus a CDC pipeline from Postgres to a Kafka topic with an idempotent consumer.',
    minutes: 65,
    steps: [
      'Create the `lease` and `report` tables, implement `acquire` and the token-checked `write`, and test with two threads: let A acquire, sleep past the TTL, let B acquire and write, then let A write and assert it is rejected.',
      'Remove the token check from `write` and repeat the test to see A overwrite B. Restore the check.',
      'Run Postgres with `wal_level=logical`, Kafka and Kafka Connect with Debezium (Docker Compose), and register the connector from the lesson on a small `products` table.',
      'Insert, update and delete rows and read the topic with a console consumer. Write a consumer that upserts into a map keyed by id and ignores events with an older log position.',
      'Stop the connector, make 1,000 changes, restart it and show that it catches up. Check the replication slot lag query while it is stopped.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The report job holds a lock with a 30-second TTL, but a rare 40-second pause leads to two jobs writing. What is the right fix for correctness?',
      [
        'Check a fencing token in the data store so the stale writer is rejected',
        'Increase the TTL to one hour so that no pause can ever exceed it',
        'Retry the lock acquisition more often so the holder is replaced sooner',
        'Run the lock service on a faster machine so that leases never expire',
      ],
      0,
      'A longer TTL only makes the problem rarer and delays recovery. The resource must refuse writes from a stale holder, which a monotonically increasing fencing token allows.',
      `String token = UUID.randomUUID().toString();\nif (redis.setIfAbsent("lock:report", token, Duration.ofSeconds(30))) {\n  computeReport();          // may pause 40 seconds\n  store.write(report);      // unconditional write\n}`,
    ),
    q(
      undefined,
      'Which statement about a fencing token is correct?',
      [
        'It increases with each lock grant, and the resource rejects lower values',
        'It is a random string that the lock service compares at release time',
        'It tells the client exactly how long it may continue to hold the lock',
        'It prevents the process from pausing while it is holding the lease',
      ],
      0,
      'Fencing makes the protected resource, not the lock service, enforce exclusion: it remembers the highest token and refuses a lower one from a stale holder.',
    ),
    q(
      'Which is better',
      'A search index must follow a products table, including deletes, with no change to the application. What fits best?',
      [
        'Log-based CDC with Debezium and an idempotent consumer',
        'A scheduled query that selects rows with a recent updated_at value',
        'A second write to Elasticsearch after each database write in the code',
        'A nightly export of the whole table that rebuilds the index',
      ],
      0,
      'CDC reads the transaction log, so it sees deletes and keeps per-row order without touching application code. Polling misses deletes, dual writes can diverge, and a nightly rebuild is stale most of the day.',
    ),
    q(
      undefined,
      'A Debezium connector has been stopped for two days. What is the most serious risk on the source database?',
      [
        'The retained log grows and can fill the primary\'s disk',
        'The database deletes every row that the connector has not read',
        'The tables become read-only until the connector is restarted',
        'The primary stops accepting writes from application clients',
      ],
      0,
      'A replication slot makes the database keep log segments until the connector has consumed them. A long outage lets the log grow without limit, so monitor slot lag and alert.',
    ),
    q(
      undefined,
      'Why must a CDC consumer be idempotent?',
      [
        'Delivery is at-least-once, so the same change can be redelivered',
        'The database sends every change twice to guarantee durability',
        'Kafka reorders all events across the tables of one connector',
        'Debezium does not include the primary key in the change event',
      ],
      0,
      'After a crash or rebalance the same event can arrive again. Applying changes by key and version (or by log position) makes a repeat harmless.',
    ),
    q(
      undefined,
      'A nightly job may rarely run twice at no real cost. Which locking choice is proportionate?',
      [
        'A lease row or a Redis lock, with an idempotent job',
        'A ZooKeeper cluster deployed just to guard this single job',
        'A fencing token enforced by every table that the job touches',
        'No coordination, and a manual check by an engineer each night',
      ],
      0,
      'When a duplicate only wastes effort, a simple lease is enough. Heavier mechanisms add operational cost without a correctness need.',
    ),
  ],
};
