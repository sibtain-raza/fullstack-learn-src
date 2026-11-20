import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const kafkaBasics: LessonSource = {
  id: 'mk-kafka-basics',
  title: 'Kafka for the marketplace: topics, partitions, keys and a producer you can trust',
  level: 'Advanced',
  summary:
    'Understand Kafka as a durable, partitioned, append-only log; choose a key so that all events of one order stay in order; configure a producer that does not lose or duplicate records; and connect the outbox relay to it.',
  objectives: [
    'Explain a topic, a partition, an offset and why Kafka is a log rather than a queue',
    'Choose a record key to get per-entity ordering, and explain what ordering Kafka does and does not give',
    'Configure a producer with acknowledgements and idempotence, and know what each protects against',
    'Publish outbox events to Kafka and treat an acknowledged send as the point of no return',
  ],
  sections: [
    {
      heading: 'A log, not a queue',
      paragraphs: [
        'Phase 5 left the marketplace announcing "order paid" through an outbox table. Something has to carry those events to the services that care. Apache Kafka is the usual answer, and it is easiest to understand once you drop the idea that it is a queue. A queue delivers a message to one worker and then forgets it. Kafka is a **distributed, append-only log**: producers append records to the end, the broker stores them durably for a retention period (days or forever), and **consumers read at their own pace from a position they control**. Reading does not remove anything. Ten different consumers can read the same record, and a new consumer can start from the beginning to rebuild its state.',
        'A **topic** is a named log, such as `market.events`. To scale, a topic is split into **partitions**, each its own ordered log spread over the brokers. A record in a partition has an **offset**, its position number (0, 1, 2, ...), which never changes. A consumer\'s progress through a partition is just an offset it remembers. This model explains Kafka\'s strengths (high throughput, replay, many independent consumers) and its main rules (ordering and parallelism are both defined per partition).',
        'The broker also **replicates** each partition to other brokers (the replication factor). One replica is the leader that handles reads and writes; the others are followers that stay **in sync**. Durability comes from these copies, not from one disk, and the producer settings below decide whether a write counts as done once the leader has it or once every in-sync replica does.',
      ],
    },
    {
      heading: 'Keys decide ordering',
      paragraphs: [
        'Kafka guarantees order **only within a partition**. Across partitions there is no order at all. When you send a record you may give it a **key**; the producer hashes the key to choose the partition, so **all records with the same key go to the same partition and therefore stay in the order they were produced**. This is the single most important design decision for a topic. For marketplace events the key is `order:<id>`: the "created", "paid" and "shipped" events of one order land in one partition and are consumed in that order, while different orders spread across partitions and are processed in parallel.',
        'We tested it. The test produces 20 events each for four order keys over a three-partition topic, then reads everything back: **each key\'s events arrive in strictly increasing order** even though the partitions interleave. The opposite mistake is to send with no key (records spread round-robin) and then be surprised when "refunded" overtakes "paid". And choose the key to match what you must keep ordered, not what is convenient: a key of `seller_id` would serialise all of a seller\'s orders onto one partition, creating a hot partition for a popular seller.',
        'Two further consequences. The **number of partitions caps consumer parallelism**: a group can have at most one active consumer per partition, so a topic with 4 partitions never benefits from a fifth consumer. And changing the partition count later **remaps keys to partitions**, breaking ordering for events in flight, so pick a number with room to grow (for example 12 for a moderate system) rather than 1 or 1,000.',
      ],
      walkthrough: {
        title: 'Three events of one order through a three-partition topic',
        steps: [
          'The relay publishes "created" for order 7 with key `order:7`. The producer hashes the key and picks partition 2. The record is appended at offset 41.',
          'Moments later "paid" for order 7 is published with the same key. The same hash gives partition 2 again, so it is appended at offset 42, **after** the first.',
          'Meanwhile events for orders 8 and 9 hash to partitions 0 and 1 and are appended there, with offsets of their own.',
          'A consumer assigned partition 2 reads offsets 41 then 42 in order, so it can never see "paid" before "created" for order 7.',
          'Another consumer reads partitions 0 and 1 in parallel. Events of different orders have no defined order between them, and none is needed.',
        ],
      },
    },
    {
      heading: 'A producer that does not lose or duplicate',
      paragraphs: [
        'Producer defaults vary by client, and the wrong ones silently lose data, so set them on purpose. **`acks`** controls when a send counts as successful. `acks=0` fires and forgets: the fastest and the least safe. `acks=1` returns when the leader has written the record, and if the leader dies before followers copy it the record is **lost**. `acks=all` (franz-go: `RequiredAcks(AllISRAcks())`) waits for every in-sync replica, and combined with a topic setting `min.insync.replicas=2` it survives the loss of a broker. For events that represent money, use all.',
        'Retries cause the second problem. If an acknowledgement is lost on the network, the producer retries and the broker may now hold the record **twice**. **Idempotent production** fixes this: the producer gets an id and numbers each record per partition, and the broker discards a repeat with a sequence number it has seen. It is on by default in franz-go and in recent Kafka clients, and it also preserves order across retries. It protects against **producer retry duplicates only**: it does not stop your own code publishing twice, which is why consumers must stay idempotent.',
        '`ProduceSync` waits for the acknowledgement and returns an error if it never comes. The marketplace `Publisher` returns that error to the outbox relay, which then **does not mark the event processed** and stops, so the event is sent again on the next run. An acknowledged send is the point of no return: once `ProduceSync` returns nil, the record is durable on the replicas, and the relay may mark the outbox row done. The two cooperate: the outbox guarantees nothing is lost before the broker has it, and the acks setting guarantees nothing is lost after.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/events/kafka.go',
          code: `// NewClient builds a client with the safe producer defaults: wait for all in-sync replicas, and idempotent
// production so a producer retry cannot write the same record twice.
func NewClient(brokers []string, opts ...kgo.Opt) (*kgo.Client, error) {
	base := []kgo.Opt{
		kgo.SeedBrokers(brokers...),
		kgo.RequiredAcks(kgo.AllISRAcks()),
	}
	return kgo.NewClient(append(base, opts...)...)
}

func (p Publisher) Publish(ctx context.Context, e outbox.Event) error {
	value, _ := json.Marshal(e)
	rec := &kgo.Record{
		Topic:   Topic,
		Key:     []byte(e.Aggregate + ":" + e.AggregateID), // same order, same partition, same sequence
		Value:   value,
		Headers: []kgo.RecordHeader{{Key: "kind", Value: []byte(e.Kind)}},
	}
	// ProduceSync waits for the broker's acknowledgement. The outbox row is only marked processed after this
	// returns nil, so a failure here means the event is sent again later.
	return p.Client.ProduceSync(ctx, rec).FirstErr()
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Design the event, not just the pipe',
        body: 'The value is a public contract between teams. Include a stable event id and type, a version, the time, and only the facts consumers need. Add fields compatibly (never rename or reuse one), and keep secrets and card data out entirely, because the record sits on disk and in every consumer\'s logs.',
      },
    },
  ],
  takeaways: [
    'Kafka is a replicated, partitioned, append-only log: consumers keep their own offsets, reading removes nothing, and records can be replayed.',
    'Ordering is guaranteed only within a partition; the record key chooses the partition, so key by the entity whose events must stay ordered (order:<id>).',
    'Partitions cap consumer parallelism and cannot be changed without remapping keys, so choose the count with headroom.',
    'Use acks=all (with min.insync.replicas) so an acknowledged record survives a broker loss, and idempotent production so retries do not duplicate.',
    'An acknowledged ProduceSync is the point of no return: mark the outbox row done only after it, and still make consumers idempotent.',
  ],
  recall: [
    {
      prompt: 'How is Kafka different from a queue?',
      answer: 'It is a durable log. Consumers read at their own offsets and reading removes nothing, so many consumers can read the same records and a new one can replay from the start.',
    },
    {
      prompt: 'What ordering does Kafka guarantee?',
      answer: 'Only within one partition. Records with the same key go to the same partition, so they stay in order; there is no order across partitions.',
    },
    {
      prompt: 'What do acks=all and idempotent production each protect against?',
      answer: 'acks=all protects against losing a record when a broker fails after acknowledging; idempotence protects against duplicates created by producer retries.',
    },
    {
      prompt: 'Why can changing the partition count break ordering?',
      answer: 'The key-to-partition mapping changes, so records of one key can end up in a different partition from earlier ones and no longer be ordered with them.',
    },
  ],
  exercises: [
    {
      title: 'Prove that no key means no order',
      prompt:
        'Write a test that publishes 30 sequential events for **one** order to a three-partition topic **twice**: once with the record key `order:a`, and once with **no key** and a round-robin partitioner so the records spread across partitions. Consume everything and count how many events arrive out of order (an event whose id is lower than one already seen). Assert the keyed run has zero out-of-order events, and print the count for the spread run (in our run, 18 of 30 arrived out of order).',
      hints: [
        'A nil key makes the default partitioner spread records across partitions (sticky or round-robin), so the order across partitions is lost.',
        'Use a fresh topic for each run so earlier records do not interfere.',
        'Track the highest id seen so far while consuming; any smaller id is out of order.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/events/order_test.go',
          code: `func outOfOrder(t *testing.T, key []byte, opts ...kgo.Opt) int {
	tp := topic(t, 3)
	prod, _ := NewClient(brokers(t), opts...)
	defer prod.Close()
	for i := 0; i < 30; i++ {
		val, _ := jsonMarshal(outbox.Event{ID: int64(i), Aggregate: "order", AggregateID: "a", Kind: "paid"})
		if err := prod.ProduceSync(context.Background(), &kgo.Record{Topic: tp, Key: key, Value: val}).FirstErr(); err != nil {
			t.Fatal(err)
		}
	}
	cl := consumer(t, tp, "g-"+uuid.NewString()[:8])
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	var highest int64 = -1
	bad, got := 0, 0
	for got < 30 {
		cl.PollFetches(ctx).EachRecord(func(r *kgo.Record) {
			id := decodeEvent(t, r.Value).ID
			if id < highest {
				bad++
			}
			if id > highest {
				highest = id
			}
			got++
		})
		if ctx.Err() != nil {
			t.Fatalf("timed out after %d records", got)
		}
	}
	return bad
}

// keyed := outOfOrder(t, []byte("order:a"))                                        // the default partitioner hashes the key
// spread := outOfOrder(t, nil, kgo.RecordPartitioner(kgo.RoundRobinPartitioner())) // records spread over the partitions`,
        },
      ],
      explanation:
        'With a key every event hashes to one partition, so order is preserved. Without one the producer spreads events over partitions, and the consumer reads the partitions independently, so later events can be seen before earlier ones.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Your outbox relay publishing "order paid" events to a Redpanda or Kafka topic keyed by order, with tests showing per-key order across partitions and that a failed publish leaves the outbox row pending.',
    minutes: 100,
    steps: [
      'Start Redpanda with Docker Compose and create the `market.events` topic with 6 partitions using `rpk topic create`.',
      'Write `events.Publisher` implementing the outbox `Publisher` interface with `ProduceSync`, the order key and a `kind` header.',
      'Write the ordering test: four keys, 20 events each, three partitions; assert every key arrives in order.',
      'Stop the broker, run the relay and show the outbox rows stay pending; start it again and show they are published, in order.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two events for the same order must be processed in order. What must the producer do?',
      [
        'Send both to a topic that has exactly one consumer in total',
        'Give both records the same key so they share a partition',
        'Wait one second between sends so their timestamps differ',
        'Compress the records so that they travel as a single batch',
      ],
      1,
      'Records with the same key hash to the same partition, and Kafka preserves order within a partition.',
    ),
    q(
      undefined,
      'A topic has 4 partitions. How many consumers in one group can work in parallel?',
      ['4', '1', '8', 'Unlimited'],
      0,
      'Each partition is assigned to at most one consumer in a group, so a fifth consumer would sit idle.',
    ),
    q(
      undefined,
      'What does acks=all (with enough in-sync replicas) protect you from?',
      [
        'Two consumers reading the same record from one partition',
        'Losing an acknowledged record if the leader broker dies',
        'The producer sending a record to the wrong topic by mistake',
        'Consumers committing an offset before they handled a record',
      ],
      1,
      'The record is acknowledged only after all in-sync replicas have it, so a leader failure does not lose it.',
    ),
    q(
      'Predict the output',
      'A producer retries after a lost acknowledgement. With idempotent production enabled, how many copies of the record does the broker hold?',
      [
        'Two, because the retry is a second send of the record',
        'None, because retries are dropped by the broker always',
        'One, because the broker discards the repeated sequence number',
        'Three, because each replica keeps its own separate copy',
      ],
      2,
      'The producer numbers records per partition and the broker ignores a sequence number it has already accepted.',
      `rec := &kgo.Record{Topic: "market.events", Key: []byte("order:7"), Value: payload}
// the first attempt is written but the ack is lost on the network, so the client retries
err := client.ProduceSync(ctx, rec).FirstErr() // idempotent producer (the default)`,
    ),
    q(
      undefined,
      'The relay\'s ProduceSync returns an error. What should the relay do with the outbox row?',
      [
        'Mark it processed so that the relay keeps moving forward',
        'Delete it because the broker clearly cannot accept it',
        'Leave it pending and stop, so it is sent again later',
        'Mark it failed for ever and page the on-call engineer',
      ],
      2,
      'The event is only done once the broker acknowledged it. Leaving it pending and stopping keeps both delivery and order.',
    ),
    q(
      undefined,
      'You increase a topic from 3 to 6 partitions while events are in flight. What is the risk?',
      [
        'Keys map to different partitions, so ordering can break',
        'Consumers lose all of their committed offsets at once',
        'The broker deletes records that were in the old partitions',
        'Producers can no longer write to the three original ones',
      ],
      0,
      'The hash-to-partition mapping changes with the partition count, so events of one key may split across partitions.',
    ),
  ],
};
