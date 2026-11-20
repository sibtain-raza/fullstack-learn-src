import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const rabbitmqAmqp: LessonSource = {
  id: 'mk-rabbitmq-amqp',
  title: 'RabbitMQ and AMQP: exchanges, routing keys, confirms, manual acks and dead letters, and when to choose it over Kafka',
  level: 'Intermediate',
  summary:
    'Learn the broker model that differs from a log: publishers send to an exchange, bindings route copies into queues, and consumers acknowledge each message by hand. Run a topic exchange, publisher confirms, three competing workers, retries with a limit and a dead-letter queue against a real RabbitMQ, then compare it honestly with Kafka and SQS.',
  objectives: [
    'Explain exchanges, queues, bindings and routing keys, and how a topic exchange copies a message to several queues',
    'Use publisher confirms and mandatory publishing so a message is never silently lost on the way in',
    'Write a consumer with manual acknowledgement, prefetch, bounded retries and dead-lettering',
    'Choose between RabbitMQ, Kafka and SQS for a given workload and say what each gives up',
  ],
  sections: [
    {
      heading: 'A broker that routes, not a log that remembers',
      paragraphs: [
        'Kafka, which you used in Phase 6, is a **log**: events are appended to a partition, kept for days, and any number of consumers read at their own position. **RabbitMQ** implements a different idea, the **message broker** of the AMQP protocol. A message is routed to queues, a consumer takes it, acknowledges it, and the broker **deletes** it. It is a smart router with dumb storage rather than a dumb log with smart readers, and that makes it excellent for **task distribution**: "send this email", "resize this image", "settle this payout", where each job should be done by exactly one worker and then disappear.',
        'The model has four words. A **publisher** never sends to a queue directly; it sends to an **exchange** with a **routing key** such as `order.paid`. A **queue** is a buffer that consumers read from. A **binding** connects an exchange to a queue with a pattern. The exchange\'s **type** decides how the key is matched: **direct** matches the key exactly, **fanout** ignores it and copies to every bound queue, and **topic** matches patterns where `*` replaces one word and `#` replaces zero or more. The result is that the publisher does not know who listens, which is the loose coupling the Events phase aimed for.',
        'The package `internal/amqpq` declares a topic exchange `market.events`. We bound an `audit` queue with `order.*` and a `ship` queue with `order.paid`, then published three messages: `order.paid`, `order.shipped` and `user.created`. The audit queue received **two** (paid and shipped), the ship queue received **one** (paid only), and `user.created` matched neither. One publish produced copies in several queues, and the publisher changed nothing to add the audit queue; a new consumer only declares a queue and a binding.',
      ],
    },
    {
      heading: 'Not losing messages: confirms, returns and acknowledgements',
      paragraphs: [
        'A message can be lost in three places and AMQP has a mechanism for each. **On the way in**: by default `publish` only means "written to a socket". Turn on **publisher confirms**, and the broker acknowledges only once it has taken responsibility (written to disk for a persistent message in a durable queue). Our `Publish` sets `DeliveryMode: Persistent` and waits for the confirmation; if the broker says no or the wait times out it returns an error and the caller can retry. **At the exchange**: if no queue matches the routing key the message is silently dropped unless you publish with `mandatory`, in which case the broker **returns** it. We published to `nobody.listens` and received a return with code **312 NO_ROUTE**. A typo in a routing key stops being a missing-order mystery.',
        '**On the way out**: a consumer must **acknowledge** a message after processing it, and until it does the broker keeps it. We proved the safety net: a consumer received a message and never acknowledged it, then its connection was closed to simulate a crash. A second consumer on the same queue received the **same message** marked `Redelivered: true`. That is **at-least-once** delivery: nothing is lost, but a message can arrive twice (the first consumer may have finished the work just before dying), so handlers must be **idempotent**, with a `processed_events` check or an idempotency key exactly as in earlier phases. Use manual acknowledgement; "auto-ack" deletes the message the moment it is handed over, so a crash loses it.',
        '**Prefetch** (`Qos`) limits how many unacknowledged messages a consumer may hold. Without it the broker pushes the whole queue at the first worker; with a prefetch of 5 each worker holds at most five, so a slow worker does not hoard and fast workers keep busy. We ran **three competing workers** on one queue with 60 messages and prefetch 5: they split the work **21, 20 and 19**, every message was handled **exactly once**, and each worker got a share. Competing consumers are how you scale a task queue: add workers and the queue drains faster, with no repartitioning, which differs from Kafka where parallelism is capped by the number of partitions.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/amqpq/amqpq.go',
          code: `// Publish sends one persistent message and waits for the broker's confirmation.
func Publish(ctx context.Context, ch *amqp.Channel, key, id string, body []byte) error {
	conf, err := ch.PublishWithDeferredConfirmWithContext(ctx, Exchange, key,
		true /* mandatory: return it if no queue matches */, false,
		amqp.Publishing{ContentType: "application/json", DeliveryMode: amqp.Persistent, MessageId: id, Body: body})
	if err != nil {
		return err
	}
	ok, err := conf.WaitContext(ctx)
	if err != nil || !ok {
		return errors.New("amqpq: the broker did not confirm the message")
	}
	return nil
}

switch err := handler(d); {
case err == nil:
	_ = d.Ack(false)
case errors.Is(err, ErrPermanent) || tries(d) >= maxTries:
	_ = d.Nack(false, false) // do not requeue: the queue's dead-letter exchange takes it
default:
	_ = d.Nack(false, true) // transient: put it back and try again
}`,
        },
      ],
      walkthrough: {
        title: 'A payment event with a flaky consumer',
        steps: [
          'The payments code publishes `order.paid` with a message id to the `market.events` exchange, mandatory and persistent, and waits for the confirmation before treating the event as sent.',
          'The topic exchange copies the message into the `ship` queue (bound with `order.paid`) and the `audit` queue (bound with `order.*`). Each queue stores its copy on disk.',
          'A shipping worker receives it with a prefetch of 1. The handler fails with a temporary error (the carrier API is down), so the worker negatively acknowledges with requeue and the broker redelivers it.',
          'The third attempt succeeds, the worker acknowledges, and the broker deletes the message from the `ship` queue. A different message that fails with a permanent error (a malformed address) is rejected without requeue on its first attempt.',
          'The rejected message goes through the queue\'s dead-letter exchange into a dead-letter queue, where an operator can inspect it and replay it after fixing the cause, while the queue keeps flowing.',
        ],
      },
    },
    {
      heading: 'Retries, dead letters and choosing a broker',
      paragraphs: [
        'Endless retries are as dangerous as no retries: one poison message that always fails would be redelivered for ever and starve the queue. The queues are **quorum queues** declared with `x-dead-letter-exchange`, a dead-letter exchange named `market.dead` of type fanout, and at-least-once dead-lettering. A quorum queue is replicated across nodes by a consensus protocol, survives the loss of a node, and counts redeliveries in the `x-delivery-count` header, which our consumer reads to stop after `maxTries`. In the test, three messages went through one worker: `poison` failed with `ErrPermanent` and was attempted **once**, then landed in the dead-letter queue; `flaky` failed twice with a transient error and succeeded on the **third** attempt; `fine` succeeded at once. The dead-letter queue held exactly **one** message. RabbitMQ 4 also refuses the old transient, non-exclusive queues, a reminder to declare queues durable.',
        'Operational habits follow. Declare exchanges and queues in code at start-up (declaring is idempotent when the arguments match, and fails loudly when they differ). Give every message an id and make handlers idempotent. Alert on **queue depth and age of the oldest message**, because a growing queue means consumers are too slow or down. Keep a runbook for the dead-letter queue: who looks, how to replay, how long messages live. And keep messages small: send an id and let the consumer fetch the data, rather than putting a megabyte in the broker.',
        'Choosing among the three tools. **RabbitMQ**: task queues, flexible routing, per-message acknowledgement and priorities, delayed or per-message TTL patterns, request-reply; messages disappear once consumed, so it is a poor place to replay history. **Kafka**: a durable log for event streams, replay, many independent consumer groups, very high throughput, ordering per partition; heavier to run and a poor fit for "one job, one worker" with per-message retry. **SQS** (and SNS): fully managed queues with almost no operations, at-least-once, visibility timeouts instead of acknowledgements, ideal on AWS when you do not want to run a broker. A marketplace can reasonably use Kafka for the order event stream that many services replay, RabbitMQ or SQS for work queues such as emails and thumbnails, and PostgreSQL with SKIP LOCKED (as the jobs table already does) for small, transactional job needs. Pick the simplest that meets the delivery, ordering, replay and operations needs.',
      ],
      callout: {
        tone: 'tip',
        title: 'Ordering is the price of parallelism',
        body: 'Competing consumers process messages in no guaranteed order, and a requeued message goes back near the front. If order matters for one entity (all events of one order), route that entity to a single queue or consumer, or make the handler tolerate out-of-order messages.',
      },
    },
  ],
  takeaways: [
    'RabbitMQ is a router: publishers send to an exchange with a routing key, bindings copy the message into queues, and consumed messages are deleted.',
    'A topic exchange sent order.paid to two queues and order.shipped to one; a mandatory publish with no match came back as NO_ROUTE (312).',
    'Use persistent messages with publisher confirms, manual acknowledgement and prefetch; an unacknowledged message was redelivered with Redelivered=true after a consumer crash.',
    'Delivery is at-least-once, so handlers must be idempotent; three workers split 60 messages as 21, 20 and 19 with each handled exactly once.',
    'Bound retries and dead-letter the rest: a permanent failure took one attempt, a flaky message three, and the dead-letter queue held only the poison message.',
  ],
  recall: [
    {
      prompt: 'What is the difference between a direct, fanout and topic exchange?',
      answer: 'Direct matches the routing key exactly, fanout copies to every bound queue, and topic matches patterns with * for one word and # for zero or more.',
    },
    {
      prompt: 'Why publish with mandatory and publisher confirms?',
      answer: 'Mandatory returns a message with no matching queue, and confirms tell the publisher the broker has taken responsibility, so neither case is silently lost.',
    },
    {
      prompt: 'Why must handlers be idempotent with manual acknowledgement?',
      answer: 'A consumer that crashes after doing the work but before acknowledging causes redelivery, so a message can be processed twice.',
    },
    {
      prompt: 'When is RabbitMQ a better fit than Kafka?',
      answer: 'For task queues where each job goes to one worker with per-message acknowledgement, retries and flexible routing, and replay of history is not needed.',
    },
  ],
  exercises: [
    {
      title: 'A retry delay with a TTL queue',
      prompt:
        'Immediate requeue hammers a failing dependency. Build a delayed retry: declare a `retry` queue with `x-message-ttl` of 500 ms and `x-dead-letter-exchange` pointing at `market.events` with the original routing key, and make a transient failure publish to that queue instead of requeueing. Test that a message that fails once is handled again no sooner than 500 ms later.',
      hints: [
        'A queue with a TTL and a dead-letter exchange acts as a timer: when the message expires it is dead-lettered back to the main exchange.',
        'Publish to the default exchange with the retry queue name as routing key, copying the original routing key into a header or using `x-dead-letter-routing-key`.',
        'Acknowledge the original delivery after publishing to the retry queue, and record time.Now() on each attempt to assert the gap.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/amqpq/amqpq.go',
          code: `func DeclareRetry(ch *amqp.Channel, name, routingKey string, delay time.Duration) error {
	_, err := ch.QueueDeclare(name, true, false, false, false, amqp.Table{
		"x-queue-type":                "quorum",
		"x-message-ttl":               int64(delay / time.Millisecond), // wait here for the delay
		"x-dead-letter-exchange":      Exchange,                        // then return to the main exchange
		"x-dead-letter-routing-key":   routingKey,
	})
	return err
}

// On a transient failure: send to the retry queue and acknowledge the original.
func Defer(ctx context.Context, ch *amqp.Channel, retryQueue string, d amqp.Delivery) error {
	if err := ch.PublishWithContext(ctx, "", retryQueue, false, false, amqp.Publishing{
		DeliveryMode: amqp.Persistent, MessageId: d.MessageId, Body: d.Body, ContentType: d.ContentType,
	}); err != nil {
		return err
	}
	return d.Ack(false)
}`,
        },
      ],
      explanation:
        'A TTL queue turns the broker into a timer without any scheduler code. Chain a few queues with growing delays to get exponential backoff, and keep the dead-letter queue for what still fails.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A RabbitMQ layer for your marketplace with a topic exchange, durable quorum queues with a dead-letter exchange, publisher confirms with mandatory publishing, manual acknowledgement with prefetch, bounded retries, and tests against a real broker for routing, no-route returns, competing consumers, dead-lettering and redelivery after a crash.',
    minutes: 110,
    steps: [
      'Run RabbitMQ in a container; write `Declare` for the exchanges, a quorum queue with a dead-letter exchange and the bindings.',
      'Write `Publish` with persistence, mandatory and confirms; test routing to two queues and the 312 return for an unroutable key.',
      'Write `Consume` with manual ack, prefetch, permanent versus transient errors and a retry cap; test three competing workers and exactly-once handling.',
      'Test dead-lettering of a poison message, a flaky message succeeding on the third try, and redelivery after a consumer connection dies without acknowledging.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A message is published with a routing key that no queue is bound to. By default, what happens?',
      [
        'The broker drops it silently, unless the publish was made as mandatory',
        'The broker stores it in a default queue until a consumer is created for it',
        'The broker raises an error on the connection and closes it to warn you',
        'The broker retries the routing every second until a queue is bound to it',
      ],
      0,
      'Without mandatory publishing the exchange discards unroutable messages, which hides typos in routing keys.',
    ),
    q(
      undefined,
      'A consumer receives a message and crashes before acknowledging it. What does RabbitMQ do?',
      [
        'It redelivers the message to another consumer, marked as redelivered',
        'It deletes the message because it was already handed to a consumer',
        'It moves the message to the dead-letter queue on the first failure',
        'It waits for the same consumer to come back and then sends it again',
      ],
      0,
      'Unacknowledged messages are returned to the queue when the connection drops, which gives at-least-once delivery.',
    ),
    q(
      undefined,
      'Which routing key matches the binding pattern order.*?',
      [
        'order.shipped, because the star replaces exactly one word',
        'order.payment.failed, because the star replaces any number of words',
        'user.order, because the pattern can match the word order anywhere',
        'order, because the star can also match no word at all in the key',
      ],
      0,
      'In a topic binding * stands for exactly one word, so order.shipped matches and order.payment.failed does not.',
    ),
    q(
      'Spot the bug',
      'What is the danger in this consumer?',
      [
        'Auto-ack deletes each message on delivery, so a crash loses unprocessed work',
        'The queue name is passed as a string, which makes the broker read it twice',
        'The consumer reads from the channel in a loop, which blocks the connection',
        'The handler is called for every message, which makes the work run too often',
      ],
      0,
      'With auto-ack the broker considers the message done when it sends it, so anything in flight is lost if the worker dies.',
      `msgs, _ := ch.Consume(queue, "", true /* auto-ack */, false, false, false, nil)
for d := range msgs {
	process(d.Body) // if the process dies here, the message is gone
}`,
    ),
    q(
      undefined,
      'You need to replay last month\'s order events into a new analytics service. Which tool fits best?',
      [
        'Kafka, because it keeps events in a log that new consumers can read from the start',
        'RabbitMQ, because queued messages are kept after they have been acknowledged',
        'SQS, because it stores every message for a month after each of them is received',
        'A fanout exchange, because it can copy old messages into a newly created queue',
      ],
      0,
      'A log retains history for replay. A broker deletes messages once they are acknowledged.',
    ),
    q(
      undefined,
      'Why set a prefetch limit on a consumer?',
      [
        'So that a slow worker does not hold many messages while fast workers sit idle',
        'So that the broker can compress the messages before it sends them to a worker',
        'So that the messages are delivered in the order in which they were published',
        'So that the publisher is told how many messages have been delivered so far',
      ],
      0,
      'Prefetch caps unacknowledged messages per consumer, which spreads work fairly across competing workers.',
    ),
  ],
};
