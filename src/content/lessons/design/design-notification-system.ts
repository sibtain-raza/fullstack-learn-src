import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designNotificationSystem: LessonSource = {
  id: 'design-notification-system',
  title: 'Worked design: a notification system (push, email and SMS at scale)',
  level: 'Advanced',
  summary:
    'A complete system design for sending millions of notifications through several channels: requirements and numbers, the pipeline of API, queue, workers and providers, user preferences and rate limits, deduplication and idempotency, retries with dead letters and provider failover, scheduled and bulk sends, and what to measure.',
  objectives: [
    'Scope a notification system, estimate its throughput and size its queues',
    'Design the pipeline from a trigger event to a delivered message across channels',
    'Handle preferences, deduplication, retries, provider failure and scheduling correctly',
    'Explain the trade-offs between at-least-once delivery, duplicates and ordering',
  ],
  designFirst:
    'Before reading on, spend ten minutes sketching your own design. A product with 50 million users must send order updates, password resets, marketing campaigns and security alerts by push, email and SMS. List the main components, what happens when the email provider is down, how you avoid sending the same message twice, and how a user opts out of marketing but still gets password resets. Then compare with the design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** Other services call the system to send a notification to a user through one or more **channels** (mobile push, email, SMS, optionally in-app). It supports **transactional** messages that must arrive quickly (password reset, payment receipt, one-time codes), **marketing** messages sent in bulk to a segment, and **scheduled** messages ("remind me at 9 a.m. local time"). Users have **preferences** per channel and category and can opt out of marketing, and the system respects **quiet hours** and legal rules. It records the **status** of each message (queued, sent, delivered, failed, opened). Out of scope: designing the push gateways or email servers themselves (we integrate with providers such as APNs and FCM for push, SES or SendGrid for email, Twilio for SMS), and rich-content authoring.',
        '**Non-functional requirements.** **Transactional messages are time-critical**: a one-time code that arrives after five minutes is a failure, so latency for that class is seconds. The system must be **highly available** and must **never lose** a notification once accepted, but it may deliver one **twice** in rare failures (at-least-once), so deduplication is designed in. Marketing can tolerate delay, but must **not starve** transactional traffic. Providers fail and throttle, so the design must degrade gracefully.',
        '**Numbers.** Say 50 million users, with 5 notifications per user per day on average, which is 250 million a day, or about **2,900 per second** on average. Traffic is bursty: a marketing campaign to 10 million users, sent over 30 minutes, is about **5,500 per second** on top of the baseline, and a peak event such as a flash sale can multiply the rate by 5 to 10. Plan for a **peak of about 30,000 per second** and assume that each notification generates a few more events (status updates). A notification record of 1 KB stored for 90 days is 250 million × 1 KB × 90 = about **22 TB**, which means the log needs partitioning and expiry, not one database table. Providers are the real limit: each enforces its own rate limits, so we shape traffic **to them**, not just from our side.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'The core idea is to **decouple accepting a request from delivering it**, with durable queues between stages, so that a slow provider never blocks the callers and bursts are absorbed. The flow is: **(1) Notification API**: a service validates the request (who, which template, which category, which channels, payload, an idempotency key) and returns **202 Accepted** with an id; it does little else. **(2) Preference and policy service**: for each target user, it decides which channels are allowed (opt-outs, quiet hours, frequency caps, legal consent) and renders the message from a **template** with the user\'s locale. **(3) Message queues** separated by channel and by priority. **(4) Channel workers**: a worker pool per channel that sends through the provider and records the result. **(5) Providers and gateways**. **(6) Status store and webhooks**: providers call back with delivery receipts and bounces, which update the status. **(7) Scheduler** that holds delayed messages until their time.',
        '**Separate queues per channel and per priority.** If email shares a queue with SMS, a slow or failing email provider backs up and delays one-time SMS codes. So each channel has its own queue and worker pool, and within a channel there are **priority lanes**: a high-priority queue (security codes, payment alerts) served first and sized generously, and a low-priority queue for marketing, rate-limited so a campaign cannot starve the rest. This is the bulkhead idea from the building-for-scale lesson, applied to messaging. Kafka (partitioned by user id, which keeps one user\'s messages in order) or SQS (simple, with dead-letter support) both fit, and the Kafka and SQS lessons explain the trade-off.',
        '**Fan-out for campaigns.** A marketing send to a segment of 10 million users is not one API call per user. The campaign service reads the segment from the user store in **pages**, and enqueues a message per user at a controlled rate (so the queues and providers are not flooded), recording its progress so that a crash resumes from the last page instead of restarting or skipping. Each enqueued item carries an idempotency key made from the campaign id and the user id, so a resumed run does not double-send.',
        '**Data model.** A `notifications` table (or wide-column store) keyed by `notification_id`, with `user_id`, channel, category, status, timestamps, provider id and an error code, partitioned by time and expired after the retention period. A `user_preferences` table keyed by user id (channel and category opt-ins, quiet hours, time zone, device tokens, locale), read through a **cache**, because every send consults it. A `templates` store with versions per locale. And a **dedup store**: a short-lived key per idempotency key, in Redis or a unique index, as described below.',
      ],
      code: [
        {
          lang: 'java',
          file: 'NotificationFlow.java',
          code: `// 1. API: accept fast, durable, idempotent. Do NOT call providers here.
@PostMapping("/v1/notifications")
ResponseEntity<Accepted> send(@RequestHeader("Idempotency-Key") String key, @RequestBody SendRequest req) {
  if (!dedup.firstTime("api:" + key, Duration.ofHours(24))) {             // same request retried by the caller: do nothing new
    return ResponseEntity.accepted().body(store.findAcceptedByKey(key));
  }
  Notification n = store.save(Notification.queued(req, key));              // durable before we answer
  intake.publish(new NotificationRequested(n.id(), n.userId(), n.category(), n.priority()));
  return ResponseEntity.accepted().body(new Accepted(n.id()));             // 202: accepted, not delivered
}

// 2. Policy: decide channels from preferences, quiet hours and caps. Transactional categories bypass marketing opt-outs.
@KafkaListener(topics = "notification-requested")
void route(NotificationRequested e) {
  Preferences p = preferences.get(e.userId());                             // cached
  for (Channel c : p.allowedChannels(e.category(), clock.now())) {
    if (rateLimiter.tryAcquire("user:" + e.userId() + ":" + c.name())) {   // frequency cap per user and channel
      Rendered msg = templates.render(e.category(), c, p.locale(), e.payload());
      queues.send(c, e.priority(), new SendTask(e.id(), c, msg, p.addressFor(c)));
    } else {
      store.markSuppressed(e.id(), c, "frequency_cap");
    }
  }
}

// 3. Worker: provider call with dedup, retry, failover. At-least-once, so the send itself must be idempotent.
@KafkaListener(topics = "send-email-high")
void sendEmail(SendTask t, Acknowledgment ack) {
  if (!dedup.firstTime("send:" + t.notificationId() + ":email", Duration.ofDays(2))) { ack.acknowledge(); return; }   // already sent
  try {
    String providerId = providers.email().send(t.address(), t.message(), t.notificationId());        // idempotency token to the provider too
    store.markSent(t.notificationId(), "email", providerId);
    ack.acknowledge();
  } catch (TransientProviderException e) {
    dedup.forget("send:" + t.notificationId() + ":email");                                           // allow the retry
    retryQueue.sendWithDelay(t, backoffFor(t.attempt()), t.attempt() + 1);                           // exponential backoff + jitter
    ack.acknowledge();
  } catch (PermanentProviderException e) {                                                           // bad address, blocked
    store.markFailed(t.notificationId(), "email", e.code());
    ack.acknowledge();                                                                               // do not retry forever
  }
}`,
        },
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Duplicates and idempotency.** Queues give at-least-once delivery, so a worker can crash after sending an email but before acknowledging, and the message is redelivered. A user receiving the same "your code is 123456" twice is annoying; receiving the same charge notification ten times erodes trust. Defend in layers. The **API** takes an idempotency key from the caller so a retried request does not create a second notification. The **worker** checks a **dedup key** (`notification id + channel`) in Redis with an expiry, or inserts it into a table with a unique constraint, **before** sending, and some providers accept their own idempotency token so that even a crash between send and record cannot double-send. There remains a tiny window where a crash after sending, and before recording, causes one repeat. That is the honest trade-off: choose **at-least-once with deduplication** over at-most-once, because losing a password reset is worse than rarely sending it twice. The kafka-delivery lesson covers the same trade-off.',
        '**Retries, failure and provider failover.** Distinguish **transient** errors (timeout, 429, 503), which are retried with **exponential backoff and jitter** and a retry cap, from **permanent** ones (invalid address, user blocked us), which are marked failed without retrying. Retries go through a delay queue so that a stuck message does not block the main queue, and after the cap, the message goes to a **dead-letter queue** for inspection and replay. Providers go down, so keep a **second provider** per channel (SES and SendGrid for email) behind a **circuit breaker**: after repeated failures to the primary, the breaker opens and traffic shifts to the secondary, probing the primary until it recovers (the resilience lesson). Watch **provider rate limits**: a token bucket per provider account ensures that we throttle ourselves, and a 429 triggers backoff, instead of getting the account suspended.',
        '**Preferences, consent and priority.** Every send checks preferences, but **category** decides how: marketing requires opt-in and honours unsubscribe and quiet hours, while transactional and security messages (password reset, fraud alert) are **not** blocked by marketing opt-outs, though they may respect channel choice. Model this explicitly as a category with a policy, not a boolean. Unsubscribe links must work immediately, and legal rules (GDPR consent, CAN-SPAM, TCPA for SMS) may require records of consent, so store the consent history. Keep **frequency caps** per user (no more than N marketing messages a day) so that campaigns do not collide, and a global **kill switch** per campaign for when something goes wrong.',
        '**Scheduling and time zones.** "Send at 9 a.m. local time" needs the user\'s **time zone** and a scheduler that scales to millions of timers. Do not hold millions of in-memory timers: store scheduled items in a table or sorted structure keyed by fire time (a Redis sorted set scored by timestamp, or a database index on `send_at`), and have a scheduler poll the next small window every few seconds and enqueue due items, with leasing so that several scheduler instances do not double-enqueue. Daylight-saving transitions and the "a day is not 24 hours" rules of the dates lesson apply, so compute the instant from the local time in the user\'s zone at send time.',
        '**Ordering and device tokens.** Strict global ordering is not needed, but one user\'s messages in sequence matter somewhat ("order shipped" before "order delivered"). Partitioning the Kafka topic by user id keeps a user\'s messages in order within a channel, at the cost of one hot partition for a heavy user. Push needs **device tokens**: store several per user, remove tokens when the provider reports them invalid (uninstalled app), and de-duplicate across devices if the product requires it. Finally, **delivery receipts** arrive asynchronously from providers by webhook; verify the signature, make the handler idempotent (receipts repeat), and update the status, since "sent" only means the provider accepted it.',
      ],
      walkthrough: {
        title: 'A one-time login code during an email provider outage',
        steps: [
          'The user taps "Log in". The auth service calls `POST /v1/notifications` with category `security`, priority high, and an idempotency key made from the login attempt id. The API stores the notification as `queued`, publishes the request, and answers **202** in a few milliseconds.',
          'The policy service reads the user\'s preferences from cache. The `security` category bypasses marketing opt-outs and quiet hours, and the user allows SMS and email. It renders the localised template for each channel and puts a `SendTask` on the **high-priority** SMS queue and the **high-priority** email queue.',
          'The SMS worker takes its task, writes the dedup key `n42:sms` (first time, so it proceeds), calls the SMS provider and gets an accepted response. The notification is marked `sent` for SMS and the code arrives on the phone in two seconds.',
          'The email worker calls the primary email provider, which is down: connection timeouts. The circuit breaker counts failures, trips after five, and the worker retries the task through the **secondary provider**. The task is marked `sent` via the secondary, and the dedup key prevents any double send if the first attempt had in fact gone through.',
          'Meanwhile a marketing campaign of 8 million emails is running on the **low-priority** queue. Because it has separate queues and workers, and a rate limit, the outage and the campaign backlog never delay the login code. Once the breaker closes, the campaign continues through the primary provider.',
          'Minutes later the providers send **delivery receipts** by webhook. The handler verifies the signature, updates the status to `delivered` idempotently, and drops a receipt that arrives twice. The dashboard shows queue depth, send latency and error rates per channel and provider, and an alert would page if the high-priority queue age exceeded ten seconds.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Scaling.** Every stage scales horizontally. The API is stateless behind a load balancer. The queues are partitioned and add partitions as volume grows. Workers scale on **queue depth and age** (autoscale on lag, not CPU). The preference store is read-heavy, so it sits behind a cache with short invalidation on change, and the notification log is partitioned by time and user and moves to cheaper storage after a few weeks. Campaign fan-out is the burstiest part, so it is **rate-shaped** deliberately, spreading 10 million sends over the allowed window instead of at the speed of the database read.',
        '**Failure modes.** A worker crash is covered by redelivery and dedup. A queue outage means the API cannot accept, so keep the intake queue highly available (a managed service with multiple zones), and consider writing to a **transactional outbox** in the API\'s database, so that a notification is never lost between the database write and the publish. A provider outage is covered by failover. A bug that sends the wrong message to millions is the worst case, so campaigns need a **dry run, a small canary segment, a kill switch**, and a hard cap on send rate. A poison message that crashes workers goes to the dead-letter queue after the retry cap instead of blocking its partition.',
        '**What to measure.** Track the **time from accept to provider** per channel and priority (an SLO such as 99% of high-priority messages sent within 10 seconds), queue depth and **oldest message age** (the best single health signal), the send success rate per provider, retry and dead-letter counts, duplicates detected, bounce and complaint rates (high rates damage your sender reputation and can get email blocked), and delivery rates from receipts. Alert on the age of the high-priority queue and on provider error rates, with the burn-rate approach of the incident lesson.',
        '**Security and trust.** Rate-limit the API per caller so one service cannot spam users, authenticate internal callers, never put secrets or full personal data in a notification payload or log, protect unsubscribe and webhook endpoints with signed tokens, and be careful that notification content cannot be used for phishing (links should go to your own domain). End the interview answer by naming what you simplified, such as a single region and a basic template system, and what you would add next, such as multi-region failover and A/B testing of campaigns.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'This design follows the notification chapter of Alex Xu\'s *System Design Interview*, and the system-design-primer\'s sections on asynchronism, queues and back pressure. For provider specifics, read the [Amazon SES sending limits and reputation guide](https://docs.aws.amazon.com/ses/latest/dg/sending-email.html), the [Firebase Cloud Messaging documentation](https://firebase.google.com/docs/cloud-messaging) and Apple\'s [APNs overview](https://developer.apple.com/documentation/usernotifications/setting_up_a_remote_notification_server). The SQS dead-letter and SNS fan-out lessons in this path cover the building blocks, and Stripe\'s post on [idempotency](https://stripe.com/blog/idempotency) is the best explanation of safe retries.',
      ],
    },
  ],
  takeaways: [
    'Decouple accepting from delivering: the API returns 202 after a durable write, and queues absorb bursts and slow providers.',
    'Use separate queues and workers per channel and per priority, so marketing can never delay a security code.',
    'Queues are at-least-once, so deduplicate at the API and at the worker, and prefer a rare duplicate to a lost message.',
    'Retry transient errors with backoff and jitter, dead-letter after a cap, and fail over between providers behind a circuit breaker.',
    'Model preferences by category: marketing needs opt-in and quiet hours, while security and transactional messages bypass marketing opt-outs.',
    'Measure oldest-message age and time-to-send per priority; shape campaign fan-out and give every campaign a kill switch.',
  ],
  recall: [
    {
      prompt: 'Why does the API return 202 and not wait for delivery?',
      answer: 'Delivery depends on slow, failure-prone providers. Accepting after a durable write keeps callers fast, decouples them from provider outages, and lets queues absorb bursts.',
    },
    {
      prompt: 'Why separate queues by channel and priority?',
      answer: 'So a slow email provider or a huge marketing campaign cannot delay urgent SMS codes. It is the bulkhead pattern: failures and load stay inside their own lane.',
    },
    {
      prompt: 'How do you avoid sending the same notification twice with at-least-once queues?',
      answer: 'Take an idempotency key at the API, and check a dedup key (notification id and channel) before the provider call, ideally with a provider idempotency token. A tiny crash window remains, so accept rare duplicates over lost messages.',
    },
    {
      prompt: 'What is the difference between transient and permanent provider errors?',
      answer: 'Transient (timeout, 429, 503) are retried with exponential backoff and jitter up to a cap. Permanent (invalid address, blocked) are marked failed and not retried. Exhausted retries go to a dead-letter queue.',
    },
    {
      prompt: 'Which single metric best shows the health of the pipeline?',
      answer: 'The age of the oldest message in the high-priority queue (and time from accept to provider), because it shows delay directly regardless of volume.',
    },
  ],
  exercises: [
    {
      title: 'Extend the design',
      prompt:
        'Answer in writing, with a small diagram or list for each. (1) Users ask for a daily digest instead of many emails: how do you add it? (2) A bug sends the wrong coupon code to 2 million users in a campaign: what protections would have limited the damage, and what do you do in the first ten minutes? (3) Email has a 30% bounce rate on one campaign and the provider warns you: what happened and what do you change? (4) You must deliver "send at 9:00 local time" to users in 40 time zones, 5 million of them: describe the scheduler.',
      hints: [
        'A digest is a batching stage: collect events per user in a store, then one scheduled job renders and sends one message.',
        'Protections are dry runs, a canary segment, a send-rate cap and a kill switch; mitigation starts with pausing the campaign.',
        'High bounces usually come from stale or purchased lists; use suppression lists, validation, and gradual ramp-up.',
        'Group scheduled sends by the instant they fire and use a time-ordered store polled in small windows with leasing.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'extensions.md',
          code: `## 1. Daily digest
Policy service: if the user chose "digest", do NOT enqueue a send. Append the event to digest_items(user_id, ..., created_at).
A scheduled job at the user's local time loads the items for each user, renders ONE email, and enqueues it with
idempotency key "digest:{user}:{date}". Items are marked consumed in the same step. Empty digests are not sent.

## 2. Wrong coupon sent to 2 million users
Limits the damage: dry run to a test list, a canary segment (0.1%) with a pause and a look, a send-rate cap,
and a campaign-level kill switch that workers check before each send.
First ten minutes: pause the campaign (kill switch), drain/purge the unsent queue items by campaign id,
count who received it, send a correction to those users (apology and correct code), and open the incident.
Afterwards: a postmortem; add a required review and automated checks of template variables.

## 3. 30% bounce rate
Cause: an old or unverified list with invalid addresses; bounces and complaints harm sender reputation.
Change: stop the campaign, add addresses that hard-bounced to a suppression list automatically (via webhook),
validate on signup, use double opt-in, ramp volume up gradually, and monitor bounce and complaint rates with an alert.

## 4. 9:00 local time for 5 million users
Store scheduled_sends(send_at_utc, user_id, ...) with an index on send_at_utc. Compute send_at_utc from the user's
time zone at scheduling time (and re-check around daylight-saving changes). Scheduler instances poll every few seconds for
send_at_utc <= now and status = 'scheduled', LEASE a batch (UPDATE ... SET leased_until = now()+1min ... RETURNING), enqueue it,
then mark it enqueued. A lease expiry makes a crashed scheduler's batch available again; the dedup key stops double sends.
Spread each time-zone wave over the allowed window instead of enqueuing it all at the same second.`,
        },
      ],
      explanation:
        'The digest turns many events into one scheduled message with a deterministic idempotency key. The protections for a bad campaign are preventive (dry run, canary, cap) and immediate (kill switch, purge, correction). A high bounce rate is a list-quality problem handled with suppression lists and a gradual ramp. The scheduler keeps timers in a time-ordered store with leases so many instances can share the work without double-enqueueing.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A working miniature of the pipeline on the local AWS emulator: an API that accepts with an idempotency key, separate priority queues with a dead-letter queue, a worker with deduplication and retries, and a fake provider that fails on demand.',
    minutes: 70,
    steps: [
      'Create two SQS queues (`email-high`, `email-low`) with a dead-letter queue and a redrive policy. Build a Spring Boot endpoint `POST /notifications` that stores the notification, enqueues it, and returns 202. Calling it twice with the same `Idempotency-Key` must enqueue once.',
      'Write a worker that reads `email-high` first and `email-low` only when it is empty, calls a `FakeProvider`, and records `sent` in a table. Add a dedup check with a unique constraint on (notification id, channel).',
      'Make the fake provider fail the first two calls with a transient error, then succeed. Implement retries with exponential backoff and jitter, and show the message succeeding on the third attempt without a duplicate.',
      'Make the provider fail permanently for one address and confirm the message goes to the dead-letter queue after the retry cap. Add a second provider and a circuit breaker so that traffic switches when the primary is down.',
      'Add a kill-switch flag per campaign that the worker checks before each send, enqueue 1,000 low-priority messages, flip the flag part-way, and show that sending stops and that a high-priority message still goes through at once.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'After a worker crash, some users receive the same code twice. Which change best removes most duplicates?',
      [
        'Check a dedup key for the notification and channel before calling the provider',
        'Acknowledge the queue message before sending, so it is never redelivered',
        'Increase the visibility timeout so that no message is ever redelivered',
        'Send each message twice and let the provider choose which to deliver',
      ],
      0,
      'At-least-once queues redeliver after a crash, so the send must be idempotent: check a dedup key (and pass an idempotency token to the provider). Acknowledging first risks losing messages, and a longer timeout does not stop redelivery after a crash.',
      `void onMessage(SendTask t) {\n  provider.send(t.address(), t.message());   // crash after this line, before ack...\n  store.markSent(t.id());\n  ack();\n}`,
    ),
    q(
      undefined,
      'A huge marketing campaign delays one-time login codes. What is the best structural fix?',
      [
        'Separate queues and workers per channel and priority, with campaigns rate-limited',
        'Add more servers to the single shared queue until the delay disappears',
        'Send the login codes by email only, because email is faster than SMS',
        'Pause every marketing campaign permanently during business hours',
      ],
      0,
      'A shared queue lets bulk traffic starve urgent traffic. Priority lanes with their own workers (bulkheads), and a rate limit on marketing, keep security codes fast whatever the campaign does.',
    ),
    q(
      'Which is better',
      'The email provider returns 503 for a few seconds. Which retry policy is best?',
      [
        'Exponential backoff with jitter, a retry cap, then a dead-letter queue',
        'Retry immediately in a tight loop until the provider answers',
        'Retry once after one second and then discard the message silently',
        'Wait for ten minutes and send every failed message at the same time',
      ],
      0,
      'Backoff with jitter avoids hammering a recovering provider and synchronised retry storms. A cap and a dead-letter queue make sure nothing loops forever or disappears.',
    ),
    q(
      undefined,
      'A user opted out of marketing email. Which message should still be delivered?',
      [
        'A password-reset code, because it is a security category message',
        'A weekly newsletter, because the user opted in earlier in the year',
        'A discount offer, because the opt-out applies only to SMS',
        'A survey invitation, because it was sent by the support team',
      ],
      0,
      'Marketing opt-outs apply to marketing categories. Security and transactional messages such as password resets are not blocked by them, which is why preferences are modelled per category and not as a single boolean.',
    ),
    q(
      'Predict the output',
      'Both receipts for notification 42 arrive. What should the `delivered` handler do with the duplicate?',
      [
        'Ignore it safely: the update is idempotent and the status is already delivered',
        'Record a second delivery and increment the delivered counter again',
        'Reject it with an error so that the provider stops sending receipts',
        'Mark the notification as failed because it was delivered twice',
      ],
      0,
      'Providers repeat webhooks, so receipt handlers must be idempotent. Setting the status to delivered twice changes nothing, and counters must not be incremented on a repeat.',
      `// webhook payload, delivered twice by the provider:\n// { "notificationId": 42, "event": "delivered" }\nvoid onReceipt(Receipt r) {\n  store.setStatusIfNotAlready(r.notificationId(), "delivered");\n}`,
    ),
    q(
      undefined,
      'Which metric is the best single signal that the high-priority pipeline is unhealthy?',
      [
        'The age of the oldest message waiting in the high-priority queue',
        'The total number of notifications sent since midnight today',
        'The average CPU use across all of the worker instances',
        'The number of users who have enabled push notifications',
      ],
      0,
      'Oldest-message age shows delay directly, whatever the volume. Totals, CPU and opt-in counts can all look fine while urgent messages are waiting.',
    ),
  ],
};
