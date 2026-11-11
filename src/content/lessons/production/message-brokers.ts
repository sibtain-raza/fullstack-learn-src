import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const messageBrokers: LessonSource = {
  id: 'message-brokers',
  title: 'Queues, task queues and RabbitMQ versus Kafka',
  level: 'Intermediate',
  summary:
    'Queue versus log: which problem each is built for. How a queue broker such as RabbitMQ routes, delivers and acknowledges messages, what visibility timeouts and dead-letter queues do, and how a bounded queue turns "the consumer is too slow" into a signal instead of an outage.',
  objectives: [
    'Choose between a queue broker and a log broker for a given workload',
    'Explain acknowledgements, redelivery, visibility timeouts and dead-letter queues',
    'Apply back pressure with a bounded queue instead of letting backlog grow without limit',
  ],
  sections: [
    {
      heading: 'Two models of messaging',
      paragraphs: [
        'The Kafka lessons described a **log**: events are kept, many independent readers each track their own position, and history can be replayed. There is a second, older model, and it solves a different problem. A **message queue** (RabbitMQ, Amazon SQS, ActiveMQ) is built for **distributing work**. A producer puts a message on the queue; **one** of the competing consumers takes it, does the work, and **acknowledges** it, and the broker then **removes** it. Nobody else ever sees that message.',
        'The difference shows in what you are doing. If the message means "do this job" (send this email, resize this image, generate this invoice PDF), you want exactly one worker to do it, you want the load spread over however many workers exist, and you do not care about the message afterwards. That is a queue. If the message means "this happened" (an order was paid), and several different systems each need to react, and you may want to replay it later or add a new reader next year, that is a log.',
        'A practical way to choose: ask whether the message is a **command** to be consumed by one worker or an **event** to be observed by many. Commands and background work suit a queue, for its simple per-message acknowledgement, routing, delays and priorities. Events and streams suit a log, for its ordering, retention and replay. Many systems use both, and neither is a better Kafka.',
      ],
      code: [
        {
          lang: 'text',
          file: 'queue versus log',
          code: `                      QUEUE (RabbitMQ, SQS)              LOG (Kafka)
message after read    removed once acknowledged          kept for the retention period
who gets a message    ONE competing consumer             every consumer group, independently
position tracking     broker, per message (ack)          consumer, per partition (offset)
replay                not possible                       rewind the offset
ordering              per queue, lost with many workers  per partition
typical use           background jobs, work distribution events, streams, audit, many readers`,
        },
      ],
    },
    {
      heading: 'How a queue broker delivers',
      paragraphs: [
        'RabbitMQ adds routing in front of its queues. A producer publishes to an **exchange**, not to a queue. **Bindings** connect the exchange to queues, and the exchange\'s type decides how a message is routed: a `direct` exchange by exact **routing key** (`invoice.pdf`), a `topic` exchange by pattern (`order.*.paid`), a `fanout` exchange to every bound queue. Consumers read from queues. This indirection lets you add a second queue for a new consumer without touching the producer.',
        'The heart of reliability is the **acknowledgement**. When a consumer receives a message, the broker does not delete it. It marks it **in flight** for that consumer and waits. When the consumer finishes the work it sends an **ack**, and the broker removes the message. If the consumer sends a **nack** (negative acknowledgement, "I could not do this"), the broker puts it back for redelivery. And if the consumer **dies** without acknowledging, the broker notices that the connection is gone and redelivers to another consumer. SQS does the same with a **visibility timeout**: a received message is hidden for, say, 30 seconds, and if it is not deleted in that time it becomes visible again.',
        'The consequence will be familiar from the Kafka lessons: a message may be delivered more than once (the worker finished the work and crashed before the ack), so the work must be **idempotent**. Acknowledge **after** the work is done, never before, or a crash loses the message.',
        'Retries need a limit. A message that always fails (malformed, or hitting a bug) would be redelivered for ever and keep a worker busy while the rest of the queue waits. After a maximum number of delivery attempts the message is moved to a **dead-letter queue (DLQ)**, a separate queue where it can be inspected, fixed and replayed by a person. Alert on its depth: a message in the DLQ is a job that did not get done.',
      ],
      walkthrough: {
        title: 'A job with a worker that dies mid-way',
        steps: [
          'The API receives "generate invoice 88". It publishes the message to the `invoices` queue and returns **202 Accepted** to the caller immediately.',
          'Worker A receives the message. The broker marks it **in flight** for A, starting a visibility or ack timer, and does not offer it to anyone else.',
          'Worker A starts rendering the PDF and the machine is shut down. It never acknowledges.',
          'The broker sees that the connection is gone, or that the timeout expired, and puts the message **back on the queue**, with its delivery count increased to 2.',
          'Worker B receives it, renders the PDF, stores it (idempotently, under the key `invoice-88.pdf`, so a repeat would just overwrite), and sends an **ack**. The broker deletes the message.',
          'Had the invoice data been corrupt, every attempt would have failed. After the fifth delivery the broker would have moved the message to `invoices.dlq` and moved on, so the poison message could not block the queue.',
        ],
      },
    },
    {
      heading: 'Task queues and back pressure',
      paragraphs: [
        'A **task queue** is this machinery applied to background work. The web request does the quick part, puts a job on a queue, and answers at once ("202 Accepted, your report is being generated"). Workers pick the job up later, retry on failure, and write the result somewhere the client can fetch it. This keeps slow, flaky or heavy work out of the request path: the user is not waiting for the PDF, and a slow email provider cannot make your API slow. In Java this is usually RabbitMQ or SQS with workers, or a library such as JobRunr or Quartz that stores jobs in your database.',
        'A queue decouples the rate at which work arrives from the rate at which it is done. That is its benefit and its danger. If producers add jobs faster than workers finish them, the queue **grows**, and an unbounded queue grows until memory or disk is full. A growing queue also means that every job waits longer, so a job added now may be answered in an hour.',
        '**Back pressure** is the practice of making that visible and bounded instead of letting it grow in silence. Give the queue a **maximum length**. When it is full, `offer` fails, and the producer must decide: reject the request with `429 Too Many Requests` or `503`, or tell the caller to retry later, or shed low-priority work. A slow system that says "busy" to some callers keeps working for the rest. One that accepts everything serves nobody, as the thread-pool lesson showed in miniature.',
        'Watch the numbers that tell you the queue is healthy: **depth** (messages waiting), **age of the oldest message** (the real measure of delay), the **rate in and out**, the count of **in-flight** messages, and the **DLQ depth**. Scale workers on depth or age, not on CPU. And choose how many messages a worker may hold at once (the **prefetch** count): too high and one slow worker hoards messages that idle workers could be doing, too low and the network round trips dominate.',
      ],
      code: [
        {
          lang: 'java',
          file: 'InvoiceWorker.java',
          code: `@Configuration
class RabbitConfig {
    @Bean Queue invoices()    { return QueueBuilder.durable("invoices")
                                    .deadLetterExchange("").deadLetterRoutingKey("invoices.dlq").build(); }
    @Bean Queue invoicesDlq() { return QueueBuilder.durable("invoices.dlq").build(); }
}

@RabbitListener(queues = "invoices", concurrency = "4")          // four competing consumers
public void generate(InvoiceJob job) {
    invoices.render(job.invoiceId());       // idempotent: overwrites invoice-<id>.pdf
}   // returns normally -> ack.  Throws -> nack and redelivery, then the dead-letter queue.
//  spring.rabbitmq.listener.simple.retry.enabled=true
//  spring.rabbitmq.listener.simple.retry.max-attempts=5
//  spring.rabbitmq.listener.simple.prefetch=10`,
        },
      ],
    },
  ],
  takeaways: [
    'A queue distributes commands: one competing consumer takes each message and it is removed on acknowledgement.',
    'A log keeps events for many independent readers, with ordering and replay.',
    'Acknowledge after the work is done; an unacknowledged message is redelivered, so handlers must be idempotent.',
    'Limit delivery attempts and dead-letter the message that keeps failing; alert on the DLQ depth.',
    'A task queue keeps slow work out of the request: answer 202 and let workers finish later.',
    'Bound the queue: a full queue is a signal to reject or shed load, never a reason to grow without limit.',
  ],
  exercises: [
    {
      title: 'Queue or log, and what happens next?',
      prompt:
        'Part 1: choose **queue** or **log** for each, in a sentence. (a) Resize every uploaded avatar, once. (b) Tell billing, analytics and fraud systems that an order was paid, and let new consumers replay the last month. (c) Send a password-reset email.\n\nPart 2: a worker receives a message, finishes the work, then crashes before acknowledging. (d) What does the broker do? (e) What must the worker\'s code be, for this to be safe? (f) The same message fails on five deliveries in a row. What should happen? (g) The queue depth rises by 1,000 a minute for an hour. What are two bounded responses?',
      hints: [
        'Is the message a command for one worker, or an event for several readers?',
        'What does an unacknowledged message look like to the broker?',
        'What would an unbounded queue do over an hour?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) queue  A job that exactly one worker should do; no need to keep or replay it.
(b) log    An event for several consumer groups, with replay for newcomers.
(c) queue  A command with a single worker and no replay.
(d) It redelivers the message (to this or another worker) because it was never acknowledged.
(e) Idempotent: doing the work a second time must have no additional effect.
(f) After the maximum attempts it moves to the dead-letter queue, and the queue moves on; alert and investigate.
(g) Bound the queue and reject new work with 429/503 when it is full, or shed low-priority jobs; and add workers
    scaled on depth or oldest-message age.`,
        },
      ],
      explanation:
        'Commands go through queues, events through logs. Whichever you choose, delivery is at-least-once, failures need a limit and a dead-letter destination, and growth needs a bound.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A bounded work queue with acknowledgements: competing consumers, redelivery on nack and on visibility timeout, a dead-letter queue after the maximum attempts, and back pressure when full.',
    minutes: 55,
    steps: [
      'Run `./lab message-brokers`. `Delivery<T>` (the message, its id and attempt number) and `QueueFullException` are given. You write `AckQueue<T>`, with an injected `Clock` for the visibility timeout.',
      '`publish(message)` appends to the queue, or throws `QueueFullException` when `capacity` messages are already waiting or in flight. That is the back pressure.',
      '`receive()` returns the oldest waiting message as a `Delivery` (attempt 1, then 2 ...) and marks it in flight, hidden from other consumers; empty when nothing is waiting. `ack(id)` removes it for good.',
      '`nack(id)` puts it back at the **front** of the queue for redelivery with its attempt count increased. When a message has been delivered `maxAttempts` times and fails again, move it to the dead-letter list instead.',
      'A delivery that is neither acked nor nacked within `visibilityTimeout` returns to the queue by itself, as if nacked. Check expired deliveries at the start of `receive()` and `size()`.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Every uploaded image must be resized by exactly one of several workers. Which broker model fits best?',
      [
        'A log with every worker reading all',
        'A queue with competing consumers',
        'A shared database table scanned often',
        'An in-process list in the web server',
      ],
      1,
      'A queue hands each message to one competing consumer and removes it after the acknowledgement, which is exactly "one worker does each job". A log would give every group every message.',
    ),
    q(
      'Predict the output',
      'A worker receives a message, completes the work, and crashes before sending the ack. What happens to the message?',
      [
        'It is lost for good',
        'It is redelivered to a worker',
        'It moves to the dead-letter queue',
        'It is acknowledged automatically',
      ],
      1,
      'Without an acknowledgement the broker assumes the work was not done and redelivers. That is why handlers must be idempotent: here the work will be done twice.',
    ),
    q(
      'Spot the bug',
      'Some invoices are never generated after a worker restart. What is wrong with this listener?',
      [
        'It acknowledges before the work',
        'It uses too many consumers',
        'It lacks a dead-letter queue',
        'It uses the wrong queue name',
      ],
      0,
      'Acknowledging first means a crash during rendering has already told the broker the job is done, so it is never redelivered. Acknowledge only after the work succeeds.',
      `channel.basicConsume("invoices", false, (tag, delivery) -> {
    channel.basicAck(delivery.getEnvelope().getDeliveryTag(), false);   // acknowledged immediately
    renderInvoice(parse(delivery.getBody()));                           // ... then the worker is killed
}, tag -> { });`,
    ),
    q(
      undefined,
      'Why should a queue have a maximum length?',
      [
        'Short queues are always faster',
        'To make backlog visible and bounded',
        'Brokers cannot store many messages',
        'Consumers need empty queues to start',
      ],
      1,
      'An unbounded queue hides overload until memory or disk is exhausted, and every queued job waits longer. A bound lets the producer reject or shed load when workers cannot keep up.',
    ),
    q(
      undefined,
      'A malformed message fails on every delivery. Which setup stops it blocking the queue?',
      [
        'Unlimited automatic redelivery',
        'A maximum attempts and a DLQ',
        'Acknowledging all messages first',
        'A larger prefetch count',
      ],
      1,
      'After a bounded number of attempts the message moves to a dead-letter queue, where a person can inspect it, and the workers carry on with the rest of the queue.',
    ),
  ],
  recall: [
    {
      prompt: 'Contrast a queue broker with a log broker and say how to choose.',
      answer:
        'A queue gives each message to one competing consumer and removes it on acknowledgement; it suits commands and background work. A log keeps events for the retention period, lets many independent consumer groups read them with their own offsets and allows replay and per-partition ordering. Choose by whether the message is a command for one worker or an event several systems observe.',
    },
    {
      prompt: 'Explain acknowledgements, redelivery and the dead-letter queue.',
      answer:
        'A delivered message is in flight until the consumer acks it, after which it is deleted. A nack, a lost connection or an expired visibility timeout puts it back for redelivery, so delivery is at-least-once and handlers must be idempotent; ack only after the work. After a maximum number of attempts the message is moved to a dead-letter queue for inspection, and its depth should be alerted on.',
    },
    {
      prompt: 'What is back pressure and which queue metrics matter?',
      answer:
        'Bounding the queue so that overload shows up as rejection (429/503) or shedding instead of unbounded growth. Watch depth, age of the oldest message, rates in and out, in-flight count and DLQ depth; scale workers on depth or age.',
    },
  ],
};
