import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const consumersGroups: LessonSource = {
  id: 'mk-consumers-groups',
  title: 'Consumers and consumer groups: offsets, commits, rebalances and at-least-once handling',
  level: 'Advanced',
  summary:
    'Read events safely: how a consumer group shares partitions, what an offset commit really promises, why you commit after handling, how a rebalance can duplicate work, and how to write a handler that is correct when it runs twice.',
  objectives: [
    'Explain consumer groups, partition assignment and rebalancing',
    'Commit offsets after processing and describe what is redelivered after a crash',
    'Use BlockRebalanceOnPoll and CommitRecords correctly in a franz-go consume loop',
    'Write an idempotent handler and monitor consumer lag',
  ],
  sections: [
    {
      heading: 'Groups share the work; offsets remember the place',
      paragraphs: [
        'A **consumer group** is a set of consumers that share a topic. Kafka assigns each partition to **exactly one** consumer in the group, so the group as a whole reads every record once while the work is split. Add a consumer and some partitions move to it; remove one (or let it crash) and its partitions move to the others. Different groups are independent: the notification service and the analytics service each have their own group, each reads the full stream, and neither affects the other.',
        'We measured the sharing. A topic with four partitions and 100 events was read by two consumers in one group: one handled 40 events and the other 60, and **every event was handled exactly once**. If the second consumer had not been there, the first would have handled all 100. This is how you scale a consumer: run more copies of the service, up to the number of partitions.',
        'Where is "the place"? For each partition, the group stores a **committed offset**: the position from which a consumer should resume. It lives in an internal Kafka topic, not in your database. When a consumer starts, joins or inherits a partition, it asks "what is the committed offset for my group?" and continues from there. With no committed offset, a setting decides: `AtStart` reads everything from the beginning, `AtEnd` reads only new records. For a new service that must process history, choose the start.',
      ],
    },
    {
      heading: 'Commit after you have handled it',
      paragraphs: [
        'The commit is the consumer\'s promise "I have finished everything up to here". Its timing decides what a crash costs. **Commit before handling** and a crash in the middle **loses** the record: the offset says it is done, and nobody did it. **Commit after handling** and a crash between the work and the commit means the record is **handled again** after restart: nothing is lost, and something is repeated. That second behaviour is **at-least-once**, and it is almost always the right choice, because you can make repeated work harmless (next section) but you cannot recover lost work.',
        'The test shows it plainly. A consumer reads three records, commits only the first, and then "crashes" by closing without committing the rest. A new member of the same group starts at the committed position and receives records **1 and 2 again** (not 0, which was committed). Nothing was lost, and the committed one was not repeated. Auto-commit, which commits on a timer, breaks this reasoning because it may commit a record you have received but not finished, so the marketplace turns it off and commits explicitly after each batch.',
        'Commit **per batch**, using the last record you completed: committing a record\'s offset covers every earlier record in that partition. And stop the batch at the first failure so that later records do not run before an earlier one is resolved. The retry lesson shows what to do with a record that keeps failing.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/events/kafka.go',
          code: `func Consume(ctx context.Context, c *kgo.Client, p Processor) error {
	defer c.AllowRebalance() // never leave a rebalance blocked when we return
	for {
		fetches := c.PollFetches(ctx)
		if fetches.IsClientClosed() || ctx.Err() != nil {
			return ctx.Err()
		}
		var last *kgo.Record // the last record that was fully handled
		failed := false
		fetches.EachRecord(func(rec *kgo.Record) {
			if failed {
				return // keep order within the batch
			}
			if err := p.Process(ctx, rec); err != nil {
				failed = true
				return
			}
			last = rec
		})
		if last != nil {
			// Commit only AFTER handling. Committing a record's offset also covers every earlier one.
			_ = c.CommitRecords(ctx, last)
		}
		// With kgo.BlockRebalanceOnPoll a rebalance waits until we have finished (and committed) the batch.
		c.AllowRebalance()
	}
}`,
        },
      ],
      walkthrough: {
        title: 'What happens when a consumer dies halfway through a batch',
        steps: [
          'Consumer A owns partition 2 and polls records at offsets 10 to 14. It handles 10, 11 and 12 and has not yet committed.',
          'A crashes. The broker notices the missing heartbeats after the session timeout and starts a **rebalance**: partition 2 is reassigned to consumer B.',
          'B asks for the committed offset of the group on partition 2. The last commit was 9, from an earlier batch, so B starts at offset **10**.',
          'B handles 10, 11 and 12 **again** (A had already done them), then 13 and 14 for the first time, and commits 14.',
          'Nothing was lost, and three records were processed twice. The handler must therefore produce the same result when it sees offset 10 a second time.',
        ],
      },
    },
    {
      heading: 'Rebalances, idempotent handlers and lag',
      paragraphs: [
        'A **rebalance** redistributes partitions when members join, leave or are declared dead. It is normal and frequent (every deploy causes one), and it has a sharp edge: while you are still processing a batch, the partition may be taken away and given to someone else, who starts from the **committed** offset, so your uncommitted work is repeated and you may still be running it. franz-go offers `BlockRebalanceOnPoll`: the client holds off a rebalance until you call `AllowRebalance()` after finishing and committing the batch. The marketplace uses it, and a `defer c.AllowRebalance()` guarantees it is released on every exit (a forgotten release made a test hang when closing the client, because leaving the group waits for the rebalance).',
        'Whatever you do, duplicates can still occur, so the **handler must be idempotent**: processing the same event twice leaves the same state as once. The notification consumer does this with a `processed_events (consumer, event_id)` table and a primary key. It inserts the id **in the same transaction** as the effect, with `ON CONFLICT DO NOTHING`; if the insert changed nothing, the event was already handled and it does nothing. Run it three times in sequence and 20 times concurrently, and exactly one notification exists.',
        'Operate it by watching **consumer lag**: for each partition, the latest offset minus the group\'s committed offset. A small steady lag is healthy. A growing lag means the consumer cannot keep up (add partitions and consumers, or speed the handler) or is stuck on a poison record. Alert on lag measured in **time** (the age of the oldest unprocessed record), because "10,000 records behind" means nothing without the rate. Also keep handlers **fast and bounded**: a handler that takes longer than the poll interval makes the broker think the consumer is dead and triggers rebalances, each causing more duplicates, a spiral that is hard to diagnose.',
      ],
      callout: {
        tone: 'warn',
        title: 'Exactly once is end to end, not a switch',
        body: 'Kafka\'s transactions can give exactly-once between Kafka topics, but the moment a handler writes to a database or calls an API, you are back to at-least-once plus idempotency. Design for repeats and you get the same practical result with far less machinery.',
      },
    },
  ],
  takeaways: [
    'A consumer group splits a topic\'s partitions among its members, each partition to exactly one member; groups are independent of each other.',
    'The committed offset is the group\'s saved place; commit after handling so a crash repeats work instead of losing it.',
    'Turn off auto-commit, commit the last completed record per batch, and stop the batch at the first failure.',
    'Use BlockRebalanceOnPoll with AllowRebalance (and defer it) so rebalances wait for the batch to finish.',
    'Make handlers idempotent with a processed-events key written in the same transaction as the effect, and alert on lag measured in time.',
  ],
  recall: [
    {
      prompt: 'What does a committed offset mean?',
      answer: 'The group\'s saved position per partition: everything before it is finished, and a consumer taking over resumes from it.',
    },
    {
      prompt: 'Why commit after handling rather than before?',
      answer: 'A crash after handling but before the commit repeats the work (at-least-once); committing first would lose a record whose work never completed.',
    },
    {
      prompt: 'What happens to a partition when a consumer in the group crashes?',
      answer: 'A rebalance reassigns it to another member, which resumes from the last committed offset, repeating any uncommitted work.',
    },
    {
      prompt: 'How does the notification consumer stay correct when an event is delivered twice?',
      answer: 'It inserts the event id into processed_events with ON CONFLICT DO NOTHING in the same transaction as the effect; if nothing was inserted, it does nothing.',
    },
  ],
  exercises: [
    {
      title: 'Report consumer lag in records and in time',
      prompt:
        'Write `Lag(ctx, admin *kadm.Client, group, topic string) (records int64, err error)` that returns the sum over partitions of (end offset minus committed offset) for the group. Test: produce 10 records, consume and commit 4, and assert the lag is 6; then consume the rest and assert it is 0. (Bonus: record the produce time in a header and report the age of the oldest uncommitted record.)',
      hints: [
        'kadm has `Lag(ctx, groups...)` and `ListEndOffsets`/`FetchOffsets`; the lag per partition is end minus committed, never below zero.',
        'A partition with no committed offset has a lag equal to its end offset (nothing consumed yet) when you reset to the start.',
        'Commit with `CommitRecords(ctx, rec)` so the offset commit is exactly what you intend.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/events/lag.go',
          code: `// Lag is how many records the group has yet to commit on the topic.
func Lag(ctx context.Context, admin *kadm.Client, group, topic string) (int64, error) {
	lags, err := admin.Lag(ctx, group)
	if err != nil {
		return 0, err
	}
	gl, ok := lags[group]
	if !ok {
		return 0, fmt.Errorf("group %q not found", group)
	}
	var total int64
	for _, pl := range gl.Lag[topic] {
		if pl.Lag > 0 {
			total += pl.Lag
		}
	}
	return total, nil
}`,
        },
      ],
      explanation:
        'Lag is the distance between where the log ends and where the group has committed. Watching it per group, and alerting on how long the oldest record has waited, is the earliest sign of a stuck or slow consumer.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A consumer in your marketplace that reads paid-order events in a group, commits only after handling, survives a simulated crash with no lost and no skipped-committed records, and notifies each order exactly once under duplicate and concurrent delivery.',
    minutes: 110,
    steps: [
      'Write `Consume` with auto-commit disabled, `BlockRebalanceOnPoll`, per-batch `CommitRecords` of the last completed record, and a deferred `AllowRebalance`.',
      'Write the crash test: read three records, commit the first, close, start a new member of the same group, and assert it receives records 1 and 2.',
      'Write the group test: two consumers, four partitions, 100 events; assert every event is handled once and both consumers did some work.',
      'Add the idempotent notification handler with `processed_events` and test 3 sequential and 20 concurrent deliveries; add a lag function and assert it falls to zero.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two consumers with the same group id read a four-partition topic. What is true?',
      [
        'Each consumer reads every record so both do all of the work',
        'Each partition goes to exactly one of them, so work is split',
        'One reads the first half of every partition, the other the rest',
        'Only one reads at a time while the other waits for its turn',
      ],
      1,
      'A group assigns each partition to a single member, so the records are shared out and each is read once by the group.',
    ),
    q(
      undefined,
      'A consumer commits an offset before processing the record, then crashes mid-processing. What happens?',
      [
        'The record is processed again by the next consumer in the group',
        'The record is lost, since the group believes it was finished',
        'Kafka detects the crash and rolls the committed offset back',
        'The record moves to the dead-letter topic automatically here',
      ],
      1,
      'The commit said "done", so the next consumer starts after it. Commit-before-handling trades duplicates for lost work.',
    ),
    q(
      undefined,
      'A consumer handled offsets 10 to 12 but crashed before committing. The last commit was 9. What does its replacement process?',
      [
        'Offsets 13 and later only, because 12 was reached already',
        'Offsets 10 and later, so 10 to 12 are handled a second time',
        'Nothing until a person resets the group offsets by hand',
        'Offsets 9 and later, so 9 is handled a second time as well',
      ],
      1,
      'Resume is from the committed position, so the uncommitted records are repeated. Handlers must be idempotent.',
    ),
    q(
      'Spot the bug',
      'What can go wrong with this consume loop?',
      [
        'It commits only after the whole batch has finished handling',
        'Auto-commit may commit records that were fetched but not finished',
        'It polls with a context so that it can stop on a cancel',
        'It handles records of one partition in the order received',
      ],
      1,
      'Auto-commit works on a timer and can commit offsets of records still being processed, so a crash loses them. Disable it and commit after handling.',
      `cl, _ := kgo.NewClient(
	kgo.SeedBrokers("localhost:59092"),
	kgo.ConsumerGroup("market-notifications"),
	kgo.ConsumeTopics("market.events"),
) // auto-commit is on by default
for {
	fetches := cl.PollFetches(ctx)
	fetches.EachRecord(func(r *kgo.Record) { slowHandle(r) })
}`,
    ),
    q(
      undefined,
      'Why must a consumer handler be idempotent even with careful commits?',
      [
        'Because Kafka never keeps records after they are first read',
        'Because crashes and rebalances can redeliver uncommitted records',
        'Because partitions are handled by many consumers at once each',
        'Because committed offsets are stored only in memory on brokers',
      ],
      1,
      'At-least-once delivery means a record may be seen again after a crash or rebalance. Repeats must be harmless.',
    ),
    q(
      undefined,
      'Consumer lag is growing steadily and the handlers are healthy. What is the most likely fix?',
      [
        'Increase the topic retention so old records are kept longer',
        'Add consumers up to the partition count, or speed up the handler',
        'Turn auto-commit back on so that offsets move forward faster',
        'Reduce the number of partitions so each has more consumers',
      ],
      1,
      'Lag grows when the group cannot keep up. More consumers (up to one per partition) or a faster handler raises the rate.',
    ),
  ],
};
