import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcPubsubQueue: LessonSource = {
  id: 'mc-pubsub-queue',
  title: 'Machine coding: an in-memory pub-sub message queue with retries',
  level: 'Advanced',
  summary:
    'A mini Kafka in one file, as asked in PhonePe, Navi and similar rounds: topics as append-only logs, subscribers with their own offsets, delivery on worker threads, retries with a limit and a dead-letter queue. Covers ordering, thread safety, backpressure and the at-least-once trade-off.',
  objectives: [
    'Model a topic as an append-only log and each subscriber as an independent offset',
    'Deliver messages in order per subscriber, on separate threads, without one slow subscriber blocking others',
    'Add retries with a maximum attempt count and a dead-letter queue',
    'Explain at-least-once delivery, idempotent consumers and backpressure in terms of the code',
  ],
  designFirst:
    'Set a 75-minute timer and attempt it first. Build a `MessageQueue` with `createTopic(name)`, `subscribe(topic, subscriberId, handler)`, `publish(topic, message)`. Requirements: every subscriber of a topic receives every message, **in publish order**; subscribers are independent (a slow or failing one does not block or lose messages for others); a handler that throws is retried up to 3 times, then the message goes to a dead-letter list for that subscriber; the program must shut down cleanly after `close()`.',
  sections: [
    {
      heading: 'The model: a log with independent readers',
      paragraphs: [
        'The key design insight, which is the same as Kafka\'s, is that a topic is a **log**, not a queue. A queue removes a message when it is consumed, so adding a second consumer means splitting the messages between them. A log keeps messages in an **append-only list**, and each subscriber has its own **offset**, the index of the next message it has not yet processed. Publishing appends to the log. Each subscriber reads from its own offset, at its own speed, and advances it only after the message has been handled. Two subscribers therefore see the same messages in the same order without interfering, a slow subscriber simply has a larger gap between its offset and the end of the log, and a failing subscriber can retry without affecting the others.',
        'This maps directly to the requirements. "Every subscriber receives every message in order" is the log. "Independent subscribers" is one offset and one **worker** per subscriber, each draining the log on its own thread. "Retry up to 3 times, then dead-letter" is a loop around the handler call. The structure also answers the interview question about **ordering**: order is guaranteed per subscriber because one worker thread processes that subscriber\'s messages sequentially, which is the same reason Kafka guarantees order only within a partition.',
        'The concurrency story has one shared structure, the log, and several readers. Publishing from many threads must produce a **single total order**, so appends are done under a lock (or with a concurrent list). Each worker needs to **wait** when it has caught up, and be **woken** when a message arrives, without spinning. The cleanest tools are a `ReentrantLock` with a `Condition` per topic, or simply a `BlockingQueue` per subscriber to which the topic pushes each published message. The second is simpler, and it makes backpressure explicit: a **bounded** queue blocks the publisher when a subscriber falls too far behind, which is one policy (the alternative is to drop or to let memory grow).',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'The solution below keeps a per-subscriber `LinkedBlockingQueue` (unbounded here, with a note on bounding it) and a worker thread per subscriber. `Topic.publish` takes a lock, assigns a sequence number, and offers the message to every subscriber\'s queue **inside the lock**, which guarantees that all subscribers see the same order even with concurrent publishers. A `Subscriber` worker takes a message, calls the handler, and on an exception retries up to `maxAttempts` with a short backoff; after the final failure it appends the message to its dead-letter list and moves on, so one poison message cannot block the rest.',
        'Shutdown uses a **poison pill**: `close()` enqueues a special sentinel for each subscriber, so the worker finishes the messages already queued, sees the sentinel, and exits, and `close()` joins the threads. This is more graceful than interrupting threads, and it is easy to explain. Handler exceptions never kill the worker thread, since the loop catches them.',
      ],
      code: [
        {
          lang: 'java',
          file: 'PubSub.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

record Message(long seq, String topic, String payload) {}

class Subscriber implements Runnable {
  private static final Message POISON = new Message(-1, "", "");              // sentinel: finish what is queued, then stop
  final String id;
  private final Consumer<Message> handler;
  private final int maxAttempts;
  private final BlockingQueue<Message> inbox = new LinkedBlockingQueue<>();   // new LinkedBlockingQueue<>(1000) would add backpressure
  private final List<Message> deadLetters = new CopyOnWriteArrayList<>();
  private final AtomicLong delivered = new AtomicLong();
  private final Thread worker;

  Subscriber(String id, Consumer<Message> handler, int maxAttempts) {
    this.id = id; this.handler = handler; this.maxAttempts = maxAttempts;
    this.worker = new Thread(this, "sub-" + id);
    this.worker.start();
  }

  void deliver(Message m) { inbox.add(m); }                                  // called by the topic, under its lock
  void stop() { inbox.add(POISON); }
  void join() throws InterruptedException { worker.join(); }
  List<Message> deadLetters() { return List.copyOf(deadLetters); }
  long delivered() { return delivered.get(); }

  @Override public void run() {
    try {
      while (true) {
        Message m = inbox.take();                                            // blocks while caught up: no spinning
        if (m == POISON) return;
        process(m);
      }
    } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }

  private void process(Message m) throws InterruptedException {
    for (int attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        handler.accept(m);
        delivered.incrementAndGet();
        return;                                                               // success: the offset advances by taking the next message
      } catch (RuntimeException e) {                                          // a failing handler must never kill the worker
        if (attempt < maxAttempts) Thread.sleep(50L * attempt);               // simple linear backoff
      }
    }
    deadLetters.add(m);                                                       // out of attempts: park it and keep going
  }
}

class Topic {
  private final String name;
  private final Object lock = new Object();
  private final List<Subscriber> subscribers = new ArrayList<>();
  private final List<Message> log = new ArrayList<>();                        // append-only history, used for late subscribers if needed
  private long nextSeq = 0;
  Topic(String name) { this.name = name; }

  void subscribe(Subscriber s) { synchronized (lock) { subscribers.add(s); } }

  void publish(String payload) {
    synchronized (lock) {                                                     // one total order, identical for every subscriber
      Message m = new Message(nextSeq++, name, payload);
      log.add(m);
      for (Subscriber s : subscribers) s.deliver(m);
    }
  }

  List<Subscriber> subscribers() { synchronized (lock) { return List.copyOf(subscribers); } }
}

class MessageQueue implements AutoCloseable {
  private final Map<String, Topic> topics = new ConcurrentHashMap<>();
  private final int maxAttempts;
  MessageQueue(int maxAttempts) { this.maxAttempts = maxAttempts; }

  void createTopic(String name) { if (topics.putIfAbsent(name, new Topic(name)) != null) throw new IllegalArgumentException("Topic exists: " + name); }

  Subscriber subscribe(String topic, String subscriberId, Consumer<Message> handler) {
    Subscriber s = new Subscriber(subscriberId, handler, maxAttempts);
    topic(topic).subscribe(s);
    return s;
  }

  void publish(String topic, String payload) { topic(topic).publish(payload); }

  private Topic topic(String name) {
    Topic t = topics.get(name);
    if (t == null) throw new IllegalArgumentException("Unknown topic " + name);
    return t;
  }

  @Override public void close() {
    List<Subscriber> all = topics.values().stream().flatMap(t -> t.subscribers().stream()).toList();
    all.forEach(Subscriber::stop);                                            // graceful: drain, then exit
    for (Subscriber s : all) { try { s.join(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
  }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;
import java.util.concurrent.*;

/** Try it: javac PubSub.java Demo.java && java Demo */
public class Demo {
  public static void main(String[] args) {
    List<String> emailSaw = new CopyOnWriteArrayList<>();
    List<String> auditSaw = new CopyOnWriteArrayList<>();

    try (MessageQueue queue = new MessageQueue(2)) {              // each message gets two attempts
      queue.createTopic("orders");
      Subscriber email = queue.subscribe("orders", "email", m -> {
        if (m.payload().equals("bad")) throw new IllegalStateException("cannot send");   // this handler always fails on "bad"
        emailSaw.add(m.seq() + ":" + m.payload());
      });
      queue.subscribe("orders", "audit", m -> auditSaw.add(m.seq() + ":" + m.payload()));

      queue.publish("orders", "placed");
      queue.publish("orders", "bad");
      queue.publish("orders", "shipped");

      queue.close();                                              // drain every inbox, then stop the workers
      System.out.println("email handled:      " + emailSaw);
      System.out.println("email dead letters: " + email.deadLetters());
      System.out.println("audit handled:      " + auditSaw);
    }
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Two subscribers, one of which fails on a message',
        steps: [
          'Setup: topic `orders`, subscriber `billing` (always succeeds) and subscriber `email` whose handler throws for the payload `"o2"`. `maxAttempts` is 3. Each subscriber started a worker thread that is blocked on `inbox.take()`.',
          '`publish("orders", "o1")`: the topic takes its lock, assigns sequence 0, and adds the message to both inboxes. Both workers wake. `billing` handles it and `email` handles it. Both have now processed o1.',
          '`publish("orders", "o2")`: sequence 1 goes to both inboxes. `billing` handles it immediately. `email` throws, sleeps 50 ms, retries and throws, sleeps 100 ms, retries a third time and throws again. After the third failure the message is added to `email`\'s **dead letters**.',
          'Meanwhile `publish("orders", "o3")` arrived. It is already waiting in `email`\'s inbox, and `billing` has handled it. When `email` has parked o2, its loop takes o3 and handles it. The poison message cost `email` about 150 ms, and `billing` was never delayed.',
          '`close()` adds a poison pill to each inbox. Each worker finishes any message ahead of the pill, sees the sentinel and returns, and `join()` returns. The program exits cleanly with `billing` having delivered 3 messages and `email` having delivered 2 with 1 dead letter.',
          'Order check: both subscribers processed o1, o3 in order (and billing o2 between), because each has a single worker draining a FIFO inbox that was filled in the topic\'s locked order. A second publisher thread cannot interleave inside the topic lock, so the sequence numbers are unique and the order is the same for all subscribers.',
        ],
      },
    },
    {
      heading: 'Delivery semantics, extensions and questions to expect',
      paragraphs: [
        'Say the **delivery guarantee** explicitly. This design is **at-least-once** *within a run*: a message is considered delivered only after the handler returns without throwing, and failures are retried, so a handler that succeeds partially and then throws may be called again with the same message. Consumers must therefore be **idempotent**, as in the Kafka delivery lesson, and the message sequence number is the natural idempotency key. It is **not durable**: everything is in memory, so a crash loses unprocessed messages, and the interviewer will ask what changes for durability (an append-only file or a database as the log, with offsets persisted after processing, which is exactly Kafka\'s design).',
        '**Backpressure** is the next question. An unbounded inbox lets a slow subscriber accumulate unlimited messages until memory runs out. Bounding the queue changes `deliver` to block (slowing every publisher to the speed of the slowest subscriber), drop the oldest or newest message, or fail fast: a policy choice you should name. Many systems pick a bounded buffer, with blocking for critical topics and dropping for telemetry.',
        '**Extensions.** **Consumer groups**: subscribers that share a group id split the messages (each message goes to one member), so partition the topic: `hash(key) % partitions`, with one worker per partition per group, which gives per-key ordering and parallelism. **Replay**: keep the log and let a new subscriber start from an offset (the beginning or a timestamp), since the topic already retains messages. **Pull instead of push**: subscribers call `poll(maxMessages)` and `commit(offset)`, which moves the offset under the consumer\'s control, with the same log. **Priorities**: a second queue per priority. **Delayed messages**: a delay queue ordered by delivery time, as in the scheduler lesson. Each of these fits because the log and the per-subscriber offset are separated from delivery, which is the point.',
        'Test it with a deterministic test (a handler that records what it sees and a `CountDownLatch` for completion) and a stress test: ten publishers each send 1,000 messages, three subscribers each assert that they received all 10,000 messages and that for each publisher the sequence is in increasing order. A race in the publish path would show up as missing or reordered messages.',
      ],
    },
  ],
  takeaways: [
    'Model a topic as an append-only log with an independent offset per subscriber, not as a queue that deletes on read.',
    'Publish under a lock so that every subscriber sees one total order; a single worker per subscriber preserves that order.',
    'Retry a failing handler up to a limit with backoff, then dead-letter the message so a poison message cannot block the subscriber.',
    'Shut down with a poison pill so workers drain what is queued and exit, instead of interrupting threads.',
    'Delivery is at-least-once, so handlers must be idempotent; in-memory means not durable.',
    'Bound the inbox to add backpressure, and choose block, drop or fail for a full queue; consumer groups add partitions.',
  ],
  recall: [
    {
      prompt: 'Why a log with offsets rather than a queue that removes messages?',
      answer: 'A queue splits messages between consumers. A log keeps messages, and each subscriber has its own offset, so every subscriber sees every message in order, at its own speed, and a failure in one does not affect others.',
    },
    {
      prompt: 'How is ordering guaranteed per subscriber?',
      answer: 'Publish assigns a total order under a lock, each subscriber has a FIFO inbox filled in that order, and a single worker thread processes it sequentially.',
    },
    {
      prompt: 'What happens to a message whose handler keeps failing?',
      answer: 'It is retried up to the maximum attempts with backoff, then moved to that subscriber\'s dead-letter list, and the worker continues with the next message.',
    },
    {
      prompt: 'How does close() shut down safely?',
      answer: 'It enqueues a poison pill for each subscriber. Each worker finishes the messages ahead of it, sees the sentinel, exits, and close() joins the threads.',
    },
    {
      prompt: 'What is the delivery guarantee, and what must consumers do about it?',
      answer: 'At-least-once: a handler that fails partway can see the message again, so consumers must be idempotent, using the sequence number as a key. The in-memory log is not durable.',
    },
  ],
  exercises: [
    {
      title: 'Add consumer groups and replay',
      prompt:
        'Extend the solution: (1) consumer groups: subscribers with the same group id share the messages, each message handled by exactly one member, chosen by `hash(key) % members` so the same key always goes to the same member; (2) `subscribeFromBeginning` for a new subscriber that must first receive the retained history and then live messages without gaps or duplicates; (3) describe the race you must avoid in (2).',
      hints: [
        'A group is a set of subscribers that the topic treats as one logical subscriber with a routing rule.',
        'The history and the live feed must be joined while holding the topic lock.',
        'The race: a message published between reading the history and registering the subscriber would be missed.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) A group routes each message to ONE member, by key, so per-key order is kept
class Group {
  private final List<Subscriber> members = new ArrayList<>();
  void add(Subscriber s) { members.add(s); }
  void deliver(Message m, String key) {
    if (members.isEmpty()) return;
    members.get(Math.floorMod(key.hashCode(), members.size())).deliver(m);   // same key -> same member
  }
}
// In Topic.publish(key, payload): for each group call group.deliver(m, key); for plain subscribers call s.deliver(m) as before.

// (2) Replay then live, with no gap and no duplicate: do both steps under the topic lock
Subscriber subscribeFromBeginning(String id, Consumer<Message> handler, int maxAttempts) {
  Subscriber s = new Subscriber(id, handler, maxAttempts);
  synchronized (lock) {
    for (Message past : log) s.deliver(past);          // 1. enqueue the retained history, in order
    subscribers.add(s);                                  // 2. from now on publish() delivers live messages to this inbox
  }                                                      // publish() cannot run between 1 and 2 because it needs the same lock
  return s;
}

// (3) The race: reading the history and registering the subscriber as two separate steps. A message published in between
// is in neither the history snapshot nor the live feed, so it is lost; registering first would deliver it twice.
// Holding the lock across both steps makes the join atomic.`,
        },
      ],
      explanation:
        'A group is one logical subscriber that routes each message to a single member by key hash, keeping per-key order. For replay, enqueueing the history and registering the subscriber are done under the same lock that publish uses, so no message can fall between the two steps or be delivered twice.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A working in-memory pub-sub queue with per-subscriber workers, retries and a dead-letter list, validated by a stress test with 10 concurrent publishers and 3 subscribers that checks completeness and order.',
    minutes: 100,
    steps: [
      'Attempt the queue in 75 minutes without looking at the solution. Write the stress test first: 10 publisher threads each publish 1,000 numbered messages; each subscriber records what it sees.',
      'Compare with the solution. Check your publish path for a race by running the stress test 20 times, asserting no message is missing and each publisher\'s numbers appear in increasing order at every subscriber.',
      'Add retries and the dead-letter list with a handler that fails on a chosen payload, and a test that proves other subscribers are not delayed.',
      'Bound the inbox to 100 and compare the three overflow policies (block the publisher, drop the oldest, fail fast) in a test with a deliberately slow subscriber.',
      'Add consumer groups and replay from the exercise, and a test that a replayed subscriber receives each message exactly once.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Subscribers sometimes see messages in different orders when two threads publish at the same time. What is the defect?',
      [
        'The topic assigns the sequence and delivers to inboxes without one lock covering both',
        'The inbox should be an ArrayList instead of a BlockingQueue for each subscriber',
        'The handler should be called on the publisher thread instead of a worker thread',
        'The poison pill should be placed at the front of every inbox queue',
      ],
      0,
      'Without a lock spanning the sequence assignment and the deliveries, two publishers can interleave their deliveries differently for different subscribers. One lock gives a single total order for all.',
      `void publish(String payload) {\n  Message m = new Message(nextSeq++, name, payload);\n  for (Subscriber s : subscribers) s.deliver(m);\n}   // called from many threads`,
    ),
    q(
      undefined,
      'Why is a topic modelled as a log with a per-subscriber offset?',
      [
        'Every subscriber sees every message in order, at its own pace, independently',
        'It makes the messages smaller, so that less memory is used by the topic',
        'It lets one subscriber delete messages so that others do not receive them',
        'It guarantees that every message is delivered exactly once to each subscriber',
      ],
      0,
      'A log keeps messages and each reader has its own position, so subscribers do not interfere. Exactly-once delivery is not guaranteed by the log itself.',
    ),
    q(
      'Predict the output',
      'A handler throws for payload "x" every time, with maxAttempts 3. What happens to "x" and to the message after it?',
      [
        'x is retried, dead-lettered, and the next message is processed',
        'x is retried forever, so the next message is never processed at all',
        'x is dropped silently after the first failure and no retry is attempted',
        'x is retried twice more, and then the worker thread terminates with an error',
      ],
      0,
      'After the final failure the message is parked in the dead-letter list and the loop continues, so a poison message cannot block the subscriber.',
      `// handler throws for "x"; maxAttempts = 3\nqueue.publish("t", "x");\nqueue.publish("t", "y");`,
    ),
    q(
      'Which is better',
      'How should the queue be shut down so that queued messages are not lost?',
      [
        'Enqueue a poison pill per subscriber so that workers drain and then exit',
        'Interrupt every worker thread immediately and discard what is queued',
        'Call System.exit from the main method as soon as publishing has finished',
        'Set a boolean flag that workers check only once per minute of runtime',
      ],
      0,
      'A sentinel placed after the queued messages makes the worker finish them first, then stop. Interrupting or exiting drops unprocessed work.',
    ),
    q(
      undefined,
      'A subscriber is much slower than the publisher and the program runs out of memory. What is the usual fix?',
      [
        'Bound the inbox and choose a policy: block the publisher, drop, or fail fast',
        'Make the inbox queue an even larger unbounded list so that it never fills',
        'Start a new publisher thread for every message so that publishing is faster',
        'Remove the retry logic so that fewer messages are placed in the inbox',
      ],
      0,
      'Unbounded buffering hides the speed mismatch until memory is exhausted. A bounded inbox forces an explicit backpressure policy.',
    ),
    q(
      undefined,
      'A handler sometimes succeeds in writing to a database and then throws. What must the consumer do?',
      [
        'Be idempotent, using the message sequence number to ignore a repeat',
        'Rely on the queue to guarantee that each message is delivered once',
        'Catch the exception and report the message as delivered anyway',
        'Remove the retry logic so the handler is only ever called once',
      ],
      0,
      'Retries make delivery at-least-once, so the same message can be seen twice. An idempotency key such as the sequence number makes the second call harmless.',
    ),
  ],
};
