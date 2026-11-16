import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designChatSystem: LessonSource = {
  id: 'design-chat-system',
  title: 'Worked design: a chat system (WhatsApp, Slack)',
  level: 'Advanced',
  summary:
    'A messaging system end to end: persistent connections and gateways, one-to-one and group message flow, per-conversation ordering with sequence numbers, delivery and read receipts, offline delivery with push, storage that scales with write volume, presence, multi-device sync and media.',
  objectives: [
    'Design the connection layer and route a message to a recipient on another server',
    'Order messages within a conversation and track sent, delivered and read states',
    'Choose a storage model for write-heavy, append-mostly message history',
    'Handle offline users, groups, presence, multiple devices and media',
  ],
  designFirst:
    'Before reading on, sketch your own answer. Users send text and images to one person or to groups of up to 500, on phones that go on and offline. Messages must arrive in order within a conversation, be delivered at least once, and show sent, delivered and read ticks. List the services, how a message from user A reaches user B when they are connected to different servers, where messages are stored and how an offline user gets what they missed.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** One-to-one and group chat (up to a few hundred members), text plus images and files, **delivery states** (sent, delivered, read), **online presence** and "last seen", **offline delivery** with push notifications, message history synced to multiple devices, and basic search of recent history. Out of scope for the first pass: voice and video calls, end-to-end encryption internals (mention it exists), and ads. Clarify whether messages must be stored forever on the server (Slack: yes; WhatsApp-style: only until delivered).',
        '**Non-functional requirements.** **Low latency** for connected users (a few hundred milliseconds end to end), **reliability** (a message accepted must not be lost), **ordering** within a conversation, **high availability**, and efficiency on mobile networks that flap constantly. Numbers: 500 million monthly users, 100 million daily, 40 messages sent per user per day, so 4 billion messages a day, about 46,000 per second on average and 150,000 or more at peak. At 100 bytes of text each that is 400 GB a day of new text (before media, which is far larger), so storage and write throughput dominate. The workload is **write-heavy and append-only**, and each conversation is read mostly at its tail, which suits wide-column and log-structured storage.',
        'The defining difficulty is **real-time delivery to millions of long-lived connections**. HTTP request-response cannot push a message to a phone, so the system keeps a persistent connection per online device, and the architecture is mostly about managing those connections and routing messages between servers.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        '**Connections.** Each online client holds a **WebSocket** (or an MQTT connection, which WhatsApp-like systems favour for efficiency on mobile) to a **chat gateway** server. A gateway holds tens of thousands of connections and is mostly idle waiting on sockets, so it is built on an event-driven runtime. Gateways are **stateful in one limited way**: they know which users are connected to them. A **session registry** (Redis) maps `user_id` and device to the gateway that holds its connection, written on connect, refreshed by heartbeat, and expired by TTL on disconnect. A load balancer assigns new connections to gateways (least connections), and clients reconnect with backoff and jitter after a failure, so a gateway crash does not trigger a stampede.',
        '**The send path.** A sends a message to B: the client sends it over its socket to its gateway with a client-generated **message id** (for idempotency, since the client retries). The gateway forwards it to a **message service** which (1) assigns the next **sequence number** for the conversation, (2) **persists** the message, then (3) acknowledges to A (the first tick: "sent"), and (4) **routes** it. Routing looks up B\'s gateway in the session registry and publishes to that gateway (directly, or through a message bus such as Kafka or Redis pub/sub keyed by gateway), which pushes it down B\'s socket. When B\'s device acknowledges, a **delivered** receipt flows back to A. If B has no live connection, the message stays stored as undelivered and a **push notification** (APNs or FCM) is sent through a notification service; when B reconnects it **syncs**, asking "give me everything after sequence N" for each conversation.',
        '**Persist first, then deliver.** Saving before routing is what makes the system reliable: a gateway crash after the ack cannot lose the message, because it is already durable, and the recipient will receive it on delivery or sync. The cost is a write on the hot path, so the store must be fast and horizontally scalable. The sync-from-sequence protocol also makes delivery **idempotent and self-healing**: clients keep the highest sequence number they have seen per conversation, and ask for the rest after any gap or reconnect, so a lost push is never a lost message.',
        '**Ordering.** Global ordering is neither needed nor affordable. What users need is **consistent order within a conversation**. Assign a per-conversation **monotonically increasing sequence number**, from a single writer for that conversation: shard the message service by `conversation_id` so that one node (or one Kafka partition) sequences each conversation, and the sequence is a simple counter. Clients render by sequence, not by arrival time or client clock (clocks are wrong, and messages cross servers). Show a message as pending locally until the server confirms its sequence, and re-sort if needed.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'chat-schema.cql',
          code: `-- Wide-column model (Cassandra / ScyllaDB style): one partition per conversation, rows ordered by sequence.
-- Reads are "the latest N" or "everything after seq X", both single-partition range scans.
CREATE TABLE messages_by_conversation (
  conversation_id  uuid,
  bucket           int,            -- e.g. month number, so one huge chat does not make one unbounded partition
  seq              bigint,         -- per-conversation sequence assigned by the owning message-service shard
  message_id       uuid,           -- client-generated id: makes retries idempotent
  sender_id        bigint,
  body             text,
  media_ref        text,           -- key of an object in blob storage, not the bytes
  created_at       timestamp,
  PRIMARY KEY ((conversation_id, bucket), seq)
) WITH CLUSTERING ORDER BY (seq DESC);

-- Per-user view: what to sync and the unread counts
CREATE TABLE conversation_by_user (
  user_id          bigint,
  last_activity    timestamp,
  conversation_id  uuid,
  last_seq         bigint,         -- newest seq in the conversation
  last_read_seq    bigint,         -- newest seq this user has read
  PRIMARY KEY (user_id, last_activity, conversation_id)
) WITH CLUSTERING ORDER BY (last_activity DESC);

-- Receipts are state per (conversation, user): "delivered up to seq 120, read up to seq 118" is two numbers, not one row per message.
CREATE TABLE receipt (
  conversation_id uuid, user_id bigint, delivered_seq bigint, read_seq bigint,
  PRIMARY KEY (conversation_id, user_id)
);`,
        },
      ],
      walkthrough: {
        title: 'A sends "see you at 8" to B, who is on another server, then goes offline',
        steps: [
          'A\'s phone sends `{message_id: m-77, conversation: c-9, body: "see you at 8"}` over its WebSocket to gateway G1. The gateway forwards it to the message service shard that owns conversation c-9.',
          'The shard checks that `m-77` has not been seen (idempotency), assigns **sequence 121**, writes the row to the messages table, and returns the ack to A. A\'s UI shows one tick, "sent", because the message is durable.',
          'The shard looks up B\'s sessions in the registry: B is connected to gateway G7. It publishes the message to G7\'s channel. G7 pushes it down B\'s socket. B\'s app renders it in sequence order and sends back a delivery ack for seq 121.',
          'The delivery ack updates the receipt row (`delivered_seq = 121` for B) and a "delivered" event goes to A through G1, so A sees two ticks. When B opens the chat, the client sends "read up to 121", and A sees the blue ticks.',
          'Later A sends seq 122 while B\'s phone has no signal. The registry has no live session for B, so the message stays undelivered, and the notification service sends a push through FCM with a short preview. The message is safe in storage.',
          'B\'s phone reconnects and the app asks `sync(conversation c-9, after_seq=121)`. The server returns seq 122 and anything else missed, the app acknowledges, and A\'s ticks update. If the push was lost, nothing was lost, because the sync protocol is the source of truth.',
        ],
      },
    },
    {
      heading: 'Step 3: groups, presence, devices and media',
      paragraphs: [
        '**Groups.** A group message has the same send path with many recipients. The message is **stored once** under the group conversation, with one sequence, and **fanned out** at delivery time to each member\'s gateway or push. For groups of a few hundred, fan-out on delivery is fine: the message service publishes one event per recipient gateway (batching members that share a gateway). Receipts become per-member state (`delivered_seq`, `read_seq` for each user), and the "read by" list is computed from them. Very large channels (thousands to millions of members, as in broadcast channels) switch to **fan-out on read**: members pull from the channel log, since pushing to a million sockets at once is not practical. Membership changes are events in the log, so a user added to a group sees history from the join point (or not, by product choice).',
        '**Presence.** Online status is a **heartbeat**: the client pings the gateway every 20 to 30 seconds, and the gateway refreshes a key in Redis (`presence:user` with a TTL of about a minute), which means a crash or lost network goes offline automatically when the key expires. Do **not** broadcast every change to all contacts: that is a fan-out storm, since a user with 500 contacts flapping on a bad network would produce 500 events each time. Instead, send presence only for **conversations the client currently has open**, or subscribe lazily to the few contacts visible on screen, and treat "last seen" as a coarse timestamp updated at most once a minute. State the privacy options (hide last seen) as a per-user filter on read.',
        '**Multiple devices.** A user may have a phone, a laptop and a tablet. The session registry stores a set of devices per user, so the message service delivers to **all** connected devices, and each device syncs independently from its own last sequence per conversation. Read state is **per user, not per device** (read on the laptop clears the unread count on the phone), so read receipts are tracked per user and propagated to the other devices. Sent messages are also delivered back to the sender\'s other devices.',
        '**Media.** Never send images or videos through the chat servers as message bodies. The sender uploads the file to **object storage** using a presigned URL (see the blob storage lesson), generates a thumbnail, and sends a small message containing the media key, size, type and the thumbnail. The recipient downloads it from the CDN when displayed. Add malware scanning and size limits in the upload pipeline. For privacy-focused systems, the client encrypts the file with a random key and sends the key inside the (end-to-end encrypted) message, so storage holds only ciphertext.',
        '**Reliability and scale.** Shard the message store by `conversation_id` (a wide-column store keyed this way scales writes linearly). Shard the message service by the same key, so one owner sequences each conversation and no cross-shard coordination is needed. Scale gateways horizontally; the session registry is a Redis cluster with replicas. Rate-limit senders (spam), cap group size, and apply **backpressure** to slow clients: if a client\'s socket buffer fills, drop the connection and rely on sync rather than letting memory grow. Retention: apply TTL or archival to old messages if the product allows.',
      ],
      callout: {
        tone: 'tip',
        title: 'The sync protocol is the safety net',
        body: 'Push delivery is an optimisation. If every client can ask "everything after sequence N" and acknowledge what it has, then lost pushes, reconnects, multiple devices and server restarts all heal through the same path.',
      },
    },
    {
      heading: 'Step 4: failure, trade-offs and what to measure',
      paragraphs: [
        '**Failure modes.** A **gateway crash** drops its connections; clients reconnect (with jittered backoff) to other gateways and sync, and the registry entries expire by TTL. A **message-service shard failure** pauses its conversations until a replica takes over, which must preserve the sequence counter (persist it, or derive it from the highest stored sequence on promotion). A **registry outage** forces delivery to fall back to "treat as offline": store, push, and rely on sync. A **duplicate** from client retries is dropped by the message id check. A **network partition between regions** needs a policy: accept writes in each region and merge by sequence rules (hard), or keep each conversation homed in one region (simpler, and what most systems do).',
        '**Trade-offs worth naming.** WebSocket versus MQTT versus long polling (efficiency and battery on mobile versus simplicity). Fan-out on write versus read for large groups. Storing messages forever versus until delivery (cost and privacy versus multi-device history). Strong ordering per conversation versus availability during failover. Per-message receipts versus the cheaper per-conversation sequence watermark used above. Reading from the closest region versus homing a conversation.',
        '**What to measure.** End-to-end delivery latency (p50 and p99), connection count per gateway and reconnect rate (a spike means an incident or a bad deploy), message loss audits (sent versus stored versus delivered), undelivered backlog age, push success rate, sync request volume and latency, storage growth, and the p99 write latency of the message store. Alert on reconnect storms and on the age of the oldest undelivered message.',
        'End by naming what you left out (calls, search, end-to-end encryption details, spam and abuse) and likely extensions: message edits and deletes (events with new sequence numbers), reactions, threads, and encryption with key exchange and its effect on server-side search.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Discord\'s engineering post [How Discord stores trillions of messages](https://discord.com/blog/how-discord-stores-trillions-of-messages) is the best real-world account of the storage model above, and Slack\'s engineering blog describes its real-time messaging and flannel edge cache. Alex Xu\'s *System Design Interview* volume 1 has a chat chapter that this design follows closely, and the realtime lesson in this path covers WebSocket, SSE and polling trade-offs, with the blob storage lesson covering media. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Persistent connections to stateful gateways, with a session registry mapping users to gateways, are the core of real-time delivery.',
    'Persist the message before routing it; push is an optimisation and the sync-after-sequence protocol is the source of truth.',
    'Order within a conversation using a per-conversation sequence assigned by a single owning shard; never trust client clocks.',
    'Store messages in a wide-column store partitioned by conversation and bucketed by time; keep receipts as per-user watermarks.',
    'Groups store once and fan out on delivery (fan-out on read for huge channels); presence uses heartbeats with TTL and lazy subscription.',
    'Media goes to object storage and the CDN; messages carry only references.',
  ],
  recall: [
    {
      prompt: 'Why persist a message before routing it to the recipient?',
      answer: 'So a crash after the ack cannot lose it. Delivery is then best-effort push plus sync, and the stored message is the source of truth.',
    },
    {
      prompt: 'How is message order guaranteed within a conversation?',
      answer: 'A single owning shard assigns a monotonically increasing sequence number per conversation, and clients render and sync by sequence, not by arrival time or device clock.',
    },
    {
      prompt: 'How does an offline user receive what they missed?',
      answer: 'A push notification wakes them, and on reconnect the client syncs with "after sequence N" for each conversation, receiving every missed message.',
    },
    {
      prompt: 'Why not broadcast presence changes to all contacts?',
      answer: 'It causes a fan-out storm: a flapping user with many contacts creates many events. Send presence only for open conversations or lazily subscribed contacts, using heartbeats with a TTL.',
    },
    {
      prompt: 'Why store receipts as sequence watermarks?',
      answer: 'delivered_seq and read_seq per user per conversation are two numbers, instead of a row per message per recipient, which is vastly cheaper and easy to sync.',
    },
  ],
  exercises: [
    {
      title: 'Extend the chat design',
      prompt:
        'Answer each briefly. (1) A user with phone and laptop reads a message on the laptop: what happens to the phone? (2) A 200,000-member broadcast channel: why does the group design break and what do you change? (3) The message-service shard for a conversation fails over: how do you keep sequence numbers safe? (4) Messages must be searchable by keyword for the last 90 days: where does search live and how is it kept in sync?',
      hints: [
        'Read state is per user, not per device.',
        'Pushing to 200,000 sockets at once from one message is a thundering herd.',
        'The new owner needs the highest existing sequence number.',
        'Search is derived data, so feed an index from the message log.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'answers.md',
          code: `1. Read on laptop: the laptop sends "read up to seq N". The server updates the user's read watermark (per user, not per device),
   then pushes a read-state event to the user's other connected devices (the phone clears its badge) and sends the sender the read receipt.

2. 200,000-member channel: store once, but do not fan out a push to 200,000 sockets per message. Switch to fan-out on read: members
   (when online) subscribe to the channel's log and pull new sequences; push notifications are batched and rate-limited, and only
   sent to members with notifications enabled. Receipts are dropped or aggregated (counts, not per member).

3. Failover: persist the counter (or derive it as max(seq) from the store on promotion, with a safety gap, then continue from there).
   Use a lease or epoch so the old owner cannot write after losing ownership (a fencing token on writes). Clients tolerate gaps
   because they sync by "after seq", and duplicates are dropped by client message id.

4. Search: an inverted index (Elasticsearch/OpenSearch) fed from the message log through CDC or a Kafka consumer, partitioned by
   conversation or user, with a 90 day retention. It is eventually consistent (a message may take seconds to appear) and access is
   checked against conversation membership at query time. For end-to-end encrypted chats, search must happen on the device.`,
        },
      ],
      explanation:
        'Read state is a per-user watermark pushed to all devices. Huge channels change from push fan-out to pull on read. Failover keeps sequences safe with a persisted counter and a fencing epoch, and search is a derived index fed from the log, with encryption limiting where it can run.',
    },
  ],
  lab: {
    module: 'production',
    goal: 'A working miniature of the message path: two WebSocket gateways, a registry in Redis, sequence assignment per conversation, persist-then-route delivery, and a sync endpoint that recovers messages after a simulated disconnect.',
    minutes: 90,
    steps: [
      'Build a Spring Boot WebSocket gateway that registers `user -> gateway id` in Redis with a TTL refreshed by heartbeats. Run two instances on different ports and connect two clients to different ones.',
      'Implement the message service: dedupe by client message id, assign a per-conversation sequence with a Redis `INCR`, persist to Postgres (or Cassandra if you have it), then publish to the recipient\'s gateway channel.',
      'Add delivery acks and the receipt watermarks (`delivered_seq`, `read_seq`) and show the two-tick and read states in a tiny HTML client.',
      'Kill the recipient\'s connection, send three messages, reconnect, and call `sync(conversation, after_seq)` to receive exactly the missed ones in order. Send the same message id twice and show that it is stored once.',
      'Add presence with a 60-second TTL key and deliver presence only for the conversation that is open.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'When should the server acknowledge a sent message to the sender?',
      [
        'After the message is durably stored and has a sequence number',
        'Immediately when it arrives, before any storage has been attempted',
        'Only after the recipient has opened and read the conversation',
        'After the push notification service accepts the notification call',
      ],
      0,
      'Persisting first means a later crash cannot lose the message, and the ack tells the sender that it is safe. Read or push confirmation are later receipt states.',
    ),
    q(
      'Spot the bug',
      'Users see messages in different orders on different devices. What is the likely cause?',
      [
        'Messages are ordered by client timestamps instead of a server sequence',
        'The messages table is partitioned by conversation instead of by user',
        'The WebSocket gateway keeps connections open for too long a time',
        'The presence service uses a TTL that is shorter than the heartbeat',
      ],
      0,
      'Device clocks differ and messages cross servers. A single per-conversation sequence assigned by the owning shard gives one agreed order for everyone.',
      `messages.sort((a, b) -> Long.compare(a.clientTimestamp(), b.clientTimestamp()));   // client clocks`,
    ),
    q(
      undefined,
      'B\'s phone was offline for an hour and a push notification was lost. What guarantees B still receives the messages?',
      [
        'The sync request for everything after the last seen sequence number',
        'The push notification service retries delivery for twenty-four hours',
        'The gateway keeps the socket open and queues messages in memory',
        'The sender\'s phone resends every unacknowledged message on reconnect',
      ],
      0,
      'Messages are stored, and the client asks for all sequences after the last one it has. Push is only a hint to wake the app, so losing it loses nothing.',
    ),
    q(
      'Predict the output',
      'A client retries a send after a timeout, using the same message_id m-77, and the first attempt had been stored as sequence 121. What does the server do?',
      [
        'Recognises m-77, returns the existing sequence 121 and stores nothing new',
        'Stores a second copy with sequence 122 and delivers both to the recipient',
        'Rejects the request with an error because the id has already been used',
        'Deletes the first message and stores the retried one with sequence 121',
      ],
      0,
      'A client-generated message id makes retries idempotent: the server detects it, returns the original result, and the recipient sees one message.',
      `send(conversation = "c-9", messageId = "m-77", body = "see you at 8");   // attempt 1: seq 121 stored\nsend(conversation = "c-9", messageId = "m-77", body = "see you at 8");   // attempt 2 after a timeout`,
    ),
    q(
      undefined,
      'A user with 500 contacts has a flaky network and flips between online and offline every few seconds. What is the best presence design?',
      [
        'Heartbeats with a TTL, and presence sent only for open conversations',
        'Broadcast each change immediately to all 500 contacts of the user',
        'Store presence in the messages table and let clients poll the table',
        'Disable presence for every user whose connection changes state often',
      ],
      0,
      'Broadcasting every flap creates a fan-out storm. Heartbeats with a TTL give automatic offline detection, and sending updates only where they are visible limits the load.',
    ),
    q(
      undefined,
      'How should images shared in chat be handled?',
      [
        'Upload to object storage, and send a message with the media reference',
        'Embed the image bytes in the message body stored in the chat table',
        'Send the image through the WebSocket gateway to every recipient',
        'Email the image to each recipient so the gateways stay lightweight',
      ],
      0,
      'Large binary data does not belong in the message path. Object storage and a CDN handle it efficiently, and the message carries a small reference with a thumbnail.',
    ),
  ],
};
