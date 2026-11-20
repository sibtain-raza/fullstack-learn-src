import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const cacheStampede: LessonSource = {
  id: 'mk-cache-stampede',
  title: 'Cache stampedes, hot keys and stale data: coalescing, early refresh and what to monitor',
  level: 'Advanced',
  summary:
    'The ways a cache fails under load: a cold key hit by many requests at once, a mass expiry, a hot key, and stale data. Learn to coalesce concurrent loads with singleflight, refresh early, protect the database, and watch the numbers that show trouble coming.',
  objectives: [
    'Explain a cache stampede and reproduce one with a test',
    'Coalesce concurrent loads with golang.org/x/sync/singleflight and know its limits',
    'Apply jitter, early refresh and stale-while-revalidate, and say when each helps',
    'Monitor hit ratio, load count and error count, and read them to find a problem',
  ],
  sections: [
    {
      heading: 'The thundering herd',
      paragraphs: [
        'A cache protects the database by absorbing repeated reads. The dangerous moment is the instant an entry is **missing** while many requests want it. Imagine the front-page product is read 500 times a second and its entry has a five minute TTL. The moment it expires, every one of the next requests, for as long as the first reload takes, finds a miss and goes to the database to load the **same row**. If the query takes 150 ms, about 75 requests pile in before the first one refills the cache. That burst is a **cache stampede** (or thundering herd, or dogpile), and it hits at the worst time: when the data is hottest.',
        'We reproduced it. A test fires 100 goroutines at one cold key, with a database that takes 150 ms. Without any protection the result was **100 database reads** for one product. The cache turned a single reload into a hundred, and if the load is heavy the database slows, the reloads take longer, more requests pile up, and the system can fall into a spiral where it never recovers. The same shape appears after a deploy (every instance starts with an empty cache), after a cache flush, and when many keys share an expiry time.',
        'Three different causes need three different cures. A **single hot key** expiring needs its reloads coalesced. **Many keys expiring together** needs jitter. A **cold start** needs either warming or the same coalescing plus protection for the database. Treat them separately, because a fix for one does nothing for another.',
      ],
    },
    {
      heading: 'Coalescing with singleflight',
      paragraphs: [
        'The cure for the hot key is to make **concurrent loads of the same key share one execution**. Go has this in the extended library: `golang.org/x/sync/singleflight`. You call `group.Do(key, fn)`. The first caller for a key runs `fn`; any other caller that arrives for the same key **while it is running** waits and receives the same result. When it finishes the key is forgotten, so the next miss starts a fresh load. In the test, 100 concurrent misses now produce exactly **1** database read, and the other 99 callers wait about 150 ms for the same answer instead of each doing their own work.',
        'It is only a few lines in the decorator: wrap the load, the store into Redis and the return value in `c.loads.Do(key(id), func() (any, error) { ... })`. Notice what happens to errors: if the load fails, **all** waiting callers receive the same error, which is usually what you want, but a transient error is also broadcast to everyone. Notice also that the shared function runs with the **first caller\'s context**: if that request is cancelled, the load is cancelled for all of them. For a short read this is acceptable; for a long one, run the load with its own detached context and a timeout instead.',
        'singleflight works **inside one process**. If you run ten instances of the service, a stampede can still send up to ten loads, one from each. That is usually fine (ten, not a thousand), and it can be reduced further with a distributed lock (`SET key value NX PX 5000` in Redis) so that one instance reloads while the others wait or serve slightly stale data. Add that only if you measure a problem; distributed locks bring their own failure modes, which phase 8 and the distributed-systems lessons examine.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/cache/cache.go',
          code: `// Many goroutines missing the same key share ONE database load.
v, err, _ := c.loads.Do(key(id), func() (any, error) {
	c.Stats.Loads.Add(1)
	p, err := c.Catalog.Get(ctx, id)
	if errors.Is(err, catalog.ErrNotFound) {
		c.set(ctx, id, notFound, c.NegTTL)
		return p, err
	}
	if err != nil {
		return p, err
	}
	b, _ := json.Marshal(p)
	c.set(ctx, id, string(b), c.TTL)
	return p, nil
})`,
        },
      ],
      walkthrough: {
        title: 'What 100 simultaneous requests do with and without singleflight',
        steps: [
          'The key `product:hot` is cold. All 100 goroutines call `Get` and each gets `redis.Nil`, a miss.',
          'Without protection, each goroutine proceeds to query PostgreSQL. The fake database counts 100 calls, each sleeping 150 ms, and the real one would see 100 identical queries at once.',
          'With singleflight, the first goroutine to reach `loads.Do("product:hot", ...)` becomes the **leader** and starts the load. The other 99 find a call in flight for that key and **wait** for it.',
          'The leader reads PostgreSQL once, writes the JSON to Redis with a jittered TTL and returns. singleflight hands the same value to all 100 callers.',
          'The key is then forgotten by the group, but by now it is in Redis, so later requests are plain hits. The test asserts one database read.',
        ],
      },
    },
    {
      heading: 'Beyond coalescing: early refresh, stale reads and hot keys',
      paragraphs: [
        '**Jitter** (already in the code) handles mass expiry by spreading deadlines. **Early refresh** goes further for a very hot key: store the value with a *soft* expiry a little shorter than the hard TTL, and when a read sees that the soft expiry has passed, return the cached value **immediately** and refresh it in the background (once, thanks to singleflight). Users never wait for a reload, because the entry is replaced before it disappears. This is the idea behind **stale-while-revalidate**, and it trades a little extra freshness lag for a flat latency curve.',
        'A **hot key** is a different problem: one key so popular that a single Redis shard or even a single connection becomes the bottleneck. The fixes live in front of Redis. Keep a tiny **in-process cache** (a few hundred entries, a one to five second TTL) for the hottest keys so most reads never leave the process, or replicate the key under several names (`product:7#1` to `#4`) and read a random copy. Both multiply staleness, so apply them only to data that tolerates it.',
        'You cannot manage what you do not measure. The decorator keeps four counters: **hits**, **misses**, **loads** (actual database reads) and **errors**. The **hit ratio** is hits over hits plus misses. A falling hit ratio means keys are expiring too fast, the working set no longer fits in memory (check evictions on the Redis server), or traffic has changed. **Loads** should track misses closely once singleflight is working; if loads greatly exceed the number of distinct keys, a stampede is slipping through. A rising **errors** count means Redis itself is unhealthy, and your system is quietly running at database speed. Export these as metrics in phase 10 and alert on a sustained drop in hit ratio.',
        'The deepest lesson is a design one: **the system must survive the cache disappearing**. Load test with Redis stopped. If the database falls over, the cache was not an optimisation, it was a load-bearing wall, and you need rate limiting, load shedding and capacity for the cold path. Phase 8 does exactly this test.',
      ],
      callout: {
        tone: 'tip',
        title: 'Warm the cache for known hot items',
        body: 'After a deploy or a flush you do not have to wait for traffic to fill the cache. A small startup or scheduled job that loads the top few hundred products (from the sales rank or the last day\'s access log) means the first real buyers hit warm entries.',
      },
    },
  ],
  takeaways: [
    'A stampede is many requests missing the same key at once and all loading the same data; without protection 100 concurrent misses caused 100 database reads.',
    'singleflight makes concurrent loads of one key share a single execution within a process; errors and the leader\'s context are shared too.',
    'Use jitter against mass expiry, early refresh (stale-while-revalidate) for very hot keys, and a tiny local cache or key replication for hot-key bottlenecks.',
    'Monitor hits, misses, loads and errors; a falling hit ratio or loads far above distinct keys signals trouble.',
    'Test the system with the cache switched off: the database must survive the cold path.',
  ],
  recall: [
    {
      prompt: 'What is a cache stampede and when does it happen?',
      answer: 'Many requests miss the same key at once and all load the same data from the database. It happens when a hot key expires, after a deploy or flush, or when many keys expire together.',
    },
    {
      prompt: 'How does singleflight prevent it, and what is its limit?',
      answer: 'Concurrent callers for the same key share one execution of the load. It works only within one process, so many instances can still send one load each.',
    },
    {
      prompt: 'What is stale-while-revalidate?',
      answer: 'Serve the cached value immediately after its soft expiry and refresh it in the background, so users never wait for a reload, at the cost of slightly older data.',
    },
    {
      prompt: 'What does it mean if loads greatly exceed the number of distinct keys?',
      answer: 'Stampedes are getting through: the same keys are being loaded repeatedly and at the same time, so coalescing is missing or not working.',
    },
  ],
  exercises: [
    {
      title: 'Add stale-while-revalidate',
      prompt:
        'Change the cache to store `{"v": <product>, "soft": <unix ms>}`. On a hit whose soft expiry has passed, **return the value immediately** and start a background refresh through singleflight (using `DoChan` or a goroutine with its own context and a 2 second timeout). Write a test with a slow fake database showing that (1) a read after the soft expiry returns instantly with the old value, (2) a read shortly after returns the new value, and (3) 50 concurrent reads after the soft expiry cause exactly one refresh.',
      hints: [
        'Soft expiry is part of the stored value; the Redis TTL (hard expiry) stays longer, for example twice the soft period.',
        'The background refresh must not use the request context, because that is cancelled when the response is sent. Use `context.WithTimeout(context.Background(), 2*time.Second)`.',
        'Count refreshes with an atomic counter in the fake and wait for the refresh to finish with a short `time.Sleep` or a channel.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/cache/swr.go',
          code: `type entry struct {
	V    catalog.Product \`json:"v"\`
	Soft int64           \`json:"soft"\` // unix ms after which a background refresh is due
}

func (c *Cached) refreshAsync(id string) {
	go c.loads.Do("refresh:"+key(id), func() (any, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		p, err := c.Catalog.Get(ctx, id)
		if err != nil {
			return nil, err
		}
		b, _ := json.Marshal(entry{V: p, Soft: time.Now().Add(c.TTL).UnixMilli()})
		c.RDB.Set(ctx, key(id), b, 2*c.TTL)
		return p, nil
	})
}

// On a hit: if time.Now().UnixMilli() > e.Soft, call c.refreshAsync(id) and still return e.V at once.`,
        },
      ],
      explanation:
        'The reader never waits: it gets the old value and triggers one refresh. Using the shared singleflight key means 50 concurrent readers cause one refresh, and the detached context keeps the refresh alive after the response is sent.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A cache in your marketplace that survives a stampede (100 concurrent cold reads cause one database read), exposes hit, miss, load and error counters, and a documented result of load testing with Redis stopped.',
    minutes: 90,
    steps: [
      'Write the stampede test first with a 150 ms fake database and 100 goroutines; watch it report 100 loads, then add `singleflight` and watch it drop to 1.',
      'Add the four counters and log them once a minute; compute and log the hit ratio.',
      'Implement stale-while-revalidate for `Get` as in the exercise and test the three behaviours.',
      'Stop Redis, send traffic with a simple loop of `curl` requests, record the database query count and the response times, and write a paragraph in `CACHING.md` on whether the database would survive real load without the cache.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A hot key expires and 100 requests miss it at the same moment, each loading from the database. What is this called?',
      ['A cache stampede', 'A write-through', 'A dirty read', 'A hot standby'],
      0,
      'Many simultaneous misses on one key all reloading the same data is the stampede (thundering herd) problem.',
    ),
    q(
      undefined,
      'With singleflight, 100 concurrent callers ask for the same missing key. How many times does the load function run?',
      [
        'Once, and the other callers share its result',
        'Twice, once for the cache and once for the database',
        'One hundred times, but in sequence rather than together',
        'Zero times, because singleflight reads the Redis value',
      ],
      0,
      'The first caller becomes the leader. The others wait and receive the same value and error.',
    ),
    q(
      undefined,
      'Which problem can singleflight not fix on its own?',
      [
        'Two goroutines in one process loading the same key together',
        'Ten service instances each loading the same hot key once',
        'A cache read that returns invalid JSON for a stored value',
        'A request that waits for a load already in flight now',
      ],
      1,
      'singleflight works within a single process. Several instances can each send one load, which a distributed lock could reduce further.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this background refresh?',
      [
        'It refreshes the value even when the entry has not expired',
        'It uses the request context, which is cancelled after the response',
        'It stores the value in Redis without any expiry time at all',
        'It starts a goroutine instead of calling the function directly',
      ],
      1,
      'The request context is cancelled once the handler returns, so the refresh is cancelled immediately. Use a detached context with its own timeout.',
      `func (c *Cached) refreshAsync(ctx context.Context, id string) {
	go func() {
		p, err := c.Catalog.Get(ctx, id)
		if err == nil {
			b, _ := json.Marshal(p)
			c.RDB.Set(ctx, key(id), b, c.TTL)
		}
	}()
}`,
    ),
    q(
      undefined,
      'The hit ratio has fallen from 98% to 60% and loads have doubled. Which is the best first suspect?',
      [
        'The database has started returning rows in a different order',
        'Keys are expiring faster than before or being evicted for memory',
        'The Go compiler has stopped inlining the cache Get function',
        'The JSON encoder has changed the field order of the entries',
      ],
      1,
      'A falling hit ratio means entries disappear before they are reused: short TTLs, evictions because the working set outgrew memory, or a key pattern change.',
    ),
    q(
      undefined,
      'What does the "test with the cache switched off" tell you?',
      [
        'Whether the cache library has any bugs in it at all',
        'Whether the database can survive the cold path on its own',
        'Whether the Redis server is configured with enough memory',
        'Whether the JSON encoding of products is stable over time',
      ],
      1,
      'If the system only works because the cache absorbs the reads, the cache is load-bearing and you need rate limits, shedding or more capacity for the miss path.',
    ),
  ],
};
