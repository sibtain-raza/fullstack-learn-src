import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsSqsDlq: LessonSource = {
  id: 'aws-sqs-dlq',
  title: 'SQS queues, visibility timeouts and dead letters',
  level: 'Intermediate',
  summary:
    'How Amazon SQS delivers work to workers: at-least-once delivery, the visibility timeout, long polling, batches, and what to do with messages that keep failing.',
  objectives: [
    'Explain at-least-once delivery and why consumers must be idempotent',
    'Use the visibility timeout correctly and acknowledge only after the work succeeds',
    'Configure a dead-letter queue and a redrive policy',
    'Write a worker loop that handles failure, poison messages and batching',
  ],
  sections: [
    {
      heading: 'What SQS is for',
      paragraphs: [
        '**Amazon SQS** (Simple Queue Service) is a managed queue: producers send messages, and consumers receive and process them later. It is the standard way to take slow or bursty work off the request path on AWS, which is the pattern from the earlier asynchronous-communication lesson. There is nothing to run: no brokers to size or patch, and it scales from one message a day to very large volumes. A **standard** queue gives nearly unlimited throughput with **at-least-once** delivery and best-effort ordering; a **FIFO** queue gives strict ordering per message group and exactly-once processing within a deduplication window, at much lower throughput.',
        'Two facts shape everything. A message is **not removed when you receive it**; it stays in the queue, hidden, until you **delete** it. And **delivery is at-least-once**: the same message can be delivered twice (a worker crashes, a timeout expires, the service redelivers). So SQS gives you reliable work distribution if, and only if, your handler is **idempotent** (running it twice has the same effect as once), the lesson on idempotency keys applies directly. Other limits worth knowing: a message is at most **256 KB** (put large payloads in S3 and send the key), the default retention is **4 days** (configurable up to 14), and batch calls take at most **10** messages.',
      ],
    },
    {
      heading: 'Visibility timeout, long polling and acknowledgement',
      paragraphs: [
        'When a consumer **receives** a message, SQS starts the **visibility timeout** (default 30 seconds): the message becomes invisible to other consumers. If the consumer **deletes** the message before the timeout ends, the work is done. If it does not (it crashed, or is still working, or decided the work failed), the timeout expires and the message becomes **visible again** to be received by anyone. This is the whole retry mechanism: **no delete means retry**. It means **delete only after the work has succeeded**. Deleting first and processing second turns every crash into a lost message.',
        'The timeout must be **longer than your worst-case processing time**. Too short and a slow-but-healthy worker finds its message redelivered to another worker mid-job, so the work runs twice. Too long and a crashed worker delays the retry for that long. For variable jobs, extend the timeout while working (`changeMessageVisibility`) as a heartbeat. Each delivery increments the message\'s **ApproximateReceiveCount**, which tells a worker whether this is a first attempt or the fifth.',
        'Receive with **long polling** (`waitTimeSeconds` up to 20) instead of tight loops. A short poll returns immediately, usually empty, and you pay per request; a long poll waits until a message arrives or the time passes, which cuts empty responses, cost and latency. Send and delete in **batches of up to 10** to cut requests by an order of magnitude, and remember that a batch can **partly fail**: check the failed list in the response rather than assuming all ten succeeded.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Worker.java',
          code: `while (running) {
    var response = sqs.receiveMessage(b -> b.queueUrl(url)
        .maxNumberOfMessages(10).waitTimeSeconds(20));          // long polling
    for (Message m : response.messages()) {
        try {
            handler.handle(m.body());                           // must be idempotent
            sqs.deleteMessage(b -> b.queueUrl(url).receiptHandle(m.receiptHandle()));   // only after success
        } catch (Exception e) {
            log.warn("failed, will be retried after the visibility timeout", e);        // no delete = retry
        }
    }
}`,
        },
      ],
    },
    {
      heading: 'Poison messages and dead-letter queues',
      paragraphs: [
        'Some messages will never succeed: malformed JSON, a reference to a deleted record, a bug triggered by one input. Without a limit such a **poison message** is retried forever, burning capacity and hiding in the noise. A **dead-letter queue (DLQ)** is an ordinary queue where messages go after failing too many times. You attach it with a **redrive policy** on the source queue: `{"deadLetterTargetArn": "<dlq arn>", "maxReceiveCount": 5}`. When a message has been received more than `maxReceiveCount` times without being deleted, **SQS moves it to the DLQ automatically**. Create the DLQ first (it must be the same type as the source: standard or FIFO), and give it a long retention period so nothing expires before someone looks.',
        'A DLQ is only useful if someone **looks at it**. Put an **alarm** on its depth (any message in it is worth knowing about), keep the original payload and enough context (what failed, when) to debug, fix the bug or the data, and then **redrive** the messages back to the source queue (SQS offers a console and API redrive for this). Pick `maxReceiveCount` to match the failure type: 3 to 5 suits transient errors that clear quickly; a number that is too low sends healthy messages to the DLQ during a short outage of a dependency.',
        'A note on the emulator: real SQS performs this move for you from the redrive policy. The local emulator used in this track stores the policy but does **not** perform the move (its receive count simply keeps rising), so in the lab your worker checks the receive count and sends exhausted messages to the DLQ itself. That is also a legitimate pattern when you want to attach your own error details to the dead letter, but remember that on real AWS you get the behaviour for free from the policy. Knowing where an emulator differs from the real service is part of using one well.',
      ],
      walkthrough: {
        title: 'A poison message travels to the dead-letter queue',
        steps: [
          'The queue has a visibility timeout of 30 s and a redrive policy with `maxReceiveCount = 3`. A producer sends `{"orderId": 999}`, but order 999 does not exist.',
          '**Delivery 1**: a worker receives it (receive count 1), fails with "order not found", and does not delete it. After 30 s it is visible again.',
          '**Delivery 2**: another worker receives it (count 2) and fails the same way. Nothing is deleted.',
          '**Delivery 3**: count 3. It fails again. Because the count has now reached the maximum, the message will not be offered a fourth time.',
          '**Parked**: SQS moves it to the DLQ (on real AWS, automatically; in the lab, your worker does it). The source queue is clean, other messages flowed past throughout, and an alarm on the DLQ depth notifies the team.',
          'An engineer finds that the order was deleted by a bug in another service, fixes the data, and **redrives** the message. This time the worker succeeds and deletes it. The whole episode cost three wasted attempts, not an outage.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Delete after success, never before',
        body: 'Deleting a message at the start of processing converts every crash into data loss. Delete only when the work is durably done, and make the handler idempotent for the duplicate deliveries that will happen.',
      },
    },
  ],
  takeaways: [
    'SQS delivers at-least-once: duplicates happen, so handlers must be idempotent.',
    'A received message is hidden for the visibility timeout; delete it after success, and no delete means retry.',
    'Set the visibility timeout above the worst-case processing time, and extend it for long jobs.',
    'Use long polling and batches of up to 10; check batch results for partial failures.',
    'A DLQ plus a redrive policy (deadLetterTargetArn, maxReceiveCount) parks poison messages; alarm on it and redrive after fixing.',
    'Messages are at most 256 KB with 4 days default retention; send large payloads via S3.',
  ],
  exercises: [
    {
      title: 'Debug the duplicate emails',
      prompt:
        'Customers report receiving the same confirmation email two or three times. The worker sends the email, then deletes the message. Sending takes up to 40 seconds under load, and the queue uses the default 30-second visibility timeout. Explain the cause and give two fixes, one for the timeout and one for the handler. Also say what you would put in place so a message that can never succeed does not loop forever. Then run the lab.',
      hints: [
        'What happens to the message at second 31 while the worker is still sending?',
        'If duplicates are unavoidable, what must the handler do?',
        'Which SQS feature stops infinite retries?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Cause:   sending can take 40 s but the message becomes visible again after 30 s, so a second worker receives it
         while the first is still working: the email is sent twice (or three times).
Fix 1:   visibility timeout above worst-case processing (for example 120 s), or extend it with changeMessageVisibility
         while working.
Fix 2:   make the handler idempotent: record "email sent for order X" (unique key) before or atomically with sending,
         and skip when it already exists.
Poison:  a dead-letter queue with maxReceiveCount of about 5, an alarm on the DLQ depth, and a redrive after fixing.`,
        },
      ],
      explanation:
        'At-least-once delivery makes duplicates a certainty over time. The timeout fix reduces them; idempotency makes the remainder harmless.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A work queue on SQS with a dead-letter queue: create both with a redrive policy, send singly and in batches, receive with long polling and the receive count, run a worker loop that acknowledges only on success, and park poison messages.',
    minutes: 55,
    steps: [
      'Start the emulator, then run `./lab aws-sqs-dlq`. Each test creates its own uniquely named queues and deletes them afterwards.',
      '`create()` makes the DLQ first, reads its ARN, then creates the main queue with a visibility timeout and a `RedrivePolicy` (note the real key name is `deadLetterTargetArn`). `sendAll` splits into batches of 10.',
      '`receive(waitSeconds)` returns the body, the receipt handle and the receive count (ask for the `ApproximateReceiveCount` system attribute). `ack` deletes by receipt handle.',
      '`work(max, handler)` acknowledges only when the handler returns true. A failing handler leaves the message to reappear; once its receive count reaches `maxReceiveCount`, the worker sends it to the DLQ and acknowledges the original. Some tests wait a few seconds for the visibility timeout, so be patient.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Messages are sometimes lost when a worker crashes. What is the flaw in this worker?',
      [
        'It uses long polling to receive',
        'It deletes before the work is done',
        'It receives one message at a time',
        'It does not use a FIFO queue',
      ],
      1,
      'Deleting first means a crash during processing leaves nothing to retry: the message is gone. Delete only after the work has succeeded, so a crash leaves the message to reappear.',
      `Message m = receiveOne();
sqs.deleteMessage(b -> b.queueUrl(url).receiptHandle(m.receiptHandle()));
process(m.body());          // a crash here loses the message`,
    ),
    q(
      'Which is better',
      'A job takes up to 90 seconds. The visibility timeout is 30 seconds. What is the best fix?',
      [
        'Raise the timeout above 90 seconds',
        'Delete the message at the start',
        'Lower the timeout to 5 seconds',
        'Switch to long polling for receives',
      ],
      0,
      'The message must stay hidden for longer than the job runs, otherwise another worker receives it mid-job. Deleting early loses work on a crash, and shorter timeouts make duplicates worse.',
    ),
    q(
      'Predict the output',
      'A redrive policy has maxReceiveCount 3 and a message always fails. After the third failed delivery, where does the message end up on real SQS?',
      [
        'Back in the source queue',
        'In the dead-letter queue',
        'Deleted without a trace',
        'In the next batch received',
      ],
      1,
      'Once a message has been received maxReceiveCount times without being deleted, SQS moves it to the DLQ. That keeps a poison message from looping forever.',
    ),
    q(
      undefined,
      'Why must SQS message handlers be idempotent?',
      [
        'Messages are encrypted twice',
        'Delivery is at-least-once',
        'FIFO queues repeat each message',
        'Batches always fail partially',
      ],
      1,
      'A crash, an expired timeout or an internal redelivery can hand the same message to a worker more than once. An idempotent handler makes repeats harmless.',
    ),
    q(
      undefined,
      'What is the benefit of long polling with waitTimeSeconds set to 20?',
      [
        'It fetches larger messages',
        'It cuts empty responses and cost',
        'It guarantees strict ordering',
        'It deletes messages automatically',
      ],
      1,
      'The call waits for a message to arrive instead of returning empty at once, so you make far fewer requests, pay less and see new messages quickly.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the visibility timeout and the rule about deleting.',
      answer:
        'A received message stays in the queue but is hidden for the visibility timeout. Deleting it before the timeout ends completes the work; not deleting makes it visible again for retry. So delete only after the work succeeds; set the timeout above the worst-case processing time (or extend it) to avoid duplicates; each delivery bumps ApproximateReceiveCount.',
    },
    {
      prompt: 'How do dead-letter queues work and how should you operate them?',
      answer:
        'A redrive policy on the source queue ({"deadLetterTargetArn": arn, "maxReceiveCount": n}) makes SQS move a message to the DLQ after n receives without a delete. Create the DLQ first with long retention, alarm on its depth, inspect and fix the cause, then redrive the messages. (The local emulator does not move them, so the lab worker does it by checking the receive count.)',
    },
    {
      prompt: 'List the SQS facts and limits a worker design must respect.',
      answer:
        'At-least-once delivery so handlers are idempotent; standard versus FIFO (ordering and throughput trade-off); 256 KB messages (use S3 for large payloads); 4-day default retention up to 14; batches of up to 10 that can partly fail; long polling up to 20 seconds to cut cost and latency.',
    },
  ],
};
