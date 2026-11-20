import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const redisCacheAside: LessonSource = {
  id: 'mk-redis-cache-aside',
  title: 'Caching hot reads with Redis: cache-aside, TTLs, invalidation and failing open',
  level: 'Intermediate',
  summary:
    'Put Redis in front of product reads without making them wrong: the cache-aside pattern, what to cache and what not to, TTL with jitter, invalidating on write, negative caching, failing open when Redis is down, and the measurement that tells you whether a cache is worth having at all.',
  objectives: [
    'Implement cache-aside as a decorator around the catalog store, with JSON values and key naming',
    'Choose a TTL, add jitter, and invalidate after the database commit',
    'Cache "not found" briefly and fail open when the cache is unavailable',
    'Measure before and after, and explain when a cache does not help',
  ],
  sections: [
    {
      heading: 'Measure first: a cache is a trade, not a free speedup',
      paragraphs: [
        'A cache stores the answer to an expensive question near the asker so the question is not asked again. It trades **freshness and simplicity** for **speed and load reduction**, and the trade is only worth making when the question is genuinely expensive or genuinely frequent. Before writing any caching code, measure the thing you want to speed up.',
        'We did. A product lookup by primary key from the Go service to PostgreSQL, both on one machine, took about **358 microseconds**. The same lookup served from Redis took about **350 microseconds**. They are the same, because on a local network both are dominated by a single round trip and a trivial lookup. Caching that query bought nothing locally. It earns its keep when the database query is **expensive** (a join, an aggregate, a ranked search), when the database is **far away or busy** (a remote database at 1 to 2 ms per round trip, contention under load), or when the same data is read **so often** that you need to protect the database from the volume rather than speed up one read.',
        'So the order of work is: define the target (for example "product page p95 under 50 ms at 500 requests per second"), measure the current number under load, find what dominates, and cache only that. The load test in phase 8 is where the marketplace will prove a cache pays; this lesson builds it correctly so it is ready. A useful rule: **cache the reads that are hot, slow and tolerant of being a little stale**. Product detail pages fit. A buyer\'s cart total or the stock count at checkout does not, because they must be exactly right.',
      ],
    },
    {
      heading: 'Cache-aside, written as a decorator',
      paragraphs: [
        '**Cache-aside** (or lazy loading) is the simplest and most common pattern: the application manages the cache. On a read it asks the cache first. On a **hit** it returns the value. On a **miss** it loads from the database, stores the result in the cache with an expiry, and returns it. On a write it changes the database and then removes the cached entry so the next read reloads fresh data. The database never knows the cache exists.',
        'In Go this fits neatly as a **decorator**: `cache.Cached` embeds the `Catalog` interface (so it inherits every method) and overrides only `Get`, `Update`, `SetPrice` and `Delete`. `main` wraps the real store in it when `MARKET_REDIS_ADDR` is set, and the handlers do not change, because they only see the interface. Search and list stay uncached on purpose: their keys would multiply (every query and page) and the data changes constantly.',
        'Some practical rules. Use **descriptive keys** with a namespace, `product:<id>`, so you can find and delete them. Store **JSON** (readable in `redis-cli`, easy to evolve), and treat a value that fails to decode as a miss and overwrite it, so a format change cannot wedge the cache. Never cache anything personal under a key that another user could hit. And remember Redis is single-threaded per command and fast, but it is still a network call; do not make ten of them per request.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/cache/cache.go',
          code: `type Cached struct {
	Catalog               // the real store; every method not overridden passes straight through
	RDB    *redis.Client
	TTL    time.Duration  // how long a product may be served from the cache
	NegTTL time.Duration  // how long "does not exist" is remembered
	Log    *slog.Logger
	Stats  Stats
	loads  singleflight.Group
}

func (c *Cached) Get(ctx context.Context, id string) (catalog.Product, error) {
	raw, err := c.RDB.Get(ctx, key(id)).Result()
	switch {
	case err == nil: // hit
		if raw == notFound {
			return catalog.Product{}, catalog.ErrNotFound
		}
		var p catalog.Product
		if json.Unmarshal([]byte(raw), &p) == nil {
			return p, nil
		}
	case errors.Is(err, redis.Nil): // miss
	default: // Redis is down or slow: fail open and read the database
		c.Log.Warn("cache read failed", "err", err)
	}
	// ...load from the database, fill the cache with jitter(TTL), return...
}`,
        },
      ],
      walkthrough: {
        title: 'Two reads and an update of the same product',
        steps: [
          'First read of `p1`: `GET product:p1` returns `redis.Nil`, a **miss**. The decorator loads the row from PostgreSQL, stores the JSON with a TTL of about five minutes, and returns it.',
          'Second read: `GET product:p1` finds the JSON, decodes it, and returns it without touching the database. The test confirms five reads cost one database load and four hits.',
          'A seller changes the price. `Update` runs against PostgreSQL first, in its transaction, and only **after it succeeds** deletes `product:p1`.',
          'The next read misses again, loads the new price from the database and refills the cache, so buyers see the new price immediately, not after the TTL.',
          'If the delete call itself fails (Redis blip), the old entry stays, but it still **expires on its own** within the TTL, so staleness has a bound. That is why every entry gets a TTL even though we invalidate.',
        ],
      },
    },
    {
      heading: 'TTL, jitter, invalidation order and negative caching',
      paragraphs: [
        'The **TTL** is your safety net and your staleness budget. Pick it from the business rule, not from habit: if a price may be wrong for at most five minutes, the TTL is five minutes, and explicit invalidation shortens that to near zero in the normal case. Add **jitter**, a random plus or minus ten percent, because entries filled at the same moment (after a deploy, after a flush) would otherwise all expire at the same moment and send a wave of misses to the database together. The test pins the jitter inside that band.',
        '**Invalidate after the database commit, not before.** If you delete the cache entry first and then update the database, a concurrent reader can miss, read the old row, and refill the cache with the old value just before your update commits, leaving stale data until the TTL. Deleting after the commit narrows that window to almost nothing. It is not zero (a reader that loaded the old row before the commit can still write it back after your delete), which is exactly why the TTL exists. Caches are **eventually** consistent; design the user experience, and the TTL, around that.',
        'Cache **absence** too. A request for `/products/some-bad-id` always misses, and a scanner or a broken link can send thousands per second, each one reaching PostgreSQL. Storing a short-lived marker (`!`) for "not found", with a TTL of fifteen seconds, absorbs that traffic. Keep it short, because a product created a moment later must become visible quickly (and a create should not need to know about it).',
        'Finally, **fail open**. Redis is a performance feature, not a dependency of correctness. If a cache read or write errors, log it, count it, and fall back to the database. The test points the cache at a port where nothing listens and checks that reads still succeed. The cost of failing open is that during a Redis outage the database sees the full load, so the cache must not be the only thing keeping the database alive without a plan (rate limits and load shedding come in phase 8).',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not cache what must be exact',
        body: 'Stock at checkout, balances, order state and anything that gates money must be read from the source of truth inside the transaction that acts on it. A cached value there is a race you will ship. Use the cache to make browsing fast and let the transactional path ignore it.',
      },
    },
  ],
  takeaways: [
    'Measure first: caching a trivial primary-key lookup on a local database gained nothing (358 vs 350 microseconds); cache expensive, hot, stale-tolerant reads.',
    'Cache-aside: read the cache, on a miss load and fill with a TTL, on a write change the database then delete the entry.',
    'Implement it as a decorator over the catalog interface so handlers do not change; cache single entities, not every list or search.',
    'Always set a TTL, add plus or minus ten percent jitter, invalidate after the commit, and remember the staleness window is bounded by the TTL.',
    'Cache not-found briefly, never cache what gates money, and fail open so a cache outage degrades speed, not correctness.',
  ],
  recall: [
    {
      prompt: 'Describe cache-aside in three sentences.',
      answer: 'Read: check the cache, and on a miss load from the database and store with a TTL. Write: update the database, then delete the cached entry. The database never depends on the cache.',
    },
    {
      prompt: 'Why add jitter to TTLs?',
      answer: 'Entries filled together expire together, which sends a wave of misses to the database at once. Random plus or minus ten percent spreads the expiries out.',
    },
    {
      prompt: 'Why invalidate after the database commit rather than before?',
      answer: 'Deleting first lets a concurrent reader refill the cache with the old row before your update commits. Deleting after narrows that window, and the TTL bounds what remains.',
    },
    {
      prompt: 'What does fail open mean for a cache?',
      answer: 'If Redis errors or is down, log and count it and read the database instead, so an outage makes reads slower but not wrong or failing.',
    },
  ],
  exercises: [
    {
      title: 'Cache the category listing with a version key',
      prompt:
        'The `GET /products?category=` list changes whenever any product in the category changes, so deleting one key is not enough. Implement a **version key** scheme: store `catver:<category>` (an integer), build list keys as `list:<category>:<version>`, cache the JSON list for 60 seconds, and make every write to a product increment its category\'s version with `INCR`. Show with a test that a write makes the next list read reload, and that two reads with no write in between hit the database once.',
      hints: [
        'Reading the version is one `GET` (treat `redis.Nil` as 0); the list key is built from it, so old lists simply stop being read.',
        '`INCR` is atomic and creates the key at 1 if missing; you never need to delete the old list keys because they expire by TTL.',
        'In the test count database calls with a fake inner store, as in the other cache tests.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/cache/versioned.go',
          code: `// listKey builds a cache key that changes whenever the category's version changes.
func (c *Cached) listKey(ctx context.Context, category string) string {
	v, err := c.RDB.Get(ctx, "catver:"+category).Int64()
	if err != nil { // redis.Nil (never bumped) or an outage: version 0
		v = 0
	}
	return fmt.Sprintf("list:%s:%d", category, v)
}

// bump invalidates every cached list of the category at once, without finding or deleting them.
func (c *Cached) bump(ctx context.Context, category string) {
	if err := c.RDB.Incr(ctx, "catver:"+category).Err(); err != nil {
		c.Stats.Errors.Add(1)
		c.Log.Warn("cache version bump failed", "category", category, "err", err)
	}
}`,
        },
      ],
      explanation:
        'Instead of hunting down every key that might contain a changed product, you change the name under which fresh lists are stored. Stale lists become unreachable and expire by themselves, so invalidation is one atomic INCR.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A Redis cache-aside decorator in your marketplace for product reads with jitter, invalidation after commit, negative caching and fail-open behaviour, proven by tests against a real Redis and a measured before-and-after latency table.',
    minutes: 90,
    steps: [
      'Start Redis (or Valkey) with Docker Compose and write `cache.Cached` embedding the `Catalog` interface, overriding `Get`, `Update`, `SetPrice` and `Delete`.',
      'Write the tests with a counting fake database: five reads cause one load, a missing id is loaded once, `SetPrice` invalidates, and a dead Redis address still returns the product.',
      'Wire it in `main` behind `MARKET_REDIS_ADDR` so the cache is optional, and print hit and miss counters in a log line every minute.',
      'Measure the primary-key lookup with and without the cache on your machine, then measure a deliberately expensive query (a join with a sort) the same way, and write both tables in `CACHING.md`.',
    ],
  },
  quiz: [
    q(
      undefined,
      'On a local setup, a primary-key lookup takes about 358 microseconds from PostgreSQL and 350 from Redis. What does this tell you?',
      [
        'Redis is broken because it should always be ten times faster',
        'Caching that query gains nothing here, so measure before caching',
        'PostgreSQL has an internal cache that makes it equal to Redis',
        'The Go driver for Redis is slower than the one for PostgreSQL',
      ],
      1,
      'Both are dominated by one round trip. A cache pays off for expensive queries, distant or busy databases, or sheer volume.',
    ),
    q(
      undefined,
      'A seller updates a price. In which order should the code run?',
      [
        'Delete the cache entry, then update the database row after',
        'Update the database and commit, then delete the cache entry',
        'Update the cache entry only and write the row back later',
        'Update both at the same time in two parallel goroutines',
      ],
      1,
      'Deleting after the commit leaves almost no window for a reader to put the old row back in the cache.',
    ),
    q(
      undefined,
      'Thousands of requests ask for a product id that does not exist. How does the lesson protect the database?',
      [
        'Return a 500 for the ids so clients stop asking at once',
        'Store a short-lived not-found marker in the cache for the id',
        'Block the client address after the first failed request',
        'Create an empty product row for each id that is requested',
      ],
      1,
      'Negative caching with a short TTL absorbs the traffic while letting a newly created product appear quickly.',
    ),
    q(
      'Spot the bug',
      'Which problem does this Get have when Redis is unreachable?',
      [
        'It never stores anything in the cache after a database load',
        'It returns the product from the cache without checking TTL',
        'It fails the whole request because a cache error is returned',
        'It loads from the database twice for every request it sees',
      ],
      2,
      'A cache error should fail open: log it and fall back to the database. Returning the error turns a performance feature into an outage.',
      `func (c *Cached) Get(ctx context.Context, id string) (catalog.Product, error) {
	raw, err := c.RDB.Get(ctx, "product:"+id).Result()
	if err != nil && !errors.Is(err, redis.Nil) {
		return catalog.Product{}, err
	}
	if err == nil {
		var p catalog.Product
		json.Unmarshal([]byte(raw), &p)
		return p, nil
	}
	return c.Catalog.Get(ctx, id)
}`,
    ),
    q(
      undefined,
      'Which read is a poor candidate for caching?',
      [
        'The stock count read inside the checkout transaction itself',
        'A product detail page that is viewed thousands of times a day',
        'A list of category names that changes about once per month',
        'A seller profile shown beside each product on its page',
      ],
      0,
      'Anything that gates money must be read exactly, inside the transaction that acts on it, never from a possibly stale cache.',
    ),
    q(
      undefined,
      'Why does every cache entry get a TTL even though writes invalidate it?',
      [
        'Redis refuses to store keys that have no expiry at all',
        'TTLs make Redis lookups faster than keys without expiry',
        'Invalidation can fail, and the TTL bounds how stale it gets',
        'The TTL prevents the database from ever being queried again',
      ],
      2,
      'If the delete fails or a refill races with a write, the TTL guarantees the entry cannot stay wrong forever.',
    ),
  ],
};
