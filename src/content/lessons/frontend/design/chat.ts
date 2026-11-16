import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designChat: LessonSource = {
  id: 'design-chat',
  title: 'Design a chat application: delivery, ordering, offline and long history',
  level: 'Advanced',
  summary:
    'A worked design of a real-time messenger: the socket and its lifecycle, optimistic sending with reliable delivery and ordering, how to load and render a long history anchored at the bottom, handling several tabs, and making it accessible.',
  objectives: [
    'Specify chat requirements and architecture, including the connection manager and the message store',
    'Design optimistic sending with client ids, acknowledgements, retries, ordering and gap repair',
    'Render long histories with scroll anchoring, coordinate multiple tabs and expose the log accessibly',
  ],
  sections: [
    {
      heading: 'Requirements and architecture',
      paragraphs: [
        '**Functional**: one-to-one and group conversations, a list of conversations with last message and unread count, sending and receiving messages in real time, scrolling back through history, typing indicators and read receipts, and perhaps attachments and notifications when the tab is in the background. **Non-functional** requirements dominate: low latency, **no lost or duplicated messages**, correct **ordering**, graceful behaviour on flaky mobile networks (offline, reconnect, resend), a conversation that stays smooth with tens of thousands of messages, correct behaviour across **several tabs**, accessibility, and safe handling of content from other users. Clarify scope: is end-to-end encryption required? How large can groups be? Is search needed? Each answer changes the design.',
        'The **architecture** centres on a **connection manager**, a plain module outside React that owns one WebSocket, handles authentication, heartbeat, reconnection with backoff and jitter, and publishes events. React components subscribe through hooks (often built on `useSyncExternalStore`) and never open sockets themselves, so that remounting a component does not reconnect. A **message store**, normalised by conversation id and message id, receives events from the socket and from REST history calls, and feeds the UI. The UI components are: `ConversationList`, `MessageList` (the virtualised, bottom-anchored log), `Composer`, and a `ConnectionBanner` that says "Reconnecting...".',
        'Choose the **transport** deliberately. WebSockets give two-way low-latency messaging and suit chat. Server-sent events plus POST requests are simpler to run and can be enough for modest needs. Polling is the fallback for hostile networks. Keep a **REST API for history and for state that must be reliable** (loading older messages, marking as read), and use the socket for **live events**, so each tool does the job it is good at.',
      ],
    },
    {
      heading: 'Data model and protocol',
      paragraphs: [
        'A **message** needs more than text. It has a **client-generated id** (a UUID created when the user presses send), a **server id** and a **sequence number** assigned when the server accepts it, the conversation id, sender id, body, timestamps, and a **status**: `sending`, `sent`, `delivered`, `read` or `failed`. The client id is the key to everything reliable: it lets the UI show the message at once, lets the server **deduplicate retries**, and lets the client match the **acknowledgement** to the right pending message. Order by **server sequence number within a conversation**, not by client timestamps, which differ between devices.',
        'The **protocol** is a handful of events. Client to server: `send { clientId, conversationId, body }`, `typing { conversationId }`, `read { conversationId, upToSeq }`. Server to client: `ack { clientId, serverId, seq }`, `message { ... }`, `typing { ... }`, `read { ... }`. On connect, the client sends the **last sequence number it has per conversation**, and the server replays what it missed, so a reconnect heals itself. For **history**, `GET /conversations/:id/messages?before=<seq>&limit=50` pages backwards with a cursor. Authenticate the socket with a **short-lived ticket** obtained over HTTPS, since browsers cannot set headers on a WebSocket, and verify the Origin on the server.',
        'The **outbox** keeps unsent messages safe: when the user sends while offline, the message goes into a persisted queue (IndexedDB), is shown as pending, and is flushed in order when the connection returns, each with its client id so that a retry after a lost acknowledgement does not create a duplicate. Persist drafts per conversation too, so that closing the tab does not lose a half-written message.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'chat-store.ts',
          code: `type Status = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
interface Message { clientId: string; serverId?: string; seq?: number; conversationId: string; senderId: string; body: string; createdAt: number; status: Status }

type ServerEvent =
  | { type: 'ack'; clientId: string; serverId: string; seq: number }
  | { type: 'message'; message: Message };

class ChatStore {
  private byConversation = new Map<string, Message[]>();
  private listeners = new Set<() => void>();
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getMessages = (id: string) => this.byConversation.get(id) ?? [];

  // 1. Optimistic send: show it now with a client id, then hand it to the socket
  send(conversationId: string, senderId: string, body: string) {
    const clientId = crypto.randomUUID();
    this.upsert({ clientId, conversationId, senderId, body, createdAt: Date.now(), status: 'sending' });
    socket.send({ type: 'send', clientId, conversationId, body });        // retried with the same clientId if needed
    return clientId;
  }

  // 2. Reconcile events from the server
  handle(event: ServerEvent) {
    if (event.type === 'ack') {
      this.patch(event.clientId, { serverId: event.serverId, seq: event.seq, status: 'sent' });   // match by client id
    } else {
      const known = this.findByServerId(event.message.serverId);
      if (!known) this.upsert({ ...event.message, status: 'delivered' });                          // ignore duplicates
    }
  }

  // 3. Order by server sequence, with pending messages last
  private sorted(list: Message[]) {
    return [...list].sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.createdAt - b.createdAt);
  }
  private upsert(m: Message) { /* replace by clientId or append, re-sort, emit */ }
  private patch(clientId: string, changes: Partial<Message>) { /* update, emit */ }
  private findByServerId(id?: string) { /* look up */ return undefined as Message | undefined; }
}`,
        },
      ],
    },
    {
      heading: 'Optimisations: ordering, long history and tabs',
      paragraphs: [
        '**Reliability and ordering.** Detect **gaps**: if the incoming message has sequence 57 and you hold up to 55, you missed 56, so fetch the missing range over REST, or resync from your last known sequence, before showing later messages as final. **Retry** unacknowledged sends with exponential backoff and the **same client id**, and mark a message **failed** after a limit, with a Retry button, instead of leaving it spinning forever. **Reconnect** automatically, show a clear banner while disconnected, and disable actions that cannot work offline with an explanation. Throttle **typing indicators** (send at most one every few seconds, expire them after a few seconds without updates), and send **read receipts** in batches when messages are actually visible, detected with an `IntersectionObserver`, and only when the tab is visible.',
        '**Rendering a long history.** A chat log is a list anchored at the **bottom**: new messages appear below, and the user reads upwards. Virtualise it, as in the feed lesson, but handle three chat-specific problems. **Stick to the bottom** only if the user is already at the bottom, otherwise show a "New messages" pill, so that an incoming message does not yank someone who is reading older ones. **Prepend older pages without jumping**: when the user scrolls to the top and you load the previous 50 messages, preserve the scroll position by adjusting the offset by the added height, or rely on the browser\'s scroll anchoring (`overflow-anchor`) where it works. **Variable heights** (images, long text, link previews) need reserved space and measured sizes, as before.',
        '**Several tabs.** Each tab opening its own socket multiplies server load and can show unread counts that disagree. Elect a **leader tab** (with the Web Locks API or a `BroadcastChannel` protocol) that owns the socket and relays events to the other tabs through `BroadcastChannel`, or use a `SharedWorker` where available. Let followers take over if the leader closes. Also keep the **unread count consistent** by reading it from the shared store, and clear it when a conversation is visible and focused, using the Page Visibility API. For **background notifications**, ask for permission at a meaningful moment, not on first load, and use the Push API with a service worker when no tab is open.',
      ],
      walkthrough: {
        title: 'Sending a message on a train that goes through a tunnel',
        steps: [
          'The user types "On my way" and presses send. The store creates a message with a new client id, status `sending`, and shows it at once at the bottom.',
          'The socket is already down because of the tunnel. The message goes into the outbox in IndexedDB, and the banner shows "Reconnecting...".',
          'The train exits the tunnel. The connection manager reconnects with backoff, authenticates with a fresh ticket, and sends its last known sequence number for each conversation.',
          'The server replays two messages the user missed, then the outbox flushes: the client sends "On my way" with its client id.',
          'The server accepts it and replies `ack { clientId, serverId, seq: 61 }`. The store matches by client id, sets the sequence and marks it `sent`, and the message takes its place in order.',
          'If the first send had actually reached the server before the tunnel and only the ack was lost, the retry with the same client id is recognised as a duplicate and acknowledged again, so there is never a second copy.',
        ],
      },
    },
    {
      heading: 'Accessibility, security and trade-offs',
      paragraphs: [
        'Expose the log semantically. The message list is a **`role="log"`** region (implicitly `aria-live="polite"`), so that new messages are announced without stealing focus, but be careful: announcing every message in a busy room is noise, so consider announcing only messages addressed to the user, or offering a setting. Keep the **composer** predictable: a labelled `textarea`, Enter to send and Shift+Enter for a new line (documented, and configurable), a visible send button, and **focus kept** in the composer after sending. Provide each message with an accessible name that includes the sender and time, mark the **unread divider** with a text label, and make every control keyboard reachable. Respect reduced motion for scroll animations.',
        '**Security**: treat message bodies as untrusted. **Render text, never HTML**, linkify with a safe library that validates URL schemes, and sanitise any rich preview. Rate-limit sends on the server and cap message size. Validate every socket event with a schema. Do not put tokens in the URL. Think about **privacy**: do not log message contents in analytics, and consider what a push notification reveals on a locked screen.',
        'State the **trade-offs**. Optimistic send feels instant but needs reconciliation and failure states. Server sequence ordering is correct but pending messages must be placed carefully. A leader tab reduces connections but adds election logic, and a simpler design is one socket per tab if load allows. Virtualisation scales to huge histories but complicates anchoring and find-in-page. WebSockets suit chat but need reconnection and heartbeat logic that SSE with POST avoids, at the cost of two channels. Measure what matters: message delivery latency, send failure rate, reconnect frequency and time to first render of a conversation.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never order by the client clock',
        body: 'Devices disagree about the time, so ordering by client timestamps scrambles conversations. Order by the server-assigned sequence number, and show a pending message at the end until it is acknowledged.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN documents the [log role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/log_role), the [Broadcast Channel API](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API), the [Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API), the [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) and [scroll anchoring with `overflow-anchor`](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-anchor). Revisit the earlier lessons on [real-time data](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API), and compare with the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook) chat case study.',
      ],
    },
  ],
  takeaways: [
    'A connection manager outside React owns the socket, reconnects with backoff and publishes events to a store.',
    'Give every message a client id for optimistic display, deduplicated retries and matching acknowledgements.',
    'Order by server sequence, detect gaps, and resync from the last known sequence after reconnecting.',
    'Persist an outbox and drafts so that offline sends and closed tabs do not lose messages.',
    'Anchor the log at the bottom, preserve scroll when prepending history, and show a new-messages pill when reading up.',
    'Use a leader tab or shared worker for several tabs, `role="log"` for accessibility and render message text as text only.',
  ],
  recall: [
    {
      prompt: 'Why does each message need a client-generated id?',
      answer: 'It lets the UI show the message at once, lets the server deduplicate retries and lets the client match the acknowledgement to the pending message.',
    },
    {
      prompt: 'Why order messages by server sequence, not client timestamps?',
      answer: 'Device clocks disagree, so timestamps scramble conversations. The server sequence is a single consistent order within a conversation.',
    },
    {
      prompt: 'How does the client recover messages it missed during a disconnect?',
      answer: 'On reconnect it sends its last known sequence per conversation, and the server replays the missing messages, or the client fetches the gap over REST.',
    },
    {
      prompt: 'Why elect a leader tab?',
      answer: 'One socket per user reduces server load and keeps state consistent, with the leader relaying events to other tabs through a broadcast channel.',
    },
  ],
  exercises: [
    {
      title: 'Fix a naive chat client',
      prompt:
        'The client below appends sent text locally, orders by timestamp, opens a socket in every component and replaces the whole list on each event. List at least eight problems, and write the improved design: the connection manager, the message model, the send and acknowledgement flow, the history loading, and the multi-tab plan.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Chat({ id }: { id: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  useEffect(() => {
    const ws = new WebSocket('ws://chat.example.com?token=' + token);
    ws.onmessage = (e) => setMessages(JSON.parse(e.data));          // server sends the full list
  }, []);
  function send(text: string) {
    setMessages([...messages, { text, time: Date.now(), from: 'me' }]);
    ws.send(text);
  }
  return <div style={{ overflow: 'auto' }}>{messages.map((m) => <div dangerouslySetInnerHTML={{ __html: m.text }} />)}</div>;
}`,
      },
      hints: [
        'What happens when the socket drops, when two tabs are open and when a send is retried?',
        'Which fields are trusted from the client, and how is order decided?',
        'What does the list do after a thousand messages?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: token in the URL and an unencrypted ws:// scheme; a socket per component mount (reconnect storms, none shared);
no cleanup, reconnect or heartbeat; ws is used outside its scope; the server sends the full list on every event (waste
and flicker); messages are ordered by the client's time; no client id, ack or dedupe, so retries duplicate and failures
are invisible; no pending, failed or offline states and no outbox; dangerouslySetInnerHTML on user text (XSS); the
whole list renders (no virtualisation) and no bottom anchoring; no history paging; no keys; no accessibility semantics.

Improved: a singleton connection manager (wss, short-lived ticket, heartbeat, backoff with jitter, resume with last seq)
feeding a normalised store through useSyncExternalStore. Message { clientId, serverId, seq, status }. send() creates the
message with a client id, shows it as sending, queues it in an IndexedDB outbox, and the server replies ack with seq;
the store reconciles by clientId, and ignores duplicates. Order by seq, detect gaps and refetch the missing range.
History by GET .../messages?before=seq&limit=50 with scroll position preserved when prepending. A virtualised, bottom-
anchored list with a New messages pill, role="log", text rendered as text. A leader tab holds the socket and relays via
BroadcastChannel, with failover. Typing events are throttled and read receipts batched by visibility.
Trade-offs: optimistic send (needs reconciliation), leader tab (election complexity), virtualisation (anchoring effort).`,
        },
      ],
      explanation:
        'The naive version has insecure transport, duplicate sockets, client-ordered messages, no reliability and an injection hole. The design centralises the connection, gives messages ids and statuses, orders by sequence and handles history, tabs and accessibility.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working chat client against a small WebSocket server, with optimistic sending by client id, an acknowledgement and retry flow, reconnect with replay, a persisted outbox, bottom-anchored history and a two-tab leader election.',
    minutes: 100,
    steps: [
      'Write a tiny Node server that accepts `send` events, assigns sequence numbers, replies with `ack`, broadcasts messages and replays from a `since` sequence. Build the connection manager with backoff and jitter and a store that reconciles by client id.',
      'Build the message list and composer. Send while offline using DevTools, confirm the message is queued in IndexedDB, reconnect, and verify it is delivered once, even if you drop the connection right after the server receives it.',
      'Add history paging on scroll up while preserving the scroll position, a bottom anchor that sticks only when the user is at the bottom, and a New messages pill. Test it with a thousand messages and virtualise if needed.',
      'Open two tabs, elect a leader with the Web Locks API or a `BroadcastChannel`, relay events to the follower, and confirm that closing the leader hands over the socket. Add `role="log"` and test with a screen reader.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What lets the client show a sent message at once and match its acknowledgement later?',
      [
        'A client-generated id',
        'The sender\'s device clock',
        'The position in the list',
        'The length of the text',
      ],
      0,
      'A unique id created at send time identifies the pending message, so the acknowledgement can update the right one and retries can be deduplicated.',
    ),
    q(
      undefined,
      'How should messages in a conversation be ordered?',
      [
        'By the sequence number from the server',
        'By the client timestamp of each device',
        'By the length of the message',
        'By the order that sockets opened',
      ],
      0,
      'Client clocks disagree. A server-assigned sequence is one consistent order that every participant sees.',
    ),
    q(
      'Spot the bug',
      'After a Wi-Fi blip, a message appears twice. What was missing?',
      [
        'The retry did not reuse the client id',
        'The message list used a bottom scroll anchor',
        'The socket sent regular heartbeat messages',
        'The composer was built as a plain textarea',
      ],
      0,
      'If the first send reached the server and only the acknowledgement was lost, a retry without the same id creates a second message. A stable client id lets the server recognise it.',
      `socket.send({ type: 'send', body });          // on retry: a brand new message every time`,
    ),
    q(
      undefined,
      'A user is reading old messages and a new one arrives. What should the list do?',
      [
        'Keep the position and show a pill',
        'Jump straight down to the very bottom',
        'Reload the whole conversation from scratch',
        'Hide all of the older messages from view',
      ],
      0,
      'Moving the view under a person who is reading is disorienting. Stay put and offer a way to jump down to the new content.',
    ),
    q(
      'Spot the bug',
      'Opening five tabs makes the server see five sockets for one user and unread counts disagree. What would fix it?',
      [
        'A leader tab that owns the socket',
        'A somewhat longer heartbeat interval time',
        'Sorting every message by its text length',
        'Removing the outbox from the app entirely',
      ],
      0,
      'One shared connection reduces load and keeps state in one place. The leader relays events to followers through a broadcast channel and hands over if it closes.',
      `// every tab runs: new WebSocket(url)`,
    ),
    q(
      'Which is better',
      'Message text from other users must be displayed. What is the safe way to render it?',
      [
        'As text, with validated links',
        'As HTML inserted through innerHTML',
        'As a script-enabled embedded iframe',
        'As raw markup passed on from the server',
      ],
      0,
      'Message bodies are untrusted input. Rendering them as text, and validating URLs when linking, prevents script injection.',
    ),
  ],
};
