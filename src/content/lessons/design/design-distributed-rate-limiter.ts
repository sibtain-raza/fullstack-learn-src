import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designDistributedRateLimiter: LessonSource = {
  id: 'design-distributed-rate-limiter',
  title: 'Worked design: a distributed rate limiter',
  level: 'Advanced',
  summary:
    'The system-design version of the rate limiter: where the limiter sits, the algorithms and their trade-offs, sharing counters across many servers with Redis and an atomic Lua script, rules and identification, multi-region and hot-key problems, and the decision to fail open or fail closed when the limiter itself breaks.',
  objectives: [
    'Place a rate limiter in a request path and identify clients and rules',
    'Compare fixed window, sliding window and token bucket for accuracy, memory and burst behaviour',
    'Implement an atomic distributed counter in Redis and explain why a read-then-write is wrong',
    'Handle multi-region limits, hot keys and the failure of the limiter itself',
  ],
  designFirst:
    'Before reading on, sketch your own design. An API serves 50,000 requests per second from 200 servers. Each API key may make 100 requests per minute (some partners 10,000). Excess requests get an error. List where the limiter runs, what it stores, which algorithm you choose and why, and what happens when the store holding the counters is down.',
  sections: [
    {
      heading: 'Step 1: requirements and placement',
      paragraphs: [
        '**Functional requirements.** Limit requests by a **key** (API key, user id, IP address, or a combination) according to **rules** (100 per minute for the free plan, 10,000 for partners, 5 per minute for a login endpoint). Reject excess requests with **HTTP 429 Too Many Requests** and a `Retry-After` header, and return remaining-quota headers on success. Rules can change without a deploy. **Non-functional:** the limiter sits on **every request**, so it must add very little latency (a few milliseconds at most), be **highly available** (it must not become the reason the API is down), and be reasonably **accurate** across many servers. Out of scope: billing metering, which needs exact counts and durable storage, unlike a limiter, which can tolerate small errors.',
        '**Where it runs.** Three common placements. In the **application** as a library or filter: easy, but every service reimplements it and each instance only sees its own traffic. At an **API gateway or edge proxy** (Envoy, NGINX, Kong, a cloud gateway): one place, shared rules, and the usual answer for per-client limits at scale. As a **separate rate-limit service** that gateways or applications call: flexible and consistent, at the cost of a network hop on every request. A good design uses a gateway filter that calls a fast shared store directly (or a small local service), with **coarse protection at the CDN or WAF** for floods and abusive IPs, so cheap rejection happens as early as possible.',
        '**Clients and rules.** The key identifies who is limited: an authenticated API key or user id is best, an IP is a fallback for anonymous traffic but punishes users behind shared NATs, and combined keys (user and endpoint) allow finer limits. Rules live in a **configuration store** (a database table or config service) cached in each limiter node and refreshed every few seconds, with shape `{ key type, endpoint pattern, limit, window, algorithm }`. Keep a default rule for unknown keys, and a way to override a single misbehaving client at runtime.',
      ],
    },
    {
      heading: 'Step 2: algorithms and the shared counter',
      paragraphs: [
        'Four algorithms recur, and the interviewer wants the trade-offs. **Fixed window**: count requests in each clock window (for example the current minute) and reject over the limit. One counter per key, tiny memory, and simple, but a client can send the full limit at the end of one window and again at the start of the next, **doubling the allowed burst** at the boundary. **Sliding window log**: store a timestamp per request and count those in the last N seconds. Exact, but memory grows with the limit (a 10,000 per minute key stores 10,000 entries). **Sliding window counter**: keep the counts for the current and previous windows and weight the previous by how much of it still overlaps the sliding window (`estimate = current + previous × overlap`). Two counters, close to exact, and a good default. **Token bucket**: a bucket of up to `capacity` tokens refills at a steady rate and each request takes one. It allows **controlled bursts** up to the capacity while limiting the long-run average, needs two values per key (tokens and last refill time), and is what many public APIs use. A **leaky bucket** smooths output to a constant rate by queueing, which suits shaping traffic to a fragile downstream and is less common for client-facing limits.',
        '**The shared counter.** With 200 servers, counters must be shared, or each server enforces its own limit and a client gets 200 times the quota. **Redis** is the usual store: in-memory, a sub-millisecond operation, and sharded by key. The trap is **read-then-write**: if the server does `GET count`, compares, then `SET count+1`, two servers interleave and both pass. Use an **atomic** operation. For a fixed window, `INCR key` returns the new count atomically, and `EXPIRE key window` on first creation sets its lifetime (do both in one Lua script so a crash between them cannot leave a counter that never expires). For a token bucket or sliding window counter, send a **Lua script**: Redis runs it atomically, so the read, the arithmetic and the write cannot interleave, and it costs one round trip. Pass the current time from the caller or read Redis `TIME` inside the script, so servers with drifting clocks do not disagree.',
        '**Accuracy versus cost.** A strict global counter needs a Redis round trip on every request. At 50,000 requests per second that is 50,000 Redis operations per second, which a sharded cluster handles easily, but the added latency (about a millisecond) matters. Options to cut it: **local batching** (each gateway node asks Redis for a batch of tokens, say 10, and spends them locally, with small over-admission as the price), **approximate local counters** that sync periodically, and **applying the limiter only to key families that need it**. State the accuracy you promise: "within a few percent of the limit" is usually fine for abuse protection, and not fine for billing.',
        '**Fail open or fail closed.** If Redis is slow or down, the limiter must decide. **Fail open** (allow requests) keeps the API available but removes protection exactly when something is wrong; **fail closed** (reject) protects the backend but turns a limiter outage into a total outage. Most public APIs **fail open with a short timeout** (for example 5 ms), plus a **local fallback** with a coarse per-node limit so a flood is still contained, and an alert. Security-sensitive limits (login attempts, OTP sends) may deliberately fail closed. Say which and why.',
      ],
      code: [
        {
          lang: 'lua',
          file: 'token_bucket.lua',
          code: `-- KEYS[1] = bucket key; ARGV = capacity, refill_per_sec, now_ms, cost
-- Atomic: Redis executes the whole script without interleaving, so no read-then-write race.
local capacity = tonumber(ARGV[1])
local refill   = tonumber(ARGV[2])
local now      = tonumber(ARGV[3])
local cost     = tonumber(ARGV[4])

local data   = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(data[1])
local ts     = tonumber(data[2])
if tokens == nil then tokens = capacity; ts = now end

local elapsed = math.max(0, now - ts) / 1000.0
tokens = math.min(capacity, tokens + elapsed * refill)

local allowed = 0
if tokens >= cost then tokens = tokens - cost; allowed = 1 end

redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(capacity / refill * 1000) * 2)   -- idle keys disappear
return { allowed, math.floor(tokens) }`,
        },
        {
          lang: 'java',
          file: 'RedisRateLimiter.java',
          code: `@Component
class RedisRateLimiter {
  private final StringRedisTemplate redis;
  private final DefaultRedisScript<List> script = new DefaultRedisScript<>(loadScript("token_bucket.lua"), List.class);
  RedisRateLimiter(StringRedisTemplate redis) { this.redis = redis; }

  Decision check(String key, Rule rule) {
    try {
      List<Long> r = redis.execute(script, List.of("rl:" + rule.name() + ":" + key),
          String.valueOf(rule.capacity()), String.valueOf(rule.refillPerSecond()),
          String.valueOf(System.currentTimeMillis()), "1");
      return new Decision(r.get(0) == 1, r.get(1));
    } catch (RuntimeException redisDown) {
      return rule.failClosed() ? Decision.deny() : Decision.allowFallback();   // an explicit, documented policy
    }
  }
}

// In a gateway filter:
//   Decision d = limiter.check(apiKey, rules.forKey(apiKey, path));
//   response.setHeader("X-RateLimit-Remaining", String.valueOf(d.remaining()));
//   if (!d.allowed()) { response.setStatus(429); response.setHeader("Retry-After", "1"); return; }`,
        },
      ],
      walkthrough: {
        title: 'One request through the limiter, then a burst, then a Redis failure',
        steps: [
          'A request arrives at a gateway node with `X-Api-Key: k_71`. The filter looks up the rule from its cached config: token bucket, capacity 100, refill 100 per 60 seconds (about 1.67 a second), cost 1.',
          'The filter calls the Lua script on the Redis shard that owns `rl:default:k_71` (chosen by hashing the key). The script computes the refilled tokens from the elapsed time, takes one, stores the new state and returns `{1, 99}`. The gateway sets the remaining-quota header and forwards the request. The round trip took about one millisecond.',
          'The client then sends 150 requests within a second. The first 99 tokens are taken, and the next 51 calls return `{0, 0}`. The gateway answers each with 429 and `Retry-After: 1`. Because the script is atomic, requests arriving at 30 different gateway nodes at the same moment cannot take the same token twice.',
          'After a quiet minute, the bucket has refilled to 100 and the client can burst again. This is the token-bucket behaviour: bursts allowed up to the capacity, and the long-run rate capped by the refill rate.',
          'Now the Redis shard for this key stops responding. The call times out after 5 ms and the limiter falls back to the `allowFallback` policy: a per-node, in-memory coarse limit of 200 requests a second per key, and an alert fires. The API stays up, and a flood is still contained, if less precisely.',
          'For the login endpoint the rule has `failClosed = true`, so during the same outage login attempts are rejected rather than allowed unlimited. The team has chosen between availability and protection per rule, and documented it.',
        ],
      },
    },
    {
      heading: 'Step 3: scale, regions and hot keys',
      paragraphs: [
        '**Scaling Redis.** Shard counters across a Redis Cluster by key, so each key lives on one shard and the script runs there. Add shards as traffic grows, use replicas for failover (an async replica may lose the last few updates on failover, which is acceptable for a limiter), and set `maxmemory` with a TTL on every key so that idle clients cost nothing. Keep keys short and bounded in number: a key per client per rule, not per request.',
        '**Multiple regions.** A limit shared across regions is the hardest case. Strictly synchronising counters across continents adds 100 ms or more to every request, which is unacceptable. The usual options: **enforce per region** with the limit divided by traffic share (a client allowed 1,000 a minute gets 600 in the home region and 400 elsewhere); **sync asynchronously** between regions every second or so and accept brief over-admission; or **route each client to a home region** for limiting. The honest answer states the trade-off: a global limit is approximate, and the error is bounded by the sync interval times the rate.',
        '**Hot keys.** A single abusive client or one very large partner can send enough traffic that one Redis shard becomes the bottleneck. Mitigate by pushing coarse rejection earlier (WAF or edge rules block the abuser before it reaches Redis), by **local pre-checks** (a node that has just rejected a key keeps rejecting it from memory for a second, without calling Redis), and by **splitting the limit across sub-keys** for very high quotas (a partner with 10,000 a second gets ten buckets of 1,000, chosen randomly), accepting small imprecision.',
        '**What to measure and how to test.** Track allowed and rejected counts per rule, limiter latency (p99 under 5 ms), Redis errors and fallback activations, the number of keys, and false positives (legitimate clients rejected, found from support tickets and from rejected-then-succeeded patterns). Test with a load tool that sends bursts from many nodes at one key and asserts the allowed count never exceeds the limit by more than the documented error. Finish by naming what you simplified (a single algorithm, simple rules) and likely follow-ups: priority tiers, cost-based limits (a heavy endpoint costs 10 tokens), per-endpoint limits, and rate limiting inside a microservice mesh.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Stripe\'s [Scaling your API with rate limiters](https://stripe.com/blog/rate-limiters) describes four limiter types in production, and Cloudflare\'s [counting things at scale](https://blog.cloudflare.com/counting-things-a-lot-of-different-things/) and [sliding window](https://blog.cloudflare.com/counting-things-a-lot-of-different-things/) writing explain the sliding window counter. Alex Xu\'s *System Design Interview* volume 1 has a rate limiter chapter, and the Redis documentation covers [Lua scripting](https://redis.io/docs/latest/develop/interact/programmability/eval-intro/). The earlier building-for-scale lesson covers throttling and the 429 contract, and the worked LLD lesson implemented the in-process version. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Rate limit at the gateway, with coarse protection at the edge, keyed by API key or user (IP as a fallback) and driven by cached rules.',
    'Fixed window is simple but allows double bursts at boundaries; sliding window counter is a good default; token bucket allows controlled bursts.',
    'Counters must be shared and atomic: a Redis Lua script (or INCR with EXPIRE in a script) avoids the read-then-write race.',
    'Cut latency with local token batches and local pre-checks, and state the accuracy you promise.',
    'Decide fail-open or fail-closed per rule, with a local fallback limit and an alert.',
    'Multi-region limits are approximate: split per region or sync asynchronously, and bound the error.',
  ],
  recall: [
    {
      prompt: 'What is the flaw of the fixed-window algorithm?',
      answer: 'A client can use the full limit at the end of one window and again at the start of the next, allowing up to twice the limit in a short span around the boundary.',
    },
    {
      prompt: 'Why must the Redis operation be atomic, and how do you achieve it?',
      answer: 'A GET then SET lets two servers both pass the check. Use INCR (with EXPIRE set in the same script) or a Lua script that reads, computes and writes in one step.',
    },
    {
      prompt: 'Token bucket versus sliding window counter: when would you pick each?',
      answer: 'Token bucket when controlled bursts are desired (the common API default). Sliding window counter when a smooth, close-to-exact count over a window is wanted with two counters of memory.',
    },
    {
      prompt: 'What happens when the limiter\'s Redis is down, and what are your options?',
      answer: 'Fail open (keep serving, lose protection) or fail closed (protect, but cause an outage). Common choice: fail open with a short timeout and a local coarse limit, with fail closed for login or OTP rules.',
    },
    {
      prompt: 'How do you apply a limit across regions?',
      answer: 'Divide it per region by traffic share, sync counters asynchronously and accept bounded over-admission, or pin each client to a home region. Synchronous global counters are too slow.',
    },
  ],
  exercises: [
    {
      title: 'Design the rules and failure behaviour',
      prompt:
        'An e-commerce API has three classes of traffic: anonymous browsing (by IP), logged-in users, and partners with contracts. (1) Propose rules, keys and algorithms for each, including the login endpoint and an expensive search endpoint. (2) Explain how a partner with 10,000 requests a second avoids melting one Redis shard. (3) A customer behind a corporate NAT of 5,000 employees gets blocked by an IP rule: what do you change? (4) Describe what the dashboard must show for the first week after launch.',
      hints: [
        'Different traffic classes need different keys: IP for anonymous, user id after login, API key for partners.',
        'Cost-based limits let an expensive endpoint spend more tokens than a cheap one.',
        'A very high quota can be split across sub-keys and checked locally first.',
        'Shared IPs punish many users, so prefer authenticated keys and raise IP limits for known NATs.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'rules.md',
          code: `1. Rules
   - anonymous browse: key = IP, token bucket capacity 60 refill 60/min (fail open)
   - logged-in user: key = user id, capacity 300 refill 300/min
   - login endpoint: key = IP + username, fixed 5 per 15 min, FAIL CLOSED, plus a per-IP cap of 50 per hour
   - search (expensive): same bucket as the user but cost = 5 tokens per call
   - partner: key = API key, limit from the contract (e.g. 10,000/s), burst capacity 2x

2. Partner at 10,000/s: split into 10 sub-buckets of 1,000/s selected at random per request; the gateway keeps a one-second local cache of
   "this partner is over the limit" so rejected requests never reach Redis; the WAF drops a clearly abusive flood at the edge.
   Error: the split admits slightly over or under the limit; document it (a few percent).

3. Corporate NAT: stop using IP as the main key once the user is authenticated; for anonymous traffic raise the per-IP limit for
   allow-listed NAT ranges and add a signed-cookie or device id as a second key; return clear 429 with Retry-After and a support route.

4. Dashboard: allowed vs rejected per rule and per key class, top 20 rejected keys, limiter p50/p99 latency, Redis error and fallback counts,
   shard CPU and memory, number of keys, and the rejected-then-succeeded rate as a false-positive proxy.`,
        },
      ],
      explanation:
        'Keys follow identity quality (user and API key over IP), costs let expensive calls use more tokens, security endpoints fail closed, very high quotas are split and pre-checked locally, and shared IPs are handled by better keys instead of a looser global limit. The dashboard targets both abuse and false positives.',
    },
  ],
  lab: {
    module: 'production',
    goal: 'A Redis-backed token-bucket limiter behind a Spring filter that holds the limit under concurrent load from many threads, returns 429 with headers, and degrades predictably when Redis is stopped.',
    minutes: 60,
    steps: [
      'Start Redis in Docker. Implement the naive GET/SET limiter and show with 50 threads that it admits more than the limit. Replace it with the Lua token bucket and repeat; the allowed count must not exceed capacity plus refill.',
      'Wrap it in a servlet filter that reads the API key, applies the rule, sets `X-RateLimit-Remaining` and `Retry-After`, and answers 429.',
      'Add a cost-based rule (search costs 5) and show that three searches exhaust a bucket that allows fifteen cheap calls.',
      'Stop Redis during a load test. Implement the 5 ms timeout and a local fallback limit, then show fail-open for browsing and fail-closed for login.',
      'Implement local batching (take 10 tokens at a time) and measure the reduction in Redis calls and the over-admission it causes.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'With 20 servers, a client sometimes gets far more than its limit through. What is the defect?',
      [
        'The read and the write are separate, so servers pass the check together',
        'Redis stores the counter as a string instead of as a native integer',
        'The key is too long and is truncated by the Redis server process',
        'The limit is checked after the request instead of before the request',
      ],
      0,
      'GET then SET is a check-then-act race across servers. Use an atomic INCR with expiry, or a Lua script that does the whole read-compute-write in one step.',
      `long count = Long.parseLong(redis.opsForValue().get(key));\nif (count < LIMIT) {\n  redis.opsForValue().set(key, String.valueOf(count + 1));\n  return true;\n}\nreturn false;`,
    ),
    q(
      undefined,
      'A client sends 100 requests at 11:59:59 and 100 more at 12:00:01 with a limit of 100 per minute. Which algorithm lets both batches through?',
      [
        'Fixed window, because the counter resets at the minute boundary',
        'Sliding window counter, because it weights the previous window',
        'Sliding window log, because it keeps every timestamp precisely',
        'Token bucket, because it never allows more than the capacity',
      ],
      0,
      'A fixed window resets at the boundary, so both bursts are within their own window. Sliding windows and a token bucket would reject most of the second batch.',
    ),
    q(
      'Which is better',
      'The limiter\'s Redis is unreachable. For the public product-search API, what is the usual best behaviour?',
      [
        'Fail open after a short timeout, with a local coarse limit and an alert',
        'Fail closed and reject every request until Redis comes back online',
        'Retry the Redis call in a loop until it succeeds for each request',
        'Disable rate limiting for good and remove the limiter from the path',
      ],
      0,
      'A limiter outage should not take the API down. Failing open with a local fallback keeps service and some protection, while sensitive endpoints such as login may fail closed.',
    ),
    q(
      'Predict the output',
      'A token bucket has capacity 3, refill 1 per second, and is full. At t=0 four calls arrive at the same instant. What are the results?',
      [
        'true, true, true, false',
        'true, true, true, true',
        'true, false, false, false',
        'false, false, false, false',
      ],
      0,
      'The bucket starts with 3 tokens, so three calls succeed and the fourth finds none, since no time has passed to refill. That is controlled burst behaviour.',
      `// capacity = 3, refillPerSecond = 1, bucket is full\nfor (int i = 0; i < 4; i++) System.out.println(limiter.allow("k"));   // all at t = 0`,
    ),
    q(
      undefined,
      'A single partner generates 10,000 requests per second and one Redis shard is saturated. What helps most?',
      [
        'Split the limit across several sub-keys and cache rejections locally',
        'Move every key to a single larger Redis instance with more memory',
        'Reduce the TTL on the key so that it is removed more frequently',
        'Run the Lua script twice per request to double-check the result',
      ],
      0,
      'A hot key concentrates load on one shard. Splitting a high quota across sub-keys and rejecting locally without calling Redis spreads and removes the load.',
    ),
    q(
      undefined,
      'Why are limits across several regions usually approximate?',
      [
        'Synchronising counters across regions on every request adds too much latency',
        'Redis cannot store counters in more than one geographical region',
        'Clients can only be identified by their IP address in other regions',
        'Rate limits are only valid for traffic from a single data centre',
      ],
      0,
      'A synchronous global counter would add roughly the inter-region round trip to every request. Designs use per-region shares or asynchronous sync and accept bounded error.',
    ),
  ],
};
