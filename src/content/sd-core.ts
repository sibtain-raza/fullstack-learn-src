import type { ExtraLesson } from './extra';

/** System design lessons aligned with the system design primer. Order is set in index.ts. */
export const sdCoreLessons: ExtraLesson[] = [
  {
    trackId: 'design',
    after: 'scaling-load-balancing',
    lesson: {
      id: 'sd-interview-method',
      title: 'How to approach a system design problem',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'The four-step method, the questions that scope a problem, and the back-of-the-envelope numbers (powers of two, latency, seconds per month) that make estimates fast.',
      objectives: [
        'Apply the four-step method to an open-ended design problem',
        'Ask the questions that turn a vague prompt into requirements',
        'Estimate traffic, storage and bandwidth with round numbers',
      ],
      sections: [
        {
          heading: 'Four steps, in order',
          paragraphs: [
            '**Step 1, scope the problem.** Ask who will use it, how, how many users, what the inputs and outputs are, how much data, how many requests per second and the read-to-write ratio. State your assumptions out loud. A design without numbers is a guess.',
            '**Step 2, sketch a high-level design.** Boxes and arrows: clients, load balancer, web servers, services, caches, databases, queues. Justify each box by the requirement it serves. Keep it small; every component you add is something you must later defend.',
            '**Step 3, design the core components.** Dive into the parts that matter most: the data model and access patterns, the key algorithm (how to generate an id, rank results, fan out an update), and the API. Pick one or two to go deep rather than skimming all.',
            '**Step 4, scale it.** Find the bottleneck and fix it: add a load balancer and horizontal scaling, cache, replicate, shard, move work to queues. Discuss the trade-off of each choice, because everything is a trade-off and naming the cost is what separates a design from a diagram.',
          ],
          callout: {
            tone: 'tip',
            title: 'Match the depth to the time you have',
            body: 'With a short timeline aim for breadth and a clean high-level design. With more time go deeper on two components and practise the worked examples in this track.',
          },
        },
        {
          heading: 'Back-of-the-envelope numbers',
          paragraphs: [
            'Estimation is arithmetic with round numbers. A day is about 86,400 seconds, so a million requests a day is about 12 per second. A month is about 2.5 million seconds. Powers of two give you sizes quickly: 2^10 is about a thousand (a kilobyte), 2^20 a million (a megabyte), 2^30 a billion (a gigabyte), 2^40 a trillion (a terabyte).',
            'Latency numbers tell you where time goes. Memory access is on the order of 100 ns; a round trip inside a datacenter about 0.5 ms; reading 1 MB sequentially from memory about 0.25 ms, from an SSD about 1 ms, from a disk about 30 ms; a disk seek about 10 ms; a round trip across an ocean about 150 ms. The lesson: memory is fast, disk is slow, and every network hop costs, so avoid unnecessary ones.',
            'Always state peak as a multiple of average (2 to 10 times is common), and check which resource saturates first: usually the database, then bandwidth, rarely the web servers.',
          ],
          code: [
            {
              lang: 'text',
              file: 'rules of thumb',
              code: `1 day   = 86,400 s    ~ 10^5 s        1 month = ~2.5 x 10^6 s
1M requests/day = ~12 requests/s      1B requests/day = ~12,000 requests/s

2^10 = 1 thousand (KB)    2^20 = 1 million (MB)
2^30 = 1 billion (GB)     2^40 = 1 trillion (TB)

memory read ~100 ns | datacenter round trip ~0.5 ms | SSD 1 MB ~1 ms
disk seek ~10 ms    | disk 1 MB ~30 ms              | cross-ocean round trip ~150 ms`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What should you do first when given an open-ended design question?',
          options: [
            'Draw the database schema',
            'Clarify use cases, constraints, scale and assumptions',
            'Choose a programming language',
            'Pick a cloud provider',
          ],
          answer: 1,
          explanation:
            'Requirements and numbers drive every later decision. Without them you cannot justify any component.',
        },
        {
          question: 'Roughly how many requests per second is one billion requests per day?',
          options: ['About 12', 'About 1,200', 'About 12,000', 'About 1,200,000'],
          answer: 2,
          explanation:
            '1,000,000,000 / 86,400 is about 11,600, so roughly 12,000 per second.',
        },
      ],
      takeaways: [
        'Scope, sketch, deep-dive, scale: and state trade-offs at every step.',
        'Memorise a few round numbers: seconds per day, powers of two and the latency ladder.',
        'Estimate peak, not just average, and find the first resource to saturate.',
      ],
      exercises: [
        {
          title: 'Estimate a photo service',
          prompt:
            'A photo-sharing app has **10 million daily active users**. Half of them upload one 2 MB photo a day, and every user views about 100 photos a day (50 KB thumbnails). Estimate: uploads per second, daily storage growth, yearly storage, read requests per second, the read-to-write ratio and the read bandwidth. State what the numbers imply.',
          starter: {
            lang: 'text',
            file: 'estimate.txt',
            code: `uploads/day        = ?
uploads/s          = ?
storage/day        = ?
storage/year       = ?
views/day          = ?
read requests/s    = ?
read:write ratio   = ?
read bandwidth     = ?`,
          },
          hints: [
            'Divide per-day numbers by 86,400 for per-second numbers.',
            'Storage is count times size; convert carefully between MB, TB and PB.',
            'Bandwidth is requests per second times bytes per response.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'estimate.txt',
              code: `uploads/day        = 10M x 0.5            = 5,000,000
uploads/s          = 5,000,000 / 86,400   = ~58   (peak x5 = ~290/s)
storage/day        = 5M x 2 MB            = 10 TB
storage/year       = 10 TB x 365          = ~3.65 PB
views/day          = 10M x 100            = 1,000,000,000
read requests/s    = 1B / 86,400          = ~11,600
read:write ratio   = 1B / 5M              = 200 : 1
read bandwidth     = 11,600 x 50 KB       = ~580 MB/s  (~4.6 Gbit/s)

Implications: writes are modest; storage is huge (object storage, not a database);
reads dominate and the bandwidth is too large for origin servers, so use a CDN and caching.`,
            },
          ],
          explanation:
            'The point is not the exact figures but the conclusions: object storage for the photos, a CDN for the reads, and a database that only holds metadata.',
        },
      ],
    },
  },

  {
    trackId: 'design',
    after: 'sd-interview-method',
    lesson: {
      id: 'sd-fundamentals',
      title: 'Performance, latency, throughput and availability numbers',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'Scalability versus performance, latency versus throughput, availability expressed in nines, how redundancy changes the arithmetic, and fail-over patterns.',
      objectives: [
        'Distinguish performance problems from scalability problems',
        'Convert availability percentages to downtime and combine components',
        'Describe active-passive and active-active fail-over',
      ],
      sections: [
        {
          heading: 'Performance, scalability, latency, throughput',
          paragraphs: [
            'If your system is **slow for a single user**, you have a performance problem. If it is fast for one user but **slow under load**, you have a scalability problem. A scalable system gets more capacity by adding resources; if doubling the hardware does not roughly double throughput, something serialises the work.',
            '**Latency** is the time to do one thing; **throughput** is how many things you do per unit of time. They trade off: batching raises throughput and latency together. Aim for maximal throughput with acceptable latency, and measure latency as percentiles, since the tail (p99) is what users complain about.',
            'Availability and consistency pull against each other when the network partitions. The CAP trade-off is covered in depth in the replication and consistency lesson later in this track.',
          ],
        },
        {
          heading: 'Availability in nines',
          paragraphs: [
            'Availability is the fraction of time a service works, written in nines. **99.9%** ("three nines") allows about 8.8 hours of downtime a year; **99.99%** about 53 minutes; **99.999%** about 5 minutes. Each extra nine costs far more than the last, so choose the target from the business need.',
            'Redundancy changes the arithmetic. Components **in sequence** (a request needs all of them) multiply: two 99.9% services in a chain give 99.8%. Components **in parallel** (any one is enough) fail only when all fail: two 99.9% replicas give 99.9999%. This is why a chain of many dependencies is fragile and why redundancy is the main tool for availability.',
            '**Fail-over** keeps service when a node dies. **Active-passive**: a standby takes over (via a heartbeat check) when the active one fails; it is simple but the standby sits idle and a switch may lose recent writes. **Active-active**: both serve traffic, which uses capacity better but needs the data and routing designed for it. Both need replication and add the risk of split-brain if the nodes disagree about who is active.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Availability.java',
              code: `static double sequence(double... availabilities) {   // all must work
    double result = 1;
    for (double a : availabilities) result *= a;
    return result;
}

static double parallel(double... availabilities) {   // any one is enough
    double allFail = 1;
    for (double a : availabilities) allFail *= (1 - a);
    return 1 - allFail;
}

// sequence(0.999, 0.999) = 0.998001   (99.8%)
// parallel(0.999, 0.999) = 0.999999   (99.9999%)`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Downtime per year',
            body: '99% is about 3.65 days, 99.9% about 8.8 hours, 99.99% about 53 minutes, 99.999% about 5 minutes. A system that depends on ten 99.9% services in sequence cannot itself be better than about 99%.',
          },
        },
      ],
      quiz: [
        {
          question: 'Two independent 99.9% services that a request must both pass through give roughly…',
          options: ['99.9999%', '99.9%', '99.8%', '100%'],
          answer: 2,
          explanation:
            'Components in sequence multiply: 0.999 x 0.999 = 0.998001, about 99.8%.',
        },
        {
          question: 'What is the main difference between active-passive and active-active fail-over?',
          options: [
            'Active-passive serves traffic from both nodes',
            'In active-passive a standby only takes over on failure; in active-active both serve traffic',
            'Active-active needs no replication',
            'There is no difference',
          ],
          answer: 1,
          explanation:
            'Active-passive wastes standby capacity but is simpler; active-active uses all nodes and needs data and routing designed for it.',
        },
      ],
      takeaways: [
        'Slow for one user is performance; slow under load is scalability.',
        'Sequence multiplies availability, parallel redundancy raises it dramatically.',
        'Fail-over needs replication; choose active-passive for simplicity or active-active for capacity.',
      ],
      exercises: [
        {
          title: 'Compute the availability',
          prompt:
            'A request passes through a load balancer (99.99%), then an app tier made of **two** replicas (each 99.9%, either is enough), then a database (99.95%). What is the end-to-end availability and roughly how much downtime a year is that? What single change helps most?',
          hints: [
            'Combine the parallel pair first, then multiply the three tiers in sequence.',
            'Parallel pair: 1 - (0.001 x 0.001).',
            'The weakest component in the chain dominates.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answer.txt',
              code: `app tier (parallel)   = 1 - 0.001 x 0.001  = 0.999999
chain (sequence)      = 0.9999 x 0.999999 x 0.9995 = ~0.99940   (99.94%)
downtime per year     = 0.0006 x 8,760 h  = ~5.3 hours

Best change: the database (99.95%) is the weakest link. Add a replica with automatic fail-over,
not more app servers (the app tier is already 99.9999%).`,
            },
          ],
          explanation:
            'Spending effort on the tier that is already the most redundant is a classic mistake. The arithmetic points straight at the weakest component.',
        },
      ],
    },
  },

  {
    trackId: 'design',
    after: 'sd-fundamentals',
    lesson: {
      id: 'sd-edge-layer',
      title: 'DNS, CDN, load balancers and reverse proxies in a design',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'The layers between a client and your servers, seen as design choices: DNS routing, push versus pull CDNs, layer 4 versus layer 7 balancing and the algorithms behind them.',
      objectives: [
        'Choose DNS routing and CDN strategies for a global service',
        'Compare layer 4 and layer 7 load balancing and common algorithms',
        'Explain how to avoid the load balancer being a single point of failure',
      ],
      sections: [
        {
          heading: 'DNS and CDN',
          paragraphs: [
            'DNS can do more than map a name to an address. Routing policies return different answers: **weighted** to shift a percentage of traffic, **latency-based** to send users to the closest region, **geo** to pin regions, and **failover** to switch when a health check fails. Short TTLs make changes quick; the cost is more lookups.',
            'A **CDN** is a network of edge servers close to users. With a **pull CDN** the edge fetches an object from your origin on the first request and caches it, so setup is easy and cold requests are slow. With a **push CDN** you upload content in advance, which suits sites with few, large, rarely changing files and gives control over exactly what is cached.',
            'The drawbacks are real: CDN cost grows with traffic, content can be stale until its TTL expires (so use versioned file names and explicit invalidation), and URLs for cached assets must change when the content does.',
          ],
        },
        {
          heading: 'Load balancers and reverse proxies',
          paragraphs: [
            'A **layer 4** balancer routes by IP and TCP port without reading the request: very fast, simple, protocol-agnostic. A **layer 7** balancer reads HTTP, so it can route by path or header, terminate TLS, rewrite, compress and cache, at the cost of more processing. Most web setups use layer 7 at the edge.',
            'Algorithms decide who gets the next request. **Round robin** rotates evenly and suits similar requests. **Least connections** favours the backend with the fewest active requests and suits uneven request durations. **Weighted** variants favour bigger machines. **IP hash** or consistent hashing keeps a client on one backend, useful for caches. Health checks remove failed backends.',
            'A load balancer itself can be a single point of failure, so run **a pair**, active-passive or active-active, or use a managed balancer that is already redundant. A **reverse proxy** overlaps with a load balancer but is about hiding and fronting servers: a single proxy for one backend is still useful for TLS, caching and compression. Horizontal scaling behind a balancer needs stateless servers; the price is coordination and more things to operate.',
          ],
          code: [
            {
              lang: 'java',
              file: 'LeastConnections.java',
              code: `interface Backend {
    boolean healthy();
    int activeConnections();
}

final class LeastConnections {
    private final List<Backend> backends;

    LeastConnections(List<Backend> backends) { this.backends = backends; }

    Backend pick() {
        return backends.stream()
                .filter(Backend::healthy)
                .min(Comparator.comparingInt(Backend::activeConnections))
                .orElseThrow(() -> new IllegalStateException("no healthy backend"));
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What is the difference between a push CDN and a pull CDN?',
          options: [
            'Push is slower for users',
            'With push you upload content to the CDN yourself; with pull the edge fetches it from your origin on first request',
            'Pull does not cache anything',
            'Push is only for video',
          ],
          answer: 1,
          explanation:
            'Pull is lazy and easy to set up; push gives you control and suits few, large, rarely changing files.',
        },
        {
          question: 'Which algorithm suits requests of very different durations?',
          options: ['Round robin', 'Least connections', 'Random with no health checks', 'Always the first backend'],
          answer: 1,
          explanation:
            'Least connections avoids piling more work on a backend that is busy with long requests.',
        },
      ],
      takeaways: [
        'DNS routing policies and a CDN move users to the nearest healthy capacity.',
        'Layer 4 is fast and simple; layer 7 is flexible; pick the algorithm by request shape.',
        'Make the balancer redundant, and keep servers stateless so you can scale horizontally.',
      ],
      exercises: [
        {
          title: 'Design the edge for a global shop',
          prompt:
            'A shop serves users in Europe, North America and Asia. Static assets are large and versioned; the API is dynamic. Describe the edge design: DNS policy, CDN type and what it caches, load balancer layer and algorithm, and how you avoid a single point of failure.',
          hints: [
            'Latency-based DNS sends users to the nearest region.',
            'Versioned assets can be cached for a very long time.',
            'Dynamic API calls need layer 7 routing and health checks.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'design.txt',
              code: `DNS      latency-based routing to the nearest region, with health-check failover
CDN      pull CDN for assets with file names containing a content hash;
         Cache-Control: public, max-age=31536000, immutable. API responses not cached (or very short s-maxage for public GETs)
LB       layer 7 in each region: routes /api to the app tier, terminates TLS;
         least-connections, health checks on /actuator/health/readiness
SPOF     a managed or paired (active-active) load balancer per region, app servers across several zones,
         and a documented region failover plan`,
            },
          ],
          explanation:
            'Every layer has a reason tied to a requirement. Naming how each one can fail is what completes the design.',
        },
      ],
    },
  },

  {
    trackId: 'design',
    after: 'sd-edge-layer',
    lesson: {
      id: 'cache-patterns',
      title: 'Caching strategies: where to cache and when to update',
      minutes: 24,
      level: 'Advanced',
      summary:
        'The layers where caching happens, the four update strategies (cache-aside, write-through, write-behind, refresh-ahead), their failure modes and eviction policies.',
      objectives: [
        'List the places a request can be cached between the client and the database',
        'Compare cache-aside, write-through, write-behind and refresh-ahead',
        'Choose an eviction policy and explain its trade-off',
      ],
      sections: [
        {
          heading: 'Where caches live',
          paragraphs: [
            'Caching happens at every layer: **client** (browser and HTTP caches), **CDN**, **web server or reverse proxy**, **database** (its own buffer and query caches), and the **application**, usually an in-memory store like Redis. At the application level you can cache a whole **query result** keyed by the query text, or an **object** keyed by its id. Object-level caching is easier to invalidate because a change maps to one key.',
            'Each layer you add removes load from the one behind it and adds a consistency question: how stale can this be? Write down the answer per data type before deciding.',
          ],
        },
        {
          heading: 'Four ways to keep a cache up to date',
          paragraphs: [
            '**Cache-aside**: the application checks the cache, loads from the database on a miss, and stores the result. Only requested data is cached and a cache failure still lets reads through. Downsides: a miss costs three trips, data can go stale, and you must handle stampedes.',
            '**Write-through**: every write goes to the cache and the database together. Reads are fast and fresh, but writes are slower (two writes) and you may cache data nobody reads.',
            '**Write-behind** (write-back): write to the cache, acknowledge, and flush to the database asynchronously. Writes are very fast and can be batched, but data is lost if the cache dies before the flush, and the logic is more complex.',
            '**Refresh-ahead**: the cache refreshes hot entries before they expire, so users rarely see a miss. It needs a good prediction of what will be read; a wrong guess wastes work.',
          ],
          code: [
            {
              lang: 'java',
              file: 'cache/Strategies.java',
              code: `// Cache-aside (read)
Product find(long id) {
    var cached = cache.get(key(id));
    if (cached != null) return cached;
    var product = db.load(id);
    cache.put(key(id), product, TTL);
    return product;
}

// Write-through
void saveThrough(Product p) {
    db.save(p);
    cache.put(key(p.id()), p, TTL);        // cache and database change together
}

// Write-behind
void saveBehind(Product p) {
    cache.put(key(p.id()), p, TTL);
    dirty.offer(p);                        // returns immediately; a worker flushes later
}

@Scheduled(fixedDelay = 1000)
void flush() {
    var batch = new ArrayList<Product>();
    dirty.drainTo(batch, 500);
    if (!batch.isEmpty()) db.saveAll(batch);
}`,
            },
          ],
        },
        {
          heading: 'Eviction',
          paragraphs: [
            'A cache is smaller than the data, so it must forget something. **LRU** (least recently used) evicts what has gone unread longest and suits most workloads. **LFU** (least frequently used) keeps popular items even through bursts of one-off reads. **FIFO** is simple and rarely best. **TTL** expiry bounds staleness whatever the policy. In practice you combine a size limit with a TTL.',
            'Measure the **hit ratio**. A cache with a hit ratio below roughly 80% on a hot path is probably caching the wrong thing or sized too small, and may cost more than it saves.',
          ],
          callout: {
            tone: 'warn',
            title: 'Caching hides bugs until it does not',
            body: 'A stale cache after a missed invalidation is a bug that appears only in production, intermittently. Prefer short TTLs plus targeted invalidation, and make it easy to flush a key.',
          },
        },
      ],
      quiz: [
        {
          question: 'What is the main risk of write-behind caching?',
          options: [
            'Reads become slower',
            'Data not yet flushed to the database is lost if the cache fails',
            'It cannot be batched',
            'It needs more memory than the database',
          ],
          answer: 1,
          explanation:
            'The write is acknowledged before it is durable. Fast writes are bought with a window of potential data loss.',
        },
        {
          question: 'Which strategy only caches data that was actually requested?',
          options: ['Write-through', 'Write-behind', 'Cache-aside', 'Refresh-ahead'],
          answer: 2,
          explanation:
            'In cache-aside the cache is filled on a miss, so unrequested data never occupies it.',
        },
      ],
      takeaways: [
        'Caches exist at every layer; define acceptable staleness per data type.',
        'Cache-aside is the default; write-through for freshness, write-behind for write speed at a durability cost.',
        'Bound size with an eviction policy and a TTL, and watch the hit ratio.',
      ],
      exercises: [
        {
          title: 'Pick the update strategy',
          prompt:
            'Choose cache-aside, write-through, write-behind or refresh-ahead and explain the risk you accept: (a) product catalog read thousands of times per write, (b) a game leaderboard updated constantly where losing a few seconds is acceptable, (c) a user profile that must be fresh immediately after an edit, (d) the homepage "trending" list that is expensive to compute and read constantly.',
          hints: [
            'Think about what happens on a crash for each choice.',
            'Expensive, predictable, hot data suits proactive refresh.',
            'Read-heavy data with tolerable staleness suits the simplest strategy.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) Cache-aside      - simple and read-heavy; accept brief staleness and handle stampedes with a short lock
(b) Write-behind     - fast batched writes; accept losing the last few seconds on a crash
(c) Write-through    - cache and database change together; accept slower writes
(d) Refresh-ahead    - recompute before expiry so users never wait; accept some wasted refreshes`,
            },
          ],
          explanation:
            'The risk you accept is the real answer. Choosing a strategy without naming its failure mode is only half a decision.',
        },
      ],
    },
  },

  {
    trackId: 'design',
    after: 'cache-patterns',
    lesson: {
      id: 'async-communication',
      title: 'Asynchronism and communication: queues, TCP, UDP, RPC and REST',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Moving work out of the request with queues, keeping queues healthy with back pressure, and the protocols underneath: TCP versus UDP and RPC versus REST.',
      objectives: [
        'Choose between a message queue and a task queue',
        'Explain back pressure and how to apply it',
        'Compare TCP with UDP and RPC with REST',
      ],
      sections: [
        {
          heading: 'Asynchronism',
          paragraphs: [
            'Asynchronous workflows do slow work **outside** the request. Precompute expensive results on a schedule so reads are instant; for work that cannot be precomputed, accept the request, put a message on a queue and let a worker finish it while the user gets an immediate acknowledgement.',
            'A **message queue** receives, holds and delivers messages between services, decoupling producer from consumer. A **task queue** receives jobs and their data, runs them and returns results: image processing, report generation. Both let you absorb spikes and retry failures, as long as consumers are idempotent.',
            '**Back pressure** protects the system when producers outrun consumers. Limit queue size and respond with a server-busy error (HTTP 503 or 429) when it is full so clients back off, rather than letting the queue grow until memory is exhausted. Bounded queues turn silent overload into visible, handleable failure. The cost is that clients must retry and the work is not guaranteed to be accepted.',
          ],
          code: [
            {
              lang: 'java',
              file: 'jobs/BoundedQueue.java',
              code: `private final BlockingQueue<Job> queue = new ArrayBlockingQueue<>(1_000);   // bounded

ResponseEntity<Void> submit(Job job) {
    if (!queue.offer(job)) {                                   // full: apply back pressure
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .header("Retry-After", "5")
                .build();
    }
    return ResponseEntity.accepted().build();
}`,
            },
          ],
        },
        {
          heading: 'Communication: TCP, UDP, RPC, REST',
          paragraphs: [
            '**TCP** is connection-oriented: a handshake, then a reliable, ordered stream with retransmission, flow control and congestion control. It is the right default for most application traffic (HTTP, databases). **UDP** is connectionless: packets may be lost, duplicated or reordered, with no handshake and less overhead. It suits traffic where timeliness beats completeness: live video and voice, games, DNS. HTTP/3 builds its own reliability on top of UDP (QUIC).',
            '**REST** exposes resources over HTTP with standard verbs. It is easy to cache, test and evolve, and the right choice for public APIs. **RPC** exposes actions (`getUser`, `placeOrder`) as function calls, often with a binary protocol and generated client code, such as gRPC. It is compact and fast, and best for internal service-to-service calls, at the cost of tighter coupling between caller and callee.',
            'A common pattern uses REST at the public edge and RPC between internal services. Whichever you choose, set timeouts and make writes idempotent, because the network will fail.',
          ],
          code: [
            {
              lang: 'java',
              file: 'net/Sockets.java',
              code: `// UDP: fire and forget, no connection, packets may be lost or reordered
try (var socket = new DatagramSocket()) {
    byte[] data = "ping".getBytes(StandardCharsets.UTF_8);
    socket.send(new DatagramPacket(data, data.length, InetAddress.getByName("127.0.0.1"), 9999));
}

// TCP: a connection, then a reliable ordered stream
try (var server = new ServerSocket(9999);
     var client = server.accept();
     var in = new BufferedReader(new InputStreamReader(client.getInputStream()));
     var out = new PrintWriter(client.getOutputStream(), true)) {
    out.println("echo: " + in.readLine());
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Which transport suits live voice where a late packet is useless?',
          options: ['TCP', 'UDP', 'SMTP', 'FTP'],
          answer: 1,
          explanation:
            'UDP avoids retransmission delay. Dropping a late packet is better than stalling the stream to recover it.',
        },
        {
          question: 'What does back pressure do?',
          options: [
            'Compresses messages',
            'Signals or forces producers to slow down when consumers cannot keep up, by bounding queues and rejecting excess work',
            'Duplicates messages for safety',
            'Encrypts the queue',
          ],
          answer: 1,
          explanation:
            'Without a limit an overloaded system just buffers until it fails. A bounded queue makes overload visible and recoverable.',
        },
      ],
      takeaways: [
        'Move slow work to queues and precompute where possible; keep consumers idempotent.',
        'Bound queues and apply back pressure with 429 or 503 and Retry-After.',
        'TCP for reliability, UDP for timeliness; REST at the edge, RPC between internal services.',
      ],
      exercises: [
        {
          title: 'REST or RPC, TCP or UDP',
          prompt:
            'Choose for each: (a) a public API for partners, (b) calls between two internal services needing low latency and a strict contract, (c) a multiplayer game sending positions 30 times a second, (d) a file download.',
          hints: [
            'Public and cacheable points to REST.',
            'Occasional loss is fine if the next update replaces it.',
            'A file must arrive complete and in order.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) REST over HTTP/TCP - universal, cacheable, easy for partners
(b) RPC (gRPC)        - compact, typed, generated clients, low latency
(c) UDP               - a lost position is replaced by the next one; retransmission would only add lag
(d) TCP (HTTP)        - needs reliable, ordered delivery`,
            },
          ],
          explanation:
            'The deciding question is what a lost or late message costs. For a file it is everything; for a game position it is nothing.',
        },
      ],
    },
  },

  {
    trackId: 'design',
    after: 'async-communication',
    lesson: {
      id: 'ood-lru-cache',
      title: 'Object-oriented design: an LRU cache and a parking lot',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'How to turn a vague object-design prompt into classes with clear responsibilities, shown with an O(1) LRU cache and a parking lot.',
      objectives: [
        'Derive classes and methods from the nouns and verbs of a prompt',
        'Implement an LRU cache with O(1) get and put',
        'Model a parking lot with small, testable types',
      ],
      sections: [
        {
          heading: 'From prompt to classes',
          paragraphs: [
            'Read the prompt and underline **nouns** (candidate classes: vehicle, spot, ticket) and **verbs** (candidate methods: park, release, calculate fee). Ask about constraints first: how many vehicle types, how is the fee computed, is it multi-threaded? Then sketch the public API before any internals, and add types only when a responsibility does not fit an existing one.',
            'Prefer small immutable value types (records), interfaces where behaviour varies, and composition. Keep each class\'s invariants inside it so the rest of the code cannot break them.',
          ],
        },
        {
          heading: 'An LRU cache with O(1) operations',
          paragraphs: [
            'An LRU cache needs two things at constant time: find an entry by key, and know which entry was used least recently. A **hash map** gives the lookup; a **doubly linked list** keeps usage order and lets you move or remove a node in O(1). On every access move the node to the front; when full, evict the node at the back and remove it from the map. (Java\'s `LinkedHashMap` in access-order mode does exactly this, but implementing it once shows the idea.)',
          ],
          code: [
            {
              lang: 'java',
              file: 'cache/LruCache.java',
              code: `public final class LruCache<K, V> {
    private final int capacity;
    private final Map<K, Node<K, V>> index = new HashMap<>();
    private final Node<K, V> head = new Node<>(null, null);   // sentinel: most recent is head.next
    private final Node<K, V> tail = new Node<>(null, null);   // sentinel: least recent is tail.prev

    public LruCache(int capacity) {
        if (capacity <= 0) throw new IllegalArgumentException("capacity must be positive");
        this.capacity = capacity;
        head.next = tail;
        tail.prev = head;
    }

    public synchronized V get(K key) {
        var node = index.get(key);
        if (node == null) return null;
        unlink(node);
        pushFront(node);
        return node.value;
    }

    public synchronized void put(K key, V value) {
        var node = index.get(key);
        if (node != null) {
            node.value = value;
            unlink(node);
            pushFront(node);
            return;
        }
        if (index.size() == capacity) {
            var eldest = tail.prev;
            unlink(eldest);
            index.remove(eldest.key);
        }
        node = new Node<>(key, value);
        index.put(key, node);
        pushFront(node);
    }

    private void unlink(Node<K, V> n) { n.prev.next = n.next; n.next.prev = n.prev; }

    private void pushFront(Node<K, V> n) {
        n.next = head.next;
        n.prev = head;
        head.next.prev = n;
        head.next = n;
    }

    private static final class Node<K, V> {
        final K key;
        V value;
        Node<K, V> prev, next;
        Node(K key, V value) { this.key = key; this.value = value; }
    }
}`,
            },
          ],
        },
        {
          heading: 'A parking lot',
          paragraphs: [
            'Nouns: lot, level, spot, vehicle, ticket. Verbs: park, release, compute fee. Spot sizes and vehicle needs form an ordered enum; a vehicle fits any spot at least as large as it needs, and you give it the smallest free one. The lot owns the free spots; a ticket records where and when, so releasing and charging need no other state.',
            'Keep pricing separate (an interface) so rates can change without touching parking logic, and make the lot\'s methods safe for concurrent callers if several entrances exist.',
          ],
          code: [
            {
              lang: 'java',
              file: 'parking/ParkingLot.java',
              code: `enum SpotSize { SMALL, MEDIUM, LARGE }

record Vehicle(String plate, SpotSize needs) {}
record Spot(int id, SpotSize size) {}
record Ticket(UUID id, Vehicle vehicle, Spot spot, Instant entered) {}

final class ParkingLot {
    private final Map<SpotSize, Deque<Spot>> free = new EnumMap<>(SpotSize.class);

    ParkingLot(List<Spot> spots) {
        for (SpotSize size : SpotSize.values()) free.put(size, new ArrayDeque<>());
        spots.forEach(spot -> free.get(spot.size()).add(spot));
    }

    synchronized Optional<Ticket> park(Vehicle vehicle, Instant now) {
        for (SpotSize size : SpotSize.values()) {                 // smallest spot that fits first
            if (size.compareTo(vehicle.needs()) < 0) continue;
            Spot spot = free.get(size).poll();
            if (spot != null) return Optional.of(new Ticket(UUID.randomUUID(), vehicle, spot, now));
        }
        return Optional.empty();                                   // lot full for this vehicle
    }

    synchronized void release(Ticket ticket) {
        free.get(ticket.spot().size()).add(ticket.spot());
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why does an LRU cache combine a hash map with a doubly linked list?',
          options: [
            'To save memory',
            'The map gives O(1) lookup and the list gives O(1) move-to-front and eviction of the least recently used entry',
            'To make it thread-safe',
            'To sort keys',
          ],
          answer: 1,
          explanation:
            'Each structure covers the other\'s weakness: the map cannot track order and the list cannot find a key quickly.',
        },
        {
          question: 'In the parking lot, why keep pricing behind an interface?',
          options: [
            'Interfaces are faster',
            'Rates can change or vary without modifying the parking logic',
            'Records cannot hold prices',
            'It removes the need for tickets',
          ],
          answer: 1,
          explanation:
            'Separating a part that changes often from the part that is stable limits the blast radius of a change.',
        },
      ],
      takeaways: [
        'Derive classes from nouns and methods from verbs; design the API before the internals.',
        'LRU = hash map + doubly linked list for O(1) get, put and eviction.',
        'Use small immutable types, isolate what changes, and keep invariants inside the class that owns them.',
      ],
      exercises: [
        {
          title: 'Test the eviction order',
          prompt:
            'Write a JUnit test for `LruCache` with capacity 2. Put `a` and `b`, read `a`, then put `c`. Assert that `b` was evicted while `a` and `c` remain.',
          starter: {
            lang: 'java',
            file: 'LruCacheTest.java',
            code: `class LruCacheTest {
    @Test
    void evicts_the_least_recently_used_entry() {
        // TODO
    }
}`,
          },
          hints: [
            'Reading `a` makes it the most recently used, so `b` becomes the eldest.',
            'A get on a missing key returns null.',
            'AssertJ: assertThat(cache.get("b")).isNull();',
          ],
          solution: [
            {
              lang: 'java',
              file: 'LruCacheTest.java',
              code: `class LruCacheTest {
    @Test
    void evicts_the_least_recently_used_entry() {
        var cache = new LruCache<String, Integer>(2);
        cache.put("a", 1);
        cache.put("b", 2);
        cache.get("a");            // a is now the most recently used
        cache.put("c", 3);         // capacity exceeded: b is evicted

        assertThat(cache.get("b")).isNull();
        assertThat(cache.get("a")).isEqualTo(1);
        assertThat(cache.get("c")).isEqualTo(3);
    }
}`,
            },
          ],
          explanation:
            'The read of "a" is the whole point of the test: without it, "a" would be the eldest and be evicted instead. Eviction order is the behaviour that defines an LRU cache.',
        },
      ],
    },
  },
];
