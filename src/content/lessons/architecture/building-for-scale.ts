import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const buildingForScale: LessonSource = {
  id: 'building-for-scale',
  title: 'Building for scale: load shifting, throttling and graceful degradation',
  level: 'Advanced',
  summary:
    'Practical patterns that keep a system usable under stress: moving work in time with queues, limiting clients fairly with a token bucket and a clear 429, capping concurrency with bulkheads, and deciding in advance what each feature does when a dependency is down.',
  objectives: [
    'Shift work off the request path with queue-based load levelling',
    'Throttle clients with a token bucket and communicate limits with 429 and Retry-After',
    'Classify features as essential or optional and define their degraded behaviour',
  ],
  sections: [
    {
      heading: 'Overload is the normal failure',
      paragraphs: [
        'Systems rarely fail because they are too slow on a quiet Tuesday. They fail on the day a marketing email goes out, a feature goes viral, a client has a bug and retries in a tight loop, or a dependency gets slow and everything piles up behind it. The question is not whether load will exceed capacity, but what happens when it does. A system that has no plan degrades **unpredictably**: queues grow without bound, latency climbs for everyone, threads and connections run out, and what started as a spike becomes an outage that outlasts the spike.',
        'There are three families of answer, and a robust system uses all of them. **Shift** the work to a later or slower lane so that a peak does not have to be handled at the moment it arrives. **Limit** what any one client can demand, so one noisy caller cannot starve the rest. **Degrade** deliberately: decide ahead of time which parts of the product are essential and which can be switched off or simplified, so that a failure costs a feature and not the whole page.',
        'They share a principle you have met in several lessons: **bound everything** (queues, concurrency, retries, time) and make the limit **visible** to the caller, so that overload shows up as a clear "not now", which a client can act on, rather than as silence, timeouts and a slow collapse.',
      ],
    },
    {
      heading: 'Load shifting: move the work in time',
      paragraphs: [
        'Much of the work a request triggers does not have to finish **inside** the request. Generating a report, importing a spreadsheet, sending emails, resizing images and updating search indexes can all happen a few seconds or minutes later without anyone noticing, and often with nobody waiting at all. **Load shifting** (or queue-based load levelling) exploits that. The request does the minimum needed to accept the work, puts a message on a queue, and answers immediately, usually with **202 Accepted** and a way to check on progress. A pool of workers takes jobs from the queue at a **steady rate** that the system can sustain.',
        'The queue is a **shock absorber**. If a thousand jobs arrive in one second and the workers can do a hundred a second, the queue grows for ten seconds and then drains. Without it, the same burst would need a thousand things done at once, which means a thousand threads, connections and database sessions, and the system would fall over. With it, the burst only costs **latency** for the jobs near the back, which for background work is acceptable.',
        'The caveats are the ones from the messaging lessons. The queue must be **bounded**, or a sustained overload simply moves the failure from "slow" to "out of memory". It must deliver **at least once**, so workers are idempotent. A job that always fails must go to a **dead-letter queue**. And you must measure its **depth and the age of its oldest message**, since a queue that is growing steadily means the workers are permanently too slow, and no amount of buffering fixes that.',
        'Similarly, **precomputation** shifts work earlier instead of later: compute the expensive result on a schedule (the sales rank, the recommendations, the homepage) and serve it from a cache, so reading is instant and the heavy work is done at a time and rate of your choosing.',
      ],
    },
    {
      heading: 'Throttling: limit what any client can ask for',
      paragraphs: [
        '**Rate limiting** puts a ceiling on how much one client (identified by API key, user id or address) may do. It protects the system from a buggy client, a scraper or an attacker, and it makes the service **fair**: one tenant cannot consume the capacity that others paid for. When the limit is hit the server answers **429 Too Many Requests**, and a well-behaved API adds a **`Retry-After`** header saying how many seconds to wait, so that clients back off intelligently instead of hammering.',
        'The standard algorithm is the **token bucket**. Picture a bucket holding up to `capacity` tokens. Tokens are added at a steady **refill rate** (say 10 per second) up to the capacity, and every request must take one token to proceed. A client that has been quiet has a full bucket and can make a short **burst** of `capacity` requests at once; after that it is held to the refill rate. This is usually what you want: it allows natural bursts while enforcing an average. (A **fixed window** counter, "100 requests per minute", is simpler but lets a client send 100 at the end of one minute and 100 at the start of the next. A **sliding window** or the token bucket avoids that edge.)',
        'Two details matter in production. The counters must live in a **shared store** (Redis, with an atomic increment or a script) if you run several instances, or each instance enforces its own separate limit and the real limit is multiplied. And choose **what to limit by** carefully: per user, per API key, per IP, and possibly per endpoint, with stricter limits on expensive or sensitive operations such as login attempts, where a limit also blunts password guessing.',
      ],
      walkthrough: {
        title: 'A token bucket with capacity 5 and a refill of 1 token per second',
        steps: [
          'The bucket starts **full**: 5 tokens. A client sends 5 requests in the same instant. Each takes a token and succeeds. The bucket is now empty.',
          'The sixth request, at the same instant, finds no token. The server answers **429** with `Retry-After: 1`, because one token will be available in one second.',
          'The client waits 1 second. The bucket has refilled by one token (1 per second), so the next request succeeds, and the bucket is empty again.',
          'The client stays idle for 10 seconds. The bucket refills at 1 per second but is **capped at 5**, so it holds 5, not 10. The client can burst 5 again but cannot bank unlimited credit.',
          'Over a long time the client is held to **one request per second on average**, with bursts of up to 5 after quiet periods. A client that is polite is never throttled, and one that hammers is limited to the sustainable rate.',
          'The `Retry-After` value is computed from the shortfall: with 0.4 tokens in the bucket, a request needing 1 token must wait `(1 - 0.4) / 1` = 0.6 seconds, rounded **up** to 1 second.',
        ],
      },
    },
    {
      heading: 'Bulkheads, and degrading on purpose',
      paragraphs: [
        'Limiting callers protects you from outside load. Limiting your **own calls to dependencies** protects you from a slow dependency. A **bulkhead** (named after the compartments in a ship\'s hull) caps how many concurrent calls may be in progress to one dependency. If the recommendation service becomes slow, calls to it pile up. With a bulkhead of, say, 10 concurrent calls, the eleventh is **rejected immediately** instead of occupying another thread, so the slowness is contained to a small, separate pool, and the threads that serve checkout are never consumed. A semaphore is enough to build one.',
        '**Graceful degradation** is deciding what to do when something fails or is rejected. Do it per feature, **before** the incident, because under pressure no one thinks clearly. Classify each dependency. An **essential** one is without which the operation is meaningless: the product page cannot render without a price, and checkout cannot complete without payment, so failure is an error and the caller is told clearly. An **optional** one only enriches: reviews, recommendations, recently viewed. When it fails or is rejected, return a **fallback** and carry on: an empty list, a cached copy that is a little stale, a default, or simply leave the section out.',
        'Make the degraded behaviour **honest and observable**. The page should still tell the truth ("recommendations are unavailable") or omit the section cleanly, never show wrong data as if it were right. And **count** every time a fallback is used: a rising "recommendations degraded" metric is how you find out a dependency is unhealthy before a customer reports it. Test the degraded paths regularly, since an untested fallback is a bug waiting to be discovered during an outage.',
        'Put the patterns together on one request path and the picture is clear: the client is **rate-limited** at the edge; slow work is **queued**; each dependency call has a **timeout, a bulkhead and, when failing repeatedly, a circuit breaker**; optional calls have a **fallback**; and everything reports its state. None of these makes the system faster. They make it **predictable** under load, which is what lets people keep trusting it.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ProductPage.java',
          code: `public ProductPage render(long productId) {
    Product product = catalog.find(productId);                       // ESSENTIAL: failure is an error (503), no fallback
    Price price = pricing.priceOf(productId);                        // ESSENTIAL

    List<Review> reviews = degradable("reviews", List.of(),          // OPTIONAL: bulkhead + timeout + fallback
            () -> reviewBulkhead.call(() -> reviewClient.top(productId, 5)));
    List<Product> related = degradable("recommendations", List.of(),
            () -> recommendationBulkhead.call(() -> recommender.forProduct(productId)));

    return new ProductPage(product, price, reviews, related);        // missing sections render as absent
}

private <T> T degradable(String feature, T fallback, Supplier<T> call) {
    try {
        return call.get();
    } catch (RuntimeException e) {                                   // timeout, rejected by the bulkhead, 5xx
        metrics.counter("degraded", "feature", feature).increment(); // observable: alert when this rises
        return fallback;
    }
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Overload is the normal failure: plan to shift, limit and degrade, and bound everything.',
    'Queue-based load levelling absorbs bursts: answer 202, process at a steady rate, keep the queue bounded and watch its age.',
    'A token bucket allows bursts up to its capacity and enforces an average rate; answer 429 with `Retry-After`.',
    'Rate-limit counters must be shared across instances and keyed by the right identity.',
    'A bulkhead caps concurrent calls to a dependency so its slowness cannot consume all your threads.',
    'Classify features as essential or optional; give optional ones an honest fallback and count its use.',
  ],
  exercises: [
    {
      title: 'Plan for the bad day',
      prompt:
        'Part 1: a token bucket has capacity 10 and refills 2 tokens per second. It is full. (a) 10 requests arrive in the same instant, then 3 more. What happens to the last 3, and what `Retry-After` does the first of them get? (b) After those, the client waits 3 seconds. How many requests can it make at once? (c) After 60 idle seconds, how many?\n\nPart 2: a product page needs the catalogue, the price, reviews and recommendations. Reviews and recommendations are slow today. (d) Classify each as essential or optional. (e) What should the page do about the slow ones, and what must you record? (f) A bulkhead of 10 for recommendations is full. What happens to the eleventh call?',
      hints: [
        'Tokens refill continuously, but never beyond the capacity.',
        'Retry-After is the time until one token exists, rounded up to whole seconds.',
        'Which of these can the page be rendered without?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) The first 10 succeed; the next 3 get 429. With 0 tokens and 2 tokens/second, one token takes
    0.5 s, so Retry-After is 1 (rounded up to a whole second).
(b) 3 s x 2 = 6 tokens: 6 requests at once.
(c) 10: the bucket is capped at its capacity; idle time cannot be banked beyond it.
(d) Catalogue and price: essential. Reviews and recommendations: optional.
(e) Render the page without them (empty sections) and carry on, so the slow dependencies cost a feature,
    not the page; increment a "degraded" counter per feature so the rising rate is visible and alertable.
(f) It is rejected immediately (fail fast) and the fallback is used; it does not wait for a thread. The slow
    dependency is contained to its own small pool.`,
        },
      ],
      explanation:
        'Shift, limit and degrade are three answers to one question: what happens when demand exceeds capacity? The common thread is to make the limit explicit and cheap to apply, instead of letting overload spread.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A token-bucket rate limiter that reports `Retry-After`, a bulkhead that rejects instead of queueing, and a degrading call wrapper that separates essential from optional dependencies and counts its fallbacks.',
    minutes: 50,
    steps: [
      'Run `./lab building-for-scale`. Start with `TokenBucket`: it starts full, refills continuously from the injected clock (not in whole-second steps), and never holds more than its capacity.',
      '`tryAcquire()` takes one token and returns a `Decision` with `allowed` and `retryAfterSeconds`. When denied, `retryAfterSeconds` is the time until one whole token exists, **rounded up** to a whole number of seconds (at least 1).',
      '`Bulkhead.call(task)` runs the task if fewer than `maxConcurrent` calls are in progress and otherwise throws `BulkheadFullException` at once. Always release the slot, even when the task throws. Use a `Semaphore` with `tryAcquire`.',
      '`Degrader`: `essential(call)` lets any failure propagate. `optional(feature, fallback, call)` returns the fallback when the call throws (any `RuntimeException`, including the bulkhead\'s) and counts it under the feature name; `degradedCount(feature)` reads the count.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A token bucket (capacity 5, refill 1 per second) starts full. At one instant 7 requests arrive. How many are allowed?',
      ['1', '5', '6', '7'],
      1,
      'A full bucket holds 5 tokens, and each request takes one. The first five succeed, and the other two find the bucket empty and get 429.',
    ),
    q(
      'Which is better',
      'A report takes 90 seconds to generate and clients send hundreds an hour. What is the best shape for the endpoint?',
      [
        'Generate it inside the request',
        'Return 202 and queue the job',
        'Return 200 after a fixed sleep',
        'Reject all requests above ten',
      ],
      1,
      'Slow, non-urgent work belongs behind a queue: accept quickly with 202 and a status link, and let workers process at a rate the system can sustain.',
    ),
    q(
      'Spot the bug',
      'Under load, optional recommendation calls consume every worker thread and checkout stops working. What is missing?',
      [
        'A bulkhead on that dependency',
        'A larger request body limit',
        'A longer connect timeout only',
        'A second database connection',
      ],
      0,
      'Without a cap, calls to a slow optional dependency use up the shared threads. A bulkhead limits concurrent calls and rejects the rest immediately, so the rest of the service keeps working.',
      `// shared pool of 200 request threads
List<Product> related = recommender.forProduct(productId);   // slow today: 30 s per call`,
    ),
    q(
      undefined,
      'Which header tells a throttled client when to try again?',
      ['Retry-After', 'Cache-Control', 'Content-Length', 'X-Request-Id'],
      0,
      '`Retry-After` carries the number of seconds to wait (or a date), so that clients back off for the right time instead of retrying immediately.',
    ),
    q(
      undefined,
      'The reviews service is down. What should the product page do?',
      [
        'Return a 500 for the whole page',
        'Render without reviews and count it',
        'Retry the call until it responds',
        'Show invented sample reviews',
      ],
      1,
      'Reviews are optional, so omit the section (honestly) and carry on. Counting the fallback makes the failure visible. The page must never show made-up data as if it were real.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain queue-based load levelling and what must be true of the queue.',
      answer:
        'The request accepts the work, puts it on a queue and answers at once (202); workers process at a steady, sustainable rate, so a burst only costs latency for jobs at the back. The queue must be bounded, jobs idempotent (at-least-once delivery), poison jobs dead-lettered, and depth and oldest-message age monitored, because a steadily growing queue means workers are permanently too slow.',
    },
    {
      prompt: 'Describe the token bucket and how Retry-After is computed.',
      answer:
        'A bucket holds up to a capacity of tokens that refill continuously at a fixed rate; each request takes one. A quiet client can burst up to the capacity, then is held to the refill rate, and tokens cannot accumulate beyond the capacity. When empty the server answers 429 with Retry-After equal to the time until one whole token exists, rounded up. Counters must be shared across instances.',
    },
    {
      prompt: 'What are a bulkhead and graceful degradation, and how should fallbacks be handled?',
      answer:
        'A bulkhead caps concurrent calls to one dependency and rejects the excess immediately, so its slowness cannot consume all threads. Graceful degradation classifies each dependency as essential (failure is an error) or optional (use a fallback such as an empty list or stale cache). Fallbacks must be honest, counted so a rising rate is visible, and tested regularly.',
    },
  ],
};
