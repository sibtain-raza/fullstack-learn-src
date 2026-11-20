import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const queuesSqs: LessonSource = {
  id: 'mk-queues-sqs',
  title: 'Work queues with SQS: visibility timeouts, dead-letter queues, SNS fan-out and choosing between Kafka and a queue',
  level: 'Advanced',
  summary:
    'Not every asynchronous job needs a log. See how a managed work queue differs from Kafka, watch a message hide and reappear under a visibility timeout, route a poison message to a dead-letter queue, and decide which tool fits each job in the marketplace.',
  objectives: [
    'Describe the work-queue model: competing consumers, visibility timeout, delete as acknowledgement',
    'Configure a dead-letter queue with maxReceiveCount and explain at-least-once delivery on SQS',
    'Explain SNS fan-out and standard versus FIFO queues',
    'Choose between Kafka, SQS and a database-backed job table for a given job',
  ],
  sections: [
    {
      heading: 'A different model: tasks, not history',
      paragraphs: [
        'Kafka stores a history of events that many readers can replay. A **work queue** models something else: a list of **tasks** to be done by whichever worker is free, where each task is done once and then disappears. Resizing an uploaded product image, sending a receipt email, generating a seller\'s monthly report: these are jobs, not facts about the world. You do not need to replay them, you need them done reliably by a pool of workers, with retries, and without managing partitions or offsets.',
        '**Amazon SQS** (Simple Queue Service) is the managed version of this model. You create a queue, producers `SendMessage`, and **competing consumers** `ReceiveMessage`; each message is delivered to one consumer at a time. There is no ordering across the queue (standard queues) and no consumer position to manage: the queue itself tracks which messages are waiting, which are being worked on, and which are done. Scaling is trivial, since you add workers, and SQS scales the queue itself without partition planning. The trade-offs are no replay (once deleted, a message is gone) and, in the standard type, **at-least-once** delivery and **best-effort ordering**.',
        'The marketplace runs these tests against Floci, a local emulator that speaks the SQS API, so the same code works against real AWS by dropping the endpoint override. Treat the emulator as a way to learn the behaviour cheaply; production behaviour such as exact timing and limits should still be confirmed against the real service.',
      ],
    },
    {
      heading: 'Visibility timeout: the acknowledgement mechanism',
      paragraphs: [
        'How does a queue know a worker finished? SQS uses **delete as acknowledgement**, with a safety timer. When a worker receives a message, SQS does not remove it. It **hides** it from other consumers for the **visibility timeout** (30 seconds by default). If the worker finishes, it calls `DeleteMessage` with the message\'s receipt handle and the message is gone for good. If the worker crashes, hangs or forgets, the timer expires, the message **becomes visible again**, and another worker receives it. This is the queue equivalent of an uncommitted Kafka offset: failure leads to redelivery, not loss.',
        'The test shows both halves with a two-second timeout. A message is sent and received by worker one. A second receive immediately afterwards returns **nothing**: the message is in flight, not missing. Worker one "crashes" without deleting. After three seconds, the same message is received again, and this time it is deleted; after another wait, the queue is empty and the message does not return. Notice the consequences: delivery is **at least once** (a worker that is slow but alive can have its message handed to another worker, so jobs must be **idempotent**), and the timeout must be **longer than the job takes**, or you create your own duplicates. For long jobs, extend the timeout while working (`ChangeMessageVisibility`).',
        'Use **long polling** (`WaitTimeSeconds` of up to 20) when receiving. A short poll returns immediately even when the queue is empty, costing a request each time; long polling holds the connection until a message arrives or the wait ends, reducing cost and latency. The helper in the repository uses a one second wait.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/queue/sqs.go',
          code: `// CreateWithDLQ creates a work queue whose messages move to a dead-letter queue after maxReceives deliveries.
func CreateWithDLQ(ctx context.Context, c *sqs.Client, name string, maxReceives, visibilitySecs int) (queueURL, dlqURL string, err error) {
	dlq, err := c.CreateQueue(ctx, &sqs.CreateQueueInput{QueueName: aws.String(name + "-dlq")})
	// ...read the DLQ's ARN with GetQueueAttributes...
	redrive := fmt.Sprintf(\`{"deadLetterTargetArn":%q,"maxReceiveCount":%d}\`, attrs.Attributes["QueueArn"], maxReceives)
	q, err := c.CreateQueue(ctx, &sqs.CreateQueueInput{
		QueueName: aws.String(name),
		Attributes: map[string]string{
			"VisibilityTimeout": strconv.Itoa(visibilitySecs), // hidden for this long after each receive
			"RedrivePolicy":     redrive,                      // after maxReceives deliveries, move to the DLQ
		},
	})
	// ...
}

// Delete acknowledges a message: it is the SQS equivalent of committing a Kafka offset.
func Delete(ctx context.Context, c *sqs.Client, url string, m *types.Message) error {
	_, err := c.DeleteMessage(ctx, &sqs.DeleteMessageInput{QueueUrl: aws.String(url), ReceiptHandle: m.ReceiptHandle})
	return err
}`,
        },
      ],
      walkthrough: {
        title: 'A poison message and the redrive policy',
        steps: [
          'The queue is created with `maxReceiveCount = 2` and a one second visibility timeout, with a dead-letter queue attached by its ARN in the `RedrivePolicy`.',
          'A message "poison" is sent. Worker A receives it (receive count 1), fails, and does **not** delete it. After one second it is visible again.',
          'Worker B receives it (receive count 2) and also fails and does not delete it.',
          'After the timeout, SQS sees that the message has already been received `maxReceiveCount` times, so instead of making it visible in the work queue it **moves it to the dead-letter queue**.',
          'The work queue is now empty. A separate consumer or a person reads the dead-letter queue and finds "poison" there, with the original body intact, ready to inspect and redrive after a fix.',
        ],
      },
    },
    {
      heading: 'Fan-out, ordering, and choosing the right tool',
      paragraphs: [
        '**SNS** (Simple Notification Service) is publish/subscribe: you publish one message to a **topic** and SNS delivers a copy to every subscriber. The classic AWS pattern is **SNS fan-out to SQS**: an `order-paid` topic with three subscribed queues (notifications, analytics, fraud). Each service reads its own queue at its own pace, with its own retries and dead-letter queue, and adding a fourth subscriber changes nothing for the producer. It gives each consumer queue-style simplicity while still letting several independent services see every event.',
        '**Standard** queues offer nearly unlimited throughput with at-least-once delivery and no ordering guarantee. **FIFO** queues add strict ordering **within a message group** (a group id works like a Kafka key) and **deduplication** (a duplicate with the same dedup id within five minutes is dropped), at a lower throughput limit. Use FIFO when per-entity order matters and volume is moderate; otherwise standard plus idempotent jobs is simpler and faster.',
        'So which tool for which job? **Kafka** when events are **facts that several consumers need, possibly replayed**, when ordering per key matters, and when volume is high: order paid, stock changed, the audit trail. **SQS** (or RabbitMQ) when you have **tasks for a pool of workers** with simple retry and dead-lettering and no replay: image resizing, email sending, report generation. A **database job table** (a `jobs` row with a status, claimed with `FOR UPDATE SKIP LOCKED`, as in the outbox relay) when volume is modest and you want the job to commit **atomically with your data**, with no extra infrastructure. Many systems use all three, each where it is cheapest to operate correctly.',
        'Whatever you choose, the rules from this phase carry over unchanged: **assume at-least-once delivery, make handlers idempotent, bound the retries, park what cannot succeed, and alert on the parked messages.** The tools differ in vocabulary (offset commit versus delete, rebalance versus visibility timeout, DLT versus DLQ); the discipline is identical.',
      ],
      callout: {
        tone: 'deep',
        title: 'Message size and the claim-check pattern',
        body: 'SQS limits a message to 256 KB, and Kafka brokers default to about 1 MB. For a large payload (an image, a long report) store the data in object storage and put only its key in the message. This claim-check pattern keeps queues fast and cheap, and it is exactly how the upload flow in the next phase works.',
      },
    },
  ],
  takeaways: [
    'A work queue models tasks for competing workers, each done once; Kafka models a replayable history of facts.',
    'SQS hides a received message for the visibility timeout; delete acknowledges it, and a crash or timeout makes it visible again (at-least-once).',
    'Set the visibility timeout longer than the job, extend it for long jobs, and use long polling to cut cost and latency.',
    'A redrive policy with maxReceiveCount moves a repeatedly failing message to a dead-letter queue, where it waits for inspection and redrive.',
    'Choose Kafka for shared, replayable events, SQS or RabbitMQ for worker tasks, and a SKIP LOCKED job table for modest volumes that must commit with your data; idempotent handlers apply to all three.',
  ],
  recall: [
    {
      prompt: 'What is the visibility timeout?',
      answer: 'The time a received message is hidden from other consumers. If the worker does not delete it in that time, it becomes visible and is delivered again.',
    },
    {
      prompt: 'How does a message reach the dead-letter queue?',
      answer: 'The work queue has a RedrivePolicy with a maxReceiveCount; once a message has been received that many times without being deleted, SQS moves it to the DLQ.',
    },
    {
      prompt: 'What does SNS fan-out to SQS give you?',
      answer: 'One published message is copied to several subscribed queues, so each service consumes at its own pace with its own retries and DLQ, and new subscribers need no producer change.',
    },
    {
      prompt: 'When would you pick Kafka over SQS?',
      answer: 'When events are shared facts several consumers need, ordering per key matters, volume is high, or you need to replay history; SQS suits independent worker tasks without replay.',
    },
  ],
  exercises: [
    {
      title: 'A worker loop that extends visibility for long jobs',
      prompt:
        'Write `Work(ctx, c, url string, visibilitySecs int, handle func(ctx, body string) error)` that receives one message at a time, runs `handle`, and **extends the message\'s visibility** (`ChangeMessageVisibility`) every `visibilitySecs/2` seconds while the handler runs, so a long job is not delivered to a second worker. It deletes the message only when the handler returns nil, and leaves it for redelivery when the handler errors. Test with a handler that takes longer than the visibility timeout and assert it is handled exactly once.',
      hints: [
        'Run a goroutine with a ticker that calls `ChangeMessageVisibility` with a fresh timeout; stop it with a context when the handler returns.',
        'Use a `sync.WaitGroup` or `done` channel so the extender has finished before you delete the message.',
        'In the test, use a visibility timeout of 2 seconds and a handler that sleeps 5; a second worker polling meanwhile must receive nothing.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/queue/worker.go',
          code: `// Work handles one message. While the handler runs, a heartbeat keeps the message hidden from other
// workers; on success the message is deleted, on error it is left to reappear.
func Work(ctx context.Context, c *sqs.Client, url string, visibilitySecs int, handle func(ctx context.Context, body string) error) error {
	m, err := Receive(ctx, c, url)
	if err != nil || m == nil {
		return err
	}
	hbCtx, stop := context.WithCancel(ctx)
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		t := time.NewTicker(time.Duration(visibilitySecs) * time.Second / 2)
		defer t.Stop()
		for {
			select {
			case <-hbCtx.Done():
				return
			case <-t.C:
				_, _ = c.ChangeMessageVisibility(hbCtx, &sqs.ChangeMessageVisibilityInput{
					QueueUrl: aws.String(url), ReceiptHandle: m.ReceiptHandle, VisibilityTimeout: int32(visibilitySecs),
				})
			}
		}
	}()
	err = handle(ctx, aws.ToString(m.Body))
	stop()
	<-finished
	if err != nil {
		return err // not deleted: it becomes visible again after the timeout
	}
	return Delete(ctx, c, url, m)
}`,
        },
      ],
      explanation:
        'The heartbeat resets the hiding timer every half period, so the message stays invisible for as long as the handler is alive. If the worker dies, the heartbeat dies with it and the message reappears after one timeout, which is the behaviour you want.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A work queue with a dead-letter queue in your marketplace (against Floci or real AWS), tests for hide-then-redeliver and for dead-lettering after two receives, and a written decision table assigning Kafka, SQS or a job table to six marketplace jobs.',
    minutes: 100,
    steps: [
      'Point the AWS SDK at the Floci endpoint with static test credentials and write `CreateWithDLQ`, `Send`, `Receive` (long polling) and `Delete`.',
      'Write the test: receive, see that a second receive is empty, wait out the visibility timeout, receive again, delete, and confirm the message does not return.',
      'Write the dead-letter test with `maxReceiveCount` 2 and assert the message appears in the DLQ with its original body.',
      'Write `DECISIONS.md`: for order-paid events, image resizing, receipt emails, the nightly sales report, stock reservation expiry and search indexing, say which tool you would use and why.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A worker receives an SQS message, then crashes before deleting it. What happens next?',
      [
        'The message is lost because the worker acknowledged receiving it',
        'The message becomes visible again after the visibility timeout',
        'The message is moved to the dead-letter queue immediately now',
        'The queue stops delivering messages until the worker restarts',
      ],
      1,
      'Delete is the acknowledgement. Without it the visibility timeout expires and another worker receives the message.',
    ),
    q(
      undefined,
      'A job takes 40 seconds and the visibility timeout is 30 seconds. What problem will occur?',
      [
        'SQS rejects the receive request with a configuration error',
        'The message is deleted automatically once the job completes',
        'A second worker may receive the message while the first works',
        'The message is moved to the dead-letter queue at once instead',
      ],
      2,
      'The message reappears after 30 seconds while the first worker is still busy, producing a duplicate. Extend visibility or lengthen the timeout.',
    ),
    q(
      undefined,
      'What makes a message move from the work queue to the dead-letter queue?',
      [
        'Its size exceeds the limit for messages in a standard queue',
        'It has been received maxReceiveCount times without a delete',
        'A consumer calls ChangeMessageVisibility with a zero timeout',
        'It has stayed in the queue longer than the visibility timeout',
      ],
      1,
      'The RedrivePolicy counts deliveries. After maxReceiveCount receives, the next time it would reappear SQS moves it to the DLQ.',
    ),
    q(
      'Spot the bug',
      'What delivery problem does this worker create?',
      [
        'It deletes the message before the handler has finished its work',
        'It uses long polling, which delays messages for twenty seconds',
        'It ignores the receipt handle returned by the receive call here',
        'It processes one message at a time instead of using a batch',
      ],
      0,
      'Deleting before handling turns at-least-once into at-most-once: a crash during the handler loses the job.',
      `m, _ := Receive(ctx, c, url)
Delete(ctx, c, url, m) // acknowledge first
if err := handle(ctx, *m.Body); err != nil {
	log.Println("failed", err)
}`,
    ),
    q(
      undefined,
      'Three services each need every "order paid" message and each wants its own retries and dead-letter queue. Which AWS pattern fits?',
      [
        'One SQS queue shared by all three competing consumers',
        'An SNS topic with one subscribed SQS queue per service',
        'A FIFO queue with three message groups for the services',
        'Three separate producers each sending to its own queue',
      ],
      1,
      'SNS fan-out copies each message to every subscribed queue, so each service consumes independently at its own pace.',
    ),
    q(
      undefined,
      'Which job is the best fit for a database job table claimed with FOR UPDATE SKIP LOCKED?',
      [
        'Streaming a million clicks per second to several analytics teams',
        'Sending a receipt email that must commit with the order itself',
        'Replaying the last month of order history into a new service',
        'Fanning out one event to twenty independent subscriber services',
      ],
      1,
      'Modest volume where the job must be created atomically with your data suits a job table; the others need a log or fan-out system.',
    ),
  ],
};
