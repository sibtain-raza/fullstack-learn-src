import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const caching: LessonSource = {
  id: 'caching',
  title: 'Caching with Redis',
  level: 'Advanced',
  summary:
    'Cache-aside, TTLs, invalidation and the three ways a cache hurts you: the stampede, the repeated miss for data that does not exist, and stale data after a write. Caching is easy to add and hard to make correct, and this lesson is the discipline.',
  objectives: [
    'Apply cache-aside with sensible keys and TTLs, and explain why a write deletes the key',
    'Protect the database from stampedes and from repeated lookups of missing data',
    'Choose an invalidation strategy you can defend, including across several instances',
  ],
  sections: [
    {
      heading: 'Why cache, and what it costs',
      paragraphs: [
        'A **cache** is a faster, smaller copy of data that is expensive to produce: the result of a slow query, a call to another service, a rendered page. It works because real traffic is lopsided. A small number of products, profiles and pages account for most reads, so keeping those answers close removes most of the load on the database. A cache hit in Redis takes a fraction of a millisecond. The same lookup through the database may take ten or a hundred times longer, and costs database capacity that is hard to scale.',
        'The price is a new kind of bug. A cache holds a **copy**, and a copy can be **stale**: the real data changed and the copy did not. Every caching decision is therefore a decision about how wrong you can afford to be, for how long. Product descriptions that are a minute old are fine. An account balance or a stock count shown at the moment of payment is not. Ask first whether the data can be stale at all, and for how long, and write the answer down as the **TTL** (time to live) of the entry.',
        'There is a second cost that surprises people: the cache is a part of your system that can fail, be restarted empty, or be unreachable. Your application must keep working, more slowly, when it is. Treat the cache as an **optimisation**, never as the place where the only copy of anything lives.',
      ],
    },
    {
      heading: 'Cache-aside, step by step',
      paragraphs: [
        'The standard pattern is **cache-aside** (or lazy loading). The application, not the cache, is in charge. To read: look in the cache; on a **hit** return the value; on a **miss**, load it from the database, store it in the cache **with a TTL**, and return it. To write: update the database first, then **delete** the cache key. The next read misses and loads the fresh value.',
        'The write rule deserves a moment, because the obvious alternative is wrong in a subtle way. Writing the new value into the cache after the database update looks equivalent, but two concurrent writers can interleave: both update the database, and then their cache writes land in the opposite order, leaving the **older** value cached. Deleting has no such race, since the key either exists or it does not, and whichever reader repopulates it reads the database as it is then. It is also cheaper, since a value that is never read again is never recomputed.',
        'Keys need a design. Make them **predictable and namespaced**: `product:42`, `user:7:profile`, so each is built from the same inputs everywhere. Include everything the value depends on: a price that varies by currency needs `product:42:EUR`. Include a **version** (`v2:product:42`) so a change in the value\'s shape cannot be read by the old code during a deploy. And choose TTLs by data, not by habit: seconds for fast-changing data, minutes to hours for catalogue data, and add random **jitter** (a few percent) so that entries created together do not all expire in the same second.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ProductService.java',
          code: `public Product get(long id) {
    String key = "v1:product:" + id;
    Product cached = cache.get(key);
    if (cached != null) return cached;                         // hit

    Product product = repository.findById(id).orElseThrow();   // miss: load from the source of truth
    cache.put(key, product, Duration.ofMinutes(10));           // ... and remember it, with a TTL
    return product;
}

@Transactional
public void rename(long id, String name) {
    repository.findById(id).orElseThrow().rename(name);        // 1. change the database
    TransactionSynchronizationManager.registerSynchronization(  // 2. delete the key AFTER commit,
            afterCommit(() -> cache.delete("v1:product:" + id)));   //    or a reader can re-cache the old value
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Delete after the commit, not before',
        body: 'If you delete the key inside the transaction, a reader can miss, read the still-uncommitted old row, and put the old value back before your commit lands. Invalidate in an after-commit hook (`@TransactionalEventListener(phase = AFTER_COMMIT)`), so the next reader sees the new data.',
      },
    },
    {
      heading: 'Stampedes, and caching nothing',
      paragraphs: [
        'Caches add failure modes that only appear under load, and three of them are common enough to design for.',
        'A **cache stampede** (thundering herd) happens when a popular key expires. For the next few milliseconds every request misses, and every one of them goes to the database to compute the same value. One expiry of a hot key can send hundreds of identical expensive queries at once, which is exactly the load the cache was protecting you from. The defence is **single-flight**: only one caller loads the value, and the others wait for its result instead of loading their own. In one process this is a lock per key. Across instances, Redis offers `SET lock:product:42 token NX PX 3000` (set only if absent, with a short expiry) so one loader wins. A second defence is **stale-while-revalidate**: keep serving the slightly old value while one caller refreshes it.',
        '**Cache penetration** is the repeated lookup of data that does not exist. A request for product `-1`, or an id from a scan, misses the cache, misses the database, and returns nothing, so nothing is stored and the next request does it all again. A hostile client can bypass the cache entirely this way. The cure is **negative caching**: store the fact that the key was not found, with a short TTL (30 seconds is typical), so repeated misses are answered from the cache.',
        'And **errors must never be cached** as if they were answers. If the loader throws, store nothing, so the next caller retries. Caching a failure turns a one-second database blip into a minutes-long outage of that key.',
      ],
      walkthrough: {
        title: 'Fifty requests meet an expired hot key',
        steps: [
          'The key `product:42` is read 200 times a second and expires at 10:00:00. At 10:00:00.001 it is gone.',
          '**Without protection**, the next 50 requests in the following 40 milliseconds each find a miss. Each loads product 42 from the database (50 identical queries), then each writes the cache. The database sees a spike of 50 simultaneous queries it did not need.',
          '**With single-flight**, the first request finds the miss and becomes the **loader**. It takes the per-key lock and queries the database once.',
          'The other 49 requests find the miss and then find the lock held. Instead of loading, they **wait** on the loader\'s result.',
          'The loader returns, stores the value with a fresh TTL (plus jitter), and releases everyone; all 50 requests return the same value. The database saw **one** query.',
          'If the load had thrown an exception, all 50 waiters would receive that failure, nothing would be stored, and the next request would try again.',
        ],
      },
    },
    {
      heading: 'Invalidation, and where the cache lives',
      paragraphs: [
        'Phil Karlton\'s old joke is that there are two hard things in computer science: cache invalidation and naming things. The difficulty is that the data a cached value depends on can change from many places. A product page is built from the product, its price, its stock and its reviews; any of them changing makes the cached page stale. There are three honest strategies, in increasing effort. **Short TTLs**: accept staleness for the TTL and do nothing else, which is correct for most data and costs nothing to maintain. **Explicit invalidation by the writer**: whatever code changes the data deletes the affected keys, which is exact but requires that every writer remembers. **Version keys**: include a version number in the key and bump it when the entity changes, so old entries are simply never read again and expire on their own.',
        'Where the cache lives matters as soon as you run more than one instance. An **in-process cache** (Caffeine, Spring\'s default) is the fastest, with no network hop, and is private to each instance: after a write, instance A deletes its copy and instances B and C keep serving the old one until their TTLs end. A **shared cache** such as Redis gives one view to all instances and an invalidation by one is seen by all, at the price of a network call and an extra system to run. A common arrangement uses both: a tiny, very short-lived in-process layer in front of Redis, for the hottest keys.',
        'Spring makes the simple cases declarative. `@Cacheable("products")` on a method caches its result under a key built from the arguments, `@CacheEvict` deletes entries, and the cache provider (Caffeine, Redis) is configuration. That is a good start. Reach for explicit code when you need single-flight, negative caching or after-commit invalidation, or when the key must be computed with care.',
        'Finally, **measure**. A cache you never look at is a guess. Track the **hit ratio** (hits divided by lookups): a ratio of 95% means the database sees one request in twenty, while a ratio of 40% means the cache is adding latency and memory for little gain. Watch the eviction rate and memory use, and alert when the hit ratio falls, which often means a deploy changed the key format or a hot key was invalidated in a loop.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Declarative.java',
          code: `@Cacheable(cacheNames = "products", key = "#id")             // read-through on a miss
public Product get(long id) { return repository.findById(id).orElseThrow(); }

@CacheEvict(cacheNames = "products", key = "#id")             // delete on write
@Transactional
public void rename(long id, String name) { ... }

// application.yml
// spring.cache.type: redis        (or caffeine for a per-instance cache)
// spring.cache.redis.time-to-live: 10m`,
        },
      ],
    },
  ],
  takeaways: [
    'A cache is a faster copy that can be stale: decide how stale is acceptable and set the TTL from that.',
    'Cache-aside: read through the cache, write to the database then delete the key (after commit).',
    'Deleting on write avoids the ordering race of writing the new value.',
    'Single-flight stops a stampede on an expired hot key; negative caching stops repeated misses on missing data.',
    'Never cache errors; add jitter to TTLs; version and namespace keys.',
    'In-process caches are per instance; a shared Redis gives one view; measure the hit ratio.',
  ],
  exercises: [
    {
      title: 'Spot the caching bugs',
      prompt:
        'This service has **four** problems. Name each, say how it would show up in production, and write the corrected code or the fix in one line.',
      starter: {
        lang: 'java',
        file: 'PriceService.java',
        code: `public Price priceOf(String sku) {
    Price cached = cache.get("price");                      // (1)
    if (cached != null) return cached;

    Price price = null;
    try {
        price = pricing.lookup(sku);
    } catch (Exception e) {
        price = Price.UNAVAILABLE;                           // (2)
    }
    cache.put("price", price, Duration.ofDays(30));          // (3)
    return price;
}

@Transactional
public void changePrice(String sku, long cents) {
    pricing.update(sku, cents);
    cache.put("price", new Price(cents), Duration.ofDays(30));    // (4)
}`,
      },
      hints: [
        'What does every SKU share in line (1)?',
        'What happens to the next 30 days of requests after one failed lookup?',
        'Which data would you accept being a month old? And what does the write on line (4) do inside the transaction?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'PriceService.java',
          code: `public Price priceOf(String sku) {
    String key = "v1:price:" + sku;                         // 1. the key must include the sku (and a version)
    Price cached = cache.get(key);
    if (cached != null) return cached;

    Price price = pricing.lookup(sku);                      // 2. let a failure propagate: NEVER cache an error
    cache.put(key, price, Duration.ofMinutes(5).plusSeconds(jitter()));   // 3. a TTL that matches how stale a price may be
    return price;
}

@Transactional
public void changePrice(String sku, long cents) {
    pricing.update(sku, cents);
    afterCommit(() -> cache.delete("v1:price:" + sku));     // 4. delete after commit, instead of writing a value
}`,
        },
      ],
      explanation:
        'One: every SKU shared the key "price", so everyone saw the same price. Two: a transient failure was cached as UNAVAILABLE for a month. Three: a 30-day TTL means a wrong price lives for a month. Four: writing the value races with other writers and happens before the commit, so a reader can cache the old row.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A cache-aside component with TTL, single-flight loading under concurrency, negative caching, no caching of errors, and invalidation on write.',
    minutes: 50,
    steps: [
      'Run `./lab caching`. `TimedCache<V>` (a map with expiry from an injected clock) is given. You write `ReadThroughCache`, which sits in front of a slow loader.',
      '`get(key)`: a hit returns the cached value; a miss calls the loader once and stores the result for the TTL. Expiry happens exactly at the TTL.',
      'The stampede test starts 30 threads on one cold key: the loader must run **once**, and every thread must get its value. Use a per-key lock, or `ConcurrentHashMap.computeIfAbsent` with care for waiting callers.',
      'When the loader returns empty (not found), cache that fact for the shorter `missTtl`. When it throws, cache nothing and let the exception propagate, so the next call tries again.',
      '`evict(key)` deletes an entry. `ReadThroughCache.stats()` reports hits and misses; the hit-ratio test uses it.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'After updating a product in the database, which cache action is the safest default?',
      [
        'Write the new value into the cache',
        'Delete the key after the commit',
        'Delete the key before the update',
        'Leave it to expire on its own',
      ],
      1,
      'Deleting avoids the race where concurrent writers leave the older value cached, and deleting after the commit stops a reader from re-caching the old row. The next read loads the fresh data.',
    ),
    q(
      'Predict the output',
      'A hot key expires. 50 requests arrive at once. With no protection, how many times does the loader run, and with single-flight?',
      [
        '1 and 1',
        '50 and 1',
        '50 and 50',
        '1 and 50',
      ],
      1,
      'Without protection every request misses and loads: 50 identical queries. With single-flight one caller loads while the rest wait for its result, so the loader runs once.',
    ),
    q(
      'Spot the bug',
      'What is wrong with caching the loader\'s result inside the `catch` block?',
      [
        'The cache key is too long',
        'It stores a failure as an answer',
        'Exceptions cannot be caught',
        'The TTL is not configured',
      ],
      1,
      'A transient error is cached as if it were the real value and is served until the TTL ends. Never cache failures: let the exception propagate so the next call retries.',
      `try {
    return loadFromDatabase(id);
} catch (Exception e) {
    cache.put(key, Optional.empty(), Duration.ofHours(1));
    return Optional.empty();
}`,
    ),
    q(
      undefined,
      'Requests for ids that do not exist miss the cache and the database every time. What technique stops this?',
      [
        'A longer TTL on found values',
        'Negative caching of not-found results',
        'Disabling the cache for ids',
        'Retrying until the id exists',
      ],
      1,
      'Storing "not found" for a short time answers repeated misses from the cache, so a scan of invalid ids cannot bypass it and hammer the database.',
    ),
    q(
      undefined,
      'With three application instances each holding an in-process cache, a write on instance A deletes its own copy. What do instances B and C do?',
      [
        'Delete their copies immediately',
        'Serve the old value until expiry',
        'Reload the value from instance A',
        'Return an error for that key',
      ],
      1,
      'In-process caches are private to each instance, so B and C keep the old value until their TTL ends or they are told. A shared cache such as Redis, or invalidation events, gives all instances one view.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe cache-aside for reads and writes, and why a write deletes the key after the commit.',
      answer:
        'Read: check the cache; on a miss load from the database, store with a TTL, return. Write: update the database, then delete the key. Deleting avoids the race where concurrent writers leave the older value cached, and doing it after commit stops a reader re-caching the old uncommitted row. The next read repopulates the key.',
    },
    {
      prompt: 'What are a cache stampede and cache penetration, and how is each handled?',
      answer:
        'A stampede: a hot key expires and many requests load the same value at once; handle with single-flight (one loader, others wait) or stale-while-revalidate, and TTL jitter. Penetration: repeated lookups of data that does not exist bypass the cache; handle by negative caching with a short TTL. Never cache errors.',
    },
    {
      prompt: 'Compare in-process and shared caches, and say what to measure.',
      answer:
        'In-process (Caffeine): fastest, but private per instance so invalidation on one instance leaves the others stale until expiry. Shared (Redis): one view for all instances at the cost of a network hop and another system. Measure the hit ratio, evictions and memory; a falling hit ratio means keys changed or a hot key is being invalidated.',
    },
  ],
};
