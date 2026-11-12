import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsMskKafka: LessonSource = {
  id: 'aws-msk-kafka',
  title: 'Kafka on Amazon MSK: producers, consumers and offsets in code',
  level: 'Advanced',
  summary:
    'Run Kafka the AWS way and write the client code that decides whether you lose, duplicate or reorder events: idempotent producers, keys and partitions, manual offset commits, retries without skipping, replay with a new group, and consumer lag.',
  objectives: [
    'Describe what Amazon MSK manages and what you still own',
    'Configure a safe producer: acks, idempotence and keys',
    'Write a consumer that commits offsets only after the work is done and re-reads failures',
    'Use consumer groups to replay history and read lag as the health signal',
  ],
  sections: [
    {
      heading: 'What MSK manages',
      paragraphs: [
        'The Kafka lessons in the production track explained the model: topics split into **partitions**, each an append-only log with increasing **offsets**; **consumer groups** that share the partitions of a topic; and delivery guarantees. **Amazon MSK** (Managed Streaming for Apache Kafka) runs the cluster for you: it provisions the **brokers** across availability zones, replaces failed ones, patches them, stores the data on managed disks, and exposes metrics to CloudWatch. **MSK Serverless** goes further and removes capacity planning. You still own the things that decide correctness and cost: the **number of partitions** (it caps consumer parallelism and is awkward to reduce later), the **replication factor** (typically 3, so a broker can fail without data loss), **retention** (how long events are kept), authentication (IAM, TLS or SASL), and above all **your producer and consumer code**.',
        'In this track the emulator creates the cluster through the MSK API and runs a **Redpanda** broker (a Kafka-compatible server) in a container, publishing its Kafka port on your machine (from 9300). Your code uses the **ordinary Kafka client library** (`kafka-clients`) against that address, exactly as it would against real MSK with a different bootstrap string. Note that the MSK API\'s own `GetBootstrapBrokers` answers with an address inside Docker, so the lab\'s helper finds the published local port for you. Because MSK is Kafka, everything below applies unchanged to any Kafka cluster.',
      ],
    },
    {
      heading: 'A producer that does not lose or duplicate',
      paragraphs: [
        'A producer\'s defaults are tuned for speed, not safety, so set three things deliberately. **`acks=all`**: the broker acknowledges a write only after all **in-sync replicas** have it, so losing the leader broker does not lose acknowledged data (with `acks=1` the leader can acknowledge and then die before replicating). **`enable.idempotence=true`**: the producer attaches a sequence number to each record, so when a network timeout makes it **retry**, the broker recognises the duplicate and writes the record once. Without it, a retry after a lost acknowledgement writes the event twice. And the **key**: the producer hashes the key to pick the partition, so **all events with the same key go to the same partition and stay in order**. Use the entity id as the key (`order-17`), so "created", "paid" and "shipped" for one order can never be consumed out of order, while different orders spread across partitions for parallelism.',
        'Sending is asynchronous: `send` returns a `Future` and the record is only safe when the future completes successfully. Fire-and-forget code that ignores the result will silently lose events when the broker is unavailable. Either block on the future where you need the guarantee (as the lab does), or supply a callback that logs and retries or fails the operation. Keep in mind **ordering across partitions is not guaranteed**, only within one; if you need a total order over everything you have given up parallelism, and if you need an order per entity you need a key.',
      ],
    },
    {
      heading: 'A consumer that commits only what it finished',
      paragraphs: [
        'A consumer in a group tracks its position as a **committed offset** per partition, stored in Kafka. After a restart or a rebalance it resumes from the last committed offset. With the default **auto-commit** the client commits the positions of records returned by `poll` on a timer, **whether or not you processed them**: a crash after a commit but before processing loses those events; a crash after processing but before the next commit repeats them. For control, turn auto-commit off and **commit manually after the work is done**. That gives **at-least-once** processing: an event is never skipped, and may occasionally be seen twice, so the handler must be **idempotent** (the idempotency lesson again).',
        'Failure handling has one subtle trap. If you process a batch of 100 records, the 3rd fails, and you commit the position after the batch, the failed record and the 97 after it are **skipped forever**. The correct approach is to commit only up to the **last record you finished**, and then **seek** the consumer back to the first unfinished offset, so the next poll returns it again. Otherwise, because `poll` advances the in-memory position past everything it returned, your consumer would carry on after the failure and never revisit it until a restart. A record that fails **every** time (a poison message) would then block its partition forever, so real systems retry a limited number of times and then move it to a **dead-letter topic**, just as with the SQS dead-letter queue.',
        'Kafka\'s killer feature compared with a queue is that **reading does not delete**. Events stay until the retention period ends, and each **consumer group** has its own committed offsets. A **new group** with `auto.offset.reset=earliest` reads the whole history from the start: replay for a new service, a rebuilt search index, or a fixed bug. Existing groups are unaffected. To monitor health, watch **consumer lag**: for each partition, the log-end offset minus the group\'s committed offset. Lag that stays near zero means the consumer keeps up; lag that grows steadily means it is too slow or stuck, and it is the most useful single alert on a Kafka consumer. MSK publishes lag to CloudWatch, so the monitoring lessons that follow apply to it directly.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Consumer.java',
          code: `var props = Map.<String, Object>of(
    ConsumerConfig.GROUP_ID_CONFIG, "billing",
    ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, "false",          // YOU decide when an event is done
    ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest",        // a new group replays history
    /* bootstrap servers, deserializers ... */);

for (ConsumerRecord<String, String> r : consumer.poll(Duration.ofSeconds(2))) {
    if (!handle(r)) {                                            // failed: stop here
        consumer.seek(new TopicPartition(r.topic(), r.partition()), r.offset());   // read it again next poll
        break;
    }
    consumer.commitSync(Map.of(new TopicPartition(r.topic(), r.partition()),
                               new OffsetAndMetadata(r.offset() + 1)));            // commit AFTER success
}`,
        },
      ],
      walkthrough: {
        title: 'Four events, the third fails',
        steps: [
          'A topic has one partition holding four events for the key `order-9`: `one`, `two`, `three`, `four` at offsets 0 to 3. The group `billing` has committed nothing.',
          'The consumer polls and receives all four. It handles `one` (ok) and `two` (ok), then the handler fails on `three`. It **does not** hand `four` to the handler, because events of one key must stay in order.',
          'It commits **offset 2** (the offset after the last finished event, `two`). The committed position is now "next to read: 2".',
          'The in-memory position has already moved to 4, so the consumer **seeks back to offset 2**. Without this step the next poll would return nothing and `three` would sit unprocessed until a restart.',
          'The next poll returns `three` and `four`. This time the handler succeeds for both; the consumer commits offset 4. **Lag is 0.**',
          'A new service starts with a different group id. It has no committed offsets, so with `earliest` it reads all four events from the start: **replay**, without affecting `billing`. If the handler had been failing for ever on `three`, a retry limit and a dead-letter topic would be the next step.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'The three settings that matter most',
        body: 'On the producer: acks=all, idempotence on, and the entity id as the key. On the consumer: auto-commit off, commit after the work, and an idempotent handler. Together they give ordered, at-least-once processing you can reason about.',
      },
    },
  ],
  takeaways: [
    'MSK runs the brokers, patching and metrics; you own partition count, replication factor, retention, auth and your client code.',
    'Producer safety: acks=all, enable.idempotence=true, and the entity id as the key to keep per-entity order.',
    'send is asynchronous: only a completed future means the record is safe.',
    'Disable auto-commit and commit offsets after the work; the handler must be idempotent because delivery is at-least-once.',
    'On failure commit only up to the last finished record and seek back to the first unfinished one.',
    'A new consumer group replays history; consumer lag (log end minus committed offset) is the key health metric.',
  ],
  exercises: [
    {
      title: 'Find the lost events',
      prompt:
        'A billing consumer uses default settings with auto-commit. Over a month, about 0.1% of invoices are never created and about 0.05% are created twice. A batch handler processes up to 500 records per poll and, when one record fails, logs the error and carries on with the next. Explain how each symptom arises and fix the consumer. Say what you would alert on, and what you would do about a record that can never succeed. Then run the lab.',
      hints: [
        'When does auto-commit commit, compared with when the work is done?',
        'What happens to the failed record when the loop carries on?',
        'Which offset should be committed after a partial batch?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Lost invoices:  auto-commit commits polled positions on a timer, so a crash after the commit but before the work loses those events;
                also, carrying on after a failed record and committing the batch skips that record for ever.
Duplicates:     a crash after the work but before the next auto-commit re-delivers the batch (at-least-once). Unavoidable, so the handler
                must be idempotent (unique invoice key).
Fix:            enable.auto.commit=false; process in order; on a failure stop, commit offset+1 of the last finished record, seek back to
                the failed offset; make "create invoice" idempotent.
Alert on:       consumer lag growing (stuck or slow) and the dead-letter topic's message count.
Poison record:  retry a few times, then publish it to a dead-letter topic with the error and move on, so one bad record does not
                block the partition.`,
        },
      ],
      explanation:
        'Auto-commit decouples committing from finishing, which is the root of both symptoms. Committing only finished work, and making the work idempotent, removes them.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'Kafka clients against a cluster created through the MSK API: a safe producer (acks=all, idempotence, keys) and a consumer with manual commits, failure handling that re-reads from the failed event, replay by a new group, and consumer lag.',
    minutes: 60,
    steps: [
      'Start the emulator (do not publish ports 9300-9399 on it; it needs them for Kafka), then run `./lab aws-msk-kafka`. The first test creates an MSK cluster, which starts a Redpanda container and takes a little while; it is deleted afterwards. Some tests wait for a consumer group to join, so be patient.',
      '`EventPublisher` builds a `KafkaProducer<String, String>` with `acks=all` and `enable.idempotence=true`; `send(key, value)` blocks (15 s timeout) and returns the record metadata, which the tests use to check that one key always lands in one partition.',
      '`EventConsumer` subscribes with auto-commit off and `auto.offset.reset=earliest`. `process(timeout, handler)` hands events over in order, stops at the first failure (false or an exception), commits `offset + 1` of the last finished event per partition and seeks back to the first unfinished one; it returns how many were finished.',
      '`peek(duration)` reads without committing, and `lag()` sums end offset minus committed offset (the beginning offset when nothing is committed). The tests show that a second consumer in the same group sees nothing after a commit, while a new group replays everything.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Invoices are skipped when the handler fails on one record in a batch. What is the flaw in this loop?',
      [
        'It polls for too long a time',
        'It commits the whole batch anyway',
        'It uses a String key type',
        'It reads from one partition only',
      ],
      1,
      'Committing the batch\'s final offset marks the failed record as done, so it is never delivered again. Commit only up to the last finished record and seek back to the failed one.',
      `for (ConsumerRecord<String, String> r : consumer.poll(Duration.ofSeconds(2))) {
    try { handle(r); } catch (Exception e) { log.error("failed", e); }
}
consumer.commitSync();           // commits everything that poll returned`,
    ),
    q(
      'Which is better',
      'Events for one order (created, paid, shipped) must be processed in order, while different orders run in parallel. What should the producer use as the record key?',
      [
        'The order id',
        'A random UUID per event',
        'The event type name',
        'The producer host name',
      ],
      0,
      'The key chooses the partition, and order is guaranteed only within a partition. The order id keeps one order\'s events together and ordered while spreading different orders across partitions.',
    ),
    q(
      'Predict the output',
      'A topic holds 20 events. Group A has committed offsets covering all of them. A new consumer joins group B (earliest reset) and another joins group A. How many events do they receive?',
      [
        'Group B 20, group A 0',
        'Group B 0, group A 20',
        'Both groups receive 20',
        'Both groups receive 0',
      ],
      0,
      'Group A\'s committed offsets are past all events, so it receives nothing new. Group B has no committed offsets, so with earliest it reads the whole retained log: replay.',
    ),
    q(
      undefined,
      'What does enable.idempotence=true protect against?',
      [
        'Consumers reading a record twice',
        'A retried send being written twice',
        'Brokers losing all their disks',
        'Partitions being added to a topic',
      ],
      1,
      'The producer sends sequence numbers so the broker can recognise a retry of a record it already wrote and drop the duplicate. Duplicates on the consumer side still need an idempotent handler.',
    ),
    q(
      undefined,
      'Consumer lag for a group keeps growing for an hour. What does that most likely mean?',
      [
        'The topic has too few brokers',
        'The consumers are slow or stuck',
        'The producer uses acks=all',
        'Retention is set too long',
      ],
      1,
      'Lag is the log end offset minus the committed offset. If it grows, events arrive faster than they are finished: consumers are too slow, stuck on a poison record or down.',
    ),
  ],
  recall: [
    {
      prompt: 'What does MSK manage and what do you still own?',
      answer:
        'MSK provisions and replaces brokers across availability zones, patches them, manages storage and publishes metrics to CloudWatch (Serverless also removes capacity planning). You own partition count, replication factor (typically 3), retention, authentication (IAM, TLS, SASL) and your producer and consumer code, which decide loss, duplication and ordering.',
    },
    {
      prompt: 'List the safe producer settings and why each matters.',
      answer:
        'acks=all: acknowledged only when all in-sync replicas have it, so a leader failure does not lose data. enable.idempotence=true: sequence numbers let the broker drop a retried duplicate. A key (the entity id): the same key goes to the same partition, preserving per-entity order. And wait on the send future, since only a completed future means the record is safe.',
    },
    {
      prompt: 'Describe a correct consumer loop with failures, replay and lag.',
      answer:
        'Auto-commit off; process records in order and commit offset+1 only after each is done; on a failure stop, commit up to the last finished record and seek back to the failed offset so it is re-read; make the handler idempotent (at-least-once) and dead-letter records that never succeed. A new group id with earliest replays the retained log; consumer lag (log end minus committed offset) growing means consumers are slow or stuck.',
    },
  ],
};
