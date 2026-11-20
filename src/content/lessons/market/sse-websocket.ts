import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sseWebsocket: LessonSource = {
  id: 'mk-sse-websocket',
  title: 'Live order tracking: server-sent events, WebSockets and the streaming traps in Go',
  level: 'Advanced',
  summary:
    'Push "your order shipped" to the browser the moment it happens: how server-sent events work, how to write one correctly in Go (flushing, write deadlines, heartbeats, resume with Last-Event-ID), how a hub fans events out without letting one slow client hurt anyone, and when to choose WebSockets instead.',
  objectives: [
    'Choose between polling, server-sent events and WebSockets for a given feature',
    'Write an SSE endpoint in Go with correct headers, flushing, heartbeats and a lifted write deadline',
    'Resume a dropped stream with event ids and Last-Event-ID, without losing or duplicating events',
    'Fan events out through a hub that drops slow subscribers and cleans up on disconnect',
  ],
  sections: [
    {
      heading: 'Three ways to be told something changed',
      paragraphs: [
        'A buyer wants to watch an order move from "paid" to "shipped" without refreshing the page. There are three standard mechanisms. **Polling**: the page asks "any news?" every few seconds. It is simple and works everywhere, but it wastes requests when nothing changed and still shows news late (by up to one interval). **Server-sent events (SSE)**: the browser opens one HTTP request that the server keeps open, writing a line each time something happens. **WebSockets**: after an HTTP handshake the connection is upgraded to a full two-way channel where either side can send at any time.',
        'For tracking an order, only the **server** has news; the browser just listens. That is the exact shape SSE was made for, and it has real advantages over WebSockets for this job. It is plain HTTP, so it passes through proxies, load balancers, authentication middleware and HTTP/2 without special handling. The browser\'s built-in `EventSource` **reconnects automatically** after a drop and sends a `Last-Event-ID` header saying where it left off. And the wire format is trivial text. Its limits: one direction only, text only, and a browser limit of six connections per host on HTTP/1.1 (unlimited-ish on HTTP/2).',
        'Choose **WebSockets** when the client must talk back at high rate or low latency: chat, a collaborative editor, a multiplayer game, a live trading screen, or binary data. They cost more to operate: a custom protocol on top of the socket, your own reconnection and resume logic, sticky routing or a shared pub/sub behind several instances, and proxies that must be configured to allow the upgrade. A good default is **SSE for server-to-client updates, ordinary HTTP requests for client-to-server actions**, and WebSockets only when you can say exactly what SSE cannot do.',
      ],
    },
    {
      heading: 'An SSE endpoint, and the traps in it',
      paragraphs: [
        'The SSE format is a stream of text blocks separated by a blank line. Each block can have `id:` (the event id), `event:` (a name the browser can listen for), and `data:` (the payload, usually JSON). A line starting with a colon is a **comment**, ignored by the browser and useful as a heartbeat. The response has `Content-Type: text/event-stream` and never ends until one side gives up.',
        'In Go it takes a handful of lines, with several traps. **Flushing**: HTTP responses are buffered, so after writing an event you must call `Flush()` or it will sit in a buffer; use `http.NewResponseController(w).Flush()`. **The wrapper trap**: our logging middleware wraps the `ResponseWriter` to record the status, and the wrapper did not expose the underlying writer, so `Flush` silently returned "not supported" and the headers **never left the server**; the test hung. The fix is an `Unwrap() http.ResponseWriter` method on the wrapper, which is the Go convention that lets `ResponseController` reach the real writer. **The write deadline**: the server\'s `WriteTimeout` (30 s) applies to the whole response, so it would cut the stream off; `rc.SetWriteDeadline(time.Time{})` removes it for this one route. A test with a 300 ms `WriteTimeout` proves the stream survives past it.',
        '**Heartbeats**: an idle connection looks dead to proxies, which close it after 30 to 60 seconds. Send a comment line (`: keep-alive`) every 15 seconds. The write also detects a client that has gone away. **Authorization first**: check the order belongs to the caller before opening the stream and answer 404 otherwise, exactly as for a normal read. **Cleanup**: when `r.Context()` is done the browser has left, so the handler returns and a `defer` cancels the subscription; a test confirms no subscription leaks after a disconnect.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/httpapi/sse.go',
          code: `rc := http.NewResponseController(w)
// The server's WriteTimeout would cut this response off; lift it for this one route only.
_ = rc.SetWriteDeadline(time.Time{})
w.Header().Set("Content-Type", "text/event-stream")
w.Header().Set("Cache-Control", "no-cache")
w.Header().Set("X-Accel-Buffering", "no") // tell nginx not to hold the stream back
w.WriteHeader(http.StatusOK)

sub := t.Subscribe(orderID) // subscribe BEFORE reading history so nothing falls in the gap
defer sub.Cancel()
// ...replay history after Last-Event-ID, then _ = rc.Flush()...
for {
	select {
	case <-r.Context().Done():
		return // the browser went away
	case m, ok := <-sub.C:
		if !ok {
			return // dropped for being too slow: the client reconnects and catches up
		}
		fmt.Fprintf(w, "id: %d\\nevent: %s\\ndata: %s\\n\\n", m.ID, m.Kind, m.Data)
		_ = rc.Flush()
	case <-tick.C:
		fmt.Fprint(w, ": keep-alive\\n\\n")
		_ = rc.Flush()
	}
}`,
        },
      ],
      walkthrough: {
        title: 'A buyer\'s tab drops its connection and comes back',
        steps: [
          'The page opens `EventSource("/orders/o1/events")`. The server checks ownership, subscribes the connection to the hub, sends the missed history (none yet) and flushes the headers.',
          'The order is paid. The relay publishes event id 41 to Kafka and to the hub; the handler writes `id: 41`, `event: paid`, `data: {...}` and flushes. The page updates.',
          'The buyer\'s phone goes through a tunnel. The connection dies. The server notices (a write fails or the context is cancelled), returns, and the deferred `Cancel` removes the subscription.',
          'While the phone is offline, event 42 ("shipped") is published. Nobody is subscribed, but it is stored in the outbox table.',
          '`EventSource` reconnects by itself and sends `Last-Event-ID: 41`. The handler subscribes first, then replays history after 41 (event 42) from the outbox, then continues live. The page shows "shipped" with nothing lost and nothing repeated.',
        ],
      },
    },
    {
      heading: 'Fan-out: a hub that cannot be stalled',
      paragraphs: [
        'Between the event source and the open connections sits a **hub**: a map from order id to its set of subscribers, each with a small buffered channel. `Publish(orderID, message)` pushes the message to every subscriber of that order. The crucial rule is that **publishing must never block**, because the publisher is the outbox relay, and a relay stalled by one browser with a bad connection would stop events for everybody. So the send is non-blocking (`select` with a `default`), and a subscriber whose 16-slot buffer is full is **dropped**: its channel is closed and its handler returns. The browser reconnects and catches up through `Last-Event-ID`, so dropping loses nothing.',
        'The test shows it. Two subscribers to one order: one never reads, one reads normally. Forty messages are published in about 40 ms. The publisher is **not delayed**, the stuck subscriber is removed after its buffer fills, and the healthy one receives all forty. Messages for order "a" never reach a subscriber of order "b". Cancelling twice is safe, because `Cancel` uses a `sync.Once`.',
        'This hub is **in-process**: it only knows the browsers connected to this server instance. With several instances behind a load balancer, an event must reach whichever instance holds the buyer\'s connection. The standard solution is that **every instance consumes the event stream** (each with its own Kafka consumer group, so each gets every event) and feeds its own hub; a connection\'s instance then forwards what it has. Redis pub/sub is a lighter alternative for the fan-out. Remember the ordering of work: **subscribe before you read history**, so an event arriving in between is seen (possibly twice, which the event id lets the handler skip).',
      ],
      callout: {
        tone: 'warn',
        title: 'Streams hold resources',
        body: 'Every open stream is a goroutine, a file descriptor and a buffer. Limit connections per user, put a maximum age on a stream so clients reconnect (and pick up new deploys), and watch the open-connection count. A leak here is slow, silent, and ends with the server out of file descriptors.',
      },
    },
  ],
  takeaways: [
    'Use SSE for server-to-client updates (plain HTTP, auto-reconnect, resume with Last-Event-ID) and WebSockets only when the client needs a fast two-way channel or binary data.',
    'Set text/event-stream, flush after each event, lift the write deadline for the route, and send a comment heartbeat every 15 seconds.',
    'A ResponseWriter wrapper must implement Unwrap or Flush and deadlines silently stop working and a stream never starts.',
    'Resume with event ids: subscribe first, replay history after Last-Event-ID, skip ids already sent.',
    'A hub must never block its publisher: send non-blockingly, drop subscribers whose buffer is full, clean up on disconnect, and feed each instance\'s hub from the event stream.',
  ],
  recall: [
    {
      prompt: 'When should you pick WebSockets over SSE?',
      answer: 'When the client must send frequently or with low latency (chat, collaboration, games) or you need binary data. For server-to-client updates, SSE is simpler and more robust.',
    },
    {
      prompt: 'Why did the stream hang behind the logging middleware, and what fixed it?',
      answer: 'The status-recording wrapper hid the real writer, so Flush returned not supported and headers never left. Adding Unwrap() lets ResponseController reach the underlying writer.',
    },
    {
      prompt: 'How does Last-Event-ID prevent lost and duplicate events?',
      answer: 'The client sends the last id it saw; the server replays only events after it and skips live events whose id was already sent.',
    },
    {
      prompt: 'Why does the hub drop a subscriber whose buffer is full?',
      answer: 'Blocking on it would stall the publisher and every other subscriber. A dropped client reconnects and catches up from history.',
    },
  ],
  exercises: [
    {
      title: 'Cap streams per user and give them a maximum age',
      prompt:
        'Add a limit of **3 concurrent streams per user** to the SSE endpoint (the fourth gets 429 with `Retry-After`), and end every stream after **10 minutes** by returning from the handler so the browser reconnects. Write tests: the fourth connection is refused, closing one lets a new one in, and a stream with a 200 ms max age (configurable in the test) ends by itself and the count returns to zero.',
      hints: [
        'Keep a `map[userID]int` guarded by a mutex (or an atomic per user) and increment on open, decrement in a `defer`.',
        'Check the limit before writing the stream headers so you can still send a 429.',
        'Add a `time.After(maxAge)` case to the handler\'s `select` and `return` when it fires; EventSource will reconnect.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/httpapi/limits.go',
          code: `// streamLimiter allows at most max concurrent streams per user.
type streamLimiter struct {
	mu  sync.Mutex
	n   map[string]int
	max int
}

func newStreamLimiter(max int) *streamLimiter { return &streamLimiter{n: map[string]int{}, max: max} }

// acquire reports whether the user may open another stream. Call release when it ends.
func (l *streamLimiter) acquire(user string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.n[user] >= l.max {
		return false
	}
	l.n[user]++
	return true
}

func (l *streamLimiter) release(user string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.n[user]--; l.n[user] <= 0 {
		delete(l.n, user)
	}
}

// In the handler, before any header is written:
//   if !limiter.acquire(claims.Sub) { w.Header().Set("Retry-After", "5"); WriteError(w, 429, "too many open streams"); return }
//   defer limiter.release(claims.Sub)
// and in the select loop:
//   case <-time.After(maxAge): return // the browser reconnects, picking up new deploys`,
        },
      ],
      explanation:
        'A stream costs a goroutine and a descriptor for as long as it is open, so each user gets a small budget and every stream has a lifetime. A maximum age is also how long-lived connections eventually move to a freshly deployed server.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A GET /orders/{id}/events endpoint in your marketplace that streams order events as SSE, with ownership checks, heartbeats, a lifted write deadline, Last-Event-ID resume and a hub that drops slow subscribers, each proven by a test.',
    minutes: 120,
    steps: [
      'Write the `Hub` with `Subscribe`, `Publish` (non-blocking, dropping full subscribers) and `Cancel` with a `sync.Once`, and test the slow-subscriber and cross-order cases.',
      'Write the SSE handler with the headers, `Flush`, a heartbeat and a `defer` cancel; add `Unwrap()` to your status-recording wrapper and watch the test hang without it.',
      'Add history replay with `Last-Event-ID`: subscribe first, replay from the outbox, skip duplicate ids; test with ids 1 to 3 and a reconnect at 1.',
      'Add a `WriteTimeout` of 300 ms in the test server and prove the stream outlives it; then add the per-user cap and maximum age.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which feature is the best fit for server-sent events rather than WebSockets?',
      [
        'A live order status that only the server updates over time',
        'A group chat where every user types messages at any moment',
        'A multiplayer game that sends player positions many times a second',
        'A collaborative editor where two people change one document',
      ],
      0,
      'Only the server has news and the browser listens, which is exactly what SSE offers, with automatic reconnect for free.',
    ),
    q(
      undefined,
      'Your SSE handler works in tests but in production the first event never reaches the browser. Which cause is most likely?',
      [
        'The response is buffered because the writer was never flushed',
        'The browser has refused the text/event-stream content type',
        'The Last-Event-ID header was sent as a query parameter',
        'The hub dropped the subscriber for being much too fast',
      ],
      0,
      'Without Flush, the bytes stay in a buffer. A middleware wrapper that hides the real writer makes this fail silently.',
    ),
    q(
      undefined,
      'The server has WriteTimeout set to 30 seconds. What happens to an SSE stream that does nothing special about it?',
      [
        'It is cut off after 30 seconds because the whole response timed out',
        'It continues for ever because streams are exempt from every timeout',
        'It is moved to a second connection automatically by the browser',
        'It pauses for thirty seconds and then resumes without a problem',
      ],
      0,
      'WriteTimeout covers the entire response. Lift the deadline for the stream route with ResponseController.SetWriteDeadline.',
    ),
    q(
      'Spot the bug',
      'Which problem can make the browser miss an event during a reconnect?',
      [
        'It sends the heartbeat comment before reading the history',
        'It reads history first and subscribes to live events after',
        'It writes the id line before the event and the data lines',
        'It returns when the request context is cancelled by a user',
      ],
      1,
      'An event published between the history query and the subscription falls in the gap and is never sent. Subscribe first, then replay, and skip ids already sent.',
      `last, _ := strconv.ParseInt(r.Header.Get("Last-Event-ID"), 10, 64)
hist, _ := t.History(ctx, orderID, last)
for _, e := range hist {
	writeEvent(w, e.ID, e.Kind, e.Payload)
}
sub := t.Subscribe(orderID) // too late: anything published above is lost
defer sub.Cancel()`,
    ),
    q(
      undefined,
      'One browser on a bad connection stops reading its stream. What should the hub do?',
      [
        'Wait for it, so that no event is ever skipped for anyone',
        'Drop it when its buffer is full so the publisher never blocks',
        'Slow every subscriber down to match the slowest connection',
        'Stop the outbox relay until the reader catches up with events',
      ],
      1,
      'Blocking would stall the relay and everyone else. A dropped client reconnects and catches up with Last-Event-ID.',
    ),
    q(
      undefined,
      'Four server instances each hold some browsers\' connections. How does an "order paid" event reach the right browser?',
      [
        'Every instance receives every event and feeds its own hub',
        'The load balancer sends the event to a random single instance',
        'The browser polls each instance in turn until it finds the news',
        'Only the first instance keeps a hub and the rest forward to it',
      ],
      0,
      'An instance cannot know in advance which one holds the connection, so each consumes the full stream (its own consumer group) and delivers to its local subscribers.',
    ),
  ],
};
