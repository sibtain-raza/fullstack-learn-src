import type { GoExplanation } from './goExplain';

/** Phase 6: Events and async work. Plain English, for readers who know basic coding but little Go. */
export const eventsExplanations: GoExplanation[] = [
  {
    key: 'ggnd87',
    starts: 'func Consume(ctx context.Context, c *kgo.Client, p Processor) error {',
    points: [
      {
        snippet: `defer c.AllowRebalance() // never leave a rebalance blocked when we return`,
        why: `Kafka sometimes moves partitions between consumers, called a rebalance. While we process a batch we hold that back. defer makes sure we always let it go again when the function ends, even on an error, so the group never gets stuck.`,
        guide: 'defer',
      },
      {
        snippet: `for {
		fetches := c.PollFetches(ctx)`,
        why: `A for loop with no condition runs for ever. A consumer is a long-running loop that keeps asking for the next batch. It ends only through the return inside it.`,
        guide: 'goroutines',
      },
      {
        snippet: `if fetches.IsClientClosed() || ctx.Err() != nil {
			return ctx.Err()
		}`,
        why: `Two ways to stop: the client was closed, or the context was cancelled, for example during shutdown. ctx.Err is nil while the context is alive, so we return only when it has ended.`,
        guide: 'context',
      },
      {
        snippet: `var last *kgo.Record // the last record that was fully handled`,
        why: `A pointer that is nil until a record succeeds. nil here means "nothing finished yet". We remember the last good record, because committing it also covers all the earlier ones.`,
        guide: 'nil',
      },
      {
        snippet: `if failed {
				return // keep order within the batch
			}`,
        why: `Once one record fails, we skip the rest of the batch. Processing later records first would break the order. This return leaves only the small function passed to EachRecord, not the whole Consume.`,
        guide: 'closures',
      },
      {
        snippet: `_ = c.CommitRecords(ctx, last)`,
        why: `We commit the position only after the work is done. If we crash before this line, the records are delivered again, which can mean duplicates but never lost events. That is at-least-once delivery. The underscore ignores the commit error on purpose, since a failed commit only causes a harmless repeat.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'yn3hi4',
    starts: '// Lag is how many records the group has yet to commit on the topic.',
    points: [
      {
        snippet: `lags, err := admin.Lag(ctx, group)`,
        why: `Lag is how far behind a consumer group is. A growing lag is the first sign that consumers are too slow or have stopped. The admin client answers for every group, as a map from group name to its lags.`,
        guide: 'slices-maps',
      },
      {
        snippet: `gl, ok := lags[group]
	if !ok {
		return 0, fmt.Errorf("group %q not found", group)`,
        why: `Reading a map with two variables tells us whether the key was really there. Without ok, a missing group would look like a group with zero lag, which would hide a real problem. %q puts quotes around the name in the message.`,
        guide: 'slices-maps',
      },
      {
        snippet: `for _, pl := range gl.Lag[topic] {
		if pl.Lag > 0 {
			total += pl.Lag
		}
	}`,
        why: `A topic has several partitions, and each has its own lag. We add them up, ignoring negative numbers. The underscore ignores the partition number, because only the total matters.`,
        guide: 'slices-maps',
      },
      {
        snippet: `var total int64`,
        why: `Declared without a value, so it starts at its zero value, 0. Counting offsets needs int64, because a busy topic can have more records than a small int can hold.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: '52wlxj',
    starts: 'func (p Processor) Process(ctx context.Context, rec *kgo.Record) error {',
    points: [
      {
        snippet: `if err := json.Unmarshal(rec.Value, &e); err != nil {`,
        why: `Unmarshal turns the stored JSON bytes back into an Event, filling the variable we pass by address. If the bytes are not valid, no number of retries will fix them, so we park the message straight away.`,
        guide: 'json',
      },
      {
        snippet: `fmt.Errorf("%w: undecodable event: %v", ErrPermanent, err)`,
        why: `%w wraps ErrPermanent so code can recognise the kind of failure with errors.Is. %v just prints the original error as text. Using both keeps a clear category and the full detail.`,
        guide: 'errors',
      },
      {
        snippet: `for attempt := 1; attempt <= p.MaxAttempts; attempt++ {`,
        why: `A normal counting loop. It tries the handler up to MaxAttempts times. Retries must have a limit, because a message that always fails would otherwise block everything behind it for ever.`,
        guide: 'functions',
      },
      {
        snippet: `if errors.Is(err, ErrPermanent) {`,
        why: `Some errors can never succeed, such as a bad address or a rule violation. We do not retry them. Retrying only helps for temporary problems such as a network blip.`,
        guide: 'errors',
      },
      {
        snippet: `select {
		case <-time.After(delay):
			delay *= 2 // exponential backoff
		case <-ctx.Done():
			return ctx.Err()
		}`,
        why: `We wait before trying again, and double the wait each time (1, 2, 4 seconds). That gives a struggling service room to recover. select also watches the context, so if we are shutting down we stop waiting at once.`,
        guide: 'channels',
      },
      {
        snippet: `return p.deadLetter(ctx, rec, err, p.MaxAttempts) // out of attempts: park it`,
        why: `After the last attempt the message goes to the dead-letter topic, where a person can look at it. The main flow carries on with the next message instead of being blocked.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1sdbxpk',
    starts: '// backoff returns the delay before the given attempt (1 is the first retry): exponential, jittered, capped.',
    points: [
      {
        snippet: `const maxDelay = 30 * time.Second`,
        why: `A constant, fixed when the program is built. Without a cap, doubling the wait each time would quickly become minutes or hours. A constant of type Duration keeps its unit.`,
        guide: 'constants',
      },
      {
        snippet: `d := base << shift`,
        why: `Shifting left by n is the same as multiplying by 2 n times, so this doubles the delay for every attempt. It is quick and exact for whole numbers, and Duration is a whole number underneath.`,
        guide: 'time',
      },
      {
        snippet: `if shift > 20 {
		shift = 20
	}`,
        why: `Shifting too far makes the number overflow and wrap around to something tiny or negative. We stop the growth at 20 steps to stay safe. The test d <= 0 below catches any overflow that still happens.`,
        guide: 'variables',
      },
      {
        snippet: `d += time.Duration(rand.Int64N(int64(d/4) + 1))`,
        why: `Jitter adds a random extra delay of up to 25 percent. Without it, a thousand consumers that failed together would all retry at the same instant and knock the service over again. The conversions between Duration and int64 are explicit, because Go will not mix the types for you.`,
        guide: 'time',
      },
      {
        snippet: `type permanent interface{ Permanent() bool }`,
        why: `A very small interface with one method. Any error type that has a Permanent method fits. It lets other packages mark their own errors as "do not retry" without importing ours.`,
        guide: 'interfaces',
      },
      {
        snippet: `var p permanent
	return errors.As(err, &p) && p.Permanent()`,
        why: `errors.As looks through the chain of wrapped errors for one that has a Permanent method. If it finds one, we ask it whether it is permanent. errors.As can search for an interface, not just a concrete type.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1qtuaq8',
    starts: '// CreateWithDLQ creates a work queue whose messages move to a dead-letter queue after maxReceives deliveries.',
    points: [
      {
        snippet: `(queueURL, dlqURL string, err error)`,
        why: `Named results. They document what the two strings are, which matters because both are URLs. They are set with plain assignments, and the function ends with a return.`,
        guide: 'functions',
      },
      {
        snippet: `QueueName: aws.String(name + "-dlq")`,
        why: `The AWS library uses pointers for optional fields, so a missing value can be told apart from an empty one. aws.String makes a pointer to a string in one step. The dead-letter queue is created first so the main queue can point at it.`,
        guide: 'pointers',
      },
      {
        snippet: `redrive := fmt.Sprintf(\`{"deadLetterTargetArn":%q,"maxReceiveCount":%d}\`,`,
        why: `A raw string, in backticks, lets us write JSON with its quotes without escaping. %q fills in the queue address in quotes and %d the number. This policy says: after this many failed deliveries, move the message to the dead-letter queue.`,
        guide: 'strings',
      },
      {
        snippet: `"VisibilityTimeout": strconv.Itoa(visibilitySecs), // hidden for this long after each receive`,
        why: `After a worker receives a message, SQS hides it from others for this many seconds. If the worker does not delete it in time, it reappears for another try. The AWS settings are text, so strconv.Itoa converts the number.`,
        guide: 'strings',
      },
      {
        snippet: `func Delete(ctx context.Context, c *sqs.Client, url string, m *types.Message) error {`,
        why: `Deleting is how you acknowledge a message in SQS, the same idea as committing an offset in Kafka. The receipt handle proves this worker received this particular delivery.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'foq06p',
    starts: '// Work handles one message. While the handler runs, a heartbeat keeps the message hidden from other',
    points: [
      {
        snippet: `if err != nil || m == nil {
		return err
	}`,
        why: `No message is not an error: m is nil and err is nil, so this returns nil and the caller simply polls again. The same line also returns a real error when there is one.`,
        guide: 'nil',
      },
      {
        snippet: `hbCtx, stop := context.WithCancel(ctx)
	finished := make(chan struct{})`,
        why: `We need to stop the heartbeat when the handler is done. WithCancel gives a context and a function to cancel it. The finished channel carries no data, only the signal that the heartbeat goroutine has ended.`,
        guide: 'context',
      },
      {
        snippet: `go func() {
		defer close(finished)`,
        why: `go starts a goroutine that sends heartbeats while the handler works. defer close(finished) announces its end on every path. Closing a channel wakes up anything waiting to receive from it.`,
        guide: 'goroutines',
      },
      {
        snippet: `t := time.NewTicker(time.Duration(visibilitySecs) * time.Second / 2)
		defer t.Stop()`,
        why: `A ticker sends a signal at regular intervals, here half of the hiding time. Each tick we extend the hiding, so a slow handler keeps its message. defer t.Stop releases the ticker when the goroutine ends.`,
        guide: 'time',
      },
      {
        snippet: `select {
			case <-hbCtx.Done():
				return
			case <-t.C:`,
        why: `select waits for either event: the work is finished (the context is cancelled), or the next tick. This is the usual Go way to run a repeating job that can be stopped.`,
        guide: 'channels',
      },
      {
        snippet: `stop()
	<-finished`,
        why: `After the handler returns we cancel the heartbeat and then wait for the goroutine to really finish. Receiving from finished blocks until it is closed. Without this wait the goroutine could still be running after we return, which is a leak.`,
        guide: 'channels',
      },
      {
        snippet: `return err // not deleted: it becomes visible again after the timeout`,
        why: `If the handler failed, we do not delete the message. After the timeout it reappears and another worker tries again. After enough tries SQS moves it to the dead-letter queue.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '14u7594',
    starts: '// Publish sends one persistent message and waits for the broker\'s confirmation.',
    points: [
      {
        snippet: `true /* mandatory: return it if no queue matches */, false,`,
        why: `The long list of true and false values is hard to read, so the code adds a comment. Mandatory true means "if no queue can take this message, send it back to me" instead of silently dropping it. A mistyped routing key then becomes a visible error.`,
        guide: 'functions',
      },
      {
        snippet: `amqp.Publishing{ContentType: "application/json", DeliveryMode: amqp.Persistent, MessageId: id, Body: body})`,
        why: `A struct filled in by field name. Persistent asks the broker to write the message to disk, so it survives a restart. The message id lets the consumer spot duplicates.`,
        guide: 'structs',
      },
      {
        snippet: `ok, err := conf.WaitContext(ctx)
	if err != nil || !ok {`,
        why: `Publishing is asynchronous. We wait for the broker's confirmation that it has taken responsibility. Without that wait, "sent" would only mean "written to a network socket". Both an error and an ok of false count as failure.`,
        guide: 'errors',
      },
      {
        snippet: `switch err := handler(d); {`,
        why: `A switch can start with a short statement. Here it runs the handler and keeps the error for the cases that follow. The cases have no value, so each one is a yes or no test.`,
        guide: 'errors',
      },
      {
        snippet: `_ = d.Nack(false, false) // do not requeue: the queue's dead-letter exchange takes it`,
        why: `Nack means "I did not process this". The two false values mean: only this one message, and do not put it back. The queue is set up to send rejected messages to the dead-letter exchange. The underscore ignores the result of telling the broker.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1m8utc3',
    starts: 'func DeclareRetry(ch *amqp.Channel, name, routingKey string, delay time.Duration) error {',
    points: [
      {
        snippet: `_, err := ch.QueueDeclare(name, true, false, false, false, amqp.Table{`,
        why: `The first true means durable (the queue survives a restart). The three falses are auto-delete, exclusive and no-wait. A call with many true and false values is easy to get wrong, so check the library documentation for each position. The first result is not needed, so it is ignored with an underscore.`,
        guide: 'functions',
      },
      {
        snippet: `"x-message-ttl"`,
        why: `A TTL is a time to live. Messages in this queue are removed after the delay. No consumer reads this queue, it exists only to hold messages for a while.`,
      },
      {
        snippet: `int64(delay / time.Millisecond)`,
        why: `Dividing a Duration by time.Millisecond gives the number of milliseconds as a plain number. We then convert it to int64, because the broker setting expects a number, not a Go duration.`,
        guide: 'time',
      },
      {
        snippet: `"x-dead-letter-exchange"`,
        why: `When a message expires, RabbitMQ sends it to this exchange. We point it back at the main exchange, so after the delay the message returns to the work queue. A timeout and a dead-letter setting together make a timer, with no scheduler code.`,
      },
      {
        snippet: `func Defer(ctx context.Context, ch *amqp.Channel, retryQueue string, d amqp.Delivery) error {`,
        why: `On a temporary failure we publish a copy to the retry queue and then acknowledge the original. The message is not lost, because the copy is already waiting in the retry queue. An empty string as the exchange means "the default exchange", which delivers straight to the queue named in the routing key.`,
        guide: 'errors',
      },
      {
        snippet: `if err := ch.PublishWithContext(ctx, "", retryQueue, false, false, amqp.Publishing{`,
        why: `We acknowledge only after the publish succeeded. Reversing the order could lose the message if the publish failed after the acknowledge.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1a6vkxp',
    starts: '// Append writes events as versions expected+1, expected+2, ... in one transaction. The unique key on',
    points: [
      {
        snippet: `func (s Store) Append(ctx context.Context, stream string, expected int, evs []Event) error {`,
        why: `expected is the version the caller read. Events are written as version expected+1, expected+2 and so on. If someone else has written in between, the unique key will refuse the insert, and we find out the caller's decision was based on old facts.`,
        guide: 'functions',
      },
      {
        snippet: `defer tx.Rollback(ctx)`,
        why: `If any insert fails, everything is rolled back, so we never write half of a group of events. After a successful Commit the rollback does nothing.`,
        guide: 'defer',
      },
      {
        snippet: `for i, e := range evs {
		_, err := tx.Exec(ctx,`,
        why: `Range gives the position i and the item e. Look closely at := here. It creates a new err variable that exists only inside this loop and hides the outer err. This is called shadowing. It works here because the error is handled inside the loop, but shadowing is a common source of bugs.`,
        guide: 'variables',
      },
      {
        snippet: `if errors.As(err, &pe) && pe.Code == "23505" {
			return ErrConcurrent`,
        why: `Code 23505 is the database saying a unique key was broken. We turn it into our own ErrConcurrent, which means "someone else got there first". This is optimistic concurrency, with no lock held during the decision.`,
        guide: 'errors',
      },
      {
        snippet: `[]byte(e.Data)`,
        why: `The event data is JSON, held as bytes in Go. The database driver wants a byte slice for a JSON column, so we pass it directly instead of converting to text and back.`,
        guide: 'json',
      },
    ],
  },
  {
    key: 'tuto3z',
    starts: 'type Snapshot struct {',
    points: [
      {
        snippet: `type Snapshot struct {
	Version int
	State   Order
}`,
        why: `A snapshot is a saved copy of the state after some number of events. Replaying ten thousand events every time is slow. With a snapshot you start from it and replay only what came after.`,
        guide: 'structs',
      },
      {
        snippet: `o := snap.State`,
        why: `Order is a struct, so this makes a copy. Changing o does not change the snapshot. Go copies structs on assignment, which makes this fold safe without extra care.`,
        guide: 'structs',
      },
      {
        snippet: `if o, err = o.Apply(e); err != nil {`,
        why: `Notice = and not :=. We assign to the variables declared before the loop. With := inside the if, new variables would hide them and the result would be lost when the if ended. Apply returns the next state instead of changing the old one.`,
        guide: 'variables',
      },
      {
        snippet: `// ReplayFrom folds only the events after the snapshot. The result must equal a full replay.`,
        why: `That last sentence is the rule worth testing: a snapshot is only a speed-up. The test builds 50 events, replays them all, and checks that snapshot plus tail gives exactly the same order.`,
        guide: 'testing',
      },
    ],
  },
];
