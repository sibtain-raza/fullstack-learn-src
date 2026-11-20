import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const retriesDlq: LessonSource = {
  id: 'mk-retries-dlq',
  title: 'Retries, poison messages and dead-letter topics',
  level: 'Advanced',
  summary:
    'One bad event must not stop the world. Classify failures as transient or permanent, retry the first kind with backoff, park the second in a dead-letter topic with the reason attached, keep the rest of the stream moving, and build the tools to inspect and replay what was parked.',
  objectives: [
    'Classify handler failures as transient or permanent and treat each correctly',
    'Implement bounded retries with exponential backoff and a dead-letter topic with diagnostic headers',
    'Explain head-of-line blocking and why a poison record must be parked, not retried forever',
    'Design the operational loop: alert on the DLQ, inspect, fix, and replay safely',
  ],
  sections: [
    {
      heading: 'The poison message problem',
      paragraphs: [
        'A consumer processes records in order within a partition and commits after each batch. Now imagine record number 41 can never succeed: its payload is malformed, or it refers to an order that does not exist, or a downstream service rejects it with a validation error that no retry will fix. If the consumer simply retries until it works, it **never moves on**. Every record behind 41 on that partition waits, lag grows without bound, and one bad record has stopped a whole stream. This is called a **poison message** (or poison pill), and the blocking it causes is **head-of-line blocking**.',
        'The opposite mistake is to skip the record and move on silently. That keeps the stream flowing but **loses** the event: an order was paid and the buyer never got the email, and nothing recorded that it failed. The right answer sits between the two. Try a bounded number of times (the failure might be temporary), and if it still fails, **move the record somewhere safe where a human can look at it**, commit its offset so the stream continues, and raise an alert. That somewhere is a **dead-letter topic** (DLT, or dead-letter queue, DLQ).',
        'Before retrying anything, ask **why it failed**, because the right response differs. A **transient** failure is one that can succeed later: a timeout, a connection reset, a database deadlock, a 503 from a downstream service. These deserve retries with a delay. A **permanent** failure will never succeed without a change: invalid JSON, a missing required field, a business rule violation, a 400 from a downstream API. Retrying a permanent failure only wastes time and hides the problem, so it goes **straight to the DLQ**. The marketplace marks permanent errors with a sentinel (`ErrPermanent`) that the processor checks with `errors.Is`.',
      ],
    },
    {
      heading: 'Bounded retries with backoff, then park it',
      paragraphs: [
        'Retries need three controls. A **maximum number of attempts** (we use 3 to 5) so a record cannot loop forever. A **delay** between attempts that grows, **exponential backoff** (200 ms, 400 ms, 800 ms, ...), so a struggling downstream system gets room to recover instead of being hammered. And **jitter**, a random fraction added to each delay, so that many consumers retrying together do not synchronise into waves of load. Respect the context: if the service is shutting down, stop waiting.',
        'The simple form retries **in place**, blocking the partition while it waits, which is fine for short delays because order is preserved. For long delays (minutes or hours) blocking is unacceptable, and teams use **retry topics**: a failed record is published to `events.retry.1m`, then `events.retry.10m`, each consumed by a delayed consumer, before finally reaching the DLQ. That keeps the main stream moving at the cost of **breaking order** for the retried record, so use it only where order does not matter, or design handlers that tolerate late arrival.',
        'The DLQ record must carry enough to **diagnose and replay** it. The marketplace copies the original key and value unchanged, and adds headers: `error` (the message), `attempts`, and `origin` (`topic/partition/offset`), plus the original `kind` header. Keeping the original bytes untouched matters: replaying means sending the same event back, so it must be exactly what was received. The test demonstrates the behaviour with three events and one malformed record: the always-failing event and the undecodable record both land in the DLQ, **events 0 and 2 are handled normally**, and the stream is never blocked.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/events/kafka.go',
          code: `func (p Processor) Process(ctx context.Context, rec *kgo.Record) error {
	var e outbox.Event
	if err := json.Unmarshal(rec.Value, &e); err != nil {
		// Undecodable: no retry will fix it.
		return p.deadLetter(ctx, rec, fmt.Errorf("%w: undecodable event: %v", ErrPermanent, err), 0)
	}
	var err error
	delay := p.Backoff
	for attempt := 1; attempt <= p.MaxAttempts; attempt++ {
		if err = p.Handle(ctx, e); err == nil {
			return nil
		}
		if errors.Is(err, ErrPermanent) {
			return p.deadLetter(ctx, rec, err, attempt) // do not retry what cannot succeed
		}
		select {
		case <-time.After(delay):
			delay *= 2 // exponential backoff
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return p.deadLetter(ctx, rec, err, p.MaxAttempts) // out of attempts: park it
}`,
        },
      ],
      walkthrough: {
        title: 'A record that always fails, between two good ones',
        steps: [
          'The consumer polls records at offsets 0, 1, 2 and 3. Record 0 is handled and succeeds.',
          'Record 1 fails with a downstream error. The processor logs a warning, waits 1 ms, tries again, waits 2 ms, tries a third time, and it still fails.',
          'Out of attempts, the processor publishes the original record to `market.events.dlq` with the headers `error`, `attempts=3` and `origin=market.events/0/1`, and waits for the broker to acknowledge it.',
          'Only after that acknowledgement does the processor return nil, so the loop treats record 1 as finished and moves on to record 2, which succeeds. Record 3 (not JSON at all) goes straight to the DLQ as a permanent failure.',
          'The consumer commits through the last record. Two events are parked with their reasons, two were handled, and lag is zero. An alert on the DLQ topic tells a human there is something to look at.',
        ],
      },
    },
    {
      heading: 'The operational loop: alert, inspect, fix, replay',
      paragraphs: [
        'A DLQ nobody watches is just a slow way of losing data. Treat any record arriving in it as an **incident**: alert on its size or growth rate, include the original topic, offset and error in the alert, and track the count on a dashboard. The usual causes are a bug in the handler, a producer that started sending a new shape of event, or a dependency that was down for longer than the retries. Each calls for a different fix, so the headers you attached are the first diagnostic tool.',
        'Then **replay**. After the fix is deployed, a small tool reads the DLQ and re-publishes the records to the original topic (or straight into the handler). Replay is safe **only if the handler is idempotent**, which is one more reason for the previous lesson: some of the parked events may have partly succeeded before failing. Replay in controlled batches, watch for the same failure repeating (which shows the fix was incomplete), and record what was replayed and when. Never edit the payload in place to "make it work" without writing down what you changed; that destroys the audit trail.',
        'Finally, be careful what counts as an **expected** rejection. An event for an order you have no record of may mean the "created" event is simply late, not that the event is bad. For those cases a few delayed retries are better than an immediate DLQ, because the missing data is likely to arrive soon. The rule of thumb: **permanent means no amount of waiting helps; everything else gets a bounded number of delayed retries first.**',
      ],
      callout: {
        tone: 'tip',
        title: 'Retries multiply load, and failures are correlated',
        body: 'If a downstream service is struggling and every consumer retries three times, you triple its traffic at the worst moment. Use backoff with jitter, cap the attempts, and consider a circuit breaker (phase 8) that stops calling a failing dependency for a while instead of retrying each record individually.',
      },
    },
  ],
  takeaways: [
    'A poison message that is retried forever blocks everything behind it on its partition; skipping it silently loses the event.',
    'Classify failures: transient ones get bounded retries with backoff and jitter; permanent ones go straight to the DLQ.',
    'Publish the unchanged original record to a dead-letter topic with headers for the error, the attempt count and the origin, and only then move on.',
    'Alert on DLQ growth, diagnose from the headers, fix the cause, then replay in batches through an idempotent handler.',
    'Use retry topics for long delays only when order does not matter, and avoid retry storms with jitter and circuit breakers.',
  ],
  recall: [
    {
      prompt: 'What is head-of-line blocking in a consumer?',
      answer: 'One record that never succeeds is retried forever and every record behind it on the partition waits, so a single bad event stalls the stream.',
    },
    {
      prompt: 'What is the difference between a transient and a permanent failure, and how is each handled?',
      answer: 'A transient failure (timeout, 503) may succeed later, so retry with backoff. A permanent failure (malformed payload, rule violation) never will, so it goes straight to the DLQ.',
    },
    {
      prompt: 'What should a dead-letter record contain?',
      answer: 'The original key and value unchanged, plus headers for the error, number of attempts and origin topic, partition and offset, so it can be diagnosed and replayed exactly.',
    },
    {
      prompt: 'Why is replaying from a DLQ safe only with idempotent handlers?',
      answer: 'Some parked events may have partly succeeded before failing, so handling them again must not repeat effects.',
    },
  ],
  exercises: [
    {
      title: 'Add jitter and a retry classifier',
      prompt:
        'Write `backoff(attempt int, base time.Duration) time.Duration` that returns `base * 2^(attempt-1)` plus a random jitter of up to 25% of that value, capped at 30 seconds. Then write `isPermanent(err error) bool` that treats `ErrPermanent`, `context.Canceled` is **not** permanent but should stop retrying, and any error implementing `interface{ Permanent() bool }` returning true as permanent. Test the cap, the jitter range (all samples within [d, 1.25d]) and the classifier.',
      hints: [
        'Use `math/rand/v2` for the jitter: `rand.Int64N(int64(d/4)+1)`.',
        'Compute the exponential part with a bit shift, and guard against overflow by capping the shift (attempt over about 20 is already past the cap).',
        'Use `errors.As` with a small local interface to detect the `Permanent()` method.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/events/backoff.go',
          code: `// backoff returns the delay before the given attempt (1 is the first retry): exponential, jittered, capped.
func backoff(attempt int, base time.Duration) time.Duration {
	const maxDelay = 30 * time.Second
	shift := attempt - 1
	if shift > 20 {
		shift = 20
	}
	d := base << shift
	if d > maxDelay || d <= 0 {
		d = maxDelay
	}
	d += time.Duration(rand.Int64N(int64(d/4) + 1)) // up to 25% jitter spreads out simultaneous retries
	if d > maxDelay {
		d = maxDelay
	}
	return d
}

type permanent interface{ Permanent() bool }

// isPermanent reports whether retrying cannot help.
func isPermanent(err error) bool {
	if errors.Is(err, ErrPermanent) {
		return true
	}
	var p permanent
	return errors.As(err, &p) && p.Permanent()
}`,
        },
      ],
      explanation:
        'Jitter turns many synchronised retries into a spread-out trickle, the cap bounds the wait, and an interface lets downstream clients mark their own errors permanent (for example a 400 response) without this package knowing about them.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A processor in your marketplace that retries transient failures with backoff, parks permanent and exhausted events in a dead-letter topic with error, attempts and origin headers, and a test proving the good events around the poison ones are still handled.',
    minutes: 100,
    steps: [
      'Write `Processor` with `Handle`, `MaxAttempts`, `Backoff`, a DLQ client and the `ErrPermanent` sentinel.',
      'Write the test: three valid events (one that always fails) and one malformed record; assert two are handled, two reach the DLQ and the consumer never stalls.',
      'Add jitter and the classifier from the exercise; test the cap and the jitter range.',
      'Write a tiny `replay` command that reads `market.events.dlq` and republishes each record to its origin topic, and test that replaying through the idempotent handler does not duplicate the notification.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A consumer retries one failing record forever. What is the effect on the partition?',
      [
        'Other consumers in the group take over the remaining records',
        'Every later record on that partition waits behind the failing one',
        'The broker deletes the record after a fixed number of attempts',
        'Kafka reorders the records so the failing one is moved last',
      ],
      1,
      'Records are handled in order per partition, so one record that never succeeds blocks everything behind it.',
    ),
    q(
      undefined,
      'A handler gets a 400 Bad Request from a downstream API because the event lacks a required field. What should it do?',
      [
        'Retry five times with backoff in case it starts working later',
        'Treat it as permanent and send it to the dead-letter topic',
        'Skip the event silently and commit so that the lag falls back',
        'Restart the consumer process to clear the failing connection',
      ],
      1,
      'No amount of waiting fixes missing data. A permanent failure is parked with its reason, and the stream continues.',
    ),
    q(
      undefined,
      'Why should the DLQ record keep the original value bytes unchanged?',
      [
        'So the replay sends exactly the event that was received',
        'Because Kafka forbids modifying a record during production',
        'So the dead-letter topic uses less disk space overall now',
        'Because headers are not allowed on dead-letter topic records',
      ],
      0,
      'Replay re-sends the same event after the fix. Editing the payload loses the evidence and may change its meaning.',
    ),
    q(
      'Predict the output',
      'Three events 0, 1 and 2 are on the topic, followed by a malformed record. Event 1 always fails. What do handled and the DLQ hold at the end?',
      [
        'handled = [0 2]; the DLQ holds event 1 and the malformed record',
        'handled = [0]; the DLQ holds event 1, 2 and the malformed one',
        'handled = [0 1 2]; the DLQ holds only the malformed record',
        'handled = []; the DLQ holds all four records for review',
      ],
      0,
      'The failing event and the undecodable record are parked after retries; the valid events around them are handled, so the stream is never blocked.',
      `p := Processor{MaxAttempts: 3, Backoff: time.Millisecond, DLQ: prod,
	Handle: func(_ context.Context, e outbox.Event) error {
		if e.ID == 1 {
			return errors.New("downstream is rejecting this one")
		}
		handled = append(handled, e.ID)
		return nil
	}}`,
    ),
    q(
      undefined,
      'Why add random jitter to backoff delays?',
      [
        'It makes the first retry happen sooner than the base delay',
        'It stops many consumers retrying at the same instant together',
        'It lets the broker compress the retries into a single batch',
        'It guarantees every retry will succeed on the second attempt',
      ],
      1,
      'Without jitter, consumers that failed together retry together, producing waves of load on a struggling dependency.',
    ),
    q(
      undefined,
      'After fixing a bug, you replay events from the DLQ. What must be true for this to be safe?',
      [
        'The consumer group must be deleted and created from scratch',
        'Every handler must be idempotent, since some events part-ran',
        'The topic must be stopped so that no producer can write now',
        'The offsets of the original topic must be reset to the start',
      ],
      1,
      'Parked events may have had some effects before failing. Idempotent handlers make replaying them harmless.',
    ),
  ],
};
