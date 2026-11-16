import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const contentionPatterns: LessonSource = {
  id: 'contention-patterns',
  title: 'Contention: preventing double booking and overselling',
  level: 'Advanced',
  summary:
    'The one problem behind seat booking, inventory, wallets and schedulers: two requests racing for the same thing. The layers of defence from an atomic SQL update to optimistic versions, row locks, Redis locks with a TTL and per-key queues, how a temporary hold with an expiry works, and how to choose a layer and explain the choice in an interview.',
  objectives: [
    'Recognise the check-then-act race in booking, stock and balance code',
    'Prevent it with an atomic conditional update, optimistic versioning or a row lock, and say what each costs',
    'Design a temporary hold with an expiry and a safe confirmation step',
    'Choose between a database mechanism, a Redis lock and per-key serialisation for a given load',
  ],
  sections: [
    {
      heading: 'The race that every booking system has',
      paragraphs: [
        'Almost every question in the "booking" and "inventory" family of design interviews hides the same bug. Two users open the last seat. Each request **reads** that the seat is free, each decides to book it, and each **writes** its own booking. Both succeeded, and the seat is sold twice. The shape is **check-then-act**: a decision based on a read that is no longer true by the time the write happens. The same shape oversells stock (`if (stock > 0) stock--`), overdraws a wallet, and runs a scheduled job on two machines. The concurrency lessons showed it with threads inside one JVM. In a backend with several instances and one database, `synchronized` does nothing: the race is **between processes**, so the protection has to live where the state lives, or in something all instances share.',
        'Interviewers press on this because the fix is a real design decision, not a keyword. A weak answer says "use a lock" and stops. A strong answer names the **invariant** ("a seat has at most one confirmed booking"), says which component enforces it, and says what happens when two requests collide, when a process crashes while holding something, and when load is a hundred times higher than normal. The rest of this lesson gives you the layers, ordered roughly from simplest and most robust to most powerful and most fragile.',
        'A useful rule up front: **let the database enforce the invariant whenever it can**. A database is already the shared, durable, transactional place all instances talk to. Constraints and atomic statements are cheaper to get right than distributed coordination, and they survive application bugs. Reach for Redis locks or queues only when the database cannot express the rule or cannot take the load.',
      ],
    },
    {
      heading: 'Layer 1 to 3: constraints, optimistic versions and row locks',
      paragraphs: [
        '**A uniqueness constraint** is the strongest tool for "at most one". A table `booking(show_id, seat_id, user_id)` with `UNIQUE (show_id, seat_id)` makes the second insert fail with a constraint violation, no matter how the requests interleave. Your code catches the violation and answers "seat taken". This needs no locks and no retries of reads, and it is correct even if the application server crashes mid-request. When the invariant is "at most one row per key", this is the whole answer.',
        '**An atomic conditional update** handles counters and stock. Instead of reading the stock and writing back a new number, send the condition and the change in one statement: `UPDATE stock SET available = available - 1 WHERE sku = ? AND available >= 1`. The database applies it atomically per row, and the **number of rows affected** tells you whether you won: 1 means reserved, 0 means sold out. There is no window between check and act, so it is safe under any concurrency, and it is the right way to decrement inventory or a wallet balance (`balance = balance - ? WHERE balance >= ?`). Beware the read-then-write version, which is the bug.',
        '**Optimistic locking** suits records with several fields where the new value depends on what you read. Add a `version` column. Read the row and its version, compute the change, and write with `WHERE id = ? AND version = ?`, incrementing the version. If another request changed the row first, the update affects zero rows, and you reload and retry (or return a conflict). It takes no locks while you think, so it scales when conflicts are **rare**. When many requests fight for the same hot row, most of them lose and retry, and throughput collapses, so optimistic locking is a poor fit for the last ticket in a flash sale.',
        '**Pessimistic locking** takes the lock first: `SELECT ... FOR UPDATE` locks the row until the transaction ends, so competing transactions wait their turn. It is simple to reason about and right when conflicts are **frequent** and the critical section is short. Its costs are waiting (hold locks briefly, never across a network call or user think time), deadlocks when two transactions lock rows in different orders (always lock in a consistent order, such as by id), and connection pool exhaustion when many transactions are blocked. A useful variant is `SELECT ... FOR UPDATE SKIP LOCKED`, which skips rows other workers already hold and so turns a table into a work queue where each worker claims a different row without waiting.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'contention.sql',
          code: `-- 1. Uniqueness constraint: "at most one booking per seat" enforced by the database
CREATE TABLE booking (
  id        bigserial PRIMARY KEY,
  show_id   bigint NOT NULL,
  seat_id   bigint NOT NULL,
  user_id   bigint NOT NULL,
  UNIQUE (show_id, seat_id)               -- the second concurrent insert fails, whatever the timing
);

-- 2. Atomic conditional update: check and act in ONE statement; rows affected = did I win?
UPDATE stock
SET    available = available - 1
WHERE  sku = 'SKU-42' AND available >= 1;      -- 1 row: reserved, 0 rows: sold out

-- 3. Optimistic locking: the version proves nobody changed the row since I read it
UPDATE listing
SET    price = 499, version = version + 1
WHERE  id = 7 AND version = 12;                -- 0 rows: someone else won; reload and retry

-- 4. Pessimistic locking: take the row, decide, write, commit (keep this short)
BEGIN;
SELECT available FROM stock WHERE sku = 'SKU-42' FOR UPDATE;   -- others wait here
UPDATE stock SET available = available - 1 WHERE sku = 'SKU-42';
COMMIT;

-- 5. A worker queue in the database: each worker claims a different row without blocking
SELECT id FROM job WHERE status = 'PENDING'
ORDER BY id LIMIT 1
FOR UPDATE SKIP LOCKED;`,
        },
      ],
    },
    {
      heading: 'Holds with an expiry: the "five minutes to pay" design',
      paragraphs: [
        'Real booking flows are not one step. The user picks seats, then takes a few minutes to pay. If you book at selection, abandoned carts keep seats forever. If you book only after payment, someone else may take the seat while the user is paying and then both pay. The standard answer is a **temporary hold**: a seat moves through the states `AVAILABLE`, `HELD` (with an `expires_at` a few minutes ahead and the holder\'s id), and `BOOKED`. A hold is a promise that expires.',
        'The data model is a `seat_hold(show_id, seat_id, user_id, expires_at)` row (or a column set on the seat). **Placing a hold** is an atomic conditional write: succeed only if the seat has no booking and no **unexpired** hold. In SQL that is an insert guarded by the unique key, or an update such as `UPDATE seat SET state = \'HELD\', holder = ?, expires_at = now() + interval \'5 minutes\' WHERE id = ? AND (state = \'AVAILABLE\' OR (state = \'HELD\' AND expires_at < now()))`. Note that the expiry check is part of the same statement, so an expired hold can be taken over without a background job. **Confirming** after payment is another conditional update: `SET state = \'BOOKED\' WHERE id = ? AND state = \'HELD\' AND holder = ? AND expires_at > now()`. If it affects zero rows, the hold expired (or was never yours), and the payment must be refunded or the flow retried, so design for that case.',
        'Expiry has two implementations, and mature systems use both. **Lazy expiry** treats a hold as free whenever `expires_at` is in the past, as in the statement above, so correctness never depends on a background job. A **sweeper** (a scheduled job, or a Redis key with a TTL) tidies up expired rows and releases seats to listings and caches promptly. Redis suits the hold itself when the volume is high: `SET hold:show1:seatA user42 NX PX 300000` creates the hold only if absent and removes it automatically after five minutes. The trade-off is durability: if Redis loses data, holds vanish, so the database remains the source of truth for the final booking, and confirmation still checks it.',
        'Two details separate good answers. First, **make confirmation idempotent**: the payment callback may arrive twice, so key it by booking or payment id and make a repeat a no-op. Second, **hold only what the user can pay for**: limit seats per user per hold, and rate-limit hold requests, or one script can hold the whole theatre. Where seats belong to a third party (a cinema chain\'s own system), you cannot lock their rows, so you call their hold API, store their hold id with an expiry slightly shorter than theirs, and release it explicitly when the user abandons the flow.',
      ],
      walkthrough: {
        title: 'Two users race for the last seat, A12',
        steps: [
          'Both users tap seat A12 at nearly the same moment. Each request runs `UPDATE seat SET state = \'HELD\', holder = ?, expires_at = now() + 5 min WHERE id = A12 AND (state = \'AVAILABLE\' OR (state = \'HELD\' AND expires_at < now()))`.',
          'The database applies the two updates one after the other, because each takes the row lock for the duration of its statement. The first sees `AVAILABLE` and changes it to `HELD` by user 1: **1 row affected**. The second now sees an unexpired hold by user 1, so its condition is false: **0 rows affected**.',
          'User 2\'s request treats 0 rows as "seat taken" and answers 409 with a message to pick another seat. No lock was held while anyone waited, and no check-then-act window existed.',
          'User 1 is shown the payment page with a countdown. The hold is five minutes, and the payment provider\'s own session is shorter, so payment cannot outlive the hold.',
          'The payment succeeds and the callback arrives. The confirm statement `SET state = \'BOOKED\' WHERE id = A12 AND state = \'HELD\' AND holder = user1 AND expires_at > now()` affects 1 row. A duplicate callback affects 0 rows, and the handler treats it as already done, using the payment id as the idempotency key.',
          'Had user 1 left, the hold would have expired at the five-minute mark. Without any job running, the next seat query would show A12 as available again because the expiry check is part of every statement, and a sweeper would later clean the row and refresh caches.',
        ],
      },
    },
    {
      heading: 'Redis locks, per-key queues, and choosing a layer',
      paragraphs: [
        'When the rule spans more than one row or system, or the load on one hot key exceeds what row locks can serve, two other tools appear. A **Redis lock** is `SET lock:order:42 <random-token> NX PX 30000`: set only if absent, with an expiry so a crashed holder cannot block forever. Release only if the stored token is still yours, using a small Lua script, because deleting blindly can remove a lock that has already expired and been taken by someone else. The big caveat is **the expiry itself**: if the holder pauses (a long garbage collection, a slow network call) past the TTL, the lock is gone while the holder still believes it holds it, and two processes act at once. So a lock with a TTL protects efficiency, not correctness; for rules that must never be violated, back it with a database constraint or version check, or use a **fencing token** that the protected resource checks. The distributed-locks lesson goes deeper.',
        'The other tool is **serialising by key**. Route every request about the same entity to one worker, for example by publishing to a Kafka topic partitioned by `seat_id` or `sku`, so a single consumer processes them one at a time in order. There are no locks, because there is no concurrency per key, and throughput scales by adding partitions. The costs are latency (an asynchronous queue in the path), a hot key that overloads its single partition, and a more complex flow where the user receives the answer later. It suits very high write rates on separate keys, such as quick-commerce stock, where you can accept "we will confirm shortly".',
        'To choose, use the invariant and the load. "At most one per key" points to a **unique constraint**. A counter that must not go negative points to an **atomic conditional update**. A multi-field change with rare conflicts points to **optimistic versioning**, and frequent conflicts with short critical sections to **row locks**. Time-limited reservations point to a **hold with lazy expiry**, with Redis as an accelerator. A single extremely hot key points to **per-key serialisation or sharding the counter** (split 1,000 units of stock into ten counters of 100 and pick one at random, accepting that the last few units may need a fallback). Cross-service rules point to a **saga with compensation**. Say the choice and the reason aloud, and name the failure case, such as a crash or a duplicate callback, because that is what is scored.',
      ],
      code: [
        {
          lang: 'java',
          file: 'SeatService.java',
          code: `@Service
class SeatService {
  private final JdbcTemplate jdbc;
  private final StringRedisTemplate redis;
  SeatService(JdbcTemplate jdbc, StringRedisTemplate redis) { this.jdbc = jdbc; this.redis = redis; }

  /** Place a 5-minute hold. The database decides; zero rows means someone else holds or owns it. */
  boolean hold(long seatId, long userId) {
    int rows = jdbc.update("""
        UPDATE seat SET state = 'HELD', holder = ?, expires_at = now() + interval '5 minutes'
        WHERE id = ? AND (state = 'AVAILABLE' OR (state = 'HELD' AND expires_at < now()))
        """, userId, seatId);
    return rows == 1;
  }

  /** Confirm after payment. Idempotent: a duplicate callback affects 0 rows and is treated as done. */
  @Transactional
  ConfirmResult confirm(long seatId, long userId, String paymentId) {
    if (jdbc.queryForObject("SELECT count(*) FROM payment_applied WHERE payment_id = ?", Integer.class, paymentId) > 0) {
      return ConfirmResult.ALREADY_CONFIRMED;                     // idempotency key: the callback repeated
    }
    int rows = jdbc.update("""
        UPDATE seat SET state = 'BOOKED'
        WHERE id = ? AND state = 'HELD' AND holder = ? AND expires_at > now()
        """, seatId, userId);
    if (rows == 0) return ConfirmResult.HOLD_EXPIRED;             // refund the payment or let the user retry
    jdbc.update("INSERT INTO payment_applied(payment_id, seat_id) VALUES (?, ?)", paymentId, seatId);
    return ConfirmResult.CONFIRMED;
  }

  /** A Redis lock for a cross-row operation. Safe release needs the token check, done atomically in Lua. */
  private static final DefaultRedisScript<Long> RELEASE = new DefaultRedisScript<>(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", Long.class);

  boolean withLock(String key, Duration ttl, Runnable action) {
    String token = UUID.randomUUID().toString();
    Boolean got = redis.opsForValue().setIfAbsent("lock:" + key, token, ttl);   // SET NX PX
    if (!Boolean.TRUE.equals(got)) return false;
    try { action.run(); return true; }
    finally { redis.execute(RELEASE, List.of("lock:" + key), token); }          // only release our own lock
  }
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'A lock with a TTL is not a correctness guarantee',
        body: 'If the holder stalls past the TTL, a second process enters while the first still thinks it holds the lock. Keep a unique constraint, a version check or a conditional update underneath, so the worst case is a rejected write, not a double booking.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'HelloInterview\'s [contention pattern](https://www.hellointerview.com/learn/system-design/in-a-hurry/patterns) summarises the same ladder of solutions, and its Ticketmaster breakdown applies it to seats. Martin Kleppmann\'s [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) explains the TTL problem and fencing tokens, and the PostgreSQL manual describes [explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html) including `SKIP LOCKED`. Chapter 7 of *Designing Data-Intensive Applications* covers lost updates and write skew in depth. Check each link before relying on it; they are cited from memory.',
      ],
    },
  ],
  takeaways: [
    'Double booking and overselling are check-then-act races between processes, so the protection must live in the shared database or a shared service, not in `synchronized`.',
    'Prefer the database: a unique constraint for "at most one", and an atomic conditional update (`WHERE available >= 1`, check rows affected) for counters.',
    'Optimistic versions suit rare conflicts; `SELECT ... FOR UPDATE` suits frequent conflicts with short critical sections, locked in a consistent order.',
    'A temporary hold is a state with an expiry, placed and confirmed by conditional updates, with lazy expiry for correctness and a sweeper for tidiness.',
    'Redis locks need a random token, a Lua release and a TTL; they protect efficiency, so keep a database check underneath.',
    'For one extremely hot key, serialise by key (a partitioned queue) or split the counter; say the failure case when you explain the choice.',
  ],
  recall: [
    {
      prompt: 'Why does `synchronized` not prevent double booking in a multi-instance backend?',
      answer: 'It only coordinates threads inside one JVM. Instances are separate processes, so the race is between processes and must be controlled where the state lives, in the database or a shared service.',
    },
    {
      prompt: 'How do you decrement stock safely in SQL?',
      answer: 'One atomic statement: `UPDATE stock SET available = available - 1 WHERE sku = ? AND available >= 1`, then check rows affected (1 won, 0 sold out). Never read then write.',
    },
    {
      prompt: 'When is optimistic locking a bad choice?',
      answer: 'When many requests fight over the same hot row. Most lose their version check and retry, so throughput collapses. Use a pessimistic lock, an atomic update or per-key serialisation there.',
    },
    {
      prompt: 'What are the states and the key check in a seat-hold design?',
      answer: 'AVAILABLE, HELD (with holder and expires_at) and BOOKED. A hold is placed only if the seat is available or its hold has expired, and confirmed only if state is HELD, holder matches and the hold has not expired.',
    },
    {
      prompt: 'Why must a Redis lock release use a token and a Lua script?',
      answer: 'Deleting blindly could remove a lock that expired and was taken by someone else. The script deletes only if the stored token matches, atomically.',
    },
  ],
  exercises: [
    {
      title: 'Design the flash-sale stock counter',
      prompt:
        'A product has 500 units and 50,000 users click "Buy" in the same second. (1) Show the SQL that reserves one unit without overselling. (2) Explain why optimistic locking performs badly here, and what a row lock does to the connection pool. (3) Propose a design that scales past one hot row, such as a queue partitioned by sku or a split counter, and say its failure case. (4) Explain how a reservation that is never paid is returned to stock, and how the payment callback stays idempotent.',
      hints: [
        'The atomic conditional update needs the condition inside the statement and a check of the affected row count.',
        'With 50,000 requests on one row, count how many optimistic attempts fail and how many connections wait on a row lock.',
        'A split counter turns one hot row into several, at the price that the last units may be stranded in a shard.',
        'Reservation needs an expiry, and the confirm step needs a payment id key.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'flash-sale.sql',
          code: `-- (1) Reserve one unit: atomic, no read-then-write window
UPDATE stock SET available = available - 1, reserved = reserved + 1
WHERE sku = 'SKU-42' AND available >= 1;               -- 1 row: reserved, 0 rows: sold out

INSERT INTO reservation(id, sku, user_id, expires_at)
VALUES (gen_random_uuid(), 'SKU-42', 77, now() + interval '10 minutes');   -- same transaction

-- (3) Split the hot row into 10 shards of 50 units; pick one at random, fall back to the others if empty
UPDATE stock_shard SET available = available - 1
WHERE sku = 'SKU-42' AND shard = :random_shard AND available >= 1;

-- (4) Return unpaid reservations to stock. The sweeper is safe to run repeatedly.
WITH expired AS (
  DELETE FROM reservation WHERE expires_at < now() AND paid = false RETURNING sku
)
UPDATE stock s SET available = available + e.n, reserved = reserved - e.n
FROM (SELECT sku, count(*) AS n FROM expired GROUP BY sku) e WHERE s.sku = e.sku;

-- Confirm after payment: the payment id makes a repeated callback a no-op
INSERT INTO payment_applied(payment_id, reservation_id) VALUES (:payment_id, :rid)
ON CONFLICT (payment_id) DO NOTHING;`,
        },
      ],
      explanation:
        'The conditional update lets the database serialise the winners and gives a clean sold-out signal. Optimistic locking would send most of the 50,000 attempts into retries, and a row lock would queue them on one row and drain the connection pool, so the design splits the counter or serialises by sku. The failure case of a split counter is stranded units in a shard, handled by trying other shards before reporting sold out. Expiry returns unpaid stock, and the payment id as a unique key makes the confirmation idempotent.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres-backed seat service where 50 concurrent requests for one seat produce exactly one hold, expired holds are reusable without a job, and a duplicate payment callback is harmless.',
    minutes: 60,
    steps: [
      'Start Postgres (Docker or Testcontainers) and create the `seat` and `payment_applied` tables. Implement the naive read-then-write booking and write a test with 50 threads that books the same seat. Watch it double-book.',
      'Replace it with the conditional `UPDATE` hold and `confirm`, and rerun the test. Assert that exactly one thread wins and 49 get "taken".',
      'Set the hold to two seconds, hold a seat, wait, and show that another user can hold it with no sweeper running. Then confirm with the expired hold and see `HOLD_EXPIRED`.',
      'Call `confirm` twice with the same payment id and show that the second is a no-op. Add the `SELECT ... FOR UPDATE SKIP LOCKED` job claim from the lesson and run three workers against it.',
      'Optional: implement the Redis hold with `SET NX PX` and a Lua release, then stop Redis mid-test and confirm that the database still prevents a double booking.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Under load the shop sells 520 units of a product that had 500. What is the defect?',
      [
        'The check and the decrement are separate steps, so requests interleave',
        'The stock column should be a bigint instead of an integer type',
        'The method needs to be declared synchronized in the service class',
        'The query should be run on a read replica to reduce the contention',
      ],
      0,
      'Between the read and the write other requests also read a positive stock. The check must be part of the write itself, such as `UPDATE ... WHERE available >= 1`, or protected by a lock or constraint.',
      `int stock = jdbc.queryForObject("SELECT available FROM stock WHERE sku = ?", Integer.class, sku);\nif (stock > 0) {\n  jdbc.update("UPDATE stock SET available = ? WHERE sku = ?", stock - 1, sku);\n}`,
    ),
    q(
      undefined,
      'Which design best guarantees "a seat has at most one confirmed booking" even if an application server crashes mid-request?',
      [
        'A unique constraint on (show_id, seat_id) in the database',
        'A synchronized block around the booking method in the service',
        'A local in-memory set of seat ids kept by each application instance',
        'A Redis lock with no expiry that the request releases at its end',
      ],
      0,
      'A database constraint is enforced by the shared, durable store regardless of what the application does. In-memory sets are per instance, and a lock with no expiry is never released after a crash.',
    ),
    q(
      'Which is better',
      'A single product in a flash sale receives tens of thousands of requests per second for one row. Which approach scales best?',
      [
        'Serialise by sku through a partitioned queue, or split the counter into shards',
        'Optimistic locking with a version column and an unlimited number of retries',
        'SELECT FOR UPDATE on the single row inside a long transaction per request',
        'A larger application server so that each instance handles more requests',
      ],
      0,
      'One hot row is the bottleneck. Per-key serialisation or sharding the counter removes the contention, whereas optimistic retries and a single row lock both pile all requests on the same row.',
    ),
    q(
      'Predict the output',
      'Hold for seat A12 by user 1 expires at 10:05. At 10:06 user 2 runs this update. What is the result?',
      [
        '1 row affected: the expired hold may be taken over by user 2',
        '0 rows affected: a seat in state HELD can never be updated',
        '1 row affected, but only after a sweeper job has cleared the row',
        'An error: two holders cannot be recorded for the same seat id',
      ],
      0,
      'The condition `state = \'HELD\' AND expires_at < now()` is true after 10:05, so the update succeeds. That is lazy expiry: correctness does not depend on a background job.',
      `UPDATE seat SET state = 'HELD', holder = 2, expires_at = now() + interval '5 minutes'\nWHERE id = 12 AND (state = 'AVAILABLE' OR (state = 'HELD' AND expires_at < now()));`,
    ),
    q(
      undefined,
      'A Redis lock holder pauses for longer than the lock TTL and then writes. What can happen?',
      [
        'A second process acquired the lock and both write, unless the data layer also checks',
        'Redis keeps the lock alive automatically until the original holder finishes',
        'The write fails because Redis rejects requests from an expired lock holder',
        'The second process waits, since the lock key still exists in Redis storage',
      ],
      0,
      'When the key expires another process can take the lock while the first still believes it holds it. A constraint, version check or fencing token in the data layer makes the late write fail safely.',
    ),
    q(
      undefined,
      'The payment provider sends the same "payment succeeded" callback twice. How should confirmation behave?',
      [
        'Use the payment id as a unique key so the second callback does nothing',
        'Confirm both times, because each callback means a separate purchase',
        'Reject all callbacks after the first with an error response of 500',
        'Cancel the booking, because a duplicate callback proves a fraud attempt',
      ],
      0,
      'Callbacks are at-least-once, so confirmation must be idempotent. Storing the payment id under a unique constraint turns a repeat into a no-op.',
    ),
  ],
};
