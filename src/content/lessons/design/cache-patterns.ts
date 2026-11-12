import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const cachePatterns: LessonSource = {
  id: 'cache-patterns',
  title: 'Caching strategies: where to cache and when to update',
  level: 'Intermediate',
  summary:
    'The five ways a cache and a database work together (cache-aside, read-through, write-through, write-behind, refresh-ahead), eviction policies, and the failure modes of stampedes and stale data.',
  objectives: [
    'Choose between cache-aside, read-through, write-through, write-behind and refresh-ahead',
    'Pick an eviction policy (LRU, LFU, TTL) and say when it misbehaves',
    'Explain a cache stampede and two ways to prevent it',
    'State what each strategy risks: staleness, lost writes or extra latency',
  ],
  sections: [
    {
      heading: 'What a cache is for, and what it costs',
      paragraphs: [
        'A cache keeps a copy of data in a faster place so that repeated reads do not repeat the expensive work. It pays off when reads **far outnumber writes** and some items are read **much more often than others** (the popular few). A cache with a 90% hit rate in front of a database cuts the database load to a tenth. The numbers from the estimation lesson tell you whether you need one: if your read rate is higher than the database can serve, a cache is the cheapest fix.',
        'A cache also costs you. It is a second copy of the truth, so it can be **stale**. It needs memory, so something must be **evicted**. It adds a failure mode: if it is cold or down, all traffic falls on the database at once. And it makes behaviour harder to reason about, since the answer depends on what happened to be cached. Add a cache because a measured number demands it, and always decide in advance how stale an answer may be.',
        'The earlier production-track lesson showed Spring\'s cache annotations. This lesson is the design view: which **pattern** governs how the cache and the database stay in step, and what each one risks.',
      ],
    },
    {
      heading: 'Five patterns',
      paragraphs: [
        '**Cache-aside** (lazy loading) is the default. The application checks the cache; on a miss it reads the database, stores the result in the cache and returns it. Writes go to the database and then **delete** (or update) the cache entry. The cache holds only what was requested, and a cache failure degrades to slower reads rather than outages. Its weakness is that the first read of each item is slow and that stale data can survive a race between a read and a write.',
        '**Read-through** is the same idea with the loading logic inside the cache layer: the application only talks to the cache, and the cache fetches from the database on a miss. It keeps application code simple and puts the loader in one place, but the cache library must support it and the cache is now on the critical path.',
        '**Write-through** writes to the cache and the database together, synchronously, and returns when both are done. Reads are always fresh, and nothing is lost if the cache dies. The cost is **write latency** (two writes) and that you cache items that may never be read. **Write-behind** (write-back) writes to the cache and returns immediately, and a background process flushes to the database later in batches. Writes are very fast and repeated updates to one key **coalesce** into one database write, but the data exists only in the cache until the flush: if the cache node dies, those writes are **lost**. Use it for data where losing a few seconds is acceptable (counters, view counts), never for money.',
        '**Refresh-ahead** reloads a popular entry shortly **before** it expires, so readers never wait for a reload. It helps latency for hot keys and wastes work if it refreshes entries nobody reads again; it needs a good prediction of what will be read.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CacheAside.java',
          code: `User find(long id) {
    User cached = cache.get(id);
    if (cached != null) return cached;            // hit

    User user = db.findById(id);                  // miss: go to the source of truth
    if (user != null) cache.put(id, user, Duration.ofMinutes(10));
    return user;
}

void update(User user) {
    db.save(user);                                // write the truth first
    cache.delete(user.id());                      // then drop the copy; the next read reloads it
}`,
        },
      ],
    },
    {
      heading: 'Eviction, stampedes and stale data',
      paragraphs: [
        'A cache has limited memory, so it must decide what to throw away. **LRU** (least recently used) evicts the entry unused for longest; it adapts to changing popularity and is the usual default. **LFU** (least frequently used) evicts the entry used least often overall; it keeps genuinely popular items through a burst of one-time reads, but it needs counters and can hold on to items that were popular once and are now dead. **TTL** (time to live) expires entries after a fixed time regardless of use, which bounds staleness and is nearly always combined with one of the others. **FIFO** and random eviction are simple and rarely best.',
        'A **cache stampede** (thundering herd) happens when a popular entry expires, or the cache starts empty, and many requests miss at the same moment. All of them hit the database to rebuild the same value, and the database collapses. Two defences matter. **Single-flight** (request coalescing) lets one request rebuild the value while the others wait for its result. **Jittered TTLs** add a random offset to each lifetime so a batch of entries loaded together does not expire together. Serving the slightly stale value while one request refreshes it (stale-while-revalidate) is a third.',
        'Stale data has one classic cause in cache-aside: a **race**. Thread A reads the database (old value) and is slow; thread B writes the new value and deletes the cache entry; thread A then stores its old value in the cache. The cache now holds stale data until the TTL expires. This is why TTLs are a safety net even when you also invalidate on writes, and why you should choose the staleness you can live with before choosing the pattern.',
      ],
      walkthrough: {
        title: 'A stampede on a popular key, and the fix',
        steps: [
          'A product page for a hot item is cached with a 60-second TTL and gets 2,000 reads a second. The database handles a few hundred a second.',
          'At second 60 the entry expires. In the next few milliseconds, **hundreds of requests all miss** and all query the database for the same row.',
          'The database slows under the burst, the queries take longer, so **more requests miss while waiting**, and the pile-up becomes an outage that outlasts the one expiry.',
          '**Fix 1, single-flight**: the first miss takes a lock (or registers a pending future) for that key. The others wait on it and share the result. Exactly one query runs.',
          '**Fix 2, jitter**: give each entry a TTL of 60 seconds plus a random few seconds, so entries loaded together do not all expire together.',
          'Add **stale-while-revalidate** for the hottest keys: serve the expired value for a couple of seconds while one background request refreshes it. Readers never wait.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Write-behind loses data',
        body: 'Anything acknowledged but not yet flushed is lost if the cache node crashes. Use write-behind only for data you can afford to lose or recompute, and bound the buffer in size and age.',
      },
    },
  ],
  takeaways: [
    'Cache when reads dominate and a few items are hot; decide how stale an answer may be first.',
    'Cache-aside is the default: read through the cache, delete on write.',
    'Write-through is fresh but slower on writes; write-behind is fast and coalesces but can lose data.',
    'LRU adapts to change, LFU protects the genuinely popular, TTL bounds staleness; combine TTL with one of them.',
    'A stampede is many simultaneous misses on one key: prevent it with single-flight and jittered TTLs.',
    'A read/write race in cache-aside can leave stale data, so keep a TTL even when you invalidate.',
  ],
  exercises: [
    {
      title: 'Pick a pattern for each',
      prompt:
        'Choose a caching pattern and an eviction policy for each, and name the risk you accept: (1) a product catalogue read 1000x more than it is edited; (2) a page-view counter incremented thousands of times a second; (3) a bank account balance; (4) the front-page query that every user loads at 9am. Then run the lab to build an LFU cache and a write-behind buffer.',
      hints: [
        'Which of these tolerates losing a few seconds of data?',
        'For the 9am query, think about what happens at expiry.',
        'The balance must never be wrong or lost.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Cache-aside, LRU + TTL (a few minutes). Risk: stale for up to the TTL after an edit; delete on write to shrink it.
2. Write-behind, buffer in memory and flush every second or N updates (coalesces to one write per key).
   Risk: a crash loses up to a second of counts; acceptable for analytics.
3. Do not cache it, or write-through with a short TTL and the database as the only authority for decisions.
   Risk avoided: a lost or stale balance. Never write-behind money.
4. Cache-aside with single-flight and refresh-ahead just before 9am (or a jittered TTL). Risk: extra background work.`,
        },
      ],
      explanation:
        'The question to ask each time is the same: what is the cost of a stale or lost value, and does the access pattern reward the cache?',
    },
  ],
  lab: {
    module: 'core',
    goal: 'An LFU cache that evicts the least frequently used entry (oldest first on ties) and a write-behind buffer that coalesces updates per key and flushes in batches on size or age.',
    minutes: 45,
    steps: [
      'Run `./lab cache-patterns`. `LfuCache` and `WriteBehindBuffer` are skeletons; both take simple generics and an injected clock where time matters.',
      '`LfuCache.get/put` count a use on every get and put. When full, `put` of a new key evicts the entry with the lowest use count; among equals the one used least recently goes. Updating an existing key never evicts.',
      '`WriteBehindBuffer.write(key, value)` stores the latest value for the key (coalescing), and flushes automatically once `maxEntries` distinct keys are waiting or the oldest waiting entry is `maxAge` old (checked on each write).',
      '`flush()` hands the pending entries to the sink in the order the keys first arrived, then clears them. A failing sink must not lose the data: keep it pending and rethrow.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A page-view counter takes thousands of increments a second and may lose a second of data on a crash. Which pattern fits?',
      ['Write-through', 'Cache-aside', 'Write-behind', 'Read-through'],
      2,
      'Write-behind accepts the write in the cache and flushes batches later, coalescing repeated increments into one database write. The cost is a small window of possible loss, which this data can tolerate.',
    ),
    q(
      'Spot the bug',
      'The code below caches users. After an update, some users still see the old name for ten minutes. What explains it?',
      [
        'The TTL was set far too short',
        'A slow read re-cached the old value',
        'The cache always evicts the newest entry',
        'delete is not allowed on writes',
      ],
      1,
      'A reader loaded the old row, then a writer updated the database and deleted the entry, and then the slow reader stored its stale value. A TTL bounds how long that survives.',
      `User find(long id) {
    User u = cache.get(id);
    if (u == null) { u = db.find(id); cache.put(id, u); }
    return u;
}
void rename(long id, String name) { db.rename(id, name); cache.delete(id); }`,
    ),
    q(
      'Predict the output',
      'An LFU cache of capacity 2 receives: put(a), put(b), get(a), get(a), put(c). Which key is evicted?',
      ['a', 'b', 'c', 'None'],
      1,
      'a has been used three times and b once, so b has the lowest count and is evicted to make room for c. An LRU cache would have evicted b here too, but for a different reason.',
    ),
    q(
      undefined,
      'Which technique stops a stampede when a hot entry expires?',
      [
        'A longer TTL on every key',
        'Letting one request rebuild it',
        'Evicting keys more aggressively',
        'Writing through on every read',
      ],
      1,
      'Single-flight lets the first miss rebuild the value while the others wait for its result, so the database runs one query instead of hundreds.',
    ),
    q(
      undefined,
      'Why add a TTL even when you delete cache entries on every write?',
      [
        'Deletes are slower than expiry',
        'Races can still leave stale copies',
        'TTLs make the cache bigger',
        'Databases require expiry times',
      ],
      1,
      'Deleting on write handles the normal case, but a read/write race or a missed invalidation can leave a stale value. The TTL puts a ceiling on how long it can last.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe cache-aside, write-through and write-behind in one line each, with the main risk of each.',
      answer:
        'Cache-aside: app reads cache, on a miss loads from the database and stores it, deletes the entry on write; risk: stale data from races and slow first reads. Write-through: write cache and database together synchronously; risk: higher write latency and caching unread data. Write-behind: write cache, flush to the database later in batches; risk: acknowledged writes lost if the cache dies.',
    },
    {
      prompt: 'Compare LRU, LFU and TTL eviction.',
      answer:
        'LRU evicts the entry unused longest and adapts to changing popularity. LFU evicts the entry used least often and keeps the truly popular through bursts of one-off reads, but needs counters and can keep formerly popular items. TTL expires entries after a fixed time to bound staleness and is combined with LRU or LFU.',
    },
    {
      prompt: 'What is a cache stampede and how do you prevent it?',
      answer:
        'Many requests miss at once on the same key (after expiry or a cold start) and all hit the database to rebuild it, which can collapse it. Prevent with single-flight (one request rebuilds, the rest wait and share the result), jittered TTLs so entries do not expire together, and stale-while-revalidate for hot keys.',
    },
  ],
};
