import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designQueryCache: LessonSource = {
  id: 'design-query-cache',
  title: 'Worked design: a key-value cache for search queries',
  level: 'Advanced',
  summary:
    'Design a distributed cache that stores the results of search queries: choose the eviction policy, shard with consistent hashing, keep hot keys from melting one node, and decide how fresh a cached result must be.',
  objectives: [
    'Size a query cache from the query distribution and hit-rate target',
    'Shard keys across cache nodes with consistent hashing and virtual nodes',
    'Handle hot keys, node failure and cold starts',
    'Choose TTLs and invalidation for search results',
  ],
  designFirst:
    'A search engine\'s web servers receive 40,000 queries a second. Each uncached query costs the search backend about 100 ms of work. Design a key-value cache in front of it that stores query results. Write your assumptions (distinct queries, result size, target hit rate), how keys map to cache machines, what you evict, how you keep results reasonably fresh, and what happens when one machine dies or one query goes viral. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** `get(query)` returns the cached result list or a miss; `put(query, results)` stores it. On a miss the web server asks the search backend and stores the answer. **Non-functional.** Very low latency (a few milliseconds), high availability (the cache is in front of an expensive backend, so losing it must not take the site down), and bounded staleness (results may be a few minutes old). **Out of scope**: the search ranking itself.',
        '**Numbers.** 40,000 queries a second is about **3.5 billion a day**. Query popularity follows a **power law**: a small number of queries (the head) account for a large share of traffic, and a long tail is searched once. Assume the top 10% of distinct queries are 80% of the traffic. A cached result is about 10 KB. If you want to hold 500 million distinct queries, that is **5 TB** of memory: more than one machine, so the cache is **distributed** across, say, 100 machines of 64 GB. At a **70% hit rate**, 28,000 queries a second are answered by the cache and only 12,000 reach the backend, a 70% reduction in backend work. The cache must therefore serve about 40,000 lookups a second, which is trivial per machine when spread over 100.',
        'The hit rate is the number that matters, and it depends on the **shape of the traffic**, not just the cache size. Doubling a cache that already holds the whole head adds almost nothing; the long tail is mostly one-off queries that will never be asked again, so caching them wastes memory.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'A **client library** in each web server (or a thin proxy tier) hashes the query to pick the cache node, sends a `get`, and on a miss calls the backend and then `put`s the result. Each **cache node** holds a hash map from key to value plus a **doubly linked list for LRU ordering**, exactly the structure from the LRU lesson, with a memory limit. Every entry carries a **TTL** (time to live). Nodes are independent and know nothing about each other: **all routing intelligence is in the client**, which keeps the nodes simple and fast.',
        'The key is a **normalised form of the query**: lowercase, trimmed, collapsed whitespace, and sometimes include the language, region and page number (`q=iphone 15&lang=en&page=1`), because they change the result. Two spellings of the same query should map to one entry, or the hit rate suffers.',
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Sharding with consistent hashing.** With `hash(key) % N` nodes, adding or removing a machine remaps almost every key and the cache is effectively wiped (the stampede the load balancing lesson warned about). **Consistent hashing** places nodes on a ring, and each key belongs to the next node clockwise, so adding or losing a node moves only about `1/N` of the keys. Plain consistent hashing places each node at one point, which can leave some nodes owning much bigger arcs than others. Fix it with **virtual nodes**: each physical node appears at 100 to 200 points on the ring, which evens out the load and, when a node dies, spreads its keys across **all** the survivors instead of dumping them on one neighbour.',
        '**Eviction and freshness.** Use **LRU** (or a variant) within each node: queries are bursty and recency predicts reuse. Add a **TTL** (a few minutes for news-like queries, hours for stable ones), because results change as the index updates. Expiry and eviction are different: eviction frees memory under pressure, expiry bounds staleness. For stability, **add jitter** to TTLs so a batch of entries cached together does not expire together and send a wave of misses to the backend.',
        '**Hot keys.** A viral query ("election results") can receive a huge share of traffic, all hashing to **one node**, which saturates while the others idle. Mitigations: keep a small **local in-process cache** (a few hundred entries, a few seconds TTL) in every web server for the hottest keys, so most of the traffic never leaves the machine; or **replicate** known-hot keys to several nodes (add a suffix `key#0..k` and pick one at random); and detect hot keys by counting request rates per key at the client or node.',
        '**Cold starts and failure.** A new or restarted node is empty, so all its keys miss at once and the backend takes the burst. Warm it by copying popular keys from a replica or replaying recent queries, and add the node **gradually** (ramp its share of the ring). Protect the backend with **single-flight** (concurrent misses for one key trigger one backend call) and with a **circuit breaker**. If a node is down, clients treat its keys as misses and fall through to the backend, optionally with the next node on the ring as a fallback; the cache is an optimisation, so **a cache failure must degrade performance, not correctness**.',
      ],
      code: [
        {
          lang: 'java',
          file: 'HashRing.java',
          code: `class HashRing {
    private final TreeMap<Long, String> ring = new TreeMap<>();
    private final int virtualNodes;

    void addNode(String node) {
        for (int i = 0; i < virtualNodes; i++) ring.put(hash(node + "#" + i), node);
    }
    void removeNode(String node) {
        for (int i = 0; i < virtualNodes; i++) ring.remove(hash(node + "#" + i));
    }
    String nodeFor(String key) {
        Map.Entry<Long, String> e = ring.ceilingEntry(hash(key));     // next point clockwise
        return (e != null ? e : ring.firstEntry()).getValue();        // wrap around
    }
}`,
        },
      ],
      walkthrough: {
        title: 'A node dies during a viral query',
        steps: [
          'The ring has 100 nodes, each with 150 virtual points. A major news event makes the query "election results" extremely popular. Its key hashes to **node 17**, which starts receiving 6,000 requests a second for that one key.',
          'Each web server has a **local cache** with a 5-second TTL for the hottest keys. After the first request per server per 5 seconds, requests are answered in-process, so node 17 sees about one request per server per 5 seconds instead of 6,000 a second.',
          'Node 17 then **crashes** (hardware failure). Clients get connection errors and treat the keys it owned as **misses**, so about 1% of all keys now go to the backend.',
          'The ring is updated (health check removes node 17\'s virtual points). Because it had 150 points spread around the ring, its keys are redistributed across **all 99 survivors**, each taking roughly 1% extra, not one neighbour taking a double load.',
          '**Single-flight** makes sure that the thousands of concurrent misses for "election results" cause one backend call per web server, not thousands.',
          'A replacement machine joins empty. It is brought in gradually (its share of the ring ramped up over minutes) and is warmed with popular keys from the survivors, so the backend never sees a sudden wall of misses.',
        ],
      },
    },
    {
      heading: 'Step 4: scale and measure',
      paragraphs: [
        'To scale capacity add nodes (consistent hashing keeps the disruption small); to scale throughput add **replicas** of hot shards. The cache hit rate is the key metric: track it overall and per query class, because an average of 70% can hide a head at 99% and a tail at 5%. Watch **evictions per second** (rising evictions with a falling hit rate mean the cache is too small), **p99 latency** per node, **key distribution skew** (the busiest node versus the average), the **backend request rate** (what the cache is there to reduce) and the **age of served results** to confirm staleness stays within the promise.',
        'Know when **not** to cache: personalised results (the key would need the user, and the hit rate collapses), results that must be fresh (live scores, inventory), and one-off tail queries. A common refinement is to cache only a query the **second time** it is seen (a small Bloom filter remembers first-time queries), so that the one-off tail never occupies memory.',
      ],
      callout: {
        tone: 'tip',
        title: 'The cache is an optimisation, never the source of truth',
        body: 'Design every failure of the cache as "slower", never "wrong" or "down". Misses fall through to the backend, stale entries expire, and the backend is protected with single-flight and a breaker so a cold cache cannot become an outage.',
      },
    },
  ],
  takeaways: [
    'Size the cache from the traffic shape: a power-law head carries most of the traffic, so the hit rate rises quickly and then flattens.',
    'The routing logic lives in the client; cache nodes stay simple (a hash map plus LRU list with a TTL).',
    'Consistent hashing moves only about 1/N of the keys when a node changes; virtual nodes even out the load and spread a dead node\'s keys over all survivors.',
    'Expiry bounds staleness, eviction bounds memory; jitter the TTLs.',
    'Hot keys need local caches or replicated keys; cold starts need warming and single-flight.',
    'A cache failure must degrade speed, not correctness.',
  ],
  exercises: [
    {
      title: 'Size and shard',
      prompt:
        'Traffic is 40,000 queries a second; the backend can handle 15,000 a second. What minimum hit rate keeps the backend within capacity? Each node holds 50 GB of 10 KB entries: roughly how many entries, and how many nodes do you need for 400 million cached entries? Then explain why a ring with one point per node is uneven and how many virtual nodes you would use. Run the lab to build the hash ring and the cache node.',
      hints: [
        'The backend must see no more than 15,000 of the 40,000.',
        'Entries per node = memory / entry size.',
        'Think about the length of arcs between random points on a circle.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Hit rate:  backend load = 40,000 x (1 - h) <= 15,000  ->  h >= 62.5%. Aim for 70%+ for headroom.
Entries:   50 GB / 10 KB = 5 million entries per node.
Nodes:     400 M / 5 M = 80 nodes, plus replicas/headroom (say 100).
Ring:      random points make arc lengths vary a lot (some nodes get several times the average), so load is uneven.
           100-200 virtual points per node brings the spread to a few percent and spreads a failed node's keys
           over every survivor.`,
        },
      ],
      explanation:
        'The hit-rate requirement comes straight from the backend capacity, and virtual nodes turn a lumpy ring into an even one.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A consistent-hash ring with virtual nodes (even spread, minimal movement) and a cache node that combines LRU eviction with per-entry TTLs and counts hits, misses and evictions.',
    minutes: 55,
    steps: [
      'Run `./lab design-query-cache`. `HashRing` and `CacheNode` are skeletons; the hash function and clock are provided or injected.',
      '`HashRing.addNode/removeNode` place or remove `virtualNodes` points per node (the point for index i is `hash(node + "#" + i)`). `nodeFor(key)` returns the node at the first point at or after `hash(key)`, wrapping to the first point; it throws `IllegalStateException` on an empty ring.',
      'The tests check even distribution, that removing a node moves only its own keys, and that those keys spread across many survivors.',
      '`CacheNode(capacity, clock)` is an LRU cache whose entries also expire: `put(key, value, ttl)`, `get(key)` (expired entries are misses and are removed), with `hits()`, `misses()` and `evictions()` counters. Expired entries do not count as evictions.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A cache node dies. Which sharding scheme moves the fewest keys and spreads them most evenly?',
      [
        'hash(key) % N nodes',
        'Consistent hashing, virtual nodes',
        'Range partitioning by first letter',
        'One ring point per physical node',
      ],
      1,
      'Consistent hashing remaps only the dead node\'s keys, and virtual nodes spread them over all survivors. Modulo hashing remaps nearly everything.',
    ),
    q(
      'Predict the output',
      'The backend can serve 15,000 queries a second out of 40,000 total. What is the lowest hit rate that keeps it within capacity?',
      ['About 37.5%', 'About 50%', 'About 62.5%', 'About 85%'],
      2,
      'The backend sees 40,000 × (1 − h). Setting that to 15,000 gives h = 62.5%. Anything lower overloads it.',
    ),
    q(
      'Spot the bug',
      'After a deploy, a new empty cache node takes its full share of the ring at once and the backend is overwhelmed for minutes. What was missing?',
      [
        'A larger TTL on every entry',
        'Gradual ramp-up and cache warming',
        'A lower hit rate target value',
        'Switching eviction from LRU to FIFO',
      ],
      1,
      'An empty node misses on all its keys at once. Ramping its share gradually, warming it from replicas and single-flight on misses keep the backend from seeing a wall of requests.',
      `ring.addNode("cache-new");        // owns ~1% of keys immediately
// every request for those keys misses and hits the backend together`,
    ),
    q(
      undefined,
      'One query goes viral and saturates the cache node that owns its key. What helps most?',
      [
        'A small local cache in each web server',
        'Increasing the TTL on all entries',
        'Adding many more virtual nodes per machine',
        'Switching the ring hash function',
      ],
      0,
      'A short-lived in-process cache absorbs most of the traffic before it reaches the node. More virtual nodes does not help, since the key still maps to exactly one node.',
    ),
    q(
      undefined,
      'What is the difference between eviction and expiry in this cache?',
      [
        'They are the same mechanism',
        'Eviction frees memory, expiry bounds staleness',
        'Expiry only happens when memory is full',
        'Eviction removes only stale entries',
      ],
      1,
      'Eviction picks victims when memory is full (LRU), regardless of age. Expiry removes entries whose TTL has passed, bounding how old a served result can be.',
    ),
  ],
  recall: [
    {
      prompt: 'How do you size the cache and what determines its usefulness?',
      answer:
        'From the traffic: required hit rate = 1 − backend capacity / total traffic; entries needed from the distinct hot queries; memory = entries × size spread over nodes. Query popularity is a power law, so the head gives a high hit rate and the tail is mostly wasted memory. Track hit rate by query class, evictions and backend load.',
    },
    {
      prompt: 'Explain consistent hashing with virtual nodes for a cache fleet.',
      answer:
        'Nodes and keys are hashed onto a ring; a key belongs to the next node clockwise, so adding or removing a node moves only about 1/N of keys. Each node has many virtual points (100 to 200) to even out arc lengths and, on failure, spread its keys across all survivors rather than one neighbour.',
    },
    {
      prompt: 'How do you handle hot keys, cold starts and node failure?',
      answer:
        'Hot keys: small local in-process caches or replicate the key across several nodes. Cold start: ramp the node in gradually, warm it with popular keys, use single-flight on misses and a circuit breaker for the backend. Failure: treat the dead node\'s keys as misses falling through to the backend; the cache degrades speed, never correctness.',
    },
  ],
};
