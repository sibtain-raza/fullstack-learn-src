import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const partitioningIdempotency: LessonSource = {
  id: 'partitioning-idempotency',
  title: 'Partitioning, IDs and idempotency',
  level: 'Advanced',
  summary:
    'How data is split across machines (range, hash, directory), what makes a good partition key, how to generate unique IDs without a central counter, and how idempotency keys make retries safe.',
  objectives: [
    'Compare range, hash and directory partitioning and their hot-spot behaviour',
    'Choose a partition key and explain the cost of cross-partition queries',
    'Design a unique ID scheme (UUID, database sequence, Snowflake-style) and compare them',
    'Implement idempotent writes with an idempotency key',
  ],
  sections: [
    {
      heading: 'Splitting data: partitioning',
      paragraphs: [
        'Replication copies the **same** data to several machines. **Partitioning** (sharding) splits **different** data across machines, so that no machine holds or serves it all. You partition when the data no longer fits on one machine, or one machine cannot take the write load. The database track introduced sharding for relational data; this lesson is the general design view.',
        'There are three common schemes. **Range partitioning** gives each partition a contiguous range of keys (A to F, G to M, and so on). Range scans are cheap because neighbouring keys live together, but it is prone to **hot spots**: partitioning by timestamp sends every new write to the last partition. **Hash partitioning** hashes the key and assigns by hash (consistent or rendezvous hashing, as in the load balancing lesson), which spreads load evenly but destroys ordering, so a range query must ask every partition. **Directory-based** partitioning keeps a lookup table from key to partition: maximum flexibility (move a customer to a bigger shard) at the cost of a lookup on every request and a table that must itself be reliable.',
        'The **partition key** is the most important choice. A good key has **high cardinality** (many distinct values), **spreads load evenly**, and is what your queries filter on, so most queries touch one partition. A bad key creates a **hot partition**: a celebrity user, a popular product or a single tenant that is far larger than the rest. Mitigations are to add a random suffix to spread a hot key (and combine the pieces on read), to split a heavy tenant into its own partition, or to cache the hot item.',
        'Partitioning has real costs. Queries that span partitions (joins, global aggregates, a sort across everything) become scatter-gather across many machines, slower and more failure-prone. Transactions across partitions need distributed protocols (two-phase commit, or sagas that compensate). **Rebalancing** when you add machines must move data without downtime, which is why consistent hashing and many small logical partitions per machine (move whole partitions, not individual keys) are used. Delay partitioning as long as the numbers allow, because everything after it is harder.',
      ],
    },
    {
      heading: 'Generating unique IDs',
      paragraphs: [
        'Every record needs an ID, and once data is partitioned a single auto-increment counter is a bottleneck and a single point of failure. The options each trade something. A **database sequence** is simple, compact and ordered, but needs one authority (or an agreement such as ranges handed to each node). A **UUID** (random 128-bit, version 4) can be generated anywhere with no coordination and collisions are practically impossible, but it is large (16 bytes, 36 characters as text) and **random**, so inserting into an indexed table scatters writes across the B-tree, hurting cache locality. **Time-ordered UUIDs** (UUIDv7, ULID) keep global uniqueness while being roughly sorted by creation time, which is friendlier to indexes.',
        'A **Snowflake-style** ID packs a time stamp, a machine id and a per-machine sequence into a 64-bit number: for example 41 bits of milliseconds since a custom epoch (about 69 years), 10 bits of node id (1,024 nodes) and 12 bits of sequence (4,096 IDs per node per millisecond). Each node generates IDs on its own with no coordination, the IDs are **roughly time-ordered** (sortable, good for indexes and for "newest first" queries), and they fit in a `long`. The hazards are **clock problems** (if the clock steps backwards, you can repeat an ID, so the generator must refuse or wait) and **node-id assignment** (two nodes with the same id will collide, so ids must be assigned centrally or with a lease).',
        'Do not expose sequential IDs where guessing matters. `/orders/1001` invites enumeration and leaks volume. Use unguessable public identifiers (random or encoded) or check authorisation on every access regardless. For short URLs, a counter encoded in base 62 is fine because the data is public by design, which the URL-shortener lesson uses.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Snowflake.java',
          code: `// 41 bits time | 10 bits node | 12 bits sequence
long next() {
    long now = clock.millis() - EPOCH;
    if (now < lastTime) throw new IllegalStateException("clock moved backwards");
    if (now == lastTime) {
        sequence = (sequence + 1) & 0xFFF;
        if (sequence == 0) now = waitForNextMillis(now);   // 4096 ids used up this millisecond
    } else {
        sequence = 0;
    }
    lastTime = now;
    return (now << 22) | ((long) nodeId << 12) | sequence;
}`,
        },
      ],
    },
    {
      heading: 'Idempotency',
      paragraphs: [
        'On an unreliable network a client that gets no response does not know whether the request **failed** or **succeeded and the reply was lost**. The only safe move is to retry, and retries are only safe if repeating the request has the **same effect as doing it once**: it is **idempotent**. Some operations are naturally so: `PUT /users/7` with a full body, `DELETE /orders/9`, "set the status to shipped". Others are not: `POST /payments`, "add 10 to the balance", "send an email". Retrying those without protection charges twice.',
        'The standard fix is an **idempotency key**. The client generates a unique key (a UUID) for each logical operation and sends it with every attempt (an `Idempotency-Key` header). The server keeps a table of keys it has seen. On the first request it records the key as **in progress**, performs the work, and stores the **response** with the key. On a repeat with the same key it does **not** perform the work again but returns the stored response. If the repeat arrives while the first is still running, it waits or gets a 409. If the same key arrives with a **different request body**, that is a client bug, and the server rejects it (422 or 409) instead of guessing.',
        'Make the check atomic. Two concurrent first requests with one key must not both do the work, so insert the key with a unique constraint **in the same transaction** as the work (or use `SET NX` in a store), and let the loser read the winner\'s result. Keys must be kept long enough to cover any realistic retry window (hours to days) and then expired. The same idea protects **message consumers**: store the ids of messages already handled (or make the write itself idempotent, such as an upsert) so redelivery is harmless, which the Kafka delivery lesson relied on.',
      ],
      walkthrough: {
        title: 'A payment retried after a lost reply',
        steps: [
          'The client creates key `k-123` and sends `POST /payments {amount: 50, to: "acme"}` with `Idempotency-Key: k-123`.',
          'The server finds no record for `k-123`, inserts `{key: k-123, state: IN_PROGRESS, bodyHash: h1}` (unique constraint), charges the card once and stores the response `201 {paymentId: 9}` against the key.',
          'The reply is lost in the network. The client times out and **retries with the same key** and the same body.',
          'The server finds `k-123` with state DONE and the same body hash, so it **returns the stored `201 {paymentId: 9}` without charging again**. The client sees success; the card was charged once.',
          'A buggy client reuses `k-123` for `{amount: 99}`. The body hash differs, so the server returns **422** and charges nothing: the key is bound to one request.',
          'Two retries arrive at the same instant. Only one insert wins the unique constraint; the other sees `IN_PROGRESS` and gets a `409 Conflict` to retry shortly.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Idempotent by design',
        body: 'Prefer operations that are naturally idempotent (set a value, upsert by a natural key) over operations that need a key (increment, create). When you cannot, require an idempotency key from the client and make "check, do, record" atomic.',
      },
    },
  ],
  takeaways: [
    'Partitioning splits different data across machines; range keeps order but creates hot spots, hash spreads load but loses order, a directory is flexible but is a lookup.',
    'A good partition key has high cardinality, spreads load and matches the main query; cross-partition queries and transactions are costly.',
    'UUIDs need no coordination but are large and random; Snowflake-style IDs pack time, node and sequence and sort roughly by time.',
    'Clock going backwards and duplicate node ids are the Snowflake hazards.',
    'A retry is safe only when the operation is idempotent; otherwise use an idempotency key.',
    'The idempotency check must be atomic, bind the key to one request body, and return the stored response on repeats.',
  ],
  exercises: [
    {
      title: 'Pick keys and IDs',
      prompt:
        'You are sharding (1) a chat app\'s messages; (2) an orders table for a marketplace with a few giant sellers; (3) clickstream events. For each choose the partition key and scheme and name the hot-spot risk. Then choose an ID scheme for the orders (they appear in URLs and must sort by time) and explain how a payment API stays safe when clients retry. Run the lab to build the ID generator and idempotency store.',
      hints: [
        'Which queries dominate: by conversation, by seller, by time?',
        'What happens to writes if the key is a timestamp?',
        'Public URLs should not allow guessing.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Messages: hash on conversation_id (all messages of one chat together, ordered by id within the partition).
   Risk: a huge group chat; split by (conversation_id, time bucket) if needed.
2. Orders: hash on order id for even writes, with a secondary index by seller; giant sellers would be hot if sharded
   by seller_id, so put the biggest sellers on their own partitions or add a salt to their key.
3. Events: hash on a user id or random key, partition tables by time for retention; never range-partition the live
   write path by timestamp alone (every write hits the newest partition).
IDs:  Snowflake-style 64-bit (time-ordered, no coordination), exposed behind an authorisation check, or a random
      public id alongside the internal one so URLs cannot be enumerated.
Retries: client sends an Idempotency-Key; the server stores key, request hash and response atomically and
      replays the stored response on a repeat; a different body with the same key is rejected.`,
        },
      ],
      explanation:
        'Choose the key from the dominant query and the load distribution, and use hot-key mitigations early for the few giant tenants.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A Snowflake-style ID generator (time, node, sequence) with a controllable clock, and an idempotency store that replays stored responses, rejects mismatched bodies and runs the work once.',
    minutes: 45,
    steps: [
      'Run `./lab partitioning-idempotency`. `IdGenerator` and `IdempotencyStore` are skeletons. Both take a `Clock`/time source the tests control.',
      '`IdGenerator.next()` returns `(millisSinceEpoch << 22) | (nodeId << 12) | sequence`. Within one millisecond the sequence rises 0, 1, 2... and when the 4,096 values are used up it waits for the next millisecond (the test advances the clock itself). If the clock goes backwards it throws `IllegalStateException`.',
      '`IdGenerator.timeOf(id)`, `nodeOf(id)` and `sequenceOf(id)` decode an ID.',
      '`IdempotencyStore.execute(key, body, work)` runs `work` exactly once per key, stores the result, and returns the stored result for repeats. The same key with a different body throws `IdempotencyConflictException`. If `work` throws, nothing is stored, so a retry may run it again.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A write-heavy event table is partitioned by creation timestamp ranges. What goes wrong?',
      [
        'Range queries become impossible',
        'The newest partition takes all writes',
        'Hashing spreads the load evenly',
        'Old partitions fill up faster',
      ],
      1,
      'With time ranges every new write lands in the current partition, which becomes a hot spot while the others sit idle. Hash partitioning on a well-spread key distributes the writes.',
    ),
    q(
      'Spot the bug',
      'A client times out calling POST /payments and retries. Customers are charged twice. What is missing?',
      [
        'A faster database connection',
        'An idempotency key on requests',
        'A larger client timeout value',
        'Caching of the payment response',
      ],
      1,
      'The first call may have succeeded with the reply lost. Without a key the server cannot tell the retry from a new payment. A key lets it return the stored result instead of charging again.',
      `@PostMapping("/payments")
Payment create(@RequestBody PaymentRequest req) {
    return gateway.charge(req.card(), req.amount());   // runs on every retry
}`,
    ),
    q(
      'Predict the output',
      'A Snowflake-style generator uses 12 sequence bits. How many IDs can one node issue in a single millisecond?',
      ['1,024', '2,048', '4,096', '65,536'],
      2,
      '12 bits give 2^12 = 4,096 distinct sequence values. After that the generator must wait for the next millisecond or it would repeat an ID.',
    ),
    q(
      undefined,
      'What is the main drawback of random UUIDs as primary keys in a large indexed table?',
      [
        'They collide often',
        'They scatter index inserts',
        'They cannot be generated offline',
        'They need a central counter',
      ],
      1,
      'Random keys land in random places in the B-tree, so inserts touch many pages and the cache works poorly. Time-ordered IDs keep inserts near the end of the index.',
    ),
    q(
      undefined,
      'The same idempotency key arrives with a different request body. What should the server do?',
      [
        'Return the old stored response again',
        'Process the new body normally',
        'Reject the request with an error',
        'Overwrite the key and continue',
      ],
      2,
      'The key identifies one logical operation, so a different body is a client bug. Replaying the old result or overwriting it would hide a mistake; the server should reject it.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare range, hash and directory partitioning.',
      answer:
        'Range: contiguous key ranges, cheap range scans, hot spots on monotonic keys such as time. Hash: hash of key decides the partition, even load but no ordering so range queries hit all partitions. Directory: a lookup table maps keys to partitions, flexible moves of single keys, but an extra lookup and a table that must itself be reliable.',
    },
    {
      prompt: 'Describe the layout of a Snowflake-style ID and its two hazards.',
      answer:
        '41 bits of milliseconds since a custom epoch, 10 bits node id, 12 bits per-millisecond sequence, packed into a long: roughly time-ordered, no coordination. Hazards: the clock moving backwards (could repeat an ID, so refuse or wait) and two nodes sharing a node id (collisions), so node ids must be assigned centrally or leased.',
    },
    {
      prompt: 'How does an idempotency key make a payment retry safe?',
      answer:
        'The client sends one unique key per logical operation on every attempt. The server atomically records the key (unique constraint) as in progress, does the work once and stores the response with the key. A repeat returns the stored response without redoing the work; a repeat with a different body is rejected; a concurrent duplicate gets a conflict or waits.',
    },
  ],
};
