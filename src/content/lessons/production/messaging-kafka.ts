import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const messagingKafka: LessonSource = {
  id: 'messaging-kafka',
  title: 'Kafka: topics, partitions and consumer groups',
  level: 'Advanced',
  summary:
    'Kafka stores events in an append-only log, split into partitions that scale reads and writes and fix the ordering guarantee. How a key chooses a partition, how consumer groups share the work and remember their place, and why a consumer can see the same message twice.',
  objectives: [
    'Explain topics, partitions, offsets and consumer groups, and what ordering Kafka guarantees',
    'Choose a partition key for the entity whose events must stay in order',
    'Describe how committing offsets gives at-least-once delivery, and what that means for a consumer',
  ],
  sections: [
    {
      heading: 'A log, not a queue',
      paragraphs: [
        'Everything so far has been request and response: one caller waits for one answer. Many things in a backend are better as **events**: "an order was paid", "a user changed their address", "a sensor reported a temperature". The producer announces the fact and carries on. Whoever needs to react does so in their own time, and several different systems may each react to the same event without the producer knowing about any of them. That decoupling is what a message broker provides.',
        'Kafka\'s model differs from a traditional queue in a way that shapes everything else. A queue hands each message to one consumer and removes it once it is acknowledged. Kafka keeps messages in an **append-only log** and does **not** delete them when they are read. A topic retains its records for a configured time (days or weeks) or size. Consumers do not take messages out; each simply remembers **how far it has read**. That makes it cheap to have many independent readers, to replay history, and to bring up a new consumer that starts from the beginning.',
        'The vocabulary is small. A **topic** is a named stream of events, such as `order-events`. Each topic is divided into **partitions**, and each partition is its own ordered log. Every record appended to a partition gets the next sequential number, its **offset**: 0, 1, 2, and so on. A **producer** appends records; a **consumer** reads them in offset order and tracks its position by committing the offset it has handled.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a topic with three partitions',
          code: `order-events
  partition 0:  [0 o-17 CREATED] [1 o-44 PAID]    [2 o-17 SHIPPED]   <- offsets grow, nothing is removed
  partition 1:  [0 o-31 CREATED] [1 o-31 PAID]    [2 o-52 CREATED]
  partition 2:  [0 o-8  CREATED] [1 o-8  CANCELLED]

key = order id  ->  partition = hash(key) mod 3,  so all events of order o-17 land in partition 0, in order`,
        },
      ],
    },
    {
      heading: 'Partitions and the ordering guarantee',
      paragraphs: [
        'Partitions exist for **scale**. A single log can be written and read only so fast, and only one machine holds it. Splitting a topic into partitions spreads the data across brokers and lets many consumers read in parallel, one per partition.',
        'The price is the most important rule in Kafka: **ordering is guaranteed only within a partition, not across the topic.** Two events in different partitions have no defined relative order. If your design needs events about the same thing in order (an order\'s `CREATED` before its `PAID` before its `SHIPPED`), they must land in the **same partition**.',
        'This is what the record **key** is for. The producer hashes the key and takes it modulo the number of partitions: the same key always goes to the same partition, so all events for one order id stay in order, while different orders spread across partitions and are processed in parallel. Choose the key as **the entity whose events must be ordered**: the order id, the account id, the device id. A bad key causes either lost ordering (no key, so records are spread arbitrarily) or a **hot partition** (a key such as the country code, where most records share a few values and one partition does nearly all the work).',
        'Two consequences are worth stating now. The partition count is a long-term decision: changing it changes where each key lands, which breaks ordering for events already in the log. And the number of partitions is the ceiling on parallelism within one consumer group: ten partitions allow at most ten consumers to share the work.',
      ],
    },
    {
      heading: 'Consumer groups and offsets',
      paragraphs: [
        'A **consumer group** is a set of consumers that share a topic\'s work. Kafka assigns each partition to **exactly one** consumer in the group, so no two members read the same partition, and a partition\'s records are processed in order by a single consumer. With three partitions and three consumers, each handles one. With three partitions and two consumers, one handles two. A fourth consumer would sit idle. If a consumer dies, its partitions are reassigned to the others (a **rebalance**).',
        'Different groups are independent. The `billing` group and the `analytics` group each read **every** event of `order-events` at their own pace, each with its own position. That is how one stream feeds many systems.',
        'The position is stored as a **committed offset** per group and partition: "this group has handled everything before offset 42". When a consumer restarts, or a partition moves to another consumer, reading resumes from the committed offset. This is the key to reliability, and it is also the source of the next section\'s warning.',
      ],
      walkthrough: {
        title: 'A consumer crashes between doing the work and committing the offset',
        steps: [
          'Partition 0 holds records at offsets 0 to 5. The `billing` group has committed offset 3: records 0 to 2 are done, and reading resumes at 3.',
          'The consumer polls and receives records 3, 4 and 5. It processes record 3 (charges a card) and record 4.',
          'Before it processes record 5 and **before it commits anything**, the process is killed.',
          'The group\'s committed offset is still 3, because the commit never happened. Kafka reassigns partition 0 to another consumer.',
          'The new consumer reads from the committed offset, 3. It receives records 3, 4 and 5 again. Records 3 and 4 were already processed by the dead consumer.',
          'So the same message was delivered **twice**. Nothing was lost, which is the point, but duplicates are normal. Committing after processing gives **at-least-once** delivery, and a consumer that cannot cope with replays will charge the customer twice.',
        ],
      },
    },
    {
      heading: 'At-least-once: design the consumer for it',
      paragraphs: [
        'The alternative, committing the offset **before** processing, gives **at-most-once**: a crash after the commit but before the work loses the message for ever. For payments, orders and most business events, losing messages is worse than seeing duplicates, so the standard choice is at-least-once. (Kafka can offer "exactly-once" processing inside a Kafka-to-Kafka pipeline through transactions. Once a side effect leaves Kafka, such as an email or a database write, you are back to making your own handler safe.)',
        'The consequence is a rule for every consumer: **the handler must be idempotent**, producing the same result when it sees a message again. There are two usual ways. Make the operation naturally idempotent (setting a status to PAID rather than adding to a balance). Or record each processed **event id** in a table with a unique constraint, in the **same transaction** as the work, and skip any event already recorded. The unique constraint makes the duplicate check safe even if two replays race.',
        'Poison messages need a plan too. A record that always fails (malformed, or a bug) would be retried for ever and block everything behind it in that partition. After a bounded number of attempts, move it to a **dead-letter topic** and carry on, so that one bad record does not stall the stream, and a person can inspect and replay it later.',
        'With Spring, the Kafka listener support wires this together: `@KafkaListener` on a method, a `DefaultErrorHandler` with a back-off and a `DeadLetterPublishingRecoverer` for the dead-letter topic, and `ack-mode` controlling when offsets are committed. The configuration changes, and the three rules do not: key by the ordered entity, expect duplicates, and quarantine poison.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderEventsListener.java',
          code: `@KafkaListener(topics = "order-events", groupId = "billing")
@Transactional
public void on(ConsumerRecord<String, OrderEvent> record) {
    OrderEvent event = record.value();
    // Unique constraint on processed_events.event_id: a replay inserts nothing and is skipped.
    if (processed.insertIfAbsent(event.eventId()) == 0) return;
    billing.charge(event.orderId(), event.amountCents());      // same transaction as the marker
}

@Bean
DefaultErrorHandler errorHandler(KafkaTemplate<Object, Object> template) {
    var recoverer = new DeadLetterPublishingRecoverer(template);          // -> "order-events.DLT"
    return new DefaultErrorHandler(recoverer, new FixedBackOff(1_000L, 3));   // 3 retries, then dead-letter
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Kafka keeps events in an append-only log; consumers do not remove them, they remember an offset.',
    'Ordering is guaranteed within a partition only: key by the entity whose events must stay ordered.',
    'The partition count caps consumer parallelism and is hard to change later.',
    'A consumer group shares a topic (one consumer per partition); different groups each read everything.',
    'Committing after processing gives at-least-once delivery: replays after a crash are normal.',
    'Make handlers idempotent (event-id table, unique constraint) and dead-letter poison messages.',
  ],
  exercises: [
    {
      title: 'Keys, groups and crashes',
      prompt:
        'A topic `payments` has 4 partitions.\n\n(a) You key records by `country`, and 70% of traffic is from one country. What goes wrong? What would you key by instead, if you need each account\'s events in order? (b) A group has 6 consumers. How many do any work? (c) Two groups, `billing` and `fraud`, subscribe to the topic. How many consumers read a given record? (d) A consumer processes records 10, 11 and 12, then crashes before committing. The last committed offset was 10. Which records will the next consumer receive, and which of them were already processed? (e) For (d), what must the handler do so that no customer is charged twice?',
      hints: [
        'Records with the same key always go to the same partition. How many distinct countries dominate?',
        'A partition is read by exactly one consumer in a group.',
        'The committed offset is where reading resumes.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) A hot partition: the dominant country's partition does most of the work and the other three idle.
    Key by account id: events of one account stay ordered, and accounts spread evenly across partitions.
(b) Four. Each partition goes to exactly one consumer in a group; two consumers stay idle.
(c) Two: one in each group. Each group reads every record independently.
(d) Records 10, 11 and 12 are delivered again (reading resumes at the committed offset, 10).
    Records 10, 11 and 12 were all processed already: they are duplicates.
(e) Be idempotent: store each event id with a unique constraint in the same transaction as the charge,
    and skip an event whose id is already stored.`,
        },
      ],
      explanation:
        'Keys decide ordering and balance, groups decide who shares work, and the committed offset decides what is replayed. At-least-once delivery means the handler, not Kafka, is responsible for not doing the work twice.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A partitioned log with consumer groups is simulated in plain Java. You write the key partitioner, an idempotent consumer with a dead-letter topic, and an offset-committing poll loop that survives a crash.',
    minutes: 55,
    steps: [
      'Run `./lab messaging-kafka`. `PartitionedTopic` is given: it appends records, hands out `poll(group, partition, max)` from a group\'s committed offset, and `commit`. Read how a poll without a commit returns the same records again.',
      '`KeyPartitioner.partitionFor(key, partitions)`: a stable, non-negative number below `partitions`. The same key must always give the same partition (the ordering test depends on it) and keys must spread (the balance test checks).',
      '`IdempotentConsumer.handle`: skip an event id already processed; otherwise call the handler. Mark the id processed only **after** the handler succeeds. After `maxAttempts` consecutive failures of one event, send it to the dead-letter list and treat it as handled.',
      '`ConsumerLoop.runOnce`: poll a partition, handle each record in order, and commit the next offset **after** the batch. The crash test kills the consumer part-way and checks that a restarted one replays but does not double-process.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The key is the order id and the topic has 3 partitions. Order 17 emits CREATED, then PAID, then SHIPPED. In what order does one consumer see them?',
      [
        'Always CREATED, PAID, SHIPPED',
        'Any order: no guarantee at all',
        'Newest first, by timestamp',
        'Sorted alphabetically by status',
      ],
      0,
      'Records with the same key land in the same partition, and a partition is an ordered log read by a single consumer in the group, so the three events arrive in the order they were produced.',
    ),
    q(
      'Spot the bug',
      'Customers are charged twice after a consumer restart. What is the cause?',
      [
        'The topic has too few partitions',
        'The handler is not idempotent',
        'The key is the order id',
        'Offsets are committed too late',
      ],
      1,
      'At-least-once delivery means that a crash between work and commit replays the message. A handler that does the charge again on every delivery double-charges; it must record the event id and skip duplicates.',
      `@KafkaListener(topics = "payments", groupId = "billing")
public void on(PaymentEvent event) {
    billing.charge(event.accountId(), event.amountCents());
}`,
    ),
    q(
      'Which is better',
      'A topic has 4 partitions. How many consumers in one group can usefully share its work?',
      ['1', '2', '4', '8'],
      2,
      'Each partition is read by exactly one consumer in a group, so more than four consumers leave the extra ones idle. The partition count is the ceiling on parallelism.',
    ),
    q(
      undefined,
      'A message is malformed and fails every time, so the partition stops advancing. What is the standard fix?',
      [
        'Retry it forever until it succeeds',
        'Delete the whole topic and recreate it',
        'Dead-letter it after a few attempts',
        'Skip committing offsets for good',
      ],
      2,
      'After a bounded number of retries, move the poison message to a dead-letter topic and continue. Retrying forever blocks every later record in that partition.',
    ),
    q(
      undefined,
      'What does committing the offset BEFORE processing the batch give you?',
      [
        'Exactly-once processing',
        'At-most-once: a crash can lose messages',
        'At-least-once with no duplicates',
        'Faster rebalances for the group',
      ],
      1,
      'If the consumer crashes after committing but before finishing the work, the group\'s offset has moved past records that were never processed, and they are lost.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain topic, partition, offset and consumer group, and the ordering guarantee.',
      answer:
        'A topic is a named stream split into partitions; each partition is an append-only log whose records have sequential offsets. A consumer group shares a topic: each partition is read by exactly one member, and different groups read independently with their own committed offsets. Ordering is guaranteed within a partition only, so records that must stay ordered share a key, which always maps to the same partition.',
    },
    {
      prompt: 'Walk through why a consumer can receive the same message twice, and the delivery guarantee involved.',
      answer:
        'The consumer processes records and commits the offset afterwards. A crash after the work but before the commit leaves the committed offset behind, so the next consumer resumes from there and receives the already processed records again. That is at-least-once delivery: nothing is lost, duplicates are normal.',
    },
    {
      prompt: 'What must a Kafka consumer do to be safe, and how is a poison message handled?',
      answer:
        'Be idempotent: record each event id with a unique constraint in the same transaction as the work and skip events already seen, or make the operation naturally idempotent. For a message that always fails, retry a bounded number of times and then publish it to a dead-letter topic so the partition keeps moving and a person can inspect it.',
    },
  ],
};
