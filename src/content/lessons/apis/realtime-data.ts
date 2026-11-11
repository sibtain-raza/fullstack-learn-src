import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const realtimeData: LessonSource = {
  id: 'realtime-data',
  title: 'Real-time data: polling, SSE and WebSockets',
  level: 'Intermediate',
  summary:
    'Four ways to get fresh data to a client: polling, long polling, Server-Sent Events and WebSockets. Which to choose, how reconnection and missed events are handled, why a slow client must never slow everyone else, and what changes the moment you run more than one server instance.',
  objectives: [
    'Choose between polling, long polling, SSE and WebSockets for a feature and justify the choice',
    'Explain how `Last-Event-ID` lets an SSE client resume without losing events',
    'Design a broadcaster that drops slow consumers, and fan messages out across several instances',
  ],
  sections: [
    {
      heading: 'The server wants to speak first',
      paragraphs: [
        'HTTP, as you have used it so far, is strictly question and answer: the client asks, the server replies, and the exchange is over. Many features need the opposite direction. A chat message arrives, an order changes status, a price ticks, a long job finishes. The server has news, and nobody is asking. There are four ways to solve it, ordered from simplest to most capable, and the right one is usually the simplest that meets the need.',
        '**Short polling**: the client simply asks again every few seconds ("anything new?"). It needs nothing new on the server, works through every proxy and firewall, and is easy to reason about. Its cost is wasted requests while nothing changes, and a delay of up to one interval before news arrives. For a job-progress bar or a dashboard that can be ten seconds stale, it is often the correct answer.',
        '**Long polling**: the client asks, and the server **holds the request open** until it has something to say or a timeout passes, then answers; the client immediately asks again. News arrives with almost no delay and no special protocol is used, but each waiting client occupies a connection, and each answer needs a fresh request. It was the standard trick before the next two existed.',
        '**Server-Sent Events (SSE)**: the client makes one ordinary HTTP request and the server keeps the response open, writing `text/event-stream` messages down it as they happen. It flows one way, server to client. The browser\'s `EventSource` API handles **automatic reconnection** and can tell the server which event it saw last. It uses plain HTTP, so it passes through proxies, authentication and HTTP/2 like anything else. For notifications, live feeds, progress and dashboards, this is usually the best fit.',
        '**WebSockets**: after an HTTP handshake, the connection is upgraded to a **two-way** channel with its own framing, and either side can send at any time. Choose it when the client also sends a stream of messages, such as chat, collaborative editing or games. It is more capable and more work: you must handle reconnection, heartbeats and authentication yourself, and some proxies need explicit configuration.',
      ],
      code: [
        {
          lang: 'text',
          file: 'what SSE looks like on the wire',
          code: `GET /orders/stream HTTP/1.1
Accept: text/event-stream
Last-Event-ID: 41                       <- sent by the browser on a reconnect

HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache

id: 42
event: status
data: {"orderId":7,"status":"SHIPPED"}

: heartbeat                             <- a comment line keeps idle connections alive

id: 43
data: {"orderId":9,"status":"PAID"}`,
        },
        {
          lang: 'java',
          file: 'SseController.java',
          code: `@GetMapping(path = "/orders/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
public SseEmitter stream(@RequestHeader(value = "Last-Event-ID", required = false) Long lastEventId) {
    SseEmitter emitter = new SseEmitter(0L);                 // 0 = no server-side timeout
    Subscription subscription = hub.subscribe(lastEventId);  // replays what the client missed
    emitter.onCompletion(subscription::close);
    emitter.onTimeout(subscription::close);
    pump(subscription, emitter);                             // writes events to the emitter
    return emitter;
}`,
        },
      ],
    },
    {
      heading: 'Reconnection and missed events',
      paragraphs: [
        'Long-lived connections break. A phone enters a tunnel, a laptop sleeps, a proxy restarts, a deploy replaces the server. The client must reconnect, and the interesting question is what it missed meanwhile. A feed that silently drops events during every reconnect is wrong in ways nobody notices until a customer asks why their order never appeared.',
        'SSE has the mechanism built in. The server numbers every event with an `id:` line. When `EventSource` reconnects it sends the id of the last event it received in a `Last-Event-ID` header. The server keeps a **bounded history** of recent events and replays everything after that id before continuing with live ones. That works for gaps shorter than the history. If the client has been away so long that the event it asks for is older than anything retained, replaying is impossible, and the server must say so, for example with a special event that tells the client to **reload full state** from a normal endpoint. Design every real-time feature with both halves: the live stream for freshness, and a plain `GET` that returns the current truth.',
        'Two more details keep connections healthy. Send a **heartbeat** (an SSE comment line, or a ping frame for WebSockets) every 15 to 30 seconds, because proxies and load balancers close connections that stay silent. And configure the proxy not to **buffer** the response. A reverse proxy that collects the stream before forwarding it turns "live" into "delivered in chunks", so set `proxy_buffering off` (or `X-Accel-Buffering: no`) for these routes and give them a long `proxy_read_timeout`.',
      ],
      walkthrough: {
        title: 'A client reconnects after missing three events',
        steps: [
          'The hub has published events 1 to 40, each numbered, and keeps the last 100 in a bounded history. A client has received up to event 40 and is then disconnected by a network change.',
          'While it is away the hub publishes events 41, 42 and 43. They go into the history, and no live connection exists for this client to receive them.',
          'The browser\'s `EventSource` reconnects automatically after a short delay and sends `Last-Event-ID: 40`.',
          'The server calls `hub.subscribe(40)`. The hub finds the history still contains id 41 and everything after it, so it queues events 41, 42 and 43 for this subscriber first.',
          'It then registers the subscriber for live events. Anything published from now on follows 43 in order, with no gap and no duplicate.',
          'Now imagine the client had been away much longer. The history holds only events 61 to 143 and the client asks for `Last-Event-ID: 5`. Events 6 to 60 are gone, so the hub cannot promise a complete replay. It answers with a **resync** signal, and the client reloads the current state from a normal endpoint instead.',
        ],
      },
    },
    {
      heading: 'A slow client must not slow everyone',
      paragraphs: [
        'Pushing to many connected clients introduces a problem that request/response never had. The server produces events at its own pace, and each client consumes them at the pace of its own network. If a client on a bad connection reads slowly, what happens to the events destined for it? They must wait somewhere. If that place is unbounded, one stalled phone slowly consumes server memory, and if publishing **blocks** until every client has taken the event, a single stuck client freezes delivery for everybody. This is **backpressure**, and the answer is the same as for thread pools: **bound the buffer, and decide what to do when it is full.**',
        'Give each subscriber its own **bounded queue**. Publishing offers the event to each queue **without waiting**. When a queue is full, the client is not keeping up, and the options are to drop the oldest events, to drop the newest, or, usually best for a feed, to **disconnect that client**. A disconnected client reconnects with its `Last-Event-ID` and receives the history, if it still covers the gap, or a resync signal if not. The healthy clients never noticed.',
        'Capacity planning changes too. A request/response server is sized by requests per second. A real-time server is sized by **concurrent connections**: each open connection holds memory and a file descriptor for as long as it lives. A hundred thousand idle SSE connections cost very little CPU and are a real memory and file-descriptor question. Virtual threads make blocking per-connection code affordable, but the operating-system and proxy limits on open connections still apply.',
      ],
    },
    {
      heading: 'Several instances: fanning out',
      paragraphs: [
        'Everything above lives in one process\'s memory: the hub knows its own connected clients. The moment you run three copies of the service behind a load balancer, a client is connected to **one** of them, and an event is produced on **whichever** copy handled the triggering request. If copy A handles "order shipped" while the customer\'s stream is open on copy C, copy C\'s hub has never heard of the event and the customer sees nothing.',
        'The fix is to separate **producing** an event from **delivering** it. Every instance publishes events to a shared **message channel**, such as Redis pub/sub, a Kafka topic, or a message broker, and every instance subscribes to that channel and feeds its own local hub. Whichever copy produces the event, all copies see it, and each delivers it to the clients connected to it. This is called **fan-out**, and the production track returns to the technologies involved.',
        'For ordering and replay across instances, event ids must come from one shared source of truth (a database sequence, or the broker\'s offsets) and not from a counter inside each process. Where clients must be addressed individually, route by user: keep a map of which instance each user is connected to, or simply broadcast and let each instance ignore events for users it does not hold. And as always, treat the stream as a convenience on top of a durable state: if an event is lost, the next full read of the data must still be correct.',
      ],
      code: [
        {
          lang: 'text',
          file: 'fan-out across instances',
          code: `request: "ship order 7"  ──▶  instance A  ──publish──▶  [ shared channel ]
                                                      │
                          ┌───────────────────────────┼──────────────────────────┐
                          ▼                           ▼                          ▼
                     instance A hub              instance B hub             instance C hub
                     (clients 1, 2)              (client 3)                 (clients 4, 5)  <- the customer is here`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Start with the simplest thing that is fresh enough',
        body: 'Ask how stale the data may be. If ten seconds is fine, poll. If updates flow one way and must be prompt, use SSE. Reach for WebSockets when the client also streams data back. Each step up adds connection management, reconnection and scaling work.',
      },
    },
  ],
  takeaways: [
    'Polling is simplest; long polling holds requests open; SSE streams server-to-client over plain HTTP; WebSockets are two-way.',
    'SSE numbers events with `id:` and a reconnecting client sends `Last-Event-ID` so the server can replay what it missed.',
    'Keep a bounded history, and signal "resync" when a client is too far behind.',
    'Give every subscriber a bounded queue; drop or disconnect a slow client instead of blocking the publisher.',
    'Send heartbeats, and turn off proxy buffering for streaming routes.',
    'With several instances, publish through a shared channel so every instance can deliver to its own clients.',
  ],
  exercises: [
    {
      title: 'Choose the mechanism, and handle the gap',
      prompt:
        'Part 1: choose short polling, long polling, SSE or WebSockets, with one sentence.\n(a) A progress bar for a report that takes 2 minutes to generate. (b) A live order-status feed shown to customers. (c) A collaborative whiteboard where every user\'s strokes appear for all others. (d) A stock ticker for a public dashboard that tolerates 1 second of delay.\n\nPart 2: an SSE client has seen event 100 and disconnects. The hub keeps the last 50 events and has since published up to event 130. (e) What does the client receive when it reconnects with `Last-Event-ID: 100`? (f) What if the hub has since published up to event 200?',
      hints: [
        'Which of these needs the client to send frequent messages, not just receive?',
        'For (e), is event 101 still in a history that holds the last 50 events up to 130?',
        'For (f), what is the oldest event the hub still has?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Short polling   Updates every few seconds are enough; trivial to build and robust.
(b) SSE             One-way, prompt, plain HTTP, with automatic reconnect and replay.
(c) WebSockets      The clients send a continuous stream as well as receive one.
(d) SSE             One-way and prompt. Polling every second would also work but costs far more requests.

(e) Events 101 to 130, in order, then live events. The history holds 81..130, which includes 101.
(f) A resync signal. The history now holds only 151..200, so events 101..150 are gone; the client
    must reload the current state from a normal endpoint and then continue from the live stream.`,
        },
      ],
      explanation:
        'The mechanism follows the direction and freshness the feature needs. The gap handling follows one rule: replay when the history still covers it, and tell the client to reload when it does not.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'An in-memory event hub numbers events, replays history to a reconnecting subscriber, tells a too-late subscriber to resync, and disconnects a slow consumer without delaying anyone else.',
    minutes: 50,
    steps: [
      'Run `./lab realtime-data`. `Subscription` is given: it owns a bounded queue and has `drain()`, `isClosed()` and `needsResync()`. You write `EventHub`.',
      '`publish(data)` assigns the next id (1, 2, 3 ...), appends to a history that keeps only the last `historySize` events, and offers the event to every open subscriber **without blocking**.',
      'When a subscriber\'s queue is full (`Subscription.offer` returns false), close it and remove it from the hub. Everyone else must still receive the event.',
      '`subscribe(lastEventId)`: with null, start live. Otherwise first queue every retained event with an id above `lastEventId`. If the oldest retained event is more than one past `lastEventId`, events were lost: mark the subscription as needing a resync.',
      'Closing a subscription must remove it from the hub. The last test publishes from several threads at once and checks that ids are unique and every subscriber sees them in order.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Customers watch their order status change live, updates flow only from server to client, and they should arrive promptly. What fits best?',
      [
        'Short polling every second',
        'Server-Sent Events',
        'A WebSocket per customer',
        'Long polling with a one-hour hold',
      ],
      1,
      'SSE is one-way, prompt, plain HTTP, and the browser reconnects and resumes automatically. WebSockets add two-way capability that is not needed here.',
    ),
    q(
      'Predict the output',
      'The hub keeps the last 50 events and the newest is id 200. A client reconnects with `Last-Event-ID: 100`. What should the server do?',
      [
        'Replay events 101 to 200 in order',
        'Send only the newest event, 200',
        'Tell the client to reload full state',
        'Close the connection without a reply',
      ],
      2,
      'Only events 151 to 200 are retained, so 101 to 150 are lost and the client cannot be brought up to date by replay. A resync signal tells it to fetch the current state and continue from live events.',
    ),
    q(
      'Spot the bug',
      'One user with a very poor connection makes everyone\'s notifications arrive late. What is wrong with this publisher?',
      [
        'It sends events in the wrong order',
        'It waits for each slow client to accept',
        'It numbers events from the start',
        'It opens too few connections',
      ],
      1,
      'Writing to each client in turn and waiting for it means one stalled client blocks delivery to everyone behind it. Give each client a bounded queue, offer without waiting, and disconnect a client whose queue fills.',
      `public void publish(String data) {
    for (Client client : clients) {
        client.writeBlocking(data);     // waits until this client's socket accepts the bytes
    }
}`,
    ),
    q(
      undefined,
      'You run three instances. An order is shipped through instance A, but the customer\'s SSE stream is open on instance C and nothing arrives. What is missing?',
      [
        'A larger history size on instance C',
        'A shared channel all instances publish to',
        'A WebSocket in place of the SSE stream',
        'A longer heartbeat on the connection',
      ],
      1,
      'Each instance\'s hub only knows its own clients. Publishing every event to a shared channel (Redis pub/sub, a broker) that every instance subscribes to lets each one deliver to the clients it holds.',
    ),
    q(
      undefined,
      'Streaming responses arrive in large delayed chunks instead of one by one in production, though they were instant locally. What is the most likely cause?',
      [
        'The reverse proxy buffers responses',
        'The event ids are numbered wrongly',
        'The heartbeat interval is too short',
        'Browsers batch EventSource events',
      ],
      0,
      'A proxy that collects the response before forwarding it turns a live stream into chunks. Disable buffering for streaming routes (`proxy_buffering off` or `X-Accel-Buffering: no`) and raise the read timeout.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare short polling, long polling, SSE and WebSockets, and say when each is the right choice.',
      answer:
        'Short polling: client asks every few seconds; simplest, fine when some staleness is acceptable. Long polling: the server holds the request until there is news; prompt, no special protocol, but one request per message. SSE: a held-open HTTP response streaming events one way, with automatic reconnect and Last-Event-ID; best for feeds, notifications and progress. WebSockets: a two-way channel for when the client also streams messages, such as chat or collaboration, at the cost of managing reconnects and heartbeats yourself.',
    },
    {
      prompt: 'How does an SSE client resume without losing events, and what if it was away too long?',
      answer:
        'Each event has an `id`. On reconnect the browser sends `Last-Event-ID`; the server replays retained events after that id, then continues live. The history is bounded, so if the client\'s id is older than anything retained, the server sends a resync signal and the client reloads full state from a normal endpoint.',
    },
    {
      prompt: 'Why must a broadcaster use a bounded queue per subscriber, and how does it scale across instances?',
      answer:
        'A slow client would otherwise either block the publisher (freezing everyone) or grow an unbounded buffer (exhausting memory). Offer to a bounded queue without waiting and disconnect a client whose queue is full; it reconnects and resumes. Across instances, every instance publishes events to a shared channel (Redis pub/sub, Kafka, a broker) and subscribes to it, feeding its own local hub, with event ids from a shared source.',
    },
  ],
};
