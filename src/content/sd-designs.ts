import type { ExtraLesson } from './extra';

/** Worked designs from the system design primer's interview question list. */
export const sdDesignLessons: ExtraLesson[] = [
  // ----------------------------------------------------------------- Pastebin
  {
    trackId: 'design',
    after: 'design-url-shortener',
    lesson: {
      id: 'design-pastebin',
      title: 'Worked design: Pastebin',
      minutes: 24,
      level: 'Advanced',
      summary:
        'Store and share text snippets: split metadata from content, generate short keys, expire old pastes and keep analytics off the read path.',
      objectives: [
        'Separate small metadata from large content and choose a store for each',
        'Generate collision-resistant short keys',
        'Handle expiry and analytics without slowing reads',
      ],
      sections: [
        {
          heading: 'Requirements and numbers',
          paragraphs: [
            'Use cases: a user pastes text and gets a short URL; anyone with the link reads it; pastes can expire; the service reports page views per paste. Assume 1 million new pastes a day, a 5:1 read-to-write ratio and an average paste of 10 KB.',
            'That is about 12 writes per second and 58 reads per second on average. Content grows by about 10 GB a day, roughly 3.65 TB a year, while the metadata (about 100 bytes a row) is only about 36 GB a year. Traffic is modest; storage is the real size problem, and the two kinds of data have very different needs.',
          ],
        },
        {
          heading: 'The design',
          paragraphs: [
            'Keep **metadata** (short key, created time, expiry, content location) in a relational table: small, queried by key, easy to expire. Keep **content** in object storage, keyed by the short key: cheap, durable and built for large blobs. The database stays small and fast and the blobs never go through it.',
            'The write path: the web server generates a unique key, writes the blob to object storage, then inserts the metadata row. The read path: look up the key in a cache, fall back to the row, then fetch the blob (or serve it through a CDN). Generate the key randomly (seven base62 characters give 3.5 trillion values) and rely on the primary key to reject the rare collision, then retry. Hashing the user and time works too but needs the same collision handling.',
            'Expire lazily on read (a missing or expired row returns 404) and run a background sweeper that deletes expired rows and blobs. Record page views by writing an access log or event and aggregate in a batch job, so counting never slows a read.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'pastes.sql',
              code: `CREATE TABLE pastes (
    code        varchar(10) PRIMARY KEY,           -- 7 random base62 characters
    blob_path   text        NOT NULL,              -- key of the content in object storage
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz
);
CREATE INDEX idx_pastes_expiry ON pastes (expires_at) WHERE expires_at IS NOT NULL;`,
            },
            {
              lang: 'java',
              file: 'pastes/PasteService.java',
              code: `private static final String ALPHABET =
        "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
private final SecureRandom random = new SecureRandom();

String newCode() {
    var sb = new StringBuilder(7);
    for (int i = 0; i < 7; i++) sb.append(ALPHABET.charAt(random.nextInt(62)));
    return sb.toString();
}

String create(String text, Duration ttl) {
    for (int attempt = 0; attempt < 5; attempt++) {
        String code = newCode();
        try {
            metadata.insert(code, "pastes/" + code, Instant.now().plus(ttl));   // PK rejects a duplicate
            blobs.put("pastes/" + code, text);
            return code;
        } catch (DuplicateKeyException collision) {
            // extremely rare: generate another code
        }
    }
    throw new IllegalStateException("could not allocate a paste code");
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why store paste content in object storage instead of the database?',
          options: [
            'Databases cannot store text',
            'Content is large and read whole; object storage is cheaper and scales for blobs, keeping the database small and fast',
            'Object storage supports joins',
            'It avoids the need for keys',
          ],
          answer: 1,
          explanation:
            'Splitting metadata from content lets each live in the system built for it: rows in a database, blobs in object storage.',
        },
        {
          question: 'How should page-view analytics be collected?',
          options: [
            'Update a counter row synchronously on every read',
            'Log or publish an event and aggregate it asynchronously, off the read path',
            'Ask the user to report views',
            'Not at all',
          ],
          answer: 1,
          explanation:
            'A synchronous counter turns every cheap read into a write and a contention point. Batch aggregation keeps reads fast.',
        },
      ],
      takeaways: [
        'Split small metadata (database) from large content (object storage).',
        'Random keys plus a unique constraint and retry are simple and safe.',
        'Expire lazily and sweep in the background; keep analytics asynchronous.',
      ],
      exercises: [
        {
          title: 'Scale it 100x',
          prompt:
            'Traffic grows 100 times: about 1,200 writes and 5,800 reads per second. List **what breaks first** and the change you would make for each of: the database, the object store, popular pastes, and key generation.',
          hints: [
            'Reads dominate, and a few pastes are far more popular than the rest.',
            'The metadata table is small but the request rate is high.',
            'Random key generation scales without coordination.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `Database       read replicas for metadata lookups and a cache in front; partition by code if the table grows large
Object store   already scales; put a CDN in front so popular blobs never reach the origin
Hot pastes     cache metadata and content (LRU) and let the CDN absorb viral links
Key generation unchanged: random codes need no coordination; watch the collision rate as the key space fills`,
            },
          ],
          explanation:
            'The read path gets all the new capacity: cache, replicas and CDN. Writes are still a trickle by comparison.',
        },
      ],
    },
  },

  // ---------------------------------------------------------------- Twitter timeline
  {
    trackId: 'design',
    after: 'design-pastebin',
    lesson: {
      id: 'design-twitter-timeline',
      title: 'Worked design: a social media timeline',
      minutes: 28,
      level: 'Advanced',
      summary:
        'Fan-out on write versus fan-out on read, the hybrid for accounts with millions of followers, and how search sits beside the timeline.',
      objectives: [
        'Compare fan-out on write with fan-out on read',
        'Design a hybrid that handles celebrity accounts',
        'Estimate timeline write amplification',
      ],
      sections: [
        {
          heading: 'Requirements and the amplification problem',
          paragraphs: [
            'Use cases: a user posts a short message; a user reads a home timeline of recent posts from people they follow; users search posts. Assume 100 million daily active users, 500 million posts a day (about 5,800 per second) and about a billion timeline reads a day (about 11,600 per second).',
            'The home timeline is the hard part. If the average user has 200 followers, every post must reach 200 timelines: about 1.2 million timeline inserts a second. This **write amplification** is the central trade-off of the design.',
          ],
        },
        {
          heading: 'Fan-out on write, on read, and the hybrid',
          paragraphs: [
            '**Fan-out on write (push)**: when a post is created, a worker inserts its id into each follower\'s precomputed timeline, stored as a capped list in Redis. Reading a timeline is one fast lookup. The cost is the write amplification, and a user with 30 million followers makes one post cost 30 million inserts.',
            '**Fan-out on read (pull)**: store only the post; when a user opens the timeline, fetch recent posts from everyone they follow and merge them. Writes are cheap, reads are expensive and slow.',
            'The practical answer is a **hybrid**: push for normal accounts, pull for celebrities. At read time load the precomputed list, fetch recent posts from the few celebrities the user follows, and merge by time. Use time-ordered ids (Snowflake style) so merging is just a sort on the id.',
            'Posts go through a queue so fan-out is asynchronous and the author gets an immediate response. Search is a separate pipeline: a consumer indexes each post into a search engine, so search is slightly behind the timeline, which is acceptable.',
          ],
          code: [
            {
              lang: 'java',
              file: 'timeline/FanOutWorker.java',
              code: `private static final int CELEBRITY_THRESHOLD = 100_000;
private static final int TIMELINE_LENGTH = 800;

void onPost(Post post) {
    List<Long> followers = graph.followersOf(post.authorId());
    if (followers.size() > CELEBRITY_THRESHOLD) {
        return;                                          // pulled at read time instead
    }
    for (long follower : followers) {
        String key = "timeline:" + follower;
        redis.opsForList().leftPush(key, String.valueOf(post.id()));
        redis.opsForList().trim(key, 0, TIMELINE_LENGTH - 1);   // keep only the newest 800 ids
    }
}

List<Post> homeTimeline(long userId, int limit) {
    var ids = new ArrayList<>(redis.opsForList().range("timeline:" + userId, 0, limit - 1));
    ids.addAll(posts.recentIdsFrom(graph.celebritiesFollowedBy(userId), limit));   // pull side
    return posts.load(ids.stream().map(Long::valueOf).sorted(Comparator.reverseOrder()).limit(limit).toList());
}`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Store ids, not posts',
            body: 'Timelines hold post ids only. A post is stored once and fetched through a cache, so editing or deleting it does not mean touching millions of lists.',
          },
        },
      ],
      quiz: [
        {
          question: 'What is the main drawback of fan-out on write?',
          options: [
            'Reading a timeline becomes slow',
            'Write amplification: one post by an account with many followers causes millions of inserts',
            'It cannot use a cache',
            'It loses posts',
          ],
          answer: 1,
          explanation:
            'The work moves to the write path and scales with follower count, which is unacceptable for the biggest accounts.',
        },
        {
          question: 'Why use a hybrid approach?',
          options: [
            'To avoid queues',
            'Push is cheap for normal accounts but impractical for celebrities, so celebrity posts are merged in at read time',
            'To remove the need for a database',
            'To make search real-time',
          ],
          answer: 1,
          explanation:
            'Each strategy is best for one population. The hybrid assigns each account to the cheaper one.',
        },
      ],
      takeaways: [
        'Push (fan-out on write) makes reads fast and writes expensive; pull does the opposite.',
        'Use push for normal accounts and pull for celebrities, merged by time-ordered ids.',
        'Fan out asynchronously through a queue and store ids, not copies of posts.',
      ],
      exercises: [
        {
          title: 'Count the inserts',
          prompt:
            'Average followers per account is 200 and there are 5,800 posts per second. (a) How many timeline inserts per second does fan-out on write cause? (b) If the 1,000 largest accounts (average 5 million followers) post once a day each, how many extra inserts would pushing those cause, and why does that justify the hybrid?',
          hints: [
            'Multiply posts per second by followers.',
            'Spread the celebrity posts over a day and compare to the normal load.',
            'Think about burst size, not just the daily total.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `(a) 5,800 x 200 = 1,160,000 inserts per second

(b) 1,000 accounts x 5,000,000 followers = 5,000,000,000 inserts per day = ~58,000 per second on average.
    That is only about 5% of (a) on average, but each single post is a burst of 5 million inserts
    that delays other fan-out work and makes that post appear late to some followers.
    Skipping the push for these accounts and merging at read time removes the bursts
    for the price of a few extra reads per timeline.`,
            },
          ],
          explanation:
            'The average cost looks tolerable, but the burst and the latency are what make the hybrid worthwhile.',
        },
      ],
    },
  },

  // ---------------------------------------------------------------- Web crawler
  {
    trackId: 'design',
    after: 'design-twitter-timeline',
    lesson: {
      id: 'design-web-crawler',
      title: 'Worked design: a web crawler',
      minutes: 26,
      level: 'Advanced',
      summary:
        'A URL frontier with politeness, de-duplication, parsing and storage: how to crawl a billion pages a month without hammering anyone or looping forever.',
      objectives: [
        'Design a URL frontier with priority and per-host politeness',
        'De-duplicate URLs and page content at scale',
        'Handle crawler traps, robots.txt and freshness',
      ],
      sections: [
        {
          heading: 'Requirements and the pipeline',
          paragraphs: [
            'Use cases: crawl pages starting from seeds, extract text and links, store them for a search index, and revisit pages to keep them fresh. Assume a billion pages a month, about 400 pages a second, with an average of 100 KB of compressed text each: about 100 TB a month.',
            'The pipeline: a **frontier** of URLs to visit feeds **fetchers**; each fetched page goes to a **parser** that extracts text and links; links pass a **de-duplication** check and return to the frontier; the content goes to a document store and an **indexer** that builds the search index. Components are decoupled with queues so each stage scales on its own.',
          ],
        },
        {
          heading: 'Frontier, politeness and de-duplication',
          paragraphs: [
            'The frontier is more than a queue. It needs **priority** (important or frequently changing pages first) and **politeness**: never fetch from one host faster than it can bear, and obey `robots.txt` and its crawl delay. A common design keeps one queue per host (partitioned by a hash of the host across crawler machines) plus a scheduler that releases a host\'s next URL only after its delay has passed.',
            'Avoid repeated work in two places. **URL de-duplication** checks whether a URL was already seen, using a hash set, or a Bloom filter when the set is too big for memory and an occasional false positive is acceptable. **Content de-duplication** compares page hashes (or a similarity hash) so identical pages at different URLs are stored once.',
            'The web is hostile: **crawler traps** such as infinite calendars or session-id URLs generate endless links. Limit crawl depth and URLs per host, normalise URLs (strip tracking and session parameters) and watch for patterns. Cache DNS lookups, because resolution would otherwise dominate fetch time. Set freshness by revisiting pages according to how often they change.',
          ],
          code: [
            {
              lang: 'java',
              file: 'crawler/HostScheduler.java',
              code: `final class HostScheduler {
    private final Map<String, Instant> nextAllowed = new ConcurrentHashMap<>();

    /** Returns true if this host may be fetched now, and reserves the next slot. */
    boolean tryAcquire(String host, Duration crawlDelay, Instant now) {
        boolean[] granted = {false};
        nextAllowed.compute(host, (h, next) -> {
            if (next == null || !now.isBefore(next)) {
                granted[0] = true;
                return now.plus(crawlDelay);       // the host must wait before the next request
            }
            return next;
        });
        return granted[0];
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why does a crawler keep a separate queue per host?',
          options: [
            'To store pages by language',
            'To enforce politeness: limit the request rate to each host and respect its crawl delay',
            'To sort URLs alphabetically',
            'To avoid DNS lookups',
          ],
          answer: 1,
          explanation:
            'Per-host queues let the scheduler space out requests to each site, so the crawler does not behave like an attack.',
        },
        {
          question: 'When is a Bloom filter useful in a crawler?',
          options: [
            'To rank pages',
            'To test whether a URL was probably seen before using little memory, accepting rare false positives',
            'To parse HTML',
            'To resolve DNS',
          ],
          answer: 1,
          explanation:
            'It answers "seen before?" compactly. A false positive only means skipping a URL, a cheap error for a crawler.',
        },
      ],
      takeaways: [
        'The frontier needs priority and per-host politeness, and respects robots.txt.',
        'De-duplicate URLs (hash set or Bloom filter) and content (hashes).',
        'Defend against crawler traps with depth limits, normalisation and per-host caps.',
      ],
      exercises: [
        {
          title: 'Spot the trap',
          prompt:
            'The crawler keeps fetching `example.com/calendar?month=2031-04`, then `2031-05`, forever. List three concrete safeguards that would stop it, and say where in the pipeline each one lives.',
          hints: [
            'One limit can be on how deep a path of links goes from a seed.',
            'Another can be on how many URLs one host may contribute.',
            'A third can look for URL patterns that repeat.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `1. Depth limit            - parser/frontier: drop links more than N hops from the seed
2. Per-host URL budget    - frontier: cap total URLs accepted per host per crawl
3. URL normalisation and pattern detection - de-duplication stage: collapse parameterised URLs and
                             stop following a pattern that only differs by an incrementing value`,
            },
          ],
          explanation:
            'No single rule catches every trap, so layers are used. Each is cheap and each runs where the URL is first seen.',
        },
      ],
    },
  },

  // ---------------------------------------------------------------------- Mint
  {
    trackId: 'design',
    after: 'design-web-crawler',
    lesson: {
      id: 'design-mint',
      title: 'Worked design: a personal finance aggregator',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Pull transactions from many banks, categorise them, track budgets and alert users: a design dominated by ingestion, per-user partitioning and batch aggregation.',
      objectives: [
        'Design ingestion from unreliable external sources with queues',
        'Partition transactional data by user',
        'Categorise transactions and check budgets asynchronously',
      ],
      sections: [
        {
          heading: 'Requirements and numbers',
          paragraphs: [
            'Use cases: a user links bank accounts; the service pulls transactions, categorises them (food, rent, travel), shows spending by category and alerts when a budget is exceeded. Assume 10 million users, 30 million linked accounts and about 5 billion transactions a month.',
            'That is about 2,000 transaction writes a second and, at roughly 50 bytes each, about 250 GB a month, 3 TB a year. Reads are far fewer (people check a few times a day). This is a **write-heavy, ingestion-bound** system, and everything that touches a bank is slow and unreliable.',
          ],
        },
        {
          heading: 'The design',
          paragraphs: [
            'An **account service** stores links and credentials (encrypted, with strict access). An **ingestion service** enqueues one extraction task per account and a worker pool calls the bank API with timeouts, retries and backoff; failures are expected and must not block other users. Fetched transactions are written to the database and an event is published for each batch.',
            'Partition transactions **by user id**: almost every query is "this user\'s transactions", so each is single-shard, and users are independent. A **category service** maps each seller to a category from a rule table, with per-user overrides taking priority, and unknown sellers go to "uncategorised" for later review.',
            'A **budget service** consumes the transaction events, keeps running monthly totals per user and category, and publishes an alert when a total crosses the budget. Heavier reports (monthly summaries, trends) are computed by a batch job over the transaction table rather than on demand. Reads are served from cached, precomputed totals.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'mint.sql',
              code: `CREATE TABLE transactions (
    user_id      uuid        NOT NULL,        -- shard key
    id           uuid        NOT NULL,
    account_id   uuid        NOT NULL,
    posted_at    timestamptz NOT NULL,
    seller       text        NOT NULL,
    category     text        NOT NULL DEFAULT 'uncategorised',
    amount_cents bigint      NOT NULL,
    PRIMARY KEY (user_id, posted_at, id)
);

-- Monthly spend per category for one user (single shard):
SELECT category, sum(amount_cents) AS spent
FROM transactions
WHERE user_id = :user AND posted_at >= date_trunc('month', now())
GROUP BY category;`,
            },
            {
              lang: 'java',
              file: 'mint/BudgetService.java',
              code: `Category categorize(UUID userId, String seller) {
    String key = seller.toLowerCase();
    return userOverrides.find(userId, key)                    // the user\'s own rule wins
            .or(() -> sellerRules.find(key))                  // then the shared rule table
            .orElse(Category.UNCATEGORISED);
}

void onTransaction(Transaction tx) {
    long total = monthlyTotals.add(tx.userId(), tx.category(), tx.amountCents());
    budgets.limit(tx.userId(), tx.category()).ifPresent(limit -> {
        if (total > limit) alerts.publish(new BudgetExceeded(tx.userId(), tx.category(), total, limit));
    });
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why shard the transactions table by user id?',
          options: [
            'Users have equal transaction counts',
            'Nearly every query concerns one user, so queries stay on a single shard and users do not interact',
            'It removes the need for indexes',
            'It makes categorisation unnecessary',
          ],
          answer: 1,
          explanation:
            'A shard key should match the dominant access pattern. Here that is "all transactions for one user".',
        },
        {
          question: 'Why do extraction tasks go through a queue with retries?',
          options: [
            'Banks require it',
            'External bank APIs are slow and flaky, so isolating tasks keeps one failing account from blocking others and allows backoff',
            'Queues make the data encrypted',
            'To reduce storage',
          ],
          answer: 1,
          explanation:
            'A queue decouples the user-facing system from unreliable third parties and gives you controlled retry and rate limiting.',
        },
      ],
      takeaways: [
        'This is an ingestion-bound, write-heavy system: queue the slow, flaky external calls.',
        'Shard by user id; keep budgets and totals incremental and reports in batch.',
        'Layer categorisation rules: user overrides first, then shared rules, then a default.',
      ],
      exercises: [
        {
          title: 'Handle a flaky bank',
          prompt:
            'One bank API is down for two hours. Describe what happens to **its** users, what must **not** happen to everyone else, and the settings (timeout, retries, backoff, circuit breaker, user message) you would configure.',
          hints: [
            'Failure should be isolated per bank, and ideally per account.',
            'A circuit breaker stops spending workers on a bank that is known to be down.',
            'Tell the user the data is stale rather than showing nothing.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `Isolation   separate worker pool or queue per bank, so a slow bank cannot use up all workers
Per call    connect timeout 2 s, read timeout 10 s, at most 3 retries with exponential backoff and jitter
Breaker     open after repeated failures: stop calling that bank for a cooldown, then probe with one request
Users       keep showing last known data labelled "last updated 2 hours ago"; catch up when the bank returns
Others      unaffected: their queues and pools are independent`,
            },
          ],
          explanation:
            'Bulkheads plus a breaker contain the failure to one bank, and honest staleness messaging keeps users informed.',
        },
      ],
    },
  },

  // -------------------------------------------------------------- Social graph
  {
    trackId: 'design',
    after: 'design-mint',
    lesson: {
      id: 'design-social-graph',
      title: 'Worked design: data structures for a social network',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Find the shortest path between two people in a graph too large for one machine: sharded person data, a lookup service, BFS and why bidirectional search wins.',
      objectives: [
        'Shard a graph and locate a node with a lookup service',
        'Implement breadth-first search for the shortest path',
        'Explain why bidirectional BFS is dramatically cheaper',
      ],
      sections: [
        {
          heading: 'Requirements and the problem',
          paragraphs: [
            'Use case: given two users, find the shortest chain of friends connecting them. Assume 100 million users with about 50 friends each (5 billion edges) and about a billion path searches a month (roughly 400 a second). The data does not fit on one machine.',
            'Store each person as a record with their id and friend ids, and **shard people across many "person servers"**. A **lookup service** maps a person id to the server that holds them (by hash or a directory), and a **user graph service** coordinates the search by asking the right servers for friend lists.',
          ],
        },
        {
          heading: 'Breadth-first search, and doing it from both ends',
          paragraphs: [
            'Shortest path in an unweighted graph is **breadth-first search**: visit friends, then friends of friends, level by level, tracking visited people and who each was reached from, so the path can be rebuilt once the target is found. Always keep a visited set, or cycles in the graph make the search loop forever.',
            'Plain BFS expands everything within the shortest distance. With 50 friends per person and a path of length 4, that is about 50^4, over six million people. **Bidirectional BFS** searches from both ends at once and stops when the two frontiers meet: about 2 x 50^2, around 5,000 people. That difference, three orders of magnitude, is why the technique matters.',
            'Distribute the work by **batching**: group the next frontier by person server and fetch each server\'s friend lists in one call rather than one at a time, since network round trips dominate. Cache the friend lists of popular people, and cap the depth (six degrees is plenty) so a search between unconnected people ends.',
          ],
          code: [
            {
              lang: 'java',
              file: 'graph/ShortestPath.java',
              code: `interface GraphClient {
    List<Long> friendsOf(long personId);       // in reality a batched call per person server
}

Optional<List<Long>> shortestPath(long source, long target, GraphClient graph, int maxDepth) {
    if (source == target) return Optional.of(List.of(source));

    Map<Long, Long> cameFrom = new HashMap<>();           // doubles as the visited set
    cameFrom.put(source, source);
    Deque<Long> frontier = new ArrayDeque<>(List.of(source));

    for (int depth = 0; depth < maxDepth && !frontier.isEmpty(); depth++) {
        Deque<Long> next = new ArrayDeque<>();
        for (long person : frontier) {
            for (long friend : graph.friendsOf(person)) {
                if (cameFrom.putIfAbsent(friend, person) != null) continue;   // already visited
                if (friend == target) return Optional.of(rebuild(cameFrom, source, target));
                next.add(friend);
            }
        }
        frontier = next;
    }
    return Optional.empty();
}

private List<Long> rebuild(Map<Long, Long> cameFrom, long source, long target) {
    var path = new ArrayList<Long>();
    for (long at = target; at != source; at = cameFrom.get(at)) path.add(at);
    path.add(source);
    Collections.reverse(path);
    return path;
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why must BFS keep a visited set?',
          options: [
            'To sort results',
            'Graphs contain cycles, so without it the search revisits people and may never finish',
            'To save network calls only',
            'It is required by Java',
          ],
          answer: 1,
          explanation:
            'Friend relationships loop back on themselves. Tracking visited nodes prevents repeats and also records the path.',
        },
        {
          question: 'Why is bidirectional BFS much cheaper for a path of length 4 with 50 friends each?',
          options: [
            'It uses less memory per node',
            'Each side expands only about 50^2 nodes instead of one side expanding about 50^4',
            'It skips the lookup service',
            'It avoids sharding',
          ],
          answer: 1,
          explanation:
            'The work grows exponentially with depth, so halving the depth each side searches cuts the total from millions to thousands.',
        },
      ],
      takeaways: [
        'Shard people across servers with a lookup service to find the owner of an id.',
        'BFS with a visited set and parent map finds the shortest path in an unweighted graph.',
        'Search from both ends, batch calls per server, cache popular nodes and cap the depth.',
      ],
      exercises: [
        {
          title: 'Count the work',
          prompt:
            'Average friends per person is 100 and the shortest path is 4 steps. Estimate how many people **plain BFS** and **bidirectional BFS** visit (use branching^depth). Then say what batching changes if friends of the current frontier live on 20 different servers.',
          hints: [
            'Plain BFS reaches about 100^4 people.',
            'Bidirectional meets in the middle: two searches of depth 2.',
            'Batching changes the number of network calls, not the number of people.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `plain BFS         = 100^4          = 100,000,000 people
bidirectional BFS = 2 x 100^2      = 20,000 people     (5,000 times fewer)

Batching: group the frontier by server, so each level makes at most 20 calls (one per server)
instead of one call per person. People visited is unchanged; latency falls dramatically.`,
            },
          ],
          explanation:
            'Two different savings: bidirectional search reduces the work, and batching reduces the round trips for the work that remains.',
        },
      ],
    },
  },

  // ---------------------------------------------------------------- Query cache
  {
    trackId: 'design',
    after: 'design-social-graph',
    lesson: {
      id: 'design-query-cache',
      title: 'Worked design: a key-value cache for search queries',
      minutes: 24,
      level: 'Advanced',
      summary:
        'Cache search results in front of an expensive index: LRU eviction, sharding with consistent hashing, and keeping cached results acceptably fresh.',
      objectives: [
        'Design a cache layer for an expensive read path',
        'Shard cache servers with consistent hashing',
        'Choose an update strategy for results that change',
      ],
      sections: [
        {
          heading: 'Requirements and the shape of the workload',
          paragraphs: [
            'Use case: a search service answers a query by consulting a reverse index and fetching documents, which is slow. Cache query results so repeated queries are instant. Assume 10 billion queries a month (about 4,000 a second) and a heavily skewed distribution: a small share of queries make up most of the traffic.',
            'That skew is what makes caching effective. A cache holding the popular few percent of queries can serve most of the load, so the aim is a high hit ratio at a bounded size. The flow: the query service checks the cache; on a hit it returns immediately; on a miss it runs the search, stores the result and returns it.',
          ],
        },
        {
          heading: 'Eviction, sharding and freshness',
          paragraphs: [
            'Use **LRU** eviction: the least recently used query is dropped when the cache is full. It matches the skew, keeping popular queries and discarding one-offs. Implement it with a hash map plus a doubly linked list for O(1) operations, as in the object-oriented design lesson.',
            'One server cannot hold everything, so **shard** the cache across many. A naive `hash(key) % N` remaps nearly every key when N changes, emptying the cache and sending a flood to the index. **Consistent hashing** places servers and keys on a ring; a key belongs to the next server clockwise, so adding or removing a server moves only about 1/N of the keys. Virtual nodes (many ring positions per server) even out the load.',
            'Freshness is the hard part, because results change as new pages are indexed. Use a **TTL** of minutes so staleness is bounded and self-correcting, and invalidate selectively only where correctness demands it. Accept that some users see slightly old results: for web search that is an easy trade.',
          ],
          code: [
            {
              lang: 'java',
              file: 'cache/HashRing.java',
              code: `final class HashRing {
    private final SortedMap<Long, String> ring = new TreeMap<>();
    private final int virtualNodes;

    HashRing(int virtualNodes) { this.virtualNodes = virtualNodes; }

    void add(String node) {
        for (int i = 0; i < virtualNodes; i++) ring.put(hash(node + "#" + i), node);
    }

    void remove(String node) {
        for (int i = 0; i < virtualNodes; i++) ring.remove(hash(node + "#" + i));
    }

    String nodeFor(String key) {
        long h = hash(key);
        var tail = ring.tailMap(h);                          // first node clockwise from the key
        return ring.get(tail.isEmpty() ? ring.firstKey() : tail.firstKey());
    }

    // CRC32 keeps the example short; use a better-distributed hash such as Murmur3 in production.
    private static long hash(String value) {
        var crc = new java.util.zip.CRC32();
        crc.update(value.getBytes(StandardCharsets.UTF_8));
        return crc.getValue();
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why use consistent hashing rather than hash(key) % N to pick a cache server?',
          options: [
            'It is faster to compute',
            'When N changes, only about 1/N of the keys move instead of almost all of them',
            'It balances load without virtual nodes',
            'It removes the need for eviction',
          ],
          answer: 1,
          explanation:
            'Modulo hashing remaps nearly every key when a server is added or removed, causing a cache stampede onto the backend.',
        },
        {
          question: 'How is freshness usually managed for cached search results?',
          options: [
            'Never expire anything',
            'A short TTL bounds staleness, with targeted invalidation only where needed',
            'Clear the whole cache on every index update',
            'Cache only unique queries',
          ],
          answer: 1,
          explanation:
            'A TTL gives a guaranteed upper bound on staleness with no coordination, which suits data that is tolerant of small delays.',
        },
      ],
      takeaways: [
        'A skewed query distribution makes an LRU cache highly effective.',
        'Shard with consistent hashing and virtual nodes so topology changes move few keys.',
        'Bound staleness with a TTL and invalidate only where correctness requires it.',
      ],
      exercises: [
        {
          title: 'Add a cache server',
          prompt:
            'You run 4 cache servers and add a 5th. Compare how many keys move with `hash % N` versus consistent hashing, and say what the backend sees in each case.',
          hints: [
            'With modulo, a key stays only if hash % 4 equals hash % 5.',
            'In a ring, the new server takes keys only from its clockwise neighbours.',
            'Moved keys are cache misses.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `hash % N           about 80% of keys move (a key stays only when hash%4 == hash%5)
                   -> ~80% of lookups miss at once and hit the search index: a stampede
consistent hashing about 1/5 = 20% of keys move (taken from neighbouring servers)
                   -> ~20% extra misses, spread out; the rest of the cache keeps working`,
            },
          ],
          explanation:
            'The cache absorbs most of the load, so losing most of it at once can take the index down. Consistent hashing makes growth a minor event.',
        },
      ],
    },
  },

  // ----------------------------------------------------------------- Sales rank
  {
    trackId: 'design',
    after: 'design-query-cache',
    lesson: {
      id: 'design-sales-rank',
      title: 'Worked design: sales rank by category',
      minutes: 24,
      level: 'Advanced',
      summary:
        'Rank products by recent sales within each category: a batch aggregation pipeline, a small serving table and a cached read path.',
      objectives: [
        'Choose batch aggregation over per-sale updates for a ranking',
        'Describe the map, reduce and sort steps for top-N per category',
        'Separate the write-heavy ingest path from the read-heavy serving path',
      ],
      sections: [
        {
          heading: 'Requirements and numbers',
          paragraphs: [
            'Use case: each product page shows its rank in its category, based on units sold over the last week, and category pages list the top items. Assume 40 million sales a month (about 16 a second, with peaks maybe ten times that) across 10 million products, and about 250 million rank reads a month (around 100 a second).',
            'Writes are modest and reads are modest too, but the **ranking** is expensive: it needs a total per product per category across all recent sales, and a sort. A rank that is an hour old is perfectly acceptable to users, which lets us compute it in batch.',
          ],
        },
        {
          heading: 'Batch pipeline and serving table',
          paragraphs: [
            'The **sales API** appends each sale as an event to a log or object store and does nothing else; it stays fast and never touches ranking. A scheduled **batch job** (MapReduce or Spark) reads the recent events. The **map** step emits (category, product) with the quantity sold; the **reduce** step sums per key; a final step sorts each category by total and keeps the top N plus each product\'s position.',
            'Write the results into a small, indexed **serving table** (category, rank, product, total) that the read path queries, with a cache in front: the table is small, rarely changes and is read far more than written. Use a fresh table or partition and swap it in atomically so readers never see a half-built ranking.',
            'If minute-level freshness is ever required, switch to **stream processing** with windowed counts per product, but that is more machinery. State the freshness requirement first and only pay for what it needs.',
          ],
          code: [
            {
              lang: 'java',
              file: 'rank/RankJob.java',
              code: `record Sale(String category, String productId, long qty) {}

Map<String, List<String>> topByCategory(List<Sale> recentSales, int n) {
    // map + reduce: total units per product within each category
    Map<String, Map<String, Long>> totals = recentSales.stream().collect(
            Collectors.groupingBy(Sale::category,
                    Collectors.groupingBy(Sale::productId, Collectors.summingLong(Sale::qty))));

    // sort each category by total and keep the top n
    Map<String, List<String>> top = new HashMap<>();
    totals.forEach((category, perProduct) -> top.put(category,
            perProduct.entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                    .limit(n)
                    .map(Map.Entry::getKey)
                    .toList()));
    return top;
}`,
            },
            {
              lang: 'sql',
              file: 'sales_rank.sql',
              code: `CREATE TABLE sales_rank (
    category_id text   NOT NULL,
    rank        int    NOT NULL,
    product_id  text   NOT NULL,
    units       bigint NOT NULL,
    PRIMARY KEY (category_id, rank)
);
CREATE INDEX idx_sales_rank_product ON sales_rank (product_id);`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why compute sales rank in a batch job rather than updating a rank on every sale?',
          options: [
            'Batch jobs are always more accurate',
            'Ranking needs totals and a sort over many items, and slightly stale ranks are acceptable, so periodic aggregation is far cheaper',
            'Sales cannot be stored',
            'Databases cannot sort',
          ],
          answer: 1,
          explanation:
            'Re-sorting on every sale is wasteful when users cannot tell an hour-old rank from a live one.',
        },
        {
          question: 'What is the purpose of the serving table?',
          options: [
            'To store raw sale events forever',
            'A small, indexed, read-optimised copy of the computed ranks that the product pages query',
            'To replace the batch job',
            'To hold user passwords',
          ],
          answer: 1,
          explanation:
            'Separating computation from serving keeps reads simple and fast and lets each part scale independently.',
        },
      ],
      takeaways: [
        'Separate the append-only ingest path, the batch computation and the read-optimised serving table.',
        'Top-N per category is group, sum, sort and limit: map, reduce and sort.',
        'Ask how fresh the answer must be before choosing batch or streaming.',
      ],
      exercises: [
        {
          title: 'Make it near real time',
          prompt:
            'Product managers now want ranks no more than 5 minutes old. Describe how the design changes: where the computation moves, what state is kept, and what you give up or pay for compared with the hourly batch.',
          hints: [
            'Think sliding or tumbling windows of counts per product.',
            'State must live somewhere that survives a restart.',
            'More frequent results mean more infrastructure and more care about late events.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `Computation  stream processor (Kafka Streams / Flink) reading the sales topic
State        windowed counts per (category, product), kept in the processor's fault-tolerant state store
Output       every minute, emit the updated top-N per category to the serving table (or a Redis sorted set)
Costs        an always-on streaming cluster, handling of late and duplicate events, harder reprocessing
Kept         the raw event log, so the batch job can still recompute and correct the streaming result`,
            },
          ],
          explanation:
            'A common mature setup keeps both: streaming for freshness and a periodic batch for correctness. The requirement, not fashion, justifies the extra system.',
        },
      ],
    },
  },

  // ------------------------------------------------------------------ Scale on AWS
  {
    trackId: 'design',
    after: 'design-sales-rank',
    lesson: {
      id: 'design-scale-aws',
      title: 'Worked design: scaling from one user to millions on AWS',
      minutes: 28,
      level: 'Advanced',
      summary:
        'An iterative path from a single server to a multi-region system: what to add at each order of magnitude and why, with the trade-off each step introduces.',
      objectives: [
        'Order scaling steps by cost and benefit as traffic grows',
        'Map each step to concrete AWS services',
        'Write an autoscaling policy that scales on load',
      ],
      sections: [
        {
          heading: 'Do the simple thing, then the next simple thing',
          paragraphs: [
            '**One user**: a single instance runs the web server, application and database. **A few users**: split the database onto its own managed instance (RDS) and put static files in object storage (S3), so each part scales and fails separately. This is where most products start, and most should stay here until measurements say otherwise.',
            '**Thousands of users**: put a load balancer in front of **two or more web servers in different availability zones**, make them stateless (sessions in a cache, uploads in S3), and run the database with a standby in another zone (Multi-AZ) and a **read replica** for read-heavy queries. Add a CDN (CloudFront) for static assets.',
            '**Tens of thousands**: add an in-memory cache (ElastiCache), move slow work to queues (SQS) and workers, and use **auto scaling** so capacity follows load. Split the application into a few services so teams and scaling profiles are independent.',
          ],
        },
        {
          heading: 'Hundreds of thousands to millions',
          paragraphs: [
            'The database becomes the bottleneck. Apply the tools from the database scaling lesson in order: tune and cache, add replicas, **federate** by function, and **shard** only where one table is too big or too hot. Move suitable workloads to NoSQL (DynamoDB) when access is by key and scale is extreme, and push analytics to a warehouse (Redshift) so reporting does not compete with users.',
            'At this size operations matter as much as architecture: infrastructure as code, automated deploys with rollback, monitoring, metrics and alarms on user-facing symptoms, and multi-region deployment for latency and disaster recovery. Each step adds cost and complexity, so every addition should answer a measured bottleneck.',
            'Autoscaling groups spread instances across zones and add or remove them to hold a target such as 60% average CPU, which is the simplest reliable way to follow daily traffic patterns.',
          ],
          code: [
            {
              lang: 'text',
              file: 'progression',
              code: `1 user        one box: web + app + database
10s           app server + RDS database + S3 for static files
1,000s        ELB -> 2+ stateless web servers (2 AZs) -> RDS Multi-AZ + read replica; CloudFront
10,000s       + ElastiCache, SQS workers, Auto Scaling, a few services
100,000s      + more replicas, federation, DynamoDB where it fits, a warehouse for analytics
millions      + sharding, multi-region, infrastructure as code, automated rollback, SLO-driven alerting`,
            },
            {
              lang: 'hcl',
              file: 'autoscaling.tf',
              code: `resource "aws_autoscaling_group" "web" {
  min_size            = 2
  max_size            = 20
  vpc_zone_identifier = var.private_subnet_ids      # spread across availability zones
  target_group_arns   = [aws_lb_target_group.web.arn]
  health_check_type   = "ELB"

  launch_template {
    id      = aws_launch_template.web.id
    version = "$Latest"
  }
}

resource "aws_autoscaling_policy" "cpu" {
  name                   = "cpu-target"
  autoscaling_group_name = aws_autoscaling_group.web.name
  policy_type            = "TargetTrackingScaling"

  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
    target_value = 60
  }
}`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Scale in response to measurements',
            body: 'The right next step is the one that removes the current bottleneck. If you cannot name the bottleneck with a graph, you are guessing, and guesses are expensive on a cloud bill.',
          },
        },
      ],
      quiz: [
        {
          question: 'Which change is typically needed first to run more than one web server?',
          options: [
            'Sharding the database',
            'Making the servers stateless so any instance can serve any request, behind a load balancer',
            'Moving to multiple regions',
            'Switching to NoSQL',
          ],
          answer: 1,
          explanation:
            'Without externalised state (sessions, uploads) a second server breaks users who land on it. Statelessness is the prerequisite to horizontal scaling.',
        },
        {
          question: 'What does a target-tracking auto scaling policy do?',
          options: [
            'Moves data between regions',
            'Adds or removes instances to keep a metric, such as average CPU, near a target value',
            'Encrypts traffic',
            'Resizes the database disk',
          ],
          answer: 1,
          explanation:
            'It works like a thermostat for capacity, scaling out under load and in when it falls.',
        },
      ],
      takeaways: [
        'Scale in steps: split tiers, add redundancy across zones, then cache, queue and auto scale.',
        'The database is the long-term bottleneck: replicate, federate, then shard.',
        'Every step adds cost and complexity: take it only to remove a measured bottleneck.',
      ],
      exercises: [
        {
          title: 'What is the next step?',
          prompt:
            'For each situation choose the **next** scaling step and one measurement that proves you need it: (a) one server at 85% CPU, with the database on the same machine; (b) two web servers, database CPU at 90% and 95% of queries are reads; (c) database fine, but image resizing makes API latency spike; (d) users in Asia see 800 ms latency, users in the US see 80 ms.',
          hints: [
            'Choose the cheapest step that removes the stated bottleneck.',
            'Offloading work from the request path is different from adding capacity.',
            'Latency by geography points at distance, not CPU.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `(a) Move the database to its own managed instance. Proof: CPU graph shows app and database competing.
(b) Add a read replica and a cache for the read-heavy queries. Proof: 95% of queries are reads at 90% DB CPU.
(c) Push resizing to an SQS queue with workers. Proof: latency spikes line up with resize requests.
(d) Add a CDN and then a second region close to Asia. Proof: latency by region, with the network round trip dominating.`,
            },
          ],
          explanation:
            'Each answer names the cheapest fix and the graph that justifies it. That habit, more than any service name, is the skill the exercise trains.',
        },
      ],
    },
  },
];
