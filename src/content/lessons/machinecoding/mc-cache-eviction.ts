import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcCacheEviction: LessonSource = {
  id: 'mc-cache-eviction',
  title: 'Machine coding: an in-memory cache with pluggable eviction (LRU, LFU, TTL)',
  level: 'Intermediate',
  summary:
    'The canonical "changed requirement" problem: a fixed-capacity cache whose eviction policy can be swapped. A full Java solution with an EvictionPolicy interface, O(1) LRU and LFU, optional TTL with lazy expiry, thread safety, and the extensions reported at Groww and PhonePe (multi-level cache, a different policy).',
  objectives: [
    'Separate storage from eviction with an EvictionPolicy interface so a policy change is a new class',
    'Implement LRU and LFU with O(1) get and put',
    'Add TTL with lazy expiry and make the cache thread-safe with a clear locking story',
    'Extend to a two-level cache and explain the trade-offs an interviewer will probe',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it first. Build `Cache<K,V>` with `get(key)`, `put(key, value)`, `remove(key)`, a fixed capacity, and an eviction policy chosen at construction (start with LRU). Requirements: O(1) operations, evict when full, return `Optional` from `get`. The extension will come at the end: "now support LFU", "now add a per-entry TTL" or "make it thread-safe".',
  sections: [
    {
      heading: 'The problem and why it is the favourite',
      paragraphs: [
        'A cache with eviction appears at Groww (a two-hour round in which the candidate built FIFO eviction and was told it was not enough), at PhonePe (a multi-level cache with a pluggable LFU policy, in memory with no database) and in many other loops. It is popular because it tests several things in a small amount of code: **data-structure choice** (a hash map plus an ordering structure for O(1) operations), **separation of concerns** (the storage and the eviction decision are different responsibilities), **extensibility** (the interviewer changes the policy), and **concurrency** (a shared mutable structure that the follow-up asks you to make thread-safe).',
        'The design decision that decides the round is made in the first ten minutes. If eviction logic is written inside the cache class, a new policy means rewriting the cache. If the cache asks an **`EvictionPolicy`** two questions only, "this key was accessed or inserted" and "which key should be evicted now?", then a new policy is a new class that implements those methods, and the cache does not change. The policy owns the ordering metadata (recency or frequency), the cache owns the key-to-value map and the capacity check.',
        'The data structures, per policy: **LRU** needs recency order with O(1) move-to-front and O(1) remove-oldest, which is a **hash map plus a doubly linked list**, or Java\'s `LinkedHashMap` in access order (fine in real code, but interviewers often forbid it, so be able to write the list by hand, as the earlier LRU lesson showed). **LFU** needs frequency counts and the oldest key among the least frequent: a map from key to frequency and a map from frequency to a **linked set of keys** (insertion-ordered), with a `minFreq` pointer, which gives O(1) for everything.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'The cache below keeps `Map<K, Entry<V>>` for storage and delegates ordering to the policy. `Entry` carries an optional expiry timestamp, and an injected `Clock` makes TTL testable. **TTL uses lazy expiry**: an expired entry is treated as absent when read (and removed then), and also swept occasionally when space is needed, so no background thread is required. A single `ReentrantLock` protects the map and the policy together, because they must change atomically: reading the policy order while another thread modifies the map would break the invariant that the two have the same keys.',
        'The LRU policy uses `LinkedHashSet<K>`, whose iteration order is insertion order: on access, remove the key and add it again to move it to the end; the eviction candidate is the first element. Removal and insertion in a `LinkedHashSet` are O(1). The LFU policy keeps `freq` per key and a `LinkedHashSet` per frequency, plus `minFreq`; on access, it moves the key from bucket `f` to bucket `f + 1` and advances `minFreq` if bucket `f` was the minimum and is now empty; on insert, a new key has frequency 1 and `minFreq` becomes 1; eviction removes the **oldest key in the `minFreq` bucket**, which breaks ties by recency.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Cache.java',
          code: `import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.locks.ReentrantLock;

/** The only two questions the cache ever asks a policy. */
interface EvictionPolicy<K> {
  void onAccess(K key);          // key was read or written
  void onInsert(K key);          // key is new
  void onRemove(K key);          // key left the cache (evicted, expired or removed)
  K evict();                     // choose a victim and forget it; the cache removes it from storage
}

class LruPolicy<K> implements EvictionPolicy<K> {
  private final LinkedHashSet<K> order = new LinkedHashSet<>();       // first = least recently used
  public void onAccess(K key) { order.remove(key); order.add(key); }
  public void onInsert(K key) { order.add(key); }
  public void onRemove(K key) { order.remove(key); }
  public K evict() { K victim = order.iterator().next(); order.remove(victim); return victim; }
}

class LfuPolicy<K> implements EvictionPolicy<K> {
  private final Map<K, Integer> freq = new HashMap<>();
  private final Map<Integer, LinkedHashSet<K>> buckets = new HashMap<>();   // freq -> keys, oldest first
  private int minFreq = 0;

  public void onInsert(K key) { freq.put(key, 1); buckets.computeIfAbsent(1, f -> new LinkedHashSet<>()).add(key); minFreq = 1; }

  public void onAccess(K key) {
    int f = freq.get(key);
    LinkedHashSet<K> bucket = buckets.get(f);
    bucket.remove(key);
    if (bucket.isEmpty()) { buckets.remove(f); if (minFreq == f) minFreq = f + 1; }
    freq.put(key, f + 1);
    buckets.computeIfAbsent(f + 1, x -> new LinkedHashSet<>()).add(key);
  }

  public void onRemove(K key) {
    Integer f = freq.remove(key);
    if (f == null) return;
    LinkedHashSet<K> bucket = buckets.get(f);
    bucket.remove(key);
    if (bucket.isEmpty()) buckets.remove(f);
  }

  public K evict() {
    LinkedHashSet<K> bucket = buckets.get(minFreq);                  // least frequent; oldest within it breaks the tie
    K victim = bucket.iterator().next();
    onRemove(victim);
    return victim;
  }
}

class Cache<K, V> {
  private record Entry<V>(V value, long expiresAtMillis) {                // 0 = never expires
    boolean expired(long now) { return expiresAtMillis != 0 && now >= expiresAtMillis; }
  }

  private final int capacity;
  private final EvictionPolicy<K> policy;
  private final Clock clock;
  private final Map<K, Entry<V>> store = new HashMap<>();
  private final ReentrantLock lock = new ReentrantLock();                 // map and policy must change together

  Cache(int capacity, EvictionPolicy<K> policy, Clock clock) {
    if (capacity <= 0) throw new IllegalArgumentException("Capacity must be positive");
    this.capacity = capacity; this.policy = policy; this.clock = clock;
  }

  Optional<V> get(K key) {
    lock.lock();
    try {
      Entry<V> e = store.get(key);
      if (e == null) return Optional.empty();
      if (e.expired(clock.millis())) { store.remove(key); policy.onRemove(key); return Optional.empty(); }   // lazy expiry
      policy.onAccess(key);
      return Optional.of(e.value());
    } finally { lock.unlock(); }
  }

  void put(K key, V value) { put(key, value, null); }

  void put(K key, V value, Duration ttl) {
    lock.lock();
    try {
      long expires = ttl == null ? 0 : clock.millis() + ttl.toMillis();
      if (store.containsKey(key)) {                                        // update in place: counts as an access
        store.put(key, new Entry<>(value, expires));
        policy.onAccess(key);
        return;
      }
      if (store.size() >= capacity) makeRoom();
      store.put(key, new Entry<>(value, expires));
      policy.onInsert(key);
    } finally { lock.unlock(); }
  }

  private void makeRoom() {
    long now = clock.millis();
    Iterator<Map.Entry<K, Entry<V>>> it = store.entrySet().iterator();     // prefer dropping something already expired
    while (it.hasNext()) {
      var en = it.next();
      if (en.getValue().expired(now)) { it.remove(); policy.onRemove(en.getKey()); return; }
    }
    store.remove(policy.evict());                                          // otherwise ask the policy
  }

  void remove(K key) {
    lock.lock();
    try { if (store.remove(key) != null) policy.onRemove(key); } finally { lock.unlock(); }
  }

  int size() { lock.lock(); try { return store.size(); } finally { lock.unlock(); } }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.time.*;
import java.util.*;

/** Try it: javac Cache.java Demo.java && java Demo */
public class Demo {
  /** A clock we move by hand, so expiry needs no waiting. */
  static class ManualClock extends Clock {
    long now = 0;
    public ZoneId getZone() { return ZoneOffset.UTC; }
    public Clock withZone(ZoneId zone) { return this; }
    public Instant instant() { return Instant.ofEpochMilli(now); }
    public long millis() { return now; }
  }

  static String show(Cache<String, Integer> cache) {
    return "a=" + cache.get("a").orElse(null) + " b=" + cache.get("b").orElse(null) + " c=" + cache.get("c").orElse(null);
  }

  public static void main(String[] args) {
    ManualClock clock = new ManualClock();

    Cache<String, Integer> lru = new Cache<>(2, new LruPolicy<>(), clock);
    lru.put("a", 1);
    lru.put("b", 2);
    lru.get("a");                          // a was used most recently, so b is the oldest
    lru.put("c", 3);                       // full: the least recently used key (b) is evicted
    System.out.println("LRU  " + show(lru));

    Cache<String, Integer> lfu = new Cache<>(2, new LfuPolicy<>(), clock);
    lfu.put("a", 1);
    lfu.put("b", 2);
    lfu.get("a");
    lfu.get("a");                          // a has been used three times, b once
    lfu.put("c", 3);                       // the least frequently used key (b) is evicted
    System.out.println("LFU  " + show(lfu));

    Cache<String, String> sessions = new Cache<>(2, new LruPolicy<>(), clock);
    sessions.put("session", "token", Duration.ofSeconds(30));
    System.out.println("TTL  at 0s:  " + sessions.get("session").orElse("gone"));
    clock.now += 31_000;                   // move the clock 31 seconds
    System.out.println("TTL  at 31s: " + sessions.get("session").orElse("gone") + ", size now " + sessions.size());
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Capacity 2: LRU versus LFU on the same sequence',
        steps: [
          'Sequence: `put(A)`, `put(B)`, `get(A)`, `put(C)`. With **LRU**: after `put(A)`, `put(B)` the order is A, B. `get(A)` moves A to the end, so the order is B, A. `put(C)` finds the cache full and evicts the first key, **B**. The cache holds A and C.',
          'The same sequence with **LFU**: A and B both start at frequency 1 (`minFreq = 1`, bucket 1 holds A then B). `get(A)` moves A to bucket 2, bucket 1 now holds only B. `put(C)` evicts the oldest key of bucket `minFreq = 1`, which is **B**. Both policies agree here.',
          'Continue with `get(C)` and `put(D)`. **LRU:** the order was A, C, and reading C leaves it A, C, so A is the least recently used and **A is evicted**. **LFU:** A has frequency 2 and C now also has frequency 2 (insert plus one get), so `minFreq` is 2, both are in the same bucket with A older, and **A is evicted** too. The policies still agree, because nothing has made one key clearly more popular than the other.',
          'The divergence appears when a hot key goes quiet: key X read 100 times last hour has a high LFU frequency and survives, while LRU drops it as soon as newer keys arrive. This is the classic trade-off: LFU protects long-term popularity, and LRU adapts quickly to a changing working set.',
          'For the extension "now support LFU" the only change is `new Cache<>(2, new LfuPolicy<>(), clock)`. The `Cache` class is untouched, and the policy tests are separate from the cache tests.',
          'TTL: `put(X, v, 5s)` stores an expiry. At t = 6s `get(X)` finds the entry expired, removes it from the store and from the policy, and returns empty. No thread was needed. With a fake clock that the test advances by hand, this behaviour is deterministic.',
        ],
      },
    },
    {
      heading: 'The extensions interviewers actually ask',
      paragraphs: [
        '**"Make it thread-safe."** The solution already uses one `ReentrantLock`, which is correct and simple, and it limits throughput to one operation at a time. Be ready to discuss alternatives. **Lock striping** (several segments, each with its own lock and policy) allows parallelism, at the price that eviction becomes per-segment (approximate global LRU), which is how `ConcurrentHashMap`-based caches like Caffeine make trade-offs. Note that **`get` mutates the policy** (recency or frequency), so even reads need the write lock, and that is why real libraries buffer access events and apply them asynchronously. Mention `ConcurrentHashMap.compute` for atomic per-key updates and explain why it alone is not enough here: the policy structure is shared.',
        '**"Add a multi-level cache."** Compose, do not rewrite. A `MultiLevelCache` holds a list of `Cache` levels (L1 small and fast, L2 larger). `get` checks L1, then L2, and on an L2 hit **promotes** the entry to L1; `put` writes to L1 and L2 (write-through) or to L1 only with write-back on eviction. Each level has its own policy, which is the payoff for the seam: L1 can be LRU and L2 LFU. Decide what a miss at all levels does: return empty, or call a loader function (a **read-through** cache, taking a `Function<K, V>` in the constructor).',
        '**"What if the value load is slow?"** Two concurrent misses for the same key both call the loader, wasting work (a stampede). The fix is per-key loading: store a `CompletableFuture<V>` (or a lock per key) so that one thread loads while the others wait for the same result, and remove the entry if loading fails. This is the single-flight idea from the cache patterns lesson, and it is a good thing to mention even if you do not implement it.',
        '**Smaller follow-ups** to be ready for: statistics (hits, misses and the hit ratio, with `AtomicLong`), a removal listener for evictions, a **maximum weight** instead of a count (entries of different sizes), and a background sweeper for expired entries (a scheduled executor, with the lock). Each fits cleanly if the policy and storage are separate, and each is a reason not to put eviction logic inside the cache.',
      ],
    },
  ],
  takeaways: [
    'Separate storage from eviction: the cache asks a policy "on access", "on insert", "on remove" and "evict one", so a new policy is a new class.',
    'LRU is a hash map plus an ordering structure (a linked list or LinkedHashSet); LFU is key-to-frequency plus frequency-to-ordered-keys with a minFreq pointer.',
    'Use lazy expiry for TTL with an injected clock, and prefer evicting an already-expired entry before asking the policy.',
    'The map and the policy must change atomically, so guard both with one lock; note that get mutates the policy, so reads need the lock too.',
    'Multi-level caches compose Cache objects with promotion on a lower-level hit, each level with its own policy.',
    'For slow loads, coalesce concurrent misses per key (single-flight) so only one loader call runs.',
  ],
  recall: [
    {
      prompt: 'What two things must the policy interface let the cache do?',
      answer: 'Be told about events (access, insert, remove) so it can track order or frequency, and choose a victim to evict. The cache keeps the map and the capacity; the policy keeps the ordering metadata.',
    },
    {
      prompt: 'How do you get O(1) LFU?',
      answer: 'A map from key to frequency, a map from frequency to an insertion-ordered set of keys, and a minFreq pointer. Access moves a key to the next bucket, and eviction takes the oldest key of the minFreq bucket.',
    },
    {
      prompt: 'How does lazy TTL expiry work, and why is it attractive?',
      answer: 'An entry stores its expiry time; a read that finds it expired removes it and returns empty. No background thread is needed, and an injected clock makes it easy to test.',
    },
    {
      prompt: 'Why does a read need a write lock in an LRU cache?',
      answer: 'Reading updates the recency order in the policy, which is a mutation of shared state. Real caches buffer access events and apply them asynchronously to avoid this contention.',
    },
    {
      prompt: 'How do you build a two-level cache without rewriting the cache?',
      answer: 'Compose Cache instances: check L1 then L2, promote on an L2 hit, write through to both, with a separate policy per level.',
    },
  ],
  exercises: [
    {
      title: 'Add a FIFO policy, hit statistics and a loader',
      prompt:
        'Without editing the `Cache` internals beyond what is needed: (1) add a `FifoPolicy` and a test that shows FIFO and LRU evicting different keys for the same sequence; (2) add hit and miss counters, readable as a hit ratio; (3) add `getOrLoad(key, loader)` where concurrent misses for the same key call the loader once; (4) explain what you would change to avoid one global lock.',
      hints: [
        'FIFO ignores accesses, so onAccess does nothing and evict removes the oldest inserted key.',
        'Counters can be AtomicLong fields incremented inside get.',
        'For single-flight, keep a map of key to CompletableFuture and remove it when loading ends.',
        'Striping splits keys into segments by hash, each with its own lock and policy.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `class FifoPolicy<K> implements EvictionPolicy<K> {
  private final LinkedHashSet<K> order = new LinkedHashSet<>();       // insertion order only
  public void onAccess(K key) { /* accesses do not matter for FIFO */ }
  public void onInsert(K key) { order.add(key); }
  public void onRemove(K key) { order.remove(key); }
  public K evict() { K v = order.iterator().next(); order.remove(v); return v; }
}
// Sequence put(A) put(B) get(A) put(C) with capacity 2: FIFO evicts A (oldest insert); LRU evicts B (A was just read).

// In Cache: statistics
private final AtomicLong hits = new AtomicLong(), misses = new AtomicLong();
// inside get(): on a hit hits.incrementAndGet(); on empty/expired misses.incrementAndGet();
double hitRatio() { long h = hits.get(), m = misses.get(); return h + m == 0 ? 0 : (double) h / (h + m); }

// In Cache: single-flight loading
private final ConcurrentHashMap<K, CompletableFuture<V>> loading = new ConcurrentHashMap<>();

V getOrLoad(K key, Function<K, V> loader) {
  Optional<V> cached = get(key);
  if (cached.isPresent()) return cached.get();
  CompletableFuture<V> mine = new CompletableFuture<>();
  CompletableFuture<V> existing = loading.putIfAbsent(key, mine);        // the first caller registers, others find it
  if (existing != null) return existing.join();                           // wait for the one loader that is running
  try {
    V value = loader.apply(key);
    put(key, value);
    mine.complete(value);
    return value;
  } catch (RuntimeException e) {
    mine.completeExceptionally(e);
    throw e;
  } finally {
    loading.remove(key);                                                  // a failed load is not cached
  }
}

// Avoiding one global lock: split into N segments by key.hashCode() % N, each with its own lock, store and policy.
// Throughput scales with N; eviction becomes per segment, so global LRU order is approximate.`,
        },
      ],
      explanation:
        'FIFO is a one-class addition because accesses are ignored. Counters use atomics so reads of the statistics need no lock. Single-flight registers one future per key with putIfAbsent, so only the first caller runs the loader and failures are not cached. Lock striping trades exact global eviction order for parallelism.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A cache with LRU, LFU and FIFO policies and TTL, covered by deterministic tests with a fake clock, plus a concurrent stress test that checks the capacity and the policy-store invariant.',
    minutes: 90,
    steps: [
      'Attempt the cache with LRU in 60 minutes without looking at the solution. Write tests first for get, put, update, eviction order and capacity one.',
      'Compare with the solution. Add the LFU and FIFO policies and tests that show a sequence on which the three evict different keys.',
      'Add TTL with an injected `Clock` (a mutable fake in tests). Test lazy expiry and that an expired entry is preferred over a policy victim when making room.',
      'Write a stress test: 16 threads do 100,000 random get and put calls on a capacity of 100. Assert that the size never exceeds 100 and that the policy and store hold the same keys at the end.',
      'Add `getOrLoad` with single-flight and test that 50 concurrent misses on one key call the loader exactly once. Then sketch the lock-striped version.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The cache has capacity 2 and LRU eviction. After this sequence, which key is evicted when C is inserted?',
      [
        'B',
        'A',
        'C',
        'No key is evicted',
      ],
      0,
      'After put(A), put(B), get(A) the recency order is B then A, so B is the least recently used and is evicted when C arrives.',
      `cache.put("A", 1);\ncache.put("B", 2);\ncache.get("A");\ncache.put("C", 3);   // which key is evicted?`,
    ),
    q(
      'Which is better',
      'The interviewer says "now support a different eviction policy". Which design absorbs that best?',
      [
        'An EvictionPolicy interface that the cache calls, with one class per policy',
        'A switch inside the cache class that selects the policy by a string',
        'A subclass of the cache for every policy, each overriding the put method',
        'A boolean flag in the cache that changes the eviction rule at runtime',
      ],
      0,
      'Putting eviction behind an interface lets a new policy be added as a class without touching the cache. Switches, flags and subclasses all force edits to tested code.',
    ),
    q(
      'Spot the bug',
      'Under concurrent use the cache sometimes holds more entries than its capacity. What is the defect?',
      [
        'The size check and the insert are not atomic across threads',
        'The HashMap should be replaced by a TreeMap for the stored entries',
        'The policy should use an ArrayList instead of a LinkedHashSet',
        'The capacity should be a long so that it can hold larger values',
      ],
      0,
      'Two threads can both see size below capacity and both insert. The check and the insert (and the eviction) must happen under the same lock.',
      `void put(K key, V value) {\n  if (store.size() >= capacity) store.remove(policy.evict());\n  store.put(key, value);\n  policy.onInsert(key);\n}   // called from many threads, no lock`,
    ),
    q(
      undefined,
      'Why does LFU keep a set of keys per frequency, ordered by insertion?',
      [
        'To evict the oldest key among those with the lowest frequency in O(1)',
        'To make get calls return the entries in sorted order of their keys',
        'To store the values of the entries in a form that uses less memory',
        'To avoid a lock, since each frequency bucket is updated separately',
      ],
      0,
      'The least frequent bucket identifies the candidates, and insertion order inside it breaks ties by age. Both lookups and moves between buckets are O(1).',
    ),
    q(
      undefined,
      'A key with a TTL is read after it has expired. What should get do?',
      [
        'Remove the entry from the store and the policy, and return empty',
        'Return the stale value and refresh the TTL on every access',
        'Throw an exception, so that the caller knows the entry has expired',
        'Keep the entry but return null until the sweeper thread removes it',
      ],
      0,
      'Lazy expiry treats an expired entry as absent and cleans it up on read, keeping the map and policy consistent without any background thread.',
    ),
    q(
      undefined,
      'Two threads miss on the same key and both call a slow loader. What pattern prevents the duplicate load?',
      [
        'Single-flight: one in-flight future per key, others wait for it',
        'Increase the capacity of the cache so that the key is never evicted again',
        'Add a longer TTL to the cached value so that misses become less frequent',
        'Catch the second loader call and discard the result when it completes',
      ],
      0,
      'Registering one future per key means only the first caller loads, while later callers join the same result, so the slow call runs once.',
    ),
  ],
};
