import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const resilience: LessonSource = {
  id: 'resilience',
  title: 'Timeouts, retries and rate limits',
  level: 'Advanced',
  summary:
    'How a system survives its dependencies failing: timeouts and deadlines, retries with backoff and jitter, circuit breakers, and rate limiting, and how these can make an outage worse if misused.',
  objectives: [
    'Set timeouts and deadlines so slow calls cannot hold the system hostage',
    'Retry safely with exponential backoff, jitter and a retry budget',
    'Explain the circuit breaker states and when it protects you',
    'Place rate limiting and load shedding to keep a system alive under overload',
  ],
  sections: [
    {
      heading: 'Failure is normal, so call defensively',
      paragraphs: [
        'In a system of many services, something is always slow or broken. A partner API takes ten seconds, a database node restarts, a network link drops packets. The question is not whether dependencies fail but whether **one failing dependency takes everything else down with it**. The usual route to that outcome is a slow call, not a dead one: a dead dependency fails fast and you handle the error, while a slow one **holds a thread, a connection and a user** for as long as it likes. Threads fill up, the pool is exhausted, and a problem in one corner stops the whole service.',
        'The first defence is a **timeout on every remote call**. No timeout means "wait forever", which is never what you want. Choose it from the dependency\'s normal latency: a call that usually takes 50 ms with a p99 of 200 ms might get a 500 ms to 1 s timeout, not 30 seconds. Set the connect timeout (short) and the read timeout separately. Better still, propagate a **deadline** through the whole request: if the user\'s request has 2 seconds left, each downstream call gets the time remaining, not a fresh full timeout, and work stops when nobody is waiting any more.',
        'A timeout turns a slow failure into a fast one, which you must then handle: return a **fallback** (a cached value, a default, a degraded page), or fail clearly with an error the caller can act on. Decide the fallback per dependency. A recommendations service that times out should give a generic list, not break the product page. A payment service that times out should not pretend success.',
      ],
    },
    {
      heading: 'Retries, backoff and the retry storm',
      paragraphs: [
        'Many failures are **transient** (a dropped connection, a node failing over), so a retry often succeeds. But retries are dangerous in three ways. They are only safe for **idempotent** operations or with an idempotency key (the previous lesson). They add load to a dependency that is already struggling. And they **multiply across layers**: if each of three layers retries three times, one user request becomes up to 27 calls to the bottom service exactly when it is least able to cope. That is a **retry storm**, and it turns a brief blip into a long outage.',
        'The safe pattern is: retry only **retryable** errors (timeouts, connection errors, 503, 429; never 400 or 404, which will fail again); use **exponential backoff** (wait 100 ms, 200, 400, 800, with a cap) so a struggling service gets time to recover; add **jitter** (a random portion of each wait) so a thousand clients that failed together do not all retry in lockstep; limit attempts (two or three); and keep a **retry budget**, for example "retries may be at most 10% of the traffic", so retries cannot become the load. Retry at **one layer**, usually the one closest to the user or the one that owns the call, not at every layer.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Backoff.java',
          code: `// Full jitter: wait a random time up to an exponentially growing cap
long delayMillis(int attempt, long baseMillis, long capMillis) {
    long ceiling = Math.min(capMillis, baseMillis << attempt);   // 100, 200, 400, 800, ... capped
    return ThreadLocalRandom.current().nextLong(ceiling + 1);    // anywhere from 0 to the ceiling
}`,
        },
      ],
    },
    {
      heading: 'Circuit breakers, rate limits and shedding',
      paragraphs: [
        'A **circuit breaker** wraps calls to a dependency and watches the results. In the **closed** state calls pass through and failures are counted. When failures cross a threshold (for example five in a row, or half of the last twenty) it **opens**: calls fail **immediately** without touching the dependency, so you stop wasting threads and stop hammering a service that needs room to recover. After a cool-down it goes **half-open** and lets a few trial calls through: if they succeed it closes again, and if they fail it re-opens. It trades a few failed requests for the survival of both sides, and pairs with a fallback for what to return while open.',
        'A **rate limiter** protects a service from too much traffic by capping requests per client or per key: a **token bucket** (a bucket refills at a steady rate and each request takes a token, allowing bursts up to the bucket size) or a sliding window counter. Over the limit, answer **429 Too Many Requests** with `Retry-After`. Limit per user or API key so one noisy client cannot starve the rest, and put limits at the edge before expensive work. The earlier scale lesson built a token bucket.',
        '**Load shedding** is the last line: when the system is overloaded, deliberately **reject some work early** (return 503 immediately) so the work it does accept finishes in time, instead of accepting everything and finishing nothing. Shed the least important traffic first (analytics before checkout), and use **bulkheads** (separate thread or connection pools per dependency) so one overloaded dependency cannot consume the resources of all the others. Together these let a system degrade, serving fewer features or fewer users, instead of collapsing. Test them: kill a dependency in staging and see what the user experiences.',
      ],
      walkthrough: {
        title: 'A slow dependency without and with protection',
        steps: [
          'A product page calls a recommendations service. One evening that service starts answering in 20 seconds instead of 50 ms. The product service has **no timeout** and a pool of 200 threads.',
          'Each page view now holds a thread for 20 seconds. At 50 views a second, the 200 threads are all stuck within about 4 seconds. **Every** page, including ones that never use recommendations, now queues for a thread. The whole site is down because of one optional widget.',
          'Add a **500 ms timeout** and a **fallback** (a cached generic list). Each call now holds a thread for at most 0.5 s, so 50 views a second keeps about 25 threads busy and the site stays up with slightly worse recommendations.',
          'Add a **circuit breaker**: after 10 timeouts in a row it opens, and for the next 30 seconds calls return the fallback **instantly**, with zero threads held and no more load on the struggling service. Every 30 seconds one trial call checks whether it has recovered.',
          'Add a **bulkhead**: recommendations get their own pool of 20 threads, so even if the breaker is slow to open, it can never use more than 20 of the 200.',
          'Result: the same failure now costs a degraded widget instead of an outage. The recommendations team gets paged, the checkout keeps working.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Retries are load',
        body: 'Every retry is extra traffic aimed at something that is already failing. Cap attempts, back off with jitter, retry in one layer only, and stop retrying when the circuit is open.',
      },
    },
  ],
  takeaways: [
    'A slow dependency is more dangerous than a dead one: it holds threads until the caller starves.',
    'Put a timeout on every remote call, propagate a deadline, and decide the fallback per dependency.',
    'Retry only retryable errors on idempotent operations, with exponential backoff, jitter, a cap and a budget.',
    'Retries multiply across layers into retry storms; retry in one place.',
    'A circuit breaker (closed, open, half-open) fails fast to protect both caller and dependency.',
    'Rate limit per client, shed the least important work under overload, and isolate dependencies with bulkheads.',
  ],
  exercises: [
    {
      title: 'Harden a checkout',
      prompt:
        'Checkout calls three services: inventory (must succeed), recommendations (optional) and a payment gateway (must succeed, slow tail of 3 s). For each choose the timeout, retry policy, fallback and any breaker or bulkhead. Say what you must do to make retrying the payment safe. Then run the lab to build the circuit breaker and retry policy.',
      hints: [
        'Which call is allowed to degrade?',
        'What must accompany a retried POST?',
        'Where does a user\'s total time budget come from?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Inventory:       timeout 300 ms, 1 retry with backoff+jitter (read-only), no fallback: fail the checkout cleanly.
Recommendations: timeout 200 ms, no retry, fallback to a cached generic list, circuit breaker, own thread pool (bulkhead).
Payment:         timeout ~4 s (above its p99), retry at most once and ONLY with an idempotency key so a lost reply
                 cannot double-charge; on repeated failure show "payment pending" and reconcile later.
Deadline:        the whole checkout gets one budget (e.g. 8 s); each call uses the time remaining.
Everywhere:      retry in one layer only; breaker per dependency; alert on open breakers.`,
        },
      ],
      explanation:
        'Optional dependencies degrade, mandatory ones fail clearly, and anything that changes state is retried only with an idempotency key.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A circuit breaker with closed, open and half-open states driven by a clock, and a retry policy with exponential backoff, a cap, deterministic jitter and a retryable-error filter.',
    minutes: 45,
    steps: [
      'Run `./lab resilience`. `CircuitBreaker` and `RetryPolicy` are skeletons; both use an injected clock or sleeper so tests run instantly.',
      '`CircuitBreaker.call(supplier)` runs the call while CLOSED and counts consecutive failures; at `failureThreshold` it opens. While OPEN it throws `CircuitOpenException` without calling. After `openDuration` it becomes HALF_OPEN and lets one trial call through: success closes it, failure re-opens it for another `openDuration`.',
      'A success while CLOSED resets the failure count. `state()` reports the current state, including the move from OPEN to HALF_OPEN once the time has passed.',
      '`RetryPolicy.execute(task)` tries up to `maxAttempts`, sleeping `delay(attempt)` between attempts: `min(cap, base * 2^(attempt-1))` scaled by the jitter function. It retries only exceptions the predicate accepts and rethrows the last one when attempts run out.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A product page calls an optional recommendations service that has started to answer in 20 seconds. What protects the page best?',
      [
        'A bigger thread pool',
        'A short timeout plus a fallback',
        'More retries with no delay',
        'Caching the whole page for ever and ever',
      ],
      1,
      'A short timeout limits how long each call holds a thread, and the fallback keeps the page useful. A bigger pool only delays exhaustion, and retries without delay add load to the sick service.',
    ),
    q(
      'Predict the output',
      'Three layers each retry a failing call up to 3 times (4 attempts in total each). At most how many calls reach the bottom service for one user request?',
      ['12', '16', '27', '64'],
      3,
      'Attempts multiply across layers: 4 × 4 × 4 = 64. This is a retry storm, which is why retries should happen in one layer only.',
    ),
    q(
      'Spot the bug',
      'After a dependency blips for two seconds, all clients retry and it stays down for ten minutes. What is wrong with the retry code?',
      [
        'It retries too few times',
        'It retries with no backoff or jitter',
        'It uses a timeout on calls',
        'It logs every failed attempt',
      ],
      1,
      'Immediate retries from every client arrive in lockstep and keep the recovering service overloaded. Exponential backoff with jitter spreads them out and gives it room.',
      `for (int i = 0; i < 5; i++) {
    try { return client.call(); }
    catch (IOException e) { /* try again straight away */ }
}`,
    ),
    q(
      undefined,
      'What does an OPEN circuit breaker do with new calls?',
      [
        'Queues them until recovery',
        'Fails them immediately',
        'Sends them to every replica',
        'Retries them in the background',
      ],
      1,
      'Open means the dependency is considered unhealthy, so calls fail at once without being sent, which frees threads and lets the dependency recover.',
    ),
    q(
      undefined,
      'Which error should a client normally NOT retry?',
      [
        '503 Service Unavailable',
        '429 with Retry-After set',
        '400 Bad Request validation error',
        'Connection reset by the peer',
      ],
      2,
      'A 400 means the request itself is wrong, so repeating it fails the same way. Timeouts, resets, 503 and 429 are transient and may succeed later.',
    ),
  ],
  recall: [
    {
      prompt: 'Why is a slow dependency more dangerous than a dead one, and what do you do about it?',
      answer:
        'A dead dependency fails fast, but a slow one holds threads and connections until the pool is exhausted and unrelated requests starve. Set a timeout on every remote call (connect and read, based on the dependency\'s p99), propagate a deadline, and give each dependency a fallback or a clear failure.',
    },
    {
      prompt: 'List the rules for safe retries.',
      answer:
        'Retry only transient, retryable errors (timeouts, connection errors, 503, 429) and only idempotent operations or those with an idempotency key; use exponential backoff with a cap and jitter; limit attempts and keep a retry budget; retry in one layer, because layers multiply attempts into a retry storm; stop when the circuit is open.',
    },
    {
      prompt: 'Describe the circuit breaker states and what rate limiting and load shedding add.',
      answer:
        'Closed: calls pass and failures are counted. Open (threshold crossed): calls fail instantly. Half-open (after cool-down): a trial call decides whether to close or re-open. Rate limiting caps requests per client (token bucket, 429 with Retry-After); load shedding rejects low-priority work early under overload; bulkheads isolate resource pools per dependency.',
    },
  ],
};
