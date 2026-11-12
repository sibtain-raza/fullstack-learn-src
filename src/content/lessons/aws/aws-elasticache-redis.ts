import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsElasticacheRedis: LessonSource = {
  id: 'aws-elasticache-redis',
  title: 'Redis on ElastiCache: leaderboards, rate limits and locks',
  level: 'Advanced',
  summary:
    'Beyond caching: what Redis data structures are good for, how ElastiCache runs it, and three patterns every backend uses (sorted-set leaderboards, atomic rate limiters and safe distributed locks), including where each can go wrong.',
  objectives: [
    'Describe how ElastiCache runs Redis and what replication, failover and cluster mode change',
    'Choose the right Redis data structure for a leaderboard, a counter and a lock',
    'Make multi-step operations atomic with Lua scripts instead of racing commands',
    'Explain the limits of a single-node lock and what a fencing token adds',
  ],
  sections: [
    {
      heading: 'Redis is a data structure server',
      paragraphs: [
        'The caching lessons used Redis as a place to put copies of data. That undersells it. **Redis** is an in-memory **data structure server**: each key holds a string, a hash (a small map), a list, a set, a **sorted set** (members with a numeric score, kept ordered) or a stream, and the server offers **operations on those structures**, not just get and put. Ranking players, counting events, queueing jobs, de-duplicating ids and expiring sessions are one or two commands each, executed in memory in microseconds. A single Redis server executes commands **one at a time** on one thread, which is why each command is atomic and why a slow command (such as `KEYS *` on a million keys) blocks everyone.',
        '**Amazon ElastiCache** is the managed version: it runs Redis (or the compatible open-source fork **Valkey**) for you. You create a **replication group** with a **primary** node that takes writes and one or more **replicas** that copy it asynchronously and serve reads; with **Multi-AZ** and automatic failover a replica is promoted if the primary dies (a few seconds of errors, and the last writes not yet replicated can be lost, the same trade-off as any asynchronous replication). **Cluster mode** adds sharding: the key space is split into 16,384 hash slots spread across shard groups, so you can exceed one machine\'s memory, at the price that multi-key commands must stay within one slot. It also supports encryption in transit (TLS), AUTH tokens or IAM authentication, and snapshots. Keep it in private subnets and treat it as a cache that can lose data, unless you chose and paid for durability.',
        'In this track the emulator starts a **real Valkey container** when you create a replication group through the ElastiCache API, and publishes it on a port from 6379 to 6399. Your code reads the port from the API response and connects with an ordinary Redis client (here **Jedis**, using a thread-safe `JedisPool`). Production code does exactly the same except the endpoint comes from the real service. Memory is finite, so set a **maxmemory policy**: `allkeys-lru` evicts the least recently used keys when full, which is right for a pure cache, whereas `noeviction` makes writes fail instead, which is right when Redis holds data you cannot lose.',
      ],
    },
    {
      heading: 'Three patterns, and what goes wrong',
      paragraphs: [
        '**Leaderboards with sorted sets.** A sorted set stores members with scores and keeps them ordered, so `ZADD board 500 bob` records a score, `ZREVRANGE board 0 9 WITHSCORES` returns the top ten, and `ZREVRANK board bob` returns a player\'s rank, each in logarithmic time even with millions of members. A common requirement is to keep only the **best** score: `ZADD ... GT` updates a member only when the new score is greater, so a lower score never overwrites a higher one, in one atomic command. Compare this with doing the ranking in SQL: `ORDER BY score DESC LIMIT 10` plus a count query for the rank scans or needs an index and does not scale to thousands of updates a second.',
        '**Rate limiting with atomic counters.** The simplest limiter counts requests per client per time window: `INCR` the key `rl:client42`; if it is the first request in the window, set an **expiry** so the window ends; allow the request if the count is at most the limit. The trap is doing `INCR` and `EXPIRE` as two separate commands. If the process dies, or the connection drops, between them, the key has **no expiry**, the counter climbs forever and that client is blocked permanently. The fix is to run both steps **atomically in a Lua script** (`EVAL`), which Redis executes without interleaving any other command. Atomicity also matters across servers: 60 requests arriving concurrently from eight application servers must still produce exactly the limit of allowed ones, and they do, because Redis serialises the increments. A fixed window allows a burst of twice the limit across a window boundary; a sliding window or token bucket smooths that, at more complexity.',
        '**Distributed locks.** Sometimes only one worker in a fleet may do a job at a time (a nightly report, a migration). The standard Redis recipe is `SET lock:name <token> NX PX 30000`: set the key **only if absent** (`NX`), with an **expiry** (`PX`) so a crashed holder cannot block everyone forever, and store a **random token** unique to the holder. To release, you must delete the key **only if it still holds your token**, in one atomic step (a Lua script: get, compare, delete). Without the token check, this happens: worker A\'s lock expires while it is paused by a long garbage collection, worker B takes the lock, then A wakes up and **deletes B\'s lock**, letting a third worker in. With the token, A\'s release is a harmless no-op.',
        'Know the limits of that lock. It protects against crashes and slow workers, but **not against a worker that keeps running after its lock expired**: A may still be doing the job while B holds the lock, so both act. For correctness-critical work, add a **fencing token**: an increasing number issued with each lock acquisition and checked by the resource being protected (the database rejects a write carrying a lower token than one it has already seen). Also, a lock on one Redis node is lost if that node fails over before replicating the key. For efficiency (avoid doing a job twice) this is usually fine; for correctness (never corrupt data) use a database constraint or a consensus system as the real guard. Say which of the two you need before choosing a lock.',
      ],
      code: [
        {
          lang: 'java',
          file: 'RedisPatterns.java',
          code: `// Rate limiter: count and expire in ONE atomic script
String script = "local n = redis.call('INCR', KEYS[1]) "
              + "if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end "
              + "return n";
long count = (Long) jedis.eval(script, List.of("rl:" + clientId), List.of("60"));
boolean allowed = count <= limit;

// Lock: take it only if absent, with an expiry and a random token
String token = UUID.randomUUID().toString();
boolean locked = "OK".equals(jedis.set("lock:report", token, SetParams.setParams().nx().px(30_000)));

// Unlock: delete only if the key still holds MY token, atomically
String release = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
jedis.eval(release, List.of("lock:report"), List.of(token));`,
        },
      ],
      walkthrough: {
        title: 'The lock that was deleted by the wrong worker',
        steps: [
          'Worker A takes `lock:report` with token `a1` and a 30-second expiry, and starts a long report. The key now holds `a1`.',
          'A hits a long garbage-collection pause (or a slow database call) lasting 40 seconds. At second 30 the key **expires** on its own, as designed.',
          'Worker B calls `SET lock:report b2 NX PX 30000`. The key is absent, so B gets the lock and starts the same report.',
          'A wakes up, finishes, and releases. **Naive release**: `DEL lock:report`. That deletes **B\'s** lock, and worker C can now start too: three workers on one job.',
          '**Token-checked release**: A runs the Lua script, which finds the key holds `b2`, not `a1`, and does nothing (returns 0). B keeps its lock; C is turned away.',
          'A and B still both ran the report for a while. If that is unacceptable, the report\'s writes must carry a fencing token and the database must reject the older one. The lock reduced duplicate work; it did not make it impossible.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Two commands are not one operation',
        body: 'Anything that must happen together in Redis (increment and set expiry, compare and delete) must be a single command or a single Lua script. Separate commands can be interleaved with other clients\' commands and cut in half by a crash.',
      },
    },
  ],
  takeaways: [
    'Redis is a data structure server: sorted sets, hashes, lists, sets and streams with atomic operations on them.',
    'ElastiCache runs Redis or Valkey with replicas, Multi-AZ failover and optional cluster mode; asynchronous replication can lose the latest writes.',
    'Sorted sets give leaderboards: ZADD with GT keeps the best score, ZREVRANGE lists the top, ZREVRANK gives the rank.',
    'A rate limiter must INCR and set the expiry in one Lua script; otherwise a crash leaves a key that never expires.',
    'A lock is SET NX PX with a random token, released by a compare-and-delete script so one worker cannot free another\'s lock.',
    'Locks reduce duplicate work but do not guarantee exclusion after expiry; use fencing tokens or database constraints for correctness.',
  ],
  exercises: [
    {
      title: 'Choose the structure and the guard',
      prompt:
        'For each requirement choose a Redis structure or command and say what could go wrong: (1) show the 100 most active users today and each user\'s rank; (2) allow 100 API calls per minute per key across 12 servers; (3) make sure only one instance runs the nightly invoice job; (4) remember which 10 million user ids have already been sent an email today, using little memory; (5) hold login sessions that expire after 30 minutes of inactivity. Then run the lab.',
      hints: [
        'Which structures keep order, count, expire or test membership cheaply?',
        'What must be atomic in the limiter and the lock?',
        'A bit-based or probabilistic structure can trade accuracy for memory.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Sorted set (ZINCRBY per action, ZREVRANGE for the top 100, ZREVRANK for a rank). Risk: unbounded growth: expire the key daily.
2. Counter per key and window with INCR plus EXPIRE in one Lua script. Risk: INCR and EXPIRE as two commands can leave an immortal key;
   fixed windows allow a 2x burst at the boundary (use a sliding window or token bucket if that matters).
3. SET lock:invoices <token> NX PX <ttl>, release with a compare-and-delete script. Risk: the lock can expire while the job still runs;
   make the job idempotent or use a fencing token / database constraint if duplicates are harmful.
4. A set uses a lot of memory at 10 M entries; a bitmap by user id (SETBIT/GETBIT) is about 1.2 MB, or a Bloom filter if ids are not dense.
   Risk: a Bloom filter has false positives (someone is skipped).
5. A string or hash per session with a 30 minute TTL, refreshed (EXPIRE) on each request. Risk: Redis can lose data on failover:
   acceptable for sessions (users log in again); not for anything you cannot recreate.`,
        },
      ],
      explanation:
        'Each answer pairs a structure with its failure mode. The recurring ones: lack of atomicity, unbounded memory growth, and data loss on failover.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'Three Redis patterns on a cache created through the ElastiCache API: a best-score leaderboard on a sorted set, an atomic fixed-window rate limiter written as a Lua script, and a token-checked distributed lock.',
    minutes: 55,
    steps: [
      'Start the emulator with the Redis port range published (see the first AWS lesson), then run `./lab aws-elasticache-redis`. The first test creates a replication group, which starts a Valkey container and takes a few seconds; the group is deleted afterwards.',
      '`Leaderboard.submit` keeps only the best score (the sorted set command `ZADD` with the `GT` option) and says whether the score is now the player\'s best; `top`, `rankOf` (1-based) and `size` use `ZREVRANGE`, `ZREVRANK` and `ZCARD`.',
      '`RateLimiter.allow` does `INCR` and sets the expiry on the first request inside one `EVAL` Lua script. The tests check that the key always has a TTL and that 60 concurrent calls allow exactly the limit.',
      '`LockManager.tryLock` uses `SET ... NX PX` with a random token; `unlock` deletes only if the token matches, in a Lua script. The tests include an expired lock taken by a new holder, whom the old holder must not be able to unlock.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Some clients become permanently rate limited after an application crash. What is the flaw in this limiter?',
      [
        'It counts with INCR at all',
        'The expiry is set in a second call',
        'It uses a fixed time window',
        'It allows too many requests',
      ],
      1,
      'If the process dies between INCR and EXPIRE, the key never expires and the counter only grows. Count and expiry must be applied atomically, for example in one Lua script.',
      `long n = jedis.incr("rl:" + clientId);
if (n == 1) jedis.expire("rl:" + clientId, 60);     // a crash before this line leaves an immortal key
return n <= limit;`,
    ),
    q(
      'Which is better',
      'You need the top 10 players and any player\'s rank, with thousands of score updates a second. Which structure fits best?',
      [
        'A Redis sorted set',
        'A Redis list of players',
        'One Redis string per player',
        'A relational table with an index',
      ],
      0,
      'A sorted set keeps members ordered by score and gives top-N and rank in logarithmic time, with atomic score updates. A list or strings would need sorting in the application.',
    ),
    q(
      'Predict the output',
      'Worker A holds a lock with a 1-second expiry and pauses for 2 seconds. B then takes the lock. A wakes and runs a token-checked unlock. What is the result?',
      [
        'B\'s lock is released',
        'A\'s unlock does nothing',
        'Both locks are released',
        'Redis raises an error',
      ],
      1,
      'The key now holds B\'s token, so the compare-and-delete script finds a mismatch and returns 0. B keeps the lock. A naive DEL would have released B\'s lock.',
    ),
    q(
      undefined,
      'A Redis lock protects invoice generation. Why might two workers still run the job at once?',
      [
        'Redis locks are never exclusive',
        'A lock can expire during a pause',
        'Tokens are shared between workers',
        'NX only works on lists',
      ],
      1,
      'The expiry exists so crashes do not block forever, but a paused worker may keep running after it expired. Idempotent work or a fencing token protects correctness.',
    ),
    q(
      undefined,
      'What does ZADD with the GT option do for a leaderboard?',
      [
        'It sorts members alphabetically',
        'It updates only if the score is greater',
        'It deletes lower scoring members',
        'It rejects new players entirely',
      ],
      1,
      'GT updates an existing member only when the new score is greater than the stored one, so a worse run never overwrites a player\'s best score, in one atomic command.',
    ),
  ],
  recall: [
    {
      prompt: 'How does ElastiCache run Redis and what are the trade-offs?',
      answer:
        'A replication group has a primary taking writes and replicas copying it asynchronously for reads; Multi-AZ with automatic failover promotes a replica if the primary dies (a few seconds of errors, and unreplicated writes can be lost). Cluster mode shards the key space into hash slots to exceed one machine\'s memory, with multi-key commands limited to one slot. Set a maxmemory policy such as allkeys-lru for a cache.',
    },
    {
      prompt: 'Describe the atomic rate limiter and why it needs a Lua script.',
      answer:
        'Count requests per client per window with INCR on a key, set the expiry when the count is 1, and allow the request while the count is at most the limit. INCR and EXPIRE as separate commands can be split by a crash, leaving a key with no expiry that blocks the client forever, so run both in one EVAL Lua script, which Redis executes without interleaving other commands.',
    },
    {
      prompt: 'Describe a safe Redis lock and its limits.',
      answer:
        'Acquire with SET key token NX PX ttl using a random per-holder token; release with a Lua compare-and-delete so a holder whose lock expired cannot delete a new holder\'s. Limits: the lock can expire while the holder still runs, and an unreplicated key is lost on failover, so for correctness use fencing tokens, idempotent work or database constraints; for efficiency alone the lock is usually enough.',
    },
  ],
};
