import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const realtime: LessonSource = {
  id: 'data-realtime',
  title: 'Real-time data: polling, server-sent events and WebSockets',
  level: 'Advanced',
  summary:
    'How a page learns about changes it did not ask for, how to choose between polling, server-sent events and WebSockets, and how to handle the hard part: reconnection, missed messages, duplicates, authentication and cleanup.',
  objectives: [
    'Compare polling, long polling, server-sent events and WebSockets by direction, cost and complexity',
    'Implement an `EventSource` and a reconnecting WebSocket hook with correct cleanup',
    'Keep client data consistent across reconnects with message ids, resync and the query cache',
  ],
  sections: [
    {
      heading: 'Four ways to hear about changes',
      paragraphs: [
        'HTTP is request and response: the browser asks and the server answers. But many features need the server to speak first: a new chat message, a price tick, a build finishing, a collaborator typing. There are four common techniques, and the right one depends on how often data changes and which direction it must flow.',
        '**Polling** simply repeats a request every few seconds. It needs no special server support, works through every proxy and is easy to reason about, and it is often enough for data that changes slowly, such as a job progress bar. The cost is wasted requests when nothing changed and a delay of up to one interval. **Long polling** holds a request open until the server has something to say, then the client immediately asks again, which cuts the delay but ties up a connection per client. **Server-sent events (SSE)** keep one HTTP response open and let the server push a stream of text events, in one direction only. **WebSockets** upgrade the connection to a persistent, **two-way** channel for low-latency messages in both directions.',
        'A useful rule: if the data flows **only from the server to the browser**, such as notifications, live scores, progress and AI response streams, start with **SSE**. It is plain HTTP, reconnects automatically and is simple to scale. If the browser must also **send frequent messages**, such as chat, collaborative editing, multiplayer games and cursors, use **WebSockets**. If updates are rare or slow, prefer **polling** until you can show it is not enough, since each persistent connection has a cost on the server.',
      ],
    },
    {
      heading: 'Server-sent events',
      paragraphs: [
        'On the client, SSE is a few lines with the built-in **`EventSource`**. You open `new EventSource("/api/stream")` and listen for `message` events or named events. The server responds with the content type `text/event-stream` and writes lines such as `id: 42`, `event: price` and `data: {...}` followed by a blank line. The browser **reconnects automatically** if the connection drops and sends the id of the last event it received in a `Last-Event-ID` header, so a well-written server can **resume** from where the client stopped. That built-in recovery is the main reason to prefer SSE for one-way feeds.',
        'Keep its limits in mind. It is one-way and text-only, so to send data back you make an ordinary `fetch` request. Over HTTP/1.1, browsers allow only about six connections per domain, so several open streams across tabs can block other requests, which HTTP/2 largely removes. `EventSource` cannot set custom headers, so authenticate with a **cookie** or a short-lived token in the URL, and keep that token narrow and expiring, since URLs end up in logs. Always **close** the stream when the component unmounts, or it will keep running and receiving messages.',
        'For streaming a response to a single request, such as AI text, you can also read `fetch` as a stream with `response.body.getReader()`, which gives you more control, including POST bodies and headers, at the cost of writing the parsing and reconnection yourself. The AI-era track returns to this pattern.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'sse.tsx',
          code: `import { useEffect, useState } from 'react';

interface Price { symbol: string; value: number }

export function usePrices(symbol: string) {
  const [price, setPrice] = useState<Price | null>(null);
  const [status, setStatus] = useState<'connecting' | 'open' | 'error'>('connecting');

  useEffect(() => {
    const source = new EventSource('/api/prices?symbol=' + encodeURIComponent(symbol));
    source.onopen = () => setStatus('open');
    source.onerror = () => setStatus('error');               // the browser retries by itself
    source.addEventListener('price', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as Price;   // validate in real code
      setPrice(data);
    });
    return () => source.close();                              // stop the stream on unmount or symbol change
  }, [symbol]);

  return { price, status };
}

// Server response (text/event-stream), one event per blank line:
// id: 42
// event: price
// data: {"symbol":"ACME","value":101.5}`,
        },
      ],
    },
    {
      heading: 'WebSockets and the hard parts',
      paragraphs: [
        'A **WebSocket** starts as an HTTP request that is upgraded to a persistent connection, with the URL scheme `wss://` for encrypted use. Both sides can send messages at any time, as text or binary, with very little overhead. The API is small: `new WebSocket(url)`, then `onopen`, `onmessage`, `onclose`, `onerror` and `send`. What it lacks is everything around it. There is **no automatic reconnection**, no message acknowledgement, no built-in message format and no way to set headers from the browser, so production code needs a layer, either your own or a library such as Socket.IO or a managed service.',
        'Four problems appear in every real implementation. **Reconnection**: connections drop on mobile networks and sleeping laptops, so reconnect with exponential backoff and jitter, as in the previous lesson, and stop when the user leaves. **Liveness**: a connection can die silently, so send periodic ping messages or use server heartbeats, and treat a missing reply as a closed socket. **Missed messages**: while disconnected, events were lost, so on reconnect ask the server for everything **since the last id** you saw, or refetch the data with a normal request to resync. **Duplicates and ordering**: after a resync the same event can arrive twice, so give every message an **id** and a **sequence number** and ignore ones already applied.',
        'Security needs care because the connection lives a long time. Authenticate on connect, with a cookie or a one-time ticket obtained over HTTPS, since you cannot send an `Authorization` header. The server must **check the Origin header** to stop other sites from opening sockets with your user\'s cookies, **authorise each message or subscription** rather than only the connection, limit message size and rate, and **validate every incoming message** with a schema, since a message from the network is untrusted input, exactly like a form field.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'useSocket.ts',
          code: `import { useEffect, useRef } from 'react';

type Handler = (message: { id: string; type: string; data: unknown }) => void;

export function useSocket(url: string, onMessage: Handler) {
  const handler = useRef(onMessage);
  useEffect(() => { handler.current = onMessage; });          // always call the latest handler

  useEffect(() => {
    let socket: WebSocket | null = null;
    let attempt = 0;
    let closedByUs = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastId = '';
    const seen = new Set<string>();

    function connect() {
      socket = new WebSocket(url + (lastId ? '?since=' + encodeURIComponent(lastId) : ''));   // resume
      socket.onopen = () => { attempt = 0; };
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);                // validate with a schema in real code
        if (seen.has(message.id)) return;                      // ignore duplicates after a resync
        seen.add(message.id);
        lastId = message.id;
        handler.current(message);
      };
      socket.onclose = () => {
        if (closedByUs) return;
        const delay = Math.min(30_000, 500 * 2 ** attempt) * (0.5 + Math.random() / 2);   // backoff and jitter
        attempt += 1;
        timer = setTimeout(connect, delay);
      };
    }

    connect();
    return () => {                                              // cleanup: no reconnect, no leaks
      closedByUs = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [url]);
}`,
        },
      ],
      walkthrough: {
        title: 'A chat socket that drops and recovers',
        steps: [
          'The page opens a WebSocket. Messages arrive with ids 1, 2 and 3, and the client records the last id, 3, and applies each message to its state.',
          'The user walks into a lift and the connection drops. `onclose` fires, and since we did not close it deliberately, the client schedules a reconnect with backoff.',
          'While disconnected, the server receives messages 4 and 5 for this user. They are buffered or stored, and the client sees nothing.',
          'The first reconnect fails, and the second succeeds after a longer delay. The client reconnects with `?since=3`.',
          'The server replays messages 4 and 5, then continues live with 6. The client applies them in order and updates `lastId` as it goes.',
          'If a message arrives twice during the overlap, the `seen` set drops the duplicate, so the chat shows each message exactly once.',
        ],
      },
    },
    {
      heading: 'Connecting live data to your state',
      paragraphs: [
        'Treat live events as **updates to your cache**, not as a second source of state. With TanStack Query, handle an incoming event by calling `queryClient.setQueryData(["messages", roomId], (old) => [...old, message])`, or by invalidating the query so it refetches. The component keeps reading from the same query and shows the new data with no special code, and a normal fetch on reconnect becomes your resync. This keeps one data path and one place for loading and error states.',
        'Design for the unhappy path from the start. Show a **connection status** when it is not healthy, such as "Reconnecting..." with the data still visible, and pause optimistic features if you cannot confirm them. Throttle high-frequency feeds, since rendering a hundred updates per second wastes work, and batch them into one state update per animation frame. Close sockets when the tab is hidden if the feature allows it, and use the **Page Visibility API** to catch up when the tab returns.',
        'Finally, remember the server cost. Every open connection is memory and a file descriptor, and sticky routing or a pub-sub backend is needed to deliver events across several servers. If a feature can be met with polling every ten seconds, the operational simplicity may be worth more than the immediacy. Measure the actual need before reaching for a persistent channel.',
      ],
      callout: {
        tone: 'warn',
        title: 'Incoming messages are untrusted input',
        body: 'A message arriving on a socket or stream can be malformed or malicious. Parse and validate it with a schema, never insert it into the page with `innerHTML`, check that the user may receive that data on the server, and verify the Origin when the connection opens.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Modern JavaScript Tutorial has chapters on [long polling](https://javascript.info/long-polling), [WebSocket](https://javascript.info/websocket) and [server-sent events](https://javascript.info/server-sent-events). MDN documents [`EventSource`](https://developer.mozilla.org/en-US/docs/Web/API/EventSource), [using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events) and the [WebSockets API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API). The [OWASP HTML5 security cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) covers WebSocket and message security.',
      ],
    },
  ],
  takeaways: [
    'Use polling for slow data, SSE for one-way server pushes and WebSockets for frequent two-way messaging.',
    '`EventSource` reconnects by itself and resumes with `Last-Event-ID`; always close it on unmount.',
    'WebSockets need your own reconnection with backoff and jitter, heartbeats, resync and duplicate handling.',
    'Give messages ids and sequence numbers, and resync from the last id after a reconnect.',
    'Feed live events into the query cache so there is one source of state.',
    'Authenticate on connect, check the Origin, authorise subscriptions and validate every message.',
  ],
  recall: [
    {
      prompt: 'When is SSE a better choice than a WebSocket?',
      answer: 'When data flows only from server to browser, such as notifications, live scores or progress, since SSE is plain HTTP and reconnects automatically.',
    },
    {
      prompt: 'What does the browser send when `EventSource` reconnects?',
      answer: 'A `Last-Event-ID` header with the id of the last event received, so a server can resume the stream from that point.',
    },
    {
      prompt: 'Why do WebSocket messages need ids?',
      answer: 'After a reconnect and resync, the same message can arrive twice, so ids let the client ignore duplicates and track where to resume.',
    },
    {
      prompt: 'How should live events reach your component state?',
      answer: 'By updating or invalidating the query cache, so the component keeps reading from one source and a refetch can double as a resync.',
    },
  ],
  exercises: [
    {
      title: 'Choose the technique and fix the socket',
      prompt:
        'For each feature choose polling, SSE or a WebSocket and justify it: (1) a deployment progress bar, (2) a stock ticker, (3) a collaborative whiteboard, (4) an unread-notification count. Then list the problems in the hook below (at least five) and fix them.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function useChat(room: string, onMessage: (m: any) => void) {
  useEffect(() => {
    const ws = new WebSocket('ws://example.com/chat?room=' + room);
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => { new WebSocket('ws://example.com/chat?room=' + room); };
  }, []);
}`,
      },
      hints: [
        'Which features need the browser to send frequent messages, and which only listen?',
        'What does the hook do on unmount, on a room change and on a dropped connection?',
        'Is ws:// acceptable in production, and what happens to messages missed while disconnected?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// 1. Progress bar: polling (or SSE). Slow, one-way updates, easy to run.
// 2. Stock ticker: SSE. One-way, frequent, with automatic reconnect.
// 3. Whiteboard: WebSocket. Frequent two-way messages from many users.
// 4. Notification count: polling every 30 to 60 seconds, or SSE if instant delivery matters.

// Problems: ws:// is not encrypted (use wss://); the effect has [] but uses room (stale after a room change);
// no cleanup, so the socket leaks on unmount; the reconnect is immediate, unbounded and creates a socket
// nobody listens to; onMessage may be stale; JSON.parse is unvalidated; no resync of missed messages.

function useChat(room: string, onMessage: (m: Message) => void) {
  const handler = useRef(onMessage);
  useEffect(() => { handler.current = onMessage; });

  useEffect(() => {
    let socket: WebSocket | null = null;
    let closedByUs = false;
    let attempt = 0;
    let lastId = '';
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      socket = new WebSocket('wss://example.com/chat?room=' + encodeURIComponent(room) +
        (lastId ? '&since=' + encodeURIComponent(lastId) : ''));
      socket.onopen = () => { attempt = 0; };
      socket.onmessage = (e) => {
        const parsed = MessageSchema.safeParse(JSON.parse(e.data));     // validate input
        if (!parsed.success) return;
        lastId = parsed.data.id;
        handler.current(parsed.data);
      };
      socket.onclose = () => {
        if (closedByUs) return;
        const delay = Math.min(30_000, 500 * 2 ** attempt++) * (0.5 + Math.random() / 2);
        timer = setTimeout(connect, delay);                             // backoff with jitter
      };
    };
    connect();
    return () => { closedByUs = true; clearTimeout(timer); socket?.close(); };
  }, [room]);                                                            // reconnect when the room changes
}`,
        },
      ],
      explanation:
        'The feature choices follow the direction and rate of data. The hook was insecure, leaked sockets, ignored room changes, hammered the server on reconnect and trusted unvalidated messages.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Live updates implemented three ways against a small test server, with a reconnect test that proves no message is lost or duplicated, and an event stream feeding the TanStack Query cache.',
    minutes: 65,
    steps: [
      'Write a tiny server (Node and Express) with a `/events` SSE route that sends ids, and a WebSocket route. Show a ticker with polling, then SSE, and compare requests in the Network panel.',
      'Kill the server and restart it while the SSE page is open. Watch `EventSource` reconnect and send `Last-Event-ID`, and make the server resume from it.',
      'Implement the reconnecting WebSocket hook with backoff, jitter, ids and resync. Drop the connection with DevTools offline mode and verify that messages sent meanwhile are delivered once after reconnection.',
      'Feed incoming messages into a TanStack Query cache with `setQueryData`, add a "Reconnecting..." indicator, and batch a high-rate feed into one render per animation frame.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Live scores flow only from server to browser. What is the simplest suitable technique?',
      ['Server-sent events', 'A WebSocket with custom framing', 'A hidden iframe', 'Polling every millisecond'],
      0,
      'SSE is plain HTTP, one-way and reconnects automatically, which suits feeds where the browser only listens.',
    ),
    q(
      undefined,
      'What does the browser send when an EventSource reconnects?',
      [
        'A Last-Event-ID header',
        'The full list of messages',
        'A new session cookie',
        'Nothing at all',
      ],
      0,
      'The header carries the id of the last event received, so a server can resume the stream from that point and avoid gaps.',
    ),
    q(
      'Spot the bug',
      'After a Wi-Fi blip, the chat is missing messages and shows some twice. What is wrong?',
      [
        'There is no resync or duplicate check',
        'The socket is opened with a secure URL',
        'The component list has been given a key prop',
        'Each message was being sent as plain text',
      ],
      0,
      'Messages sent while disconnected are lost unless the client resumes from its last id, and overlap during a resync can duplicate messages unless ids are tracked.',
      `socket.onclose = () => connect();\nsocket.onmessage = (e) => addMessage(JSON.parse(e.data));`,
    ),
    q(
      undefined,
      'Why is reconnecting immediately in a loop a bad policy?',
      [
        'It can overload a recovering server',
        'It uses too little bandwidth',
        'It closes the page',
        'It disables cookies',
      ],
      0,
      'Instant retries from many clients hammer a server that is trying to recover. Exponential backoff with jitter spreads the load out.',
    ),
    q(
      'Spot the bug',
      'The tab keeps receiving prices after the user leaves the page. What was missed?',
      [
        'Closing the EventSource in the cleanup',
        'Setting the correct content type',
        'Using a named event',
        'Calling JSON.parse',
      ],
      0,
      'Without `source.close()` in the effect cleanup, the stream stays open and keeps calling the handler after the component is gone.',
      `useEffect(() => {\n  const source = new EventSource('/api/prices');\n  source.onmessage = (e) => setPrice(JSON.parse(e.data));\n}, []);`,
    ),
    q(
      'Which is better',
      'A deployment progress bar updates about every ten seconds for a few minutes. What is the pragmatic choice?',
      ['Polling', 'A WebSocket server cluster', 'A custom binary protocol', 'WebRTC'],
      0,
      'Slow, short-lived, one-way updates are well served by polling, which needs no persistent connections or special infrastructure.',
    ),
  ],
};
