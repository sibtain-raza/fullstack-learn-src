import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const timeoutsBreakers: LessonSource = {
  id: 'mk-timeouts-breakers',
  title: 'Surviving a dead dependency: deadlines, retries, circuit breakers and bulkheads',
  level: 'Advanced',
  summary:
    'One slow provider can take down a healthy service by tying up every goroutine and connection waiting for it. Set a deadline at every hop, retry only what is safe, stop calling a failing dependency with a circuit breaker, and wall it off with a bulkhead, then watch it recover on its own.',
  objectives: [
    'Explain how a slow dependency causes a cascading failure and why timeouts are the first defence',
    'Propagate one deadline through context and choose per-hop timeouts that fit inside it',
    'Implement retry with jittered backoff for safe calls, and a circuit breaker with closed, open and half-open states',
    'Use a bulkhead to cap concurrent calls, and distinguish "not attempted" from "outcome unknown"',
  ],
  sections: [
    {
      heading: 'How a small failure becomes an outage',
      paragraphs: [
        'Suppose the payment provider starts answering in 30 seconds instead of 300 milliseconds. Your service is healthy, your database is healthy, and within a minute the whole site is down. How? Each checkout request now holds a goroutine, an HTTP connection to the provider and a database connection for 30 seconds. Requests arrive faster than they finish, so in-flight requests pile up until the connection pools are exhausted, memory climbs, and **requests that do not even touch payments** (browsing, search, login) wait behind them and time out. A dependency that is slow is more dangerous than one that is dead, because a dead one fails fast.',
        'This is a **cascading failure**, and the defences are layered, each covering what the previous one cannot. **Timeouts** bound how long any one call may wait. **Retries** recover from brief glitches (but multiply load when misused). A **circuit breaker** stops sending calls to a dependency that is clearly failing, so you stop wasting resources and give it room to recover. A **bulkhead** limits how much of your capacity one dependency can consume, so its trouble stays in its own compartment, as the watertight sections of a ship contain a leak.',
        'Underneath all four is one rule: **never make a network call without a deadline**. In Go the zero `http.Client` has no timeout, and `database/sql`, gRPC and most clients wait indefinitely unless a context says otherwise. Every outbound call in the marketplace has either a client timeout or a context deadline, and the provider client has both.',
      ],
    },
    {
      heading: 'Deadlines and context: one budget for the whole request',
      paragraphs: [
        'A timeout per call is not enough. If the checkout handler calls the database (up to 2 s), the provider (up to 10 s) and the outbox (2 s) in sequence, the worst case is 14 seconds, longer than the user will wait or the load balancer will allow. The right model is a **deadline**: a fixed point in time by which the whole request must finish. In Go it travels in the `context.Context`: `ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)` at the edge, and every function below receives that `ctx` and passes it on. A call that starts with 3 seconds left gets only 3 seconds, and when the deadline passes, every database query and HTTP call in flight is cancelled together.',
        'Context also carries **cancellation**: when the client disconnects, the request context is cancelled and the work stops, instead of continuing for a buyer who has gone. Set **per-call timeouts shorter than the overall deadline** so one slow hop cannot consume it all: the provider call gets 6 seconds, leaving time to record a failure. And remember the exception, covered in the saga lesson: for a payment, **a timeout means the outcome is unknown**, so the code records a processing payment and reconciles later; it does not assume failure.',
        '**Retries** are a tool with a sharp edge. A retry is only safe when the operation is **idempotent** (a read, a PUT, a call with an idempotency key). Each retry multiplies load on a struggling service: three tries on every request turn a 100 requests per second flow into 300. So retry **few times** (2 or 3), **with backoff** that grows (100 ms, 200 ms, 400 ms) and **jitter** so retrying callers do not synchronise, only for **transient** errors (timeouts, connection resets, 503) and never for client errors such as a 400 or a decline, and always within the remaining deadline. The `Retry` helper stops early on a permanent error or a cancelled context; the tests prove both.',
      ],
    },
    {
      heading: 'The circuit breaker: stop hitting what is already down',
      paragraphs: [
        'When a dependency keeps failing, retrying and timing out are the **wrong** reaction at scale: every request still spends its full timeout waiting, and you keep adding load to a system that needs relief. A **circuit breaker**, named after the electrical device, watches the results and **opens** when failures pile up. It has three states. **Closed**: normal, calls pass through and failures are counted (a success resets the count). After `MaxFailures` in a row it becomes **Open**: calls **fail immediately** without touching the dependency, for a `Cooldown` period. After the cooldown it becomes **Half-open**: it lets **one probe call** through. If the probe succeeds the breaker **closes**; if it fails it **opens** again for another cooldown.',
        'Our test makes the behaviour concrete with a fake clock and the provider stub switched to answering 503. Three payments fail with the provider down (each an unknown outcome that reaches the provider); the breaker opens. The next payment returns **`ErrUnavailable` in under 50 ms** and the stub\'s request counter **does not move**: the dependency was not called at all. The provider recovers; after the cooldown one probe goes through, succeeds and closes the breaker, and the following payment works normally. Another test starts ten goroutines at a half-open breaker and shows **exactly one probe runs and nine are refused**, so a recovering service is not flooded the moment it comes back.',
        'Two design points. **Count the right failures**: a card **decline** is the provider working perfectly, so it must not count against the breaker, and your own 400 errors say nothing about the dependency\'s health (the `Do` method takes a function that marks client faults). And **tell the two refusals apart**: `ErrUnavailable` means "we did not make the call, so no charge happened, retrying later is always safe", which is **different from `ErrUnknown`** ("we made it and do not know the result"). A caller can safely retry the first immediately after the cooldown; the second must be reconciled.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/resilience/breaker.go',
          code: `func (b *Breaker) before() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch b.st {
	case open:
		if b.now().Sub(b.openedAt) < b.Cooldown {
			return ErrOpen // fail fast: do not touch the dependency
		}
		b.st, b.probing = halfOpen, false
		fallthrough
	case halfOpen:
		if b.probing {
			return ErrOpen // one probe at a time; everyone else waits for its verdict
		}
		b.probing = true
	}
	return nil
}`,
        },
      ],
      walkthrough: {
        title: 'The provider goes down, then comes back',
        steps: [
          'The breaker is closed with `MaxFailures = 3` and a 30 second cooldown. The provider starts answering 503. Payments 1, 2 and 3 each reach it, fail, and increment the failure count; at the third the breaker **opens**.',
          'Payment 4 arrives. `before()` sees the breaker open and the cooldown not over, so it returns `ErrOpen` at once. The PSP client wraps that as `ErrUnavailable`. The provider receives nothing, and the buyer sees "try again shortly" within milliseconds instead of waiting for a timeout.',
          'Thirty seconds pass (the test advances a fake clock). The provider has recovered. Payment 5 arrives: the breaker moves to **half-open** and lets this one request through as the probe.',
          'While the probe is running, payment 6 arrives. The breaker is half-open with a probe in flight, so payment 6 is refused with `ErrOpen`; only one request tests the dependency.',
          'The probe succeeds, so the breaker **closes** and the failure count resets. Traffic flows normally again with no operator involved.',
        ],
      },
    },
    {
      heading: 'Bulkheads and a short checklist',
      paragraphs: [
        'A **bulkhead** caps concurrent calls to one dependency. The marketplace gives the payment provider a bulkhead of 5 slots implemented as a buffered channel: a call takes a slot, or, if none is free, **fails immediately with `ErrFull`** rather than queueing. Without a cap, a slow provider can absorb every goroutine and connection the process has; with it, at most 5 are stuck, and the other 95% of the service keeps working. The test fills both slots of a two-slot bulkhead, shows the third call is refused in under 50 ms and that every slot is released afterwards.',
        'Combine them in a sensible order from outside to in: **deadline** (the context), **bulkhead** (limit concurrency), **breaker** (fail fast when it is down), then the **timeout** on the actual call. Provide a **fallback** where one exists (serve slightly stale data, show a friendly message, queue the work for later), and **monitor** the breaker state, the bulkhead occupancy and the timeout rate: a breaker that opens is information, and an alert on it often precedes your customers\' complaints.',
        'Finally, **test the failure**, because resilience code that was never exercised does not work. Stop the dependency in a staging environment (or use the stub\'s `Down` switch), add latency, and watch what your service does. The breaker and bulkhead tests in the repository are the cheap version; a game day where you kill a real dependency is the honest one.',
      ],
      callout: {
        tone: 'warn',
        title: 'Retries inside retries multiply',
        body: 'If the browser retries 3 times, your handler retries 3 times and the HTTP client retries 3 times, one failed click becomes 27 calls to the provider. Retry at one layer, usually the outermost one that knows the operation is safe, and have the layers below fail fast.',
      },
    },
  ],
  takeaways: [
    'A slow dependency ties up goroutines and connections until healthy requests starve; set a deadline on every network call.',
    'Propagate one deadline through context, give each hop less than the whole budget, and let cancellation stop abandoned work.',
    'Retry only idempotent calls, a few times, with growing jittered delays, for transient errors and within the deadline.',
    'A circuit breaker opens after repeated failures, fails fast for a cooldown, then lets one probe decide; do not count declines or client faults.',
    'Use a bulkhead to cap concurrent calls and separate "not attempted" (safe to retry) from "outcome unknown" (reconcile).',
  ],
  recall: [
    {
      prompt: 'Why is a slow dependency worse than a dead one?',
      answer: 'A dead one fails fast. A slow one holds goroutines and connections until pools are exhausted and unrelated requests starve behind it.',
    },
    {
      prompt: 'What are the three states of a circuit breaker?',
      answer: 'Closed (calls pass, failures counted), open (calls fail immediately for a cooldown), and half-open (one probe decides whether to close or reopen).',
    },
    {
      prompt: 'Why must declines not count as breaker failures?',
      answer: 'A decline means the provider worked correctly and said no. Counting it would open the breaker because customers have empty accounts.',
    },
    {
      prompt: 'What is the difference between ErrUnavailable and ErrUnknown?',
      answer: 'ErrUnavailable means the call was never made (breaker open or bulkhead full), so retrying is safe. ErrUnknown means it was made and the result is not known, so it must be reconciled.',
    },
  ],
  exercises: [
    {
      title: 'Give the breaker a failure rate, not just a streak',
      prompt:
        'The breaker opens after N failures **in a row**, so a dependency failing 40% of the time (never three in a row) never trips it. Add a second rule: keep the results of the **last 20 calls** and open when at least 10 calls have been recorded and the failure rate is **50% or more**. Write tests: a 30% failure pattern (never three in a row) stays closed; a 60% failure pattern that also never has three in a row opens it; and the rate rule does not open on only 5 recorded calls.',
      hints: [
        'Keep a ring buffer (a fixed slice and an index) of booleans, and count failures over the filled part.',
        'Check the rule after recording each result while closed; reset the buffer when the breaker closes again after a successful probe.',
        'Use the fake clock from the other tests and do not sleep.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/resilience/rate.go',
          code: `// window remembers the outcomes of the last len(results) calls.
type window struct {
	results []bool // true means the call failed
	next    int
	filled  int
}

func newWindow(n int) *window { return &window{results: make([]bool, n)} }

func (w *window) record(failed bool) {
	w.results[w.next] = failed
	w.next = (w.next + 1) % len(w.results)
	if w.filled < len(w.results) {
		w.filled++
	}
}

// tripped reports whether enough calls were seen and the failure rate has reached the threshold.
func (w *window) tripped(minCalls int, rate float64) bool {
	if w.filled < minCalls {
		return false
	}
	failures := 0
	for i := 0; i < w.filled; i++ {
		if w.results[i] {
			failures++
		}
	}
	return float64(failures)/float64(w.filled) >= rate
}`,
        },
      ],
      explanation:
        'A streak counter only notices total outages. A sliding window over recent calls catches a dependency that is failing half the time, which hurts customers just as much. The minimum-calls rule stops two early failures from looking like a 100% rate.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A resilience package in your marketplace with Retry, Breaker and Bulkhead, tests for each state transition with a fake clock, and a payment client protected by a breaker and bulkhead that fails fast with ErrUnavailable while the provider is down and recovers by itself.',
    minutes: 120,
    steps: [
      'Write `Breaker` with closed, open and half-open states and the single-probe rule; test open, cooldown, failed probe, successful probe and ten goroutines racing for the probe.',
      'Write `Bulkhead` and `Retry` (jittered backoff, stop on permanent errors and on a cancelled context) with tests.',
      'Add `Breaker` and `Bulk` fields to the provider client, return `ErrUnavailable` when either refuses, and exclude declines from the failure count.',
      'Add a `Down` switch to the provider stub and write the end-to-end test: three failures open the breaker, the fourth is refused in under 50 ms without a request reaching the stub, and after the cooldown a probe succeeds.',
    ],
  },
  quiz: [
    q(
      undefined,
      'The payment provider starts answering in 30 seconds. Without protection, why can the whole site go down?',
      [
        'Slow calls hold goroutines and connections until the pools are full',
        'The provider\'s slow answers corrupt the data held in our database',
        'The browser retries the request faster the longer the call takes',
        'HTTP forbids a server from waiting more than ten seconds for a call',
      ],
      0,
      'Requests pile up faster than they finish, exhausting pools and starving unrelated requests that wait behind them.',
    ),
    q(
      undefined,
      'A checkout makes three sequential calls with 2, 10 and 2 second timeouts. What is the better design?',
      [
        'One overall deadline in the context, passed to every call',
        'A single ten second timeout applied to the final call only',
        'No timeouts at all so that slow calls are never cut short',
        'Separate timeouts that add up to more than the user waits',
      ],
      0,
      'A deadline bounds the total; each call gets only the time that remains, and everything is cancelled together when it passes.',
    ),
    q(
      undefined,
      'The breaker is open and its cooldown has ended. Ten requests arrive at once. What happens?',
      [
        'One probe call goes through and the other nine are refused',
        'All ten go through so that the dependency is tested well',
        'All ten are refused until an operator closes the breaker',
        'Five go through and five are refused to share the load out',
      ],
      0,
      'Half-open allows a single probe. Its result decides whether to close or reopen, so a recovering service is not flooded.',
    ),
    q(
      'Spot the bug',
      'What is wrong with how this client reports failures to the breaker?',
      [
        'A card decline counts as a failure and can open the breaker',
        'The breaker is created again for every single call it guards',
        'The timeout is set shorter than the breaker cooldown period',
        'The call is made after the bulkhead slot has been released',
      ],
      0,
      'A decline is the provider working correctly. Counting it lets customers with empty accounts trip the breaker and block everyone else.',
      `err := breaker.Do(func() error {
	_, err := psp.charge(ctx, key, amount, source)
	return err // ErrDeclined included
}, nil) // nothing is excluded from the failure count`,
    ),
    q(
      undefined,
      'Which error means "we did not call the provider, so no charge happened"?',
      ['ErrUnavailable', 'ErrUnknown', 'ErrDeclined', 'context.Canceled'],
      0,
      'An open breaker or a full bulkhead refuses before sending anything, so retrying later is always safe. ErrUnknown means the call was made.',
    ),
    q(
      undefined,
      'A handler retries 3 times and so does the HTTP client under it. One failed request causes how many provider calls?',
      ['9', '3', '6', '4'],
      0,
      'Retries multiply across layers (3 times 3). Retry at one layer and let the others fail fast.',
    ),
  ],
};
