import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const rateLimiting: LessonSource = {
  id: 'mk-rate-limiting',
  title: 'Rate limiting: token buckets, per-client limits and one limit shared by every instance',
  level: 'Advanced',
  summary:
    'Protect login, checkout and the whole API from abuse and accidents: the token bucket and why it beats a fixed window, how to key limits, how to answer with 429 and Retry-After, and how to share one atomic limit across instances with a Redis script that fails open.',
  objectives: [
    'Explain a token bucket and how burst and rate differ, and compare it with fixed and sliding windows',
    'Implement a bucket with an injectable clock and a per-key limiter that forgets idle keys',
    'Return 429 with Retry-After, choose the limit key carefully and know what an X-Forwarded-For header can and cannot tell you',
    'Share one limit across instances with an atomic Redis script and decide how it behaves when Redis is down',
  ],
  sections: [
    {
      heading: 'Why limit, and what a limit is',
      paragraphs: [
        'A **rate limit** caps how often one client can do something. It protects three things. Your **security**: without a limit on login, an attacker can try a million passwords an hour, and argon2 at 35 ms per hash means a single attacker can also burn a core of your CPU doing nothing useful. Your **capacity**: one buggy client stuck in a retry loop, or one partner running a heavy export, can crowd out everyone else. And your **bill**: expensive calls (search, a payment provider with a per-call fee) should not be open to unlimited use.',
        'The simplest design is a **fixed window**: count requests per client per minute and refuse above N. It is easy and has a flaw at the edges: a client can send N requests at 12:00:59 and N more at 12:01:00, getting 2N in two seconds. A **sliding window** fixes that by looking at the last 60 seconds, at the cost of remembering timestamps. The design most systems settle on is the **token bucket**. A bucket holds up to **Burst** tokens and refills at **Rate** tokens per second. Each request takes one token; with none left the request is refused. It gives two intuitive dials: Rate is the sustained average, Burst is how much a well-behaved client may spike.',
        'For login a good setting is a burst of 5 and a refill of 5 per minute (one token every 12 seconds): a person who mistypes three times is never blocked, and an attacker is held to about 5 attempts a minute per address. For a public read API a burst of 100 with 20 per second suits a busy page load. Choose from what a legitimate user needs, then add margin. A limit nobody has measured is a guess that will either block real customers or protect nothing.',
      ],
    },
    {
      heading: 'A token bucket you can test',
      paragraphs: [
        'The implementation stores only two numbers per bucket: the token count and the time of the last update. It does not need a timer that adds tokens: when a request arrives it **computes** how many tokens have accrued since the last time (`elapsed * rate`), caps the total at the burst, and then tries to take one. If it cannot, it can also say **how long until a token exists**, which becomes the `Retry-After`.',
        'Time is an input, so it must be **injectable**: the bucket takes a `Now func() time.Time` and tests pass a fake clock they advance by hand. The tests then run instantly and deterministically. They check that a new bucket allows exactly its burst, that a refused request is told to wait about 500 ms at 2 tokens a second, that one second of idle time refills exactly two tokens, and that **an hour of idleness does not bank an hour of tokens** (the burst is a hard cap, or a quiet client could suddenly send ten thousand requests).',
        'A `Limiter` keeps one bucket per **key** and forgets idle ones. Without that sweep, an attacker sending requests from a million spoofed addresses grows your map until memory runs out, so the limiter must bound its own size. The marketplace sweeps whenever the map crosses a multiple of 256, deleting buckets idle longer than a minute.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/resilience/ratelimit.go',
          code: `// Allow takes a token if one is available. If not, it reports how long until one will be.
func (b *Bucket) Allow() (ok bool, retryAfter time.Duration) {
	b.mu.Lock()
	defer b.mu.Unlock()
	now := b.now()
	if b.last.IsZero() {
		b.tokens, b.last = b.Burst, now // a new bucket starts full
	}
	b.tokens = math.Min(b.Burst, b.tokens+now.Sub(b.last).Seconds()*b.Rate)
	b.last = now
	if b.tokens >= 1 {
		b.tokens--
		return true, 0
	}
	return false, time.Duration((1 - b.tokens) / b.Rate * float64(time.Second))
}`,
        },
      ],
    },
    {
      heading: 'Answering, keying, and the trap of the proxy header',
      paragraphs: [
        'A refused request gets **429 Too Many Requests** with a **`Retry-After`** header (seconds). The status says "the problem is your rate, not your request" and the header lets a polite client wait the right amount instead of hammering you. Use 503 for "the server is overloaded" and 429 for "you are going too fast". The middleware computes `Retry-After` by rounding the bucket\'s wait up. The login test sends five wrong passwords (each answered 401, allowed to try), and the **sixth gets 429 with a Retry-After**, while a request from another address is unaffected.',
        'The **key** decides who shares a limit. For anonymous endpoints use the client address; for signed-in ones use the **user id**, which cannot be shared or rotated cheaply the way an address can. For login use **both**: per address (to stop one machine trying many accounts) and per account (to stop many machines trying one account), because limiting only by address lets a botnet attack a single user. Beware that limiting by address punishes people behind one NAT (an office, a mobile carrier): keep the limits generous enough, and put the strict one on the account.',
        'Behind a load balancer every request appears to come from the balancer\'s address, so the real client address arrives in an **`X-Forwarded-For`** header. That header is **trivially forged** by anyone who talks to your server directly, so trusting it blindly lets an attacker choose a fresh "address" per request and bypass the limit entirely. Only read it when the immediate peer is a proxy you control, and take the entry that **your** proxy appended (the right-most untrusted hop), never the first. Our middleware uses the connection\'s address and says so, because the safe default is to configure trust explicitly.',
      ],
      walkthrough: {
        title: 'Seven login attempts from one address',
        steps: [
          'The limiter for login has a burst of 5 and refills at 5 per minute. The address `203.0.113.7` has no bucket yet, so one is created full (5 tokens).',
          'Attempts 1 to 5 each take a token. They reach the handler, which answers 401 because the password is wrong. The bucket is now empty.',
          'Attempt 6 arrives 1 second later. About 0.08 of a token has refilled, so the bucket has under one token: refused. The middleware answers **429** with `Retry-After: 12`, without calling the login handler or spending 35 ms on a password hash.',
          'A request from `198.51.100.9` finds its own full bucket and is let through: limits are per key.',
          'After about 12 seconds a token has refilled and the next attempt from `203.0.113.7` is allowed again, so a legitimate user who waited recovers on their own.',
        ],
      },
    },
    {
      heading: 'One limit across every instance',
      paragraphs: [
        'An in-process limiter counts per instance. With ten instances behind a load balancer, a client allowed 5 per minute can make up to 50, because each instance keeps its own bucket. To enforce a **global** limit the bucket must live in shared storage, and Redis is the usual choice. The trap is doing it with separate commands (`GET` the count, add in Go, `SET` it back): two instances read the same value and both allow the request, exactly the check-then-act race from the checkout lesson.',
        'The fix is to run the whole decision **inside Redis** as one **Lua script**, which Redis executes atomically with nothing interleaved. The script reads the bucket\'s tokens and timestamp, refills using **Redis\'s own clock** (`TIME`), so clock differences between your instances do not matter, takes a token or computes the wait, writes the new state, and sets an expiry so idle buckets disappear. We tested it hard: **100 concurrent requests from two limiter instances against one key with a burst of 10 allowed exactly 10**. A refused call returns the wait, and after sleeping for it a token is available.',
        'Decide how it fails. If Redis is down, a limiter that returns an error for every request takes your whole site down because of a dependency that exists to protect it. Our `Allow` **fails open**: it allows the request and returns the error so it can be logged and alerted on. For a security-critical limit such as login you may choose to **fail closed** or fall back to the in-process limiter, which still bounds each instance. Either way, make it a deliberate decision, write it down, and test it (the repository has a test with Redis unreachable).',
      ],
      callout: {
        tone: 'tip',
        title: 'Limits are part of the contract',
        body: 'Document your limits in the API description and return them in headers (RateLimit-Limit and RateLimit-Remaining). Clients that know the limit stay under it, and you get fewer support tickets that say "your API is randomly failing".',
      },
    },
  ],
  takeaways: [
    'A token bucket has a sustained Rate and a Burst: it allows spikes but holds the average, and it can tell a refused client how long to wait.',
    'Compute refill lazily from elapsed time, cap tokens at the burst, inject the clock for tests, and sweep idle keys so the map cannot grow without bound.',
    'Refuse with 429 and Retry-After; key by user when signed in, by address otherwise, and by both address and account for login.',
    'Never trust X-Forwarded-For unless the peer is your own proxy; a forged header is a free way around an address limit.',
    'For a global limit run the bucket atomically in Redis with a Lua script and Redis\'s clock, and choose fail-open or fail-closed on purpose.',
  ],
  recall: [
    {
      prompt: 'What do Rate and Burst mean in a token bucket?',
      answer: 'Rate is how many tokens are added per second (the sustained average). Burst is the bucket\'s capacity: how many requests can be made at once after a quiet period.',
    },
    {
      prompt: 'Why does an hour of idle time not bank an hour of tokens?',
      answer: 'Tokens are capped at the Burst, so a quiet client can spend at most one full bucket at once, never an unbounded backlog.',
    },
    {
      prompt: 'Why run the global limiter as a single Lua script in Redis?',
      answer: 'The script runs atomically with Redis\'s clock, so concurrent instances cannot both read the same count and both allow the request.',
    },
    {
      prompt: 'Why is blindly trusting X-Forwarded-For dangerous?',
      answer: 'Anyone can send the header, so an attacker can claim a new address per request and bypass an address-based limit.',
    },
  ],
  exercises: [
    {
      title: 'A per-account login limit that survives a botnet',
      prompt:
        'Add a second limit to login, keyed by the **normalised email** in the request body, with a burst of 10 and a refill of 10 per hour, in addition to the per-address limit. Test: 12 attempts for one email from 12 different addresses are limited to 10 (the 11th and 12th get 429), and a different email from the same addresses is unaffected. Make sure the limit counts attempts for unknown emails too, so it cannot be used to discover which accounts exist.',
      hints: [
        'Read the body, decode the email, and put the bytes back with `r.Body = io.NopCloser(bytes.NewReader(body))` so the handler can still read it.',
        'Apply the account limit to every attempt before looking the user up, so a nonexistent account is limited exactly like a real one.',
        'Use `strings.ToLower(strings.TrimSpace(email))` for the key, the same normalisation as registration.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/httpapi/accountlimit.go',
          code: `// AccountLimit limits login attempts per email address, whichever machine they come from.
func AccountLimit(l Allower) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<16))
			if err != nil {
				WriteError(w, http.StatusBadRequest, "unreadable body")
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(body)) // the handler still needs to read it
			var in struct{ Email string }
			_ = json.Unmarshal(body, &in)
			key := "acct:" + strings.ToLower(strings.TrimSpace(in.Email))
			// Counted before any lookup, so an unknown account is limited exactly like a real one.
			if ok, wait := l.Allow(key); !ok {
				w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
				WriteError(w, http.StatusTooManyRequests, "too many attempts for this account")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}`,
        },
      ],
      explanation:
        'The address limit stops one machine; the account limit stops many machines at one account. Counting before the lookup means the response and the limiting behaviour reveal nothing about which emails are registered.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Rate limits in your marketplace: a token bucket with a fake clock and tests, a per-key limiter that forgets idle keys, a 429 with Retry-After on login, and a Redis Lua limiter that allows exactly the burst under 100 concurrent requests from two instances and fails open when Redis is down.',
    minutes: 110,
    steps: [
      'Write `Bucket` and `Limiter` with an injectable clock; test the burst, the refill, the wait advice, the hour of idleness and the idle-key sweep.',
      'Add the `RateLimit` middleware and mount a login limit of 5 per minute; test attempt six returns 429 with `Retry-After` and another address is unaffected.',
      'Write the Redis token-bucket script (using `TIME`), the `Limiter` that runs it and the concurrency test with two limiter values; then the test with Redis unreachable.',
      'Add the per-account limit from the exercise and write down, in a comment, why you chose fail-open or fail-closed for login.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A bucket has Burst 5 and Rate 2 per second. A new client sends 8 requests at once. How many are allowed?',
      ['5', '2', '8', '3'],
      0,
      'A new bucket starts full with 5 tokens, so the first five are allowed and the remaining three are refused.',
    ),
    q(
      undefined,
      'What is the weakness of a fixed one-minute window counter?',
      [
        'A client can make a double burst across the boundary of two windows',
        'It cannot be stored in Redis because the counters expire at once',
        'It refuses the first request in every window for no good reason',
        'It needs a separate timer goroutine for every client being tracked',
      ],
      0,
      'N requests at the end of one window and N at the start of the next give 2N in seconds. Token buckets and sliding windows avoid that.',
    ),
    q(
      undefined,
      'Why must the shared limiter in Redis run as one Lua script rather than GET and SET from Go?',
      [
        'Lua is faster than Go at any arithmetic that is done on counters',
        'The script runs atomically, so instances cannot race on the same count',
        'Redis cannot store a number unless it was written by a Lua script',
        'Go clients are not able to read the Redis clock at all themselves',
      ],
      1,
      'Separate commands let two instances read the same value and both allow the request. A script is one indivisible step.',
    ),
    q(
      'Spot the bug',
      'How can an attacker bypass this address-based limit?',
      [
        'By sending a different X-Forwarded-For value with every request',
        'By using a longer password on each of the login attempts made',
        'By waiting twelve seconds between the individual login requests',
        'By sending the request body as XML instead of the JSON format',
      ],
      0,
      'The header is client-controlled. Unless the peer is a proxy you control, using it as the key hands the attacker the key.',
      `func clientKey(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		return "ip:" + strings.Split(xff, ",")[0] // first entry: whatever the client wrote
	}
	return "ip:" + r.RemoteAddr
}`,
    ),
    q(
      undefined,
      'The Redis used for the rate limiter becomes unreachable. What does the lesson\'s limiter do for a normal API request?',
      [
        'It allows the request and returns the error so it is logged',
        'It refuses every request until Redis has come back up again',
        'It blocks every request until Redis has answered the script',
        'It switches to a stricter limit of one request a minute',
      ],
      0,
      'Failing open keeps the site up. For a security-critical limit you might choose differently, but it must be a deliberate decision.',
    ),
    q(
      undefined,
      'What should a 429 response include to help a well-behaved client?',
      [
        'A Retry-After header saying how long to wait',
        'A Set-Cookie header that resets the client limit',
        'A Location header pointing at the next free server',
        'A Content-Length of zero so that it is read at once',
      ],
      0,
      'Retry-After tells the client when a token will be available, so it can back off the right amount instead of retrying blindly.',
    ),
  ],
};
