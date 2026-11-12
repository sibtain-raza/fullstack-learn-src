import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsSnsFanout: LessonSource = {
  id: 'aws-sns-fanout',
  title: 'SNS topics and fan-out to queues',
  level: 'Intermediate',
  summary:
    'Publish one event and let many independent consumers react: SNS topics, SQS subscriptions, raw message delivery and filter policies, and how this differs from a log like Kafka.',
  objectives: [
    'Explain publish/subscribe and when to put a queue behind each subscriber',
    'Wire an SNS topic to several SQS queues, including the queue access policy',
    'Use raw message delivery and filter policies',
    'Contrast SNS fan-out with a replayable log such as Kafka',
  ],
  sections: [
    {
      heading: 'One event, many reactions',
      paragraphs: [
        'When an order is placed, several things must happen: the warehouse prepares a shipment, billing charges the card, an email is sent, analytics records it. If the order service calls each of them directly, it must know every consumer, it is slowed by the slowest, and adding a new consumer means changing the order service. **Publish/subscribe** reverses this: the order service **publishes an event** ("order created") to a **topic**, and any number of **subscribers** receive a copy. The publisher does not know who is listening, and a new consumer is added without touching it. This is the loose coupling that the architecture track recommended for event-driven systems.',
        '**Amazon SNS** (Simple Notification Service) is AWS\'s managed topic. Subscribers can be SQS queues, Lambda functions, HTTP endpoints, email and SMS. SNS **pushes** each published message to every subscription and does **not store it for later**: if a subscriber is unreachable, SNS retries according to its delivery policy and then gives up (or sends it to a subscription DLQ). That is fine for notifications and a poor fit for work that must never be lost, which is why the dominant pattern puts a **queue behind each subscriber**.',
      ],
    },
    {
      heading: 'The SNS plus SQS fan-out pattern',
      paragraphs: [
        'In the **fan-out pattern**, the topic delivers to several **SQS queues**, one per consuming service: `billing-queue`, `shipping-queue`, `email-queue`. Each service reads from its own queue at its own pace. This gives each consumer **durability** (messages wait in its queue while the service is down or slow), **independent retries and its own dead-letter queue**, independent scaling of workers, and **isolation** (a broken consumer fills only its own queue). SNS provides the one-to-many copy; SQS provides the buffering. It is the standard way to build event-driven systems on AWS without running a broker.',
        'Three configuration details matter. First, the **queue access policy**: an SQS queue refuses messages from strangers, so you must attach a policy to each queue allowing `sqs:SendMessage` from the topic (a condition `ArnEquals aws:SourceArn` with the topic ARN). A missing policy is the most common reason "nothing arrives". Second, **raw message delivery**: by default SNS wraps your message in a JSON envelope (with `Type`, `TopicArn`, `Message` as an escaped string and a signature). Turning on `RawMessageDelivery` for the subscription delivers just your message text, which is almost always what a consumer wants. Third, **filter policies**: a subscription can declare a JSON filter on **message attributes**, for example `{"eventType": ["order.created"]}`. SNS then delivers to that subscriber only the messages whose attributes match, so a consumer interested in one event type does not receive, pay to read and discard all the others.',
        'Filtering is on **attributes, not on the body**: the publisher must set the `eventType` message attribute for the filter to have anything to match (a message without the attribute matches no filter that requires it). Design a small, stable vocabulary of event types and attributes, as it becomes a contract between teams. Remember the delivery semantics: like SQS, fan-out is **at-least-once**, so each consumer must be idempotent, and **ordering across subscribers is not guaranteed** (use SNS FIFO topics with FIFO queues when order per key matters).',
      ],
      code: [
        {
          lang: 'java',
          file: 'FanOut.java',
          code: `// 1. let the topic write to the queue
String policy = """
  {"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":"*",
   "Action":"sqs:SendMessage","Resource":"%s",
   "Condition":{"ArnEquals":{"aws:SourceArn":"%s"}}}]}""".formatted(queueArn, topicArn);
sqs.setQueueAttributes(b -> b.queueUrl(queueUrl).attributes(Map.of(QueueAttributeName.POLICY, policy)));

// 2. subscribe, deliver the plain message, and only for the wanted event types
sns.subscribe(b -> b.topicArn(topicArn).protocol("sqs").endpoint(queueArn).attributes(Map.of(
    "RawMessageDelivery", "true",
    "FilterPolicy", "{\\"eventType\\":[\\"order.created\\"]}")));

// 3. publish with the attribute the filter looks at
sns.publish(b -> b.topicArn(topicArn).message(json).messageAttributes(Map.of("eventType",
    MessageAttributeValue.builder().dataType("String").stringValue("order.created").build())));`,
        },
      ],
    },
    {
      heading: 'SNS fan-out versus a log like Kafka',
      paragraphs: [
        'Both distribute events to many consumers, but they are different tools. **SNS plus SQS** is a **push of copies into queues**: each message is delivered once per subscriber and deleted when consumed; there is **no replay** and a subscriber added later sees only new events. It needs no capacity planning, and it suits independent workflows with modest per-message work. **Kafka** is a **replayable log**: events are retained for days or forever, each consumer group tracks its own position and can **rewind** to reprocess history, and ordering per partition is strict. It suits event sourcing, stream processing and cases where a new consumer must read history, at the cost of running and sizing a cluster (or paying for a managed one).',
        'A practical rule: if consumers are separate tasks that each need "do this when X happens" with retries and a DLQ, fan-out is simple and enough. If you need replay, very high throughput, or stream processing across events, use a log. Many systems use both. Also know **EventBridge**, AWS\'s event bus with richer content-based routing rules and many AWS-service and SaaS sources, which suits event routing between services and accounts; SNS remains the lighter, faster-to-set-up topic.',
      ],
      walkthrough: {
        title: 'One order event reaches three services',
        steps: [
          'Three queues exist: `billing`, `shipping` and `email`. All are subscribed to the `orders` topic with **raw delivery**. `shipping` and `email` have filter policies for `order.created`; `billing` has none, because it must see created and cancelled orders.',
          'The order service publishes `{"orderId": 17}` with the attribute `eventType = order.created`. It then returns to the customer. It has no idea how many consumers exist.',
          'SNS evaluates each subscription. **billing** (no filter) gets a copy, **shipping** matches the filter and gets a copy, **email** matches and gets a copy. Each queue holds the plain JSON text.',
          'Later the service publishes `eventType = order.cancelled`. `billing` receives it (to refund); `shipping` and `email` do **not**, because their filters do not match. Their workers are never woken for it.',
          'The email service is down for an hour. Its queue simply grows; when it returns it drains the backlog. Billing and shipping were unaffected throughout.',
          'A new analytics service is added: create its queue, attach the policy, subscribe it. Nothing changes in the order service. It sees events **from now on**, not the past, because a topic is not a log.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'If nothing arrives, check the policy first',
        body: 'The usual culprits for a silent fan-out are a missing queue access policy, a filter policy that expects an attribute the publisher never sets, and forgetting that a queue subscribed after the publish will not receive the earlier messages.',
      },
    },
  ],
  takeaways: [
    'Publish/subscribe decouples the publisher from its consumers: it publishes an event and does not know who listens.',
    'SNS pushes copies to subscribers and does not store messages, so put an SQS queue behind each important subscriber.',
    'Each queue needs an access policy allowing the topic to send to it; a missing policy is the classic silent failure.',
    'Raw message delivery removes the SNS envelope; filter policies match message attributes, not the body.',
    'Fan-out is at-least-once and unordered across subscribers: consumers must be idempotent.',
    'A topic is not a log: late subscribers miss earlier events. Use Kafka when replay or stream processing is needed.',
  ],
  exercises: [
    {
      title: 'Design the notifications',
      prompt:
        'A marketplace publishes `order.created`, `order.shipped` and `order.cancelled`. Five services care: billing (all three), warehouse (created and cancelled), customer emails (created and shipped), a fraud service (created only, and it must be able to re-read yesterday\'s events when its model changes), and analytics (everything, but it can be offline for hours). Decide for each whether SNS fan-out is enough, which filter it uses, and where fan-out is the wrong tool. Then run the lab.',
      hints: [
        'Filter policies list the event types a subscriber wants.',
        'Which requirement says "replay"?',
        'What happens to an event while a subscriber is offline?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `billing:    queue, no filter (all three event types).
warehouse:  queue, filter {"eventType":["order.created","order.cancelled"]}.
emails:     queue, filter {"eventType":["order.created","order.shipped"]}.
analytics:  queue, no filter; the queue buffers events while it is offline (messages retained up to the queue's retention).
fraud:      fan-out is the wrong tool for the replay requirement. A topic keeps nothing, and queues delete consumed messages.
            Publish events to a replayable log too (Kafka, or archive events to S3 and reprocess) so the model can re-read history.
Each queue gets its own DLQ; every consumer is idempotent.`,
        },
      ],
      explanation:
        'Fan-out covers "react to new events with buffering and retries". The moment someone needs history, you need a log or an archive.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'An event bus on SNS and SQS: create a topic, subscribe queues with the access policy, raw delivery and optional filter policies, publish events with an eventType attribute, and drain queues to see who received what.',
    minutes: 45,
    steps: [
      'Start the emulator and run `./lab aws-sns-fanout`. Every test uses its own topic and queues, removed afterwards.',
      '`createTopic()` returns the ARN and may be called twice. `subscribeQueue(name, eventTypes)` creates the queue, sets the `Policy` attribute allowing the topic to send, then subscribes with `RawMessageDelivery=true` and, when the list is not empty, a `FilterPolicy` like `{"eventType":["a","b"]}`.',
      '`publish(message, eventType)` sets a String message attribute called `eventType`. Filtering only works if you set it.',
      '`drain(queueUrl, waitSeconds)` reads up to 10 messages at a time, deletes what it read and stops when a poll returns nothing. The tests check fan-out to every queue, raw bodies, filtering, and that a late subscriber misses earlier events.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Billing must never miss an order event even if its service is down for an hour. How should it subscribe?',
      [
        'Directly over an HTTP endpoint',
        'Through its own SQS queue',
        'By polling the order database',
        'With an email subscription',
      ],
      1,
      'SNS does not store messages. A queue behind the subscription buffers events while the service is down, and gives it its own retries and dead-letter queue.',
    ),
    q(
      'Spot the bug',
      'The queue is subscribed to the topic, the publisher succeeds, but the queue stays empty. The subscription code is below. What is missing?',
      [
        'A larger visibility timeout',
        'An access policy on the queue',
        'A FIFO topic for ordering',
        'The queue name in the topic',
      ],
      1,
      'SQS rejects messages from principals the queue does not allow. The queue needs a policy permitting sqs:SendMessage from the topic ARN.',
      `String queueArn = queueArn(queueUrl);
sns.subscribe(b -> b.topicArn(topicArn).protocol("sqs").endpoint(queueArn));
// no setQueueAttributes(... POLICY ...) call anywhere`,
    ),
    q(
      'Predict the output',
      'A subscription has the filter {"eventType":["order.created"]}. A publisher sends a message with no eventType attribute. What does the subscriber receive?',
      [
        'The message is delivered',
        'The message is dropped for it',
        'An error to the publisher',
        'The message with a default',
      ],
      1,
      'Filter policies match message attributes. A message lacking the required attribute does not match, so that subscription does not receive it.',
    ),
    q(
      undefined,
      'A new service subscribes to a topic today. What does it receive?',
      [
        'Events from the last 24 hours',
        'Only events published afterwards',
        'Every event ever published',
        'Whatever other queues still hold',
      ],
      1,
      'A topic does not retain messages, so a new subscription sees only new events. For history you need a log such as Kafka or an archive.',
    ),
    q(
      undefined,
      'What does RawMessageDelivery change for an SQS subscriber?',
      [
        'It makes delivery exactly once',
        'The queue gets the plain message',
        'It encrypts the message body',
        'It orders messages per publisher',
      ],
      1,
      'By default SNS wraps the message in a JSON envelope with metadata and a signature. Raw delivery sends only your message text, so consumers parse their own payload directly.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe the SNS plus SQS fan-out pattern and why a queue sits behind each subscriber.',
      answer:
        'The publisher sends an event to an SNS topic; SNS pushes a copy to each subscription, typically one SQS queue per consuming service. SNS stores nothing, so the queue provides durability while a consumer is down or slow, its own retries and DLQ, independent scaling and isolation. New consumers are added without changing the publisher.',
    },
    {
      prompt: 'List the three configuration details of an SNS-to-SQS subscription.',
      answer:
        'A queue access policy allowing sqs:SendMessage from the topic ARN (otherwise nothing arrives); RawMessageDelivery=true so the queue gets the plain message instead of an SNS envelope; and an optional FilterPolicy on message attributes (for example eventType), which only works if the publisher sets that attribute.',
    },
    {
      prompt: 'Compare SNS fan-out with Kafka.',
      answer:
        'SNS plus SQS pushes copies into queues that delete messages when consumed: simple, managed, buffered with retries, but no replay and late subscribers miss history. Kafka is a retained, replayable log with per-partition ordering and consumer positions, suited to replay, stream processing and high throughput, at the cost of running a cluster. Use fan-out for independent reactions, a log when history matters; EventBridge adds content-based routing.',
    },
  ],
};
