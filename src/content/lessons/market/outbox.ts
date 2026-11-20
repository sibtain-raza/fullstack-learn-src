import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const outboxLesson: LessonSource = {
  id: 'mk-outbox',
  title: 'The transactional outbox: publishing events reliably from a database change',
  level: 'Advanced',
  summary:
    'Tell the rest of the system that an order was paid without ever losing or inventing the message: write the event in the same transaction as the change, relay it in order with a single publisher, tolerate duplicates downstream, and keep the table healthy.',
  objectives: [
    'Explain the dual-write problem for messages and how the outbox solves it',
    'Write an event with its payload in the same transaction as the state change',
    'Build a relay that preserves order, stops at the first failure and runs as a single publisher',
    'Design consumers and operations around at-least-once delivery: dedupe, lag monitoring and cleanup',
  ],
  sections: [
    {
      heading: 'Why not just publish after the commit?',
      paragraphs: [
        'When an order is paid, other parts of the system care: the buyer should get an email, the seller should be told to ship, analytics wants a record, the search index wants the new stock. The obvious design publishes a message to a broker right after the database commit. The same flaw you met with search indexing appears here. If the process dies **after** the commit and **before** the publish, the order is paid and nobody is told, ever. If you publish **before** the commit and the commit then fails, the email says "your order is paid" for an order that is not. Two systems, no shared transaction, and a window of inconsistency in the middle.',
        'The **transactional outbox** removes the window by turning the publish into a database write. In the **same transaction** that marks the order paid, the code inserts a row into an `outbox` table that describes the event. Because it is one transaction, the state change and the event are **atomic**: both exist or neither does. Publishing to the broker becomes a separate, repeatable job whose only task is to read outbox rows and send them. Once the rows are safely stored, a crash anywhere in that job just means the job runs again.',
        'The cost is honest and worth stating. Delivery becomes **at least once**, not exactly once, because the relay may publish an event and crash before marking it done, so the next run publishes it again. In exchange you get a guarantee that matters far more: **no committed change is ever left unannounced**. Every consumer must then cope with duplicates, which is a smaller and well-understood problem.',
      ],
    },
    {
      heading: 'Writing events, and relaying them in order',
      paragraphs: [
        'The table is simple: a `bigserial id` (a monotonically increasing sequence), the aggregate name and id, a `kind`, a `payload jsonb`, a created time and a nullable `processed_at`. A **partial index** on `id WHERE processed_at IS NULL` keeps the "what is pending?" query fast however large the table grows. `outbox.AddEvent(ctx, tx, "order", id, "paid", payload)` takes the **caller\'s transaction**, which is the whole point: it has no transaction of its own, so it cannot be called in a way that breaks atomicity.',
        'The relay reads pending rows `ORDER BY id`, publishes each, and marks them processed. Two decisions matter. First, **stop at the first failure**. If event 5 cannot be published, events 6 to 10 must wait, because a consumer that receives "refunded" before "paid" for the same order would be confused. The test publishes ten events where number five fails once: the first run publishes **four** and stops, the second run publishes the remaining **six**, and the order seen by the consumer is strictly increasing. (The earlier `RelayOnce` with `SKIP LOCKED` is faster and fine when order does not matter, as for search indexing; it gives up order to run in parallel.)',
        'Second, **one publisher at a time**. If two relays publish concurrently, their batches interleave and ordering is lost. The relay takes a PostgreSQL **advisory lock**, `pg_try_advisory_xact_lock(key)`, at the start of its transaction. If it cannot get it, another relay is running, so it returns immediately having done nothing. The lock is released when the transaction ends. We tested four relays hammering 100 events: every event was published **exactly once**, in strictly increasing order. High availability comes from running several relay processes (one is always active, the others take over within one polling interval if it dies), not from running them in parallel.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/outbox/events.go',
          code: `// AddEvent is Add with a payload, written in the caller's transaction.
func AddEvent(ctx context.Context, tx pgx.Tx, aggregate, aggregateID, kind string, payload any) error {
	b, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx,
		\`INSERT INTO outbox (aggregate, aggregate_id, kind, payload) VALUES ($1, $2, $3, $4)\`, aggregate, aggregateID, kind, b)
	return err
}

func RelayEvents(ctx context.Context, pool *pgxpool.Pool, pub Publisher, batch int) (int, error) {
	tx, _ := pool.Begin(ctx)
	defer tx.Rollback(ctx)

	var got bool
	_ = tx.QueryRow(ctx, \`SELECT pg_try_advisory_xact_lock($1)\`, relayLockKey).Scan(&got)
	if !got {
		return 0, nil // another relay is running; it will publish these
	}
	// ...read pending rows ORDER BY id LIMIT batch...
	published := 0
	for _, e := range events {
		if err := pub.Publish(ctx, e); err != nil {
			break // keep order: everything after this one waits
		}
		published++
	}
	// ...mark events[:published] processed and commit...
}`,
        },
      ],
      walkthrough: {
        title: 'From "mark paid" to a message on the broker',
        steps: [
          'The webhook arrives. `markSucceeded` opens a transaction, updates the payment to `succeeded`, moves the order to `paid`, and calls `outbox.AddEvent` with `{order_id, payment_id}`. It commits. The order and the event now exist together.',
          'A relay process wakes up (a timer, or a `NOTIFY` the writer sent). It starts a transaction and takes the advisory lock. Another relay instance fails to get it and returns at once.',
          'The relay reads the next 100 pending rows in id order and calls `Publish` for each. The broker accepts events 41 to 44, then event 45 fails (the broker is briefly down).',
          'The relay stops. It marks events 41 to 44 processed in the same transaction and commits, releasing the lock. Event 45 and later remain pending, in order.',
          'The next run starts at event 45. If the relay had crashed after publishing 44 but before committing, the next run would publish 41 to 44 **again**, which is why consumers must be idempotent.',
        ],
      },
    },
    {
      heading: 'Living with at-least-once: consumers and operations',
      paragraphs: [
        'Every event carries the outbox **sequence id**, which is unique and increasing. A consumer that must not process an event twice records the ids it has handled (a table with the id as primary key, inserted in the same transaction as its own effect) and skips repeats. Often a natural idempotency is simpler: "set the seller\'s notification to sent for order X" is safe to repeat, while "increment a counter" is not. Design each consumer by asking: what happens if this exact event arrives twice, or arrives later than a newer one?',
        'Keep the payload **small and stable**: ids and the facts that changed, not a whole object graph. Version the event shape (a `"v": 1` field) so consumers can evolve. A consumer needing more detail calls back for the **current** state, which also solves the ordering problem for "latest value" cases. Never put secrets or card data in an event: it lives in a table, in logs and on a broker.',
        'Operate it like the production system it is. **Monitor lag**: the age of the oldest unprocessed row (`now() - min(created_at) WHERE processed_at IS NULL`) tells you immediately when the relay or the broker is unhealthy; alert when it passes a minute. **Clean up**: delete processed rows older than a few days in batches (the table is a log, not an archive), or partition it by day and drop old partitions. **Wake the relay promptly**: polling every second is fine to start; `LISTEN/NOTIFY` or logical-replication based CDC (such as Debezium) lower the latency and the load. And remember that a **poison event**, one the broker permanently refuses, blocks everything behind it in strict-order mode; alert on lag so a human can inspect and park it.',
      ],
      callout: {
        tone: 'deep',
        title: 'Outbox versus change data capture',
        body: 'CDC tools read the database write-ahead log and turn row changes into events with no outbox table, but they emit what changed in a table, not what the business meant. An outbox row is a deliberate, named business event ("order paid") written by the code that understands it. Many teams use both: the outbox for domain events and CDC to move the outbox table to the broker.',
      },
    },
  ],
  takeaways: [
    'Publishing after the commit can lose the message and publishing before can invent it; the outbox makes the event an atomic part of the same transaction.',
    'Delivery becomes at least once, so every consumer must tolerate duplicates and reordering.',
    'Relay in id order, stop at the first failure to keep order, and use an advisory lock so one publisher runs at a time.',
    'Carry the outbox sequence id, make consumers idempotent, and keep payloads small, versioned and free of secrets.',
    'Monitor lag, clean up processed rows, and treat a permanently failing event as an alert, not a silent block.',
  ],
  recall: [
    {
      prompt: 'What problem does the outbox solve?',
      answer: 'Publishing to a broker and committing to the database are two systems with no shared transaction. The outbox stores the event in the same transaction as the change, so neither can happen without the other.',
    },
    {
      prompt: 'Why does the relay stop at the first failed publish?',
      answer: 'To preserve order: later events must not overtake an earlier one that has not been published yet.',
    },
    {
      prompt: 'What does the advisory lock achieve?',
      answer: 'Only one relay publishes at a time, so batches cannot interleave and order and exactly-once-per-run behaviour hold; other instances stand by.',
    },
    {
      prompt: 'Which metric tells you the relay is unhealthy?',
      answer: 'Lag: the age of the oldest unprocessed outbox row. A growing lag means the relay or the broker is stuck.',
    },
  ],
  exercises: [
    {
      title: 'A consumer that ignores duplicates',
      prompt:
        'Write a consumer `Handle(ctx, tx pgx.Tx, e outbox.Event) error` for "order paid" that inserts a row into `notifications (order_id, sent_at)` **exactly once per event id**, even if the event is delivered three times and even if two deliveries race. Use a `processed_events (consumer, event_id)` table with a primary key, inserted in the **same transaction** as the notification. Test sequential and concurrent duplicates.',
      hints: [
        'Insert into `processed_events` first with `ON CONFLICT DO NOTHING`; if zero rows were inserted, this event was already handled and you return nil without doing anything.',
        'Do the notification insert in the same transaction, so a crash between them cannot record "handled" without the effect.',
        'For the concurrent test, run twenty goroutines delivering the same event and assert exactly one notification row exists.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/notify/consumer.go',
          code: `// Handle applies a "paid" event at most once per event id, even with duplicate or racing deliveries.
func Handle(ctx context.Context, tx pgx.Tx, e outbox.Event) error {
	tag, err := tx.Exec(ctx,
		\`INSERT INTO processed_events (consumer, event_id) VALUES ('notifications', $1) ON CONFLICT DO NOTHING\`, e.ID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return nil // already handled: acknowledge and do nothing
	}
	// Same transaction: "handled" and the effect commit together or not at all.
	_, err = tx.Exec(ctx, \`INSERT INTO notifications (order_id, sent_at) VALUES ($1, now())\`, e.AggregateID)
	return err
}`,
        },
      ],
      explanation:
        'The primary key on (consumer, event_id) makes the claim atomic, so racing duplicates produce one winner. Putting the effect in the same transaction means a crash cannot leave "handled" recorded without the notification.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An outbox in your marketplace with events written inside the paying transaction, an ordered single-publisher relay, a consumer that tolerates duplicates, and tests for stop-at-failure, four relays at once, and an event that is never lost when the broker is down.',
    minutes: 100,
    steps: [
      'Add `payload jsonb` to the outbox and `AddEvent(ctx, tx, ...)`, then call it from `markSucceeded` so the paid event commits with the status change.',
      'Write `RelayEvents` with `ORDER BY id`, a stop at the first failure, and `pg_try_advisory_xact_lock`; test ten events with one failing and four concurrent relays over 100 events.',
      'Write the idempotent consumer with a `processed_events` table and test three sequential and twenty concurrent deliveries.',
      'Add a lag query and a cleanup job that deletes processed rows older than a day in batches of 1,000, and test that it never deletes a pending row.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A service commits "order paid" and then crashes before publishing the event. Without an outbox, what is the result?',
      [
        'The event is published when the service restarts again',
        'The order is rolled back so the state stays consistent',
        'The order is paid but no one is ever told about it',
        'The broker retries the publish on the service\'s behalf',
      ],
      2,
      'The publish was a separate step after the commit. The window between them is exactly what the outbox closes.',
    ),
    q(
      undefined,
      'What does the transactional outbox guarantee about the event and the state change?',
      [
        'They commit atomically in one transaction, so both or neither exist',
        'The event is delivered to every consumer exactly one time only',
        'The event reaches the broker before the transaction is committed',
        'The state change is applied only after the event is consumed',
      ],
      0,
      'It makes recording the event atomic with the change. Delivery afterwards is at least once, not exactly once.',
    ),
    q(
      undefined,
      'Why does RelayEvents break out of its loop at the first failed Publish?',
      [
        'Publishing more than once per second is not allowed here',
        'Later events must not be delivered before an earlier one',
        'The database connection is closed when any error occurs',
        'The relay cannot tell which events were published already',
      ],
      1,
      'Continuing past a failure would deliver later events first and break ordering for consumers.',
    ),
    q(
      'Predict the output',
      'Ten events are pending and publishing event number 5 fails once. What do the two relay runs publish?',
      [
        'First run publishes 4 events, the second run publishes 6',
        'First run publishes 9 events, the second run publishes 1',
        'First run publishes none, the second run publishes all 10',
        'Both runs publish all 10 events, so five are duplicates',
      ],
      0,
      'The first run stops at the failure after events 1 to 4. The second starts at event 5 and publishes the remaining six.',
      `n, _ := RelayEvents(ctx, pool, pub, 100) // pub fails on the 5th event, once
fmt.Println("first run:", n)
n, _ = RelayEvents(ctx, pool, pub, 100)
fmt.Println("second run:", n)`,
    ),
    q(
      undefined,
      'Four relay processes run RelayEvents at the same time. What does the advisory lock do?',
      [
        'It lets all four publish in parallel to go faster',
        'It makes only one relay publish while the rest return at once',
        'It deletes events that two relays both read in a batch',
        'It sends each event to the broker four times for safety',
      ],
      1,
      'pg_try_advisory_xact_lock admits one relay. The others return immediately, so batches never interleave and order is kept.',
    ),
    q(
      undefined,
      'The oldest unprocessed outbox row is 25 minutes old. What does this indicate?',
      [
        'The relay or the broker is unhealthy and needs attention',
        'The cleanup job has deleted too many processed rows lately',
        'Consumers are processing events faster than they arrive now',
        'The database clock is running behind the application clock',
      ],
      0,
      'Lag is the early-warning signal: events are waiting because publishing is stuck.',
    ),
  ],
};
