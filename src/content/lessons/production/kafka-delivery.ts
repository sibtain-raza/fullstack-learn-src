import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const kafkaDelivery: LessonSource = {
  id: 'kafka-delivery',
  title: 'Reliable events: the outbox, retries and idempotency',
  level: 'Advanced',
  summary:
    'Saving to the database and publishing an event are two writes, and one of them can fail without the other. The transactional outbox makes them one. Then what happens when publishing fails or repeats, how consumers stay correct anyway, and how to design events that can change without breaking readers.',
  objectives: [
    'Explain the dual-write problem and fix it with the transactional outbox',
    'Describe a relay that publishes from the outbox with ordering and at-least-once delivery',
    'Design events with stable ids and compatible schemas so that consumers can deduplicate and evolve',
  ],
  sections: [
    {
      heading: 'The dual-write problem',
      paragraphs: [
        'A service handles "place an order": it saves the order in its database, then publishes an `OrderPlaced` event so that billing, shipping and email can react. Written naively, that is two operations on two different systems, and no transaction spans both. The database cannot roll back a message already sent to Kafka, and Kafka cannot roll back a row already committed.',
        'So there is a window between the two writes in which the process can die, the network can drop, or the broker can be down. If you save first and the publish then fails, the order exists and nobody ever hears about it: billing never charges, the warehouse never ships. If you publish first and the save then fails, you have announced an order that does not exist. Either way, two systems now disagree about reality, and nothing logs an error. This is the **dual-write problem**, and it is one of the most common sources of silent data loss in event-driven systems.',
        'You cannot solve it by being careful in the code, by ordering the two calls cleverly, or by retrying, because the failure can happen after the first write and before any code gets the chance to react. The fix is to remove the second write from the request altogether.',
      ],
      code: [
        {
          lang: 'java',
          file: 'the broken version',
          code: `@Transactional
public long placeOrder(String customer, long totalCents) {
    Order order = orders.save(new Order(customer, totalCents));     // 1. committed when the method returns ...
    kafka.send("order-events", order.id(), new OrderPlaced(order));  // 2. ... but this runs BEFORE the commit,
    return order.id();                                               //    and can succeed even if the commit fails,
}                                                                    //    or fail leaving the order saved`,
        },
      ],
    },
    {
      heading: 'The transactional outbox',
      paragraphs: [
        'The **transactional outbox** makes the event part of the same database transaction as the change. Alongside the `orders` table, you keep an `outbox` table. When an order is placed, one transaction inserts the order **and** a row in the outbox describing the event, and the commit makes both durable together or neither. The request\'s work is finished, and it never talks to Kafka at all.',
        'A separate component, the **relay** (or publisher), reads the outbox and sends each row to Kafka. When Kafka acknowledges, it marks the row published. If it crashes, or Kafka is down, the rows are simply still there, unpublished, and the relay tries again when it can. The event can be **late**, but it can no longer be **lost**, and it can never describe something that was rolled back, because the row was part of the rolled-back transaction.',
        'There are two ways to build the relay. A **polling publisher** is a scheduled job that selects the oldest unpublished rows, publishes them, and marks them. It is simple, and it is what most teams start with. **Change data capture (CDC)**, with a tool such as Debezium, reads the database\'s own transaction log and turns each new outbox row into a Kafka record without polling. It has lower latency and no polling load, at the price of running more infrastructure.',
        'Two details make the polling relay correct. Publish in **id order**, and stop at the first failure rather than skipping a row, or events about the same entity can be reordered (the `PAID` published before the `CREATED`). And when several relay instances run, make sure two never publish the same row: select the batch with `FOR UPDATE SKIP LOCKED`, so each instance locks different rows.',
      ],
      walkthrough: {
        title: 'A crash between publishing and marking',
        steps: [
          'The service places order 7. One transaction inserts the order row and an outbox row (id 31, key `7`, event id `evt-9f2`, payload `OrderPlaced`). It commits. The HTTP request returns 201.',
          'The relay wakes, selects unpublished rows in id order, and gets row 31. It sends it to Kafka and **Kafka acknowledges**: the event is now in the topic.',
          'Before the relay can run `UPDATE outbox SET published = true WHERE id = 31`, the relay process is killed.',
          'The row is still marked unpublished. When the relay restarts, it selects row 31 again and sends it a **second time**, with the same event id `evt-9f2`.',
          'The topic now holds the event twice. Nothing was lost, which is what the outbox promises. It trades the possibility of loss for the certainty of occasional duplicates: **at-least-once delivery**.',
          'So every consumer must tolerate repeats: the idempotent handler from the previous lesson, which records `evt-9f2` as processed and ignores the second copy. The two halves work together: the outbox guarantees the event gets out, and idempotent consumers make a repeat harmless.',
        ],
      },
      code: [
        {
          lang: 'java',
          file: 'the outbox version',
          code: `@Transactional
public long placeOrder(String customer, long totalCents) {
    Order order = orders.save(new Order(customer, totalCents));
    outbox.save(new OutboxRow(                            // same transaction: both rows or neither
            order.id().toString(),                        // key: keeps one order's events in one partition
            UUID.randomUUID().toString(),                 // event id: lets consumers deduplicate
            json(new OrderPlaced(order))));
    return order.id();                                    // nothing was sent to Kafka here
}

@Scheduled(fixedDelay = 500)                              // the relay
@Transactional
public void publishPending() {
    for (OutboxRow row : outbox.lockOldestUnpublished(100)) {      // FOR UPDATE SKIP LOCKED, ordered by id
        kafka.send("order-events", row.key(), row.payload()).join();   // wait for the broker's acknowledgement
        row.markPublished();                                           // only after the ack
    }
}`,
        },
      ],
    },
    {
      heading: 'Retries, ordering and what "exactly once" really means',
      paragraphs: [
        'Failures are normal in a distributed system, and the standard answer is to retry. Retrying publishes, and retrying handlers, is safe only when the operation is idempotent. Retry with **exponential backoff and jitter** (wait 1 s, then 2 s, then 4 s, each with a random addition), so that a recovering broker is not hit by every client at the same instant, and with a **limit**, after which the work goes to a dead-letter destination for a person to look at. Retrying for ever, or retrying instantly in a tight loop, turns a short outage into a longer one.',
        'Ordering needs care. A partition keeps records in the order they were appended, so what matters is that **appending** happens in the right order: the outbox relay reading by id and stopping at a failure preserves it. Retrying a failed event while sending later ones for the same key would reorder them. If a consumer retries a failed record by publishing it elsewhere to be handled later, it also gives up order for that key, so decide which matters more for each stream.',
        'You will hear the phrase **exactly-once**. It is real in a narrow sense: Kafka transactions can make a read-process-write cycle **within Kafka** atomic. It does not extend to the outside world. If a consumer sends an email or calls a payment provider, the message may have been delivered once and the side effect performed twice, or the reverse. In practice, systems achieve the **effect** of exactly once by combining at-least-once delivery with idempotent processing: **effectively-once**. That is the design to aim for.',
        'The same tools apply across services. A multi-step business process that spans services (reserve stock, charge the card, create the shipment) cannot use one database transaction. It is built as a **saga**: a series of local transactions, each publishing an event that triggers the next, with a **compensating action** for each step (release the stock, refund the card) that runs if a later step fails. Every step, and every compensation, must be idempotent, and the outbox is what makes each step\'s event reliable.',
      ],
    },
    {
      heading: 'Designing events that survive change',
      paragraphs: [
        'An event is a contract with readers you may not know about, and it lives in the log for as long as you retain it. Design it with the same care as a public API.',
        'Give every event a **unique id** (for deduplication), a **type**, a **timestamp**, and the **key** of the entity it concerns. Decide how much to put in the payload. A **thin** event carries only identifiers (`{"orderId": 7}`), and consumers call back for the details, which keeps the payload small but couples them to your API and can return newer data than the event described. A **fat** event carries the facts that mattered at that moment (`orderId`, `customer`, `totalCents`, `currency`), so consumers need no callback and see a consistent snapshot. For most business events, a fat event of the **facts as they were**, named in the past tense (`OrderPlaced`, not `PlaceOrder`), is the better default.',
        'Plan for **schema evolution**. The rules mirror the API lesson: adding an optional field is compatible, while removing or renaming a field, changing a type, or changing a meaning breaks readers, and old events remain in the log, so new code must still read them. Put a **version** in the event type or envelope, and when you must make a breaking change, publish both versions for a while or use a new topic. A **schema registry** with Avro or Protobuf can enforce compatibility rules at publish time, so a breaking change fails in the producer\'s build instead of crashing consumers.',
        'Last, remember that the outbox table needs housekeeping. Delete or archive published rows after a retention period, with an index on the unpublished ones, or the relay\'s query slows as the table grows. Monitor the **age of the oldest unpublished row**: a number that rises means the relay is stuck, which is exactly the failure that no error will ever announce.',
      ],
    },
  ],
  takeaways: [
    'Saving and publishing are two writes with no shared transaction: a crash between them loses or invents an event.',
    'The outbox writes the event row in the same database transaction as the change; a relay publishes it later.',
    'The relay publishes in id order, stops at the first failure, and marks rows only after the broker acknowledges.',
    'This gives at-least-once delivery: duplicates are possible, so consumers deduplicate by event id.',
    'Exactly-once applies inside Kafka only; aim for effectively-once with idempotent handlers.',
    'Design events with id, type, key and timestamp; evolve them only compatibly; monitor the oldest unpublished row.',
  ],
  exercises: [
    {
      title: 'What goes wrong, and which pattern fixes it?',
      prompt:
        'For each scenario, say what the failure is and what fixes it.\n\n(a) The service saves an order, then sends the event; the process is killed between the two. (b) The relay publishes outbox row 31 and crashes before marking it published. (c) The relay publishes row 32 (`PAID`), which succeeds, but skips failed row 31 (`CREATED`) for a retry. (d) Two relay instances run and both read row 40. (e) Someone renames the event field `total` to `totalCents`.',
      hints: [
        'Which of these loses an event, which duplicates one, and which reorders events?',
        'For (d), how can each relay instance be made to see different rows?',
        'For (e), who reads old events from the log?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) The order is saved but the event is lost (dual write). Fix: the transactional outbox, one local transaction.
(b) Row 31 is published again on restart: a duplicate. Expected under at-least-once. Fix: consumers deduplicate by event id.
(c) The consumer sees PAID before CREATED. Fix: the relay publishes in id order and STOPS at the first failure.
(d) Both publish row 40: duplicate. Fix: select the batch with FOR UPDATE SKIP LOCKED so each takes different rows.
(e) A breaking schema change: old events in the log still say "total" and new consumers cannot read them.
    Fix: add the new field alongside the old, keep both for a migration period, or version the event.`,
        },
      ],
      explanation:
        'Each problem is one of three: lost events (outbox), duplicated events (idempotent consumers, row locking), or misordered events (relay order). Schema changes are the fourth, and need compatible evolution.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A transactional outbox over a simulated database and a flaky broker: orders and events commit together, the relay publishes in order and survives failures and crashes, and a deduplicating receiver makes the repeats harmless.',
    minutes: 55,
    steps: [
      'Run `./lab kafka-delivery`. `Database` (given) buffers writes inside `inTransaction` and applies them all on success or none on an exception, like a real database. `FlakyBroker` can be told to fail.',
      '`OrderService.placeOrder`: in **one** transaction insert the order and an outbox row (key = the order id, a fresh event id, a payload). The tests make the outbox insert fail and check that the order was not saved either.',
      '`OutboxRelay.publishPending(batchSize)`: read up to `batchSize` unpublished rows in id order, publish each, and mark it published only after the broker accepts it. At the first broker failure stop and rethrow; later rows must not be published ahead of an earlier failed one.',
      'The crash test makes `markPublished` fail after a successful publish: the next run publishes that row again with the same event id.',
      '`DedupingReceiver.receive`: apply a message only the first time its event id is seen, so the replay has no effect.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Order 7 is committed. The service then calls Kafka, and the process crashes before the send. What is the system\'s state?',
      [
        'The order exists and no event does',
        'The event exists and no order does',
        'Both are rolled back automatically',
        'Kafka retries the send by itself',
      ],
      0,
      'The database commit and the Kafka send are separate operations with no shared transaction. A crash between them leaves a saved order that no consumer ever hears about. The outbox removes the second write from the request.',
      `@Transactional
public void placeOrder(Order order) {
    orders.save(order);
    kafka.send("order-events", order.id(), new OrderPlaced(order));   // process dies here
}`,
    ),
    q(
      'Which is better',
      'The outbox relay marks a row published only AFTER the broker acknowledges. What does that choice give?',
      [
        'At-most-once delivery',
        'At-least-once delivery',
        'Exactly-once with no duplicates',
        'Faster publishing than before',
      ],
      1,
      'If the relay crashes after the broker accepted the event but before marking, the row is sent again: possible duplicates, never a loss. Marking before sending would lose the event if the send failed.',
    ),
    q(
      'Spot the bug',
      'Events for one order sometimes reach consumers as PAID before CREATED. What is wrong with this relay?',
      [
        'It does not use a unique event id',
        'It skips a failed row and continues',
        'It reads the outbox table too often',
        'It marks rows after publishing them',
      ],
      1,
      'Skipping a failed row publishes later rows ahead of it, so the order of events for one key changes. Publish in id order and stop at the first failure.',
      `for (OutboxRow row : outbox.unpublishedOrderedById()) {
    try {
        broker.publish(row.key(), row.eventId(), row.payload());
        outbox.markPublished(row.id());
    } catch (BrokerException e) {
        log.warn("will retry later", e);        // carries on with the next row
    }
}`,
    ),
    q(
      undefined,
      'Two relay instances read the same outbox table. How do you stop both publishing the same row?',
      [
        'Run them at different times',
        'Add a larger batch size',
        'Select rows with FOR UPDATE SKIP LOCKED',
        'Let consumers ignore duplicates only',
      ],
      2,
      'Each instance locks the rows it selects and skips rows locked by the other, so they work on different rows. Consumers should still deduplicate, as a safety net.',
    ),
    q(
      undefined,
      'Which change to a published event is backward compatible for existing consumers?',
      [
        'Renaming `total` to `totalCents`',
        'Changing `orderId` to a string',
        'Removing the `currency` field',
        'Adding an optional `couponCode`',
      ],
      3,
      'Consumers ignore fields they do not know. Renaming, retyping or removing fields breaks them, and old events with the old shape remain in the log.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the dual-write problem and how the transactional outbox solves it.',
      answer:
        'Saving to the database and sending to Kafka are two writes with no shared transaction, so a crash between them leaves a saved order with no event, or an event for something that was rolled back. The outbox inserts an event row into an outbox table in the same database transaction as the change; a separate relay publishes unpublished rows and marks them afterwards. The event can be late but not lost, and cannot describe a rolled-back change.',
    },
    {
      prompt: 'Describe a correct polling relay and the delivery guarantee it gives.',
      answer:
        'It selects unpublished rows in id order (with FOR UPDATE SKIP LOCKED if several instances run), publishes each, waits for the broker\'s acknowledgement, then marks the row published, and stops at the first failure so order is kept. A crash between publish and mark causes a re-publish, so delivery is at-least-once; consumers deduplicate by event id.',
    },
    {
      prompt: 'What does "exactly-once" mean in practice, and how should events be designed to evolve?',
      answer:
        'Exactly-once holds only within Kafka transactions; side effects outside Kafka need idempotent handlers, so systems achieve effectively-once from at-least-once plus idempotency. Events carry a unique id, type, key and timestamp, hold the facts as they were, change only compatibly (add optional fields), and are versioned or checked by a schema registry when a break is unavoidable.',
    },
  ],
};
