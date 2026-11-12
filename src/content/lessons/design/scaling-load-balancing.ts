import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const scalingLoadBalancing: LessonSource = {
  id: 'scaling-load-balancing',
  title: 'Scaling, load balancing and caching layers',
  level: 'Intermediate',
  summary:
    'How a single server becomes a fleet: vertical versus horizontal scaling, stateless services, the load balancer and its algorithms, sticky sessions and why consistent hashing exists.',
  objectives: [
    'Compare vertical and horizontal scaling and say when each is the right first move',
    'Explain why stateless application servers are the key to scaling out',
    'Choose a load balancing algorithm and explain what a health check protects you from',
    'Describe how consistent or rendezvous hashing avoids a reshuffle when servers change',
  ],
  sections: [
    {
      heading: 'Scale up or scale out',
      paragraphs: [
        '**Vertical scaling** (scale up) means a bigger machine: more CPU, more memory, a faster disk. It is the cheapest first move because nothing in the software changes. It has two hard limits: the biggest machine you can buy is finite, and one machine is one **single point of failure**. Cost also grows faster than capacity at the top end, since a machine with ten times the cores costs far more than ten times as much.',
        '**Horizontal scaling** (scale out) means more machines doing the same job, with something in front deciding which machine gets each request. Capacity grows roughly in line with the number of machines, commodity hardware is cheap, and losing one machine is a non-event. The price is software complexity: you now have a distributed system, and any state kept inside one machine is a problem. A sensible order is to scale up until it gets expensive or risky, then scale out, and to keep one eye on the design so that scaling out stays possible.',
        'What makes scaling out possible is that the application tier is **stateless**. A stateless server keeps nothing between requests that another server would need: no user session in memory, no uploaded file on local disk. Everything durable lives in a shared store (a database, a cache, object storage), and each request carries what it needs, such as an authentication token. Then any server can handle any request, adding a server is just starting another copy, and killing a server loses nothing. This is the same advice as the stateless-services guidance in the earlier architecture track, and it is the single most important property for horizontal scaling.',
      ],
    },
    {
      heading: 'The load balancer',
      paragraphs: [
        'A **load balancer** sits in front of the fleet, accepts connections and forwards each request to one backend. It gives clients a single stable address, spreads the load, and removes failed servers from rotation. A **layer 4** balancer routes on IP and port without reading the request, so it is very fast. A **layer 7** balancer reads the HTTP request and can route by path, header or cookie (`/api` to one pool, `/static` to another), terminate TLS and retry, at the cost of more work per request.',
        '**Health checks** are what turn a balancer from a spreader into a safety net. The balancer probes each backend (a TCP connect, or an HTTP call to `/health`) every few seconds and takes a backend out of rotation after a few failures, putting it back after a few successes. Without them, a crashed server keeps receiving its share of requests, and a share of your users see errors. A good health endpoint checks what the server needs to serve traffic (can it reach its database?) but is cheap enough not to be a load of its own. The balancer itself must not be a single point of failure, so production setups run a pair, or use a managed one that is redundant by design.',
        'The **algorithm** decides which backend gets the next request. **Round robin** hands them out in turn: simple, and fine when requests cost about the same and servers are equal. **Weighted round robin** gives bigger servers more turns. **Least connections** sends the request to the backend with the fewest in-flight requests, which adapts to uneven request cost and to a slow backend, because a slow one accumulates connections and so receives fewer new ones. **IP hash** or **hashing a key** sends the same client or key to the same backend, which gives affinity. Random with two choices (pick two at random, take the less loaded) is surprisingly good and needs no shared state.',
      ],
      walkthrough: {
        title: 'Why least connections beats round robin when requests differ',
        steps: [
          'Three backends A, B, C. Most requests take 10 ms, but one in ten takes 2 seconds (a heavy report).',
          '**Round robin** deals requests out strictly in turn. By bad luck, A receives several heavy ones in a row. Each holds a worker for 2 seconds, A\'s queue grows, and its latency climbs while B and C sit half idle.',
          '**Least connections** looks at in-flight counts. A, holding five heavy requests, shows 5 connections; B and C show 1. New requests go to B and C until A drains.',
          'The slow backend is **self-correcting**: it gets less new work exactly because it is busy. No one had to predict which requests are heavy.',
          'The cost of least connections is that the balancer must track a counter per backend, which a stateless round robin does not. For equal, uniform requests the two behave about the same.',
        ],
      },
    },
    {
      heading: 'Sticky sessions and consistent hashing',
      paragraphs: [
        '**Sticky sessions** (session affinity) pin a client to one backend, usually with a cookie, so that state held in that server\'s memory keeps working. It is a patch for a stateful design, and it has costs: load becomes uneven (a few heavy users pile onto one server), and when that server dies its users lose their sessions. Prefer moving the session to a shared store or into a signed token. Affinity is still useful for a deliberate reason, such as sending requests for the same key to the server that has its data cached.',
        'That use brings a problem. If you pick the server with `hash(key) % serverCount`, adding or removing one server changes the count, so **almost every key moves to a different server**. For a cache fleet that means nearly every entry is suddenly a miss, and the database behind it takes the whole load at once. **Consistent hashing** fixes this by making only about `1/N` of the keys move when a server is added or removed. The classic version places servers on a ring and gives each key to the next server clockwise. **Rendezvous (highest-random-weight) hashing** reaches the same goal more simply: for each key, score every server with `hash(server + key)` and pick the highest. Remove a server and only the keys it owned move, each to its second-highest scorer.',
        'Cache layers apply the same ideas. A browser or CDN cache in front, an application cache beside the servers, and a database cache behind each cut the work the layer below must do. Each layer should absorb most of the traffic that reaches it, which is why a modest hit rate on the first layer matters more than a perfect hit rate on the last. The cache lessons later in the track go into patterns and invalidation.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Rendezvous.java',
          code: `static String owner(String key, List<String> servers) {
    String best = null;
    long bestScore = Long.MIN_VALUE;
    for (String server : servers) {
        long score = hash(server + "|" + key);        // any good 64-bit hash
        if (best == null || score > bestScore) {
            best = server;
            bestScore = score;
        }
    }
    return best;     // remove a server: only its keys move; the others keep their top scorer
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Scale in this order',
        body: 'Measure and fix the bottleneck, add caching, scale the stateless tier out behind a load balancer, then deal with the data tier (replicas, then partitioning). Most systems never need the last step, and each step costs more than the one before.',
      },
    },
  ],
  takeaways: [
    'Scale up first because it is cheap; scale out for capacity and fault tolerance.',
    'Stateless application servers (state in shared stores or tokens) make scaling out possible.',
    'A load balancer gives one address, spreads load and uses health checks to drop dead backends.',
    'Round robin suits uniform work; least connections adapts to uneven or slow backends.',
    'Sticky sessions patch statefulness and unbalance load; prefer a shared session store or a token.',
    'hash % N reshuffles nearly every key when N changes; consistent or rendezvous hashing moves only about 1/N.',
  ],
  exercises: [
    {
      title: 'Design the scale-out step',
      prompt:
        'A single Spring Boot server keeps shopping carts in a `HashMap` in memory and saves uploaded avatars to its local disk. You must run three copies behind a load balancer. List what breaks and how you would fix each, and say which load balancing algorithm you would pick and why. Then run the lab to build the algorithms.',
      hints: [
        'What does the second server see when a user hits server one first?',
        'Where could carts and avatars live so every server can read them?',
        'Are the requests the same cost?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Breaks: (1) the cart map lives in one JVM, so a request that lands on another server sees an empty cart;
        (2) avatars on one disk are missing on the other two; (3) restarts lose the carts.
Fix:    carts into a shared store (Redis or the database), keyed by user id; avatars into object storage
        (S3 style) with a URL in the database. The servers become stateless.
LB:     layer 7, health check on /health, least connections (uploads and reports vary in cost).
        Do not use sticky sessions: they hide the problem and a server death would still lose carts.`,
        },
      ],
      explanation:
        'The pattern generalises: find every place a server keeps something another server would need, and move it to a shared store before adding the second server.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Build the three selection strategies behind a load balancer: round robin that skips unhealthy backends, least connections that tracks in-flight work, and rendezvous hashing that moves only the keys it must.',
    minutes: 40,
    steps: [
      'Run `./lab scaling-load-balancing`. `RoundRobin` and `LeastConnections` implement `Balancer`; `Rendezvous` picks an owner for a key.',
      '`RoundRobin.next()` cycles through the healthy backends in order, skipping any marked down, and throws `IllegalStateException` when none are healthy.',
      '`LeastConnections.acquire()` returns the healthy backend with the fewest in-flight requests (ties go to the earliest registered) and counts it; `release(backend)` ends a request and never goes below zero.',
      '`Rendezvous.owner(key, servers)` scores each server with the provided `score` function and returns the highest. The test proves that removing a server moves only that server\'s keys, and that `hash % N` would have moved most keys.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Requests vary from 10 ms to 2 seconds in cost. Which load balancing algorithm adapts best?',
      ['Round robin', 'Least connections', 'IP hash', 'Weighted round robin'],
      1,
      'Least connections sends new work to the backend with the fewest in-flight requests, so a backend stuck on heavy requests automatically receives less. Round robin ignores load entirely.',
    ),
    q(
      'Predict the output',
      'A cache fleet picks a server with `hash(key) % 4`. A fifth server is added, so the code becomes `hash(key) % 5`. Roughly what share of keys now map to a different server?',
      ['About 20%', 'About 40%', 'About 80%', 'About 100%'],
      2,
      'A key keeps its server only when hash mod 4 equals hash mod 5, which holds for about one key in five. Around 80% move, so most cache entries become misses at once.',
      `int server = Math.floorMod(key.hashCode(), servers.size());
// servers.size() goes from 4 to 5`,
    ),
    q(
      'Spot the bug',
      'A team adds a second server behind a load balancer and users start getting logged out at random. What is the likely cause?',
      [
        'The load balancer drops cookies',
        'Sessions live in one server\'s memory',
        'TLS is terminated on the balancer',
        'The health check is too frequent',
      ],
      1,
      'A session held in one JVM\'s memory exists only on that server. Requests that land on the other server find no session. Move sessions to a shared store or use a token.',
      `@Component @SessionScope   // in-memory, per JVM
class Cart { Map<String, Integer> items = new HashMap<>(); }`,
    ),
    q(
      undefined,
      'What does a load balancer health check protect you from?',
      [
        'Slow SQL queries on the database',
        'Traffic reaching a crashed backend',
        'Clients sending malformed requests',
        'Uneven request cost between users',
      ],
      1,
      'The balancer probes each backend and removes failing ones from rotation, so users are not sent to a server that cannot answer. It does not fix slow queries or uneven cost.',
    ),
    q(
      undefined,
      'Why is consistent or rendezvous hashing preferred over `hash % N` for a cache fleet?',
      [
        'It balances load perfectly',
        'Few keys move when servers change',
        'It removes the need for any servers',
        'It makes hashing run faster',
      ],
      1,
      'When a server joins or leaves, only about 1/N of the keys change owner. With modulo hashing nearly all do, which empties the cache and floods the database.',
    ),
  ],
  recall: [
    {
      prompt: 'Why must application servers be stateless to scale out, and where does the state go?',
      answer:
        'If a server keeps something in memory or on local disk that another server would need (a session, an uploaded file), requests that land elsewhere break. State moves to shared stores: sessions and carts to Redis or the database, files to object storage, identity into a signed token. Then any server can serve any request and servers can be added or killed freely.',
    },
    {
      prompt: 'Name four load balancing algorithms and when each fits.',
      answer:
        'Round robin: equal servers, uniform requests. Weighted round robin: servers of different size. Least connections: uneven or slow requests, since busy backends receive less. Hashing on IP or key: affinity, such as sending a key to the server that caches it. Random-two-choices is a stateless near-equivalent of least connections.',
    },
    {
      prompt: 'What problem does consistent (rendezvous) hashing solve and how does rendezvous work?',
      answer:
        'With hash % N, changing the server count remaps nearly every key, wiping a cache and flooding the database. Rendezvous hashing scores every server with hash(server + key) and picks the highest; removing a server moves only the keys it owned, each to its next-highest scorer, so only about 1/N of keys move.',
    },
  ],
};
