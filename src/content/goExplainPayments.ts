import type { GoExplanation } from './goExplain';

/** Phase 5: Payments, and the first Kafka lesson. Plain English, for readers who know basic coding but little Go. */
export const paymentsExplanations: GoExplanation[] = [
  {
    key: '1fleds9',
    starts: '// Allocate splits m by the given ratios so that the parts ALWAYS add up to m: the leftover cents go,',
    points: [
      {
        snippet: `func (m Money) Allocate(ratios ...int64) ([]Money, error) {`,
        why: `The three dots make this a variadic function: you can call it with any number of ratios, such as Allocate(1, 1, 1). Inside the function, ratios is an ordinary slice. The method belongs to Money, so you write price.Allocate(...).`,
        guide: 'functions',
      },
      {
        snippet: `parts[i] = Money{m.Cents * r / total, m.Currency}`,
        why: `Whole-number division throws away the remainder, so each part is rounded down. Money is a whole number of cents, never a decimal, because decimal arithmetic gives errors like 0.1 + 0.2 not equalling 0.3. The struct is filled by position here: cents first, then currency.`,
        guide: 'structs',
      },
      {
        snippet: `for i := 0; assigned < m.Cents; i = (i + 1) % len(parts) {`,
        why: `After rounding down, a few cents are left over. This loop gives them out one at a time to the first parts, going around if needed. The percent sign is the remainder, so the index wraps back to 0. Splitting 1.00 three ways gives 0.34, 0.33 and 0.33, and never 0.99.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if total == 0 {
		return nil, errors.New("money: ratios sum to zero")
	}`,
        why: `Dividing by zero crashes a Go program. We check first and return an error. Validate input before the maths, not after.`,
        guide: 'errors',
      },
      {
        snippet: `parts := make([]Money, len(ratios))`,
        why: `make creates a slice of the right length straight away, with every item set to its zero value. Then we fill the slots by index.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: '1ft9b6w',
    starts: '// Commission splits total into the seller\'s share and the platform\'s commission.',
    points: [
      {
        snippet: `func Commission(total Money, bps int64) (seller, platform Money) {`,
        why: `The results are named: seller and platform. The names document what each returned value means, which helps when both have the same type. bps is basis points, a hundredth of a percent, so 1000 means 10 percent. Whole numbers avoid decimal rounding.`,
        guide: 'functions',
      },
      {
        snippet: `platform = total.Percent(bps)`,
        why: `We work out the platform's cut first. Because the names were declared in the signature, we only assign to them here, with = and not :=.`,
        guide: 'variables',
      },
      {
        snippet: `seller = Money{Cents: total.Cents - platform.Cents, Currency: total.Currency}`,
        why: `The seller gets whatever is left. Calculating the seller's share separately could lose or invent a cent through rounding. Subtracting guarantees the two shares always add up exactly to the total.`,
        guide: 'structs',
      },
    ],
  },
  {
    key: 'whzzbv',
    starts: 'func TestCommissionAlwaysAddsUp(t *testing.T) {',
    points: [
      {
        snippet: `for cents := int64(0); cents <= 10000; cents++ {`,
        why: `Instead of a few examples, the test tries every amount from 0 to 100.00. int64(0) is a conversion that makes the loop variable the same type as the money amounts. Checking a whole range finds rounding bugs that a handful of cases would miss.`,
        guide: 'testing',
      },
      {
        snippet: `for _, bps := range []int64{0, 250, 1000, 2900} {`,
        why: `A slice written right inside the loop: four commission rates, including 0 percent. The underscore ignores the index because we only need the value.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if seller.Cents+platform.Cents != cents || seller.Cents < 0 || platform.Cents < 0 {`,
        why: `The rule that must always hold: the two parts add up to the total and neither is negative. Testing a rule for every input is called a property test. It does not need to know the right answer for each one.`,
        guide: 'testing',
      },
      {
        snippet: `t.Fatalf("99.99 at 10%%: seller %d, platform %d", seller.Cents, platform.Cents)`,
        why: `Two percent signs print one percent sign, because a single % starts a placeholder in a format string. After the rule check there is one concrete example, so a human can see a real number.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: 'vpmn8u',
    starts: 'func mac(secret []byte, ts int64, body []byte) string {',
    points: [
      {
        snippet: `m := hmac.New(sha256.New, secret)`,
        why: `An HMAC is a signature that only someone who knows the secret can make. sha256.New is passed without brackets, because we hand over the function that makes a hash, not a hash itself. The payment provider and we both know the secret, so a forged webhook cannot match.`,
        guide: 'functions',
      },
      {
        snippet: `m.Write([]byte(strconv.FormatInt(ts, 10)))
	m.Write([]byte("."))
	m.Write(body)`,
        why: `The signed text is the timestamp, a dot, then the body. Including the time stops an attacker from re-sending an old valid request later. FormatInt turns the number into text in base 10, and each Write feeds more data into the same hash.`,
        guide: 'strings',
      },
      {
        snippet: `if !hmac.Equal([]byte(got), []byte(mac(secret, ts, body))) {`,
        why: `We work out the signature ourselves and compare. hmac.Equal always takes the same time, so an attacker cannot guess a signature byte by byte by measuring how long the comparison took.`,
        guide: 'strings',
      },
      {
        snippet: `age := now.Sub(time.Unix(ts, 0))
	if age > tolerance || age < -tolerance {`,
        why: `A valid signature is not enough, because a captured request could be replayed. Sub gives the age as a Duration. We refuse anything too old or too far in the future. now is passed in as a value, so a test can use a fixed time.`,
        guide: 'time',
      },
    ],
  },
  {
    key: '9ljbw',
    starts: '// VerifyAny accepts a signature made with any of the given secrets, so a secret can be rotated without',
    points: [
      {
        snippet: `func VerifyAny(secrets [][]byte, header string, body []byte, now time.Time, tolerance time.Duration) error {`,
        why: `secrets is a slice of byte slices, a list of secrets. During a secret change both the old and new secret are valid for a while, so events already on their way are not rejected.`,
        guide: 'slices-maps',
      },
      {
        snippet: `var lastErr error = ErrMismatch`,
        why: `We start with the "signature did not match" error as the default answer, and give the variable its type, error, explicitly. If no secret matches, that is what the caller sees.`,
        guide: 'errors',
      },
      {
        snippet: `matched = true // keep looping: do not return early`,
        why: `We check every secret even after one matches. Returning early would make the function a little faster when the first secret matches, and that difference in time could tell an attacker which secret is the current one.`,
        guide: 'strings',
      },
      {
        snippet: `} else if !errors.Is(err, ErrMismatch) {
			lastErr = err`,
        why: `A malformed header or an expired timestamp is the same for every secret, so we remember it as the more useful error. errors.Is separates "wrong signature" from the other problems.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1oc1fo7',
    starts: 'func (s *Service) Pay(ctx context.Context, buyerID, orderID, source string) (Payment, error) {',
    points: [
      {
        snippet: `if err != nil || o.BuyerID != buyerID {
		return Payment{}, ErrNotPayable // not yours and not found look the same`,
        why: `A missing order and someone else's order give the same error, so nobody can learn which order ids exist. Two checks are joined with ||, and the second only runs if the first is false.`,
        guide: 'errors',
      },
      {
        snippet: `// Step 1: record the INTENT to charge, and commit it, before talking to the provider.`,
        why: `This is the saga idea. First we write down that we are about to charge, so a crash later leaves a record we can follow up. The intent is saved before the risky network call, not after it.`,
      },
      {
        snippet: `ON CONFLICT (order_id) DO UPDATE SET updated_at = now()
		 RETURNING id, order_id, amount_cents, currency, status, coalesce(provider_ref, '')`,
        why: `If the buyer clicks twice, the second insert finds the existing payment instead of creating another. RETURNING gives the row back either way. coalesce turns a missing provider reference into an empty string, because a Go string cannot hold NULL.`,
      },
      {
        snippet: `if p.Status != Processing {
		return p, nil // already decided: a repeat call just reports it
	}`,
        why: `If the payment is already finished, repeating the call just reports the result. Calling Pay twice never charges twice.`,
        guide: 'errors',
      },
      {
        snippet: `c, err := s.PSP.Charge(ctx, p.ID, money.New(p.AmountCents, p.Currency), source)`,
        why: `The call to the payment provider uses no open database transaction, because a network call inside a transaction holds locks while we wait. The payment id is the idempotency key, so a retry of this call is recognised by the provider.`,
        guide: 'context',
      },
      {
        snippet: `case errors.Is(err, ErrUnknown):
		return p, ErrPending // do NOT guess: the webhook or the reconciler will tell us`,
        why: `A timeout does not tell us whether the card was charged. We do not guess. We report "pending" and let the signed webhook or a scheduled check find the truth. A wrong guess means charging twice or giving away goods.`,
        guide: 'errors',
      },
      {
        snippet: `return p, s.markSucceeded(ctx, p.ID, c.ID)`,
        why: `The outcome and the order status change are saved together in one transaction, so an order can never be marked paid without the payment being recorded.`,
      },
    ],
  },
  {
    key: '195q7us',
    starts: '// Refund returns money for a payment, using the same saga shape as Pay:',
    points: [
      {
        snippet: `WHERE id = $1 AND status IN ('needs_refund', 'succeeded', 'refunding')
		  RETURNING coalesce(provider_ref, '')`,
        why: `The update moves the payment to "refunding" only if it is in a state where a refund makes sense. This is a guarded change: a payment that was never paid, or is already refunded, matches nothing. RETURNING hands back the provider reference we need.`,
      },
      {
        snippet: `if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotPayable
	}`,
        why: `No row matched, so there is nothing to refund. We turn the database library's error into one of our own, so callers do not depend on pgx.`,
        guide: 'errors',
      },
      {
        snippet: `s.PSP.Refund(ctx, "refund-"+paymentID, providerRef)`,
        why: `The idempotency key is built from the payment id, so every attempt to refund the same payment uses the same key. If we crash and try again, the provider recognises it and does not refund twice.`,
        guide: 'strings',
      },
      {
        snippet: `return err // ErrUnknown leaves the payment in 'refunding'; calling Refund again resolves it`,
        why: `If we do not know whether the refund happened, we leave the state as "refunding". Calling Refund again is safe, and will settle it. Not knowing is a state we keep, not an error we hide.`,
        guide: 'errors',
      },
      {
        snippet: `WHERE id = $1 AND status = 'refunding'\`, paymentID)`,
        why: `The last step is guarded as well. It only marks the payment refunded if it is still in the refunding state, so two racing calls cannot both finish it.`,
      },
    ],
  },
  {
    key: 's7j65c',
    starts: '// AddEvent is Add with a payload, written in the caller\'s transaction.',
    points: [
      {
        snippet: `func AddEvent(ctx context.Context, tx pgx.Tx, aggregate, aggregateID, kind string, payload any) error {`,
        why: `The function takes the caller's transaction instead of creating one. That is the whole outbox idea: the event row is written in the same transaction as the business change, so either both are saved or neither. payload any accepts a value of any type.`,
        guide: 'interfaces',
      },
      {
        snippet: `b, err := json.Marshal(payload)`,
        why: `Marshal turns the Go value into JSON text. Marshal can fail (for example on a channel value), so we check the error before storing anything.`,
        guide: 'json',
      },
      {
        snippet: `SELECT pg_try_advisory_xact_lock($1)`,
        why: `An advisory lock is a named lock we invent. Only one relay can hold it at a time. Events must be published in order, so we cannot let two relays work at once. The xact version releases automatically when the transaction ends.`,
        guide: 'sync',
      },
      {
        snippet: `if !got {
		return 0, nil // another relay is running; it will publish these
	}`,
        why: `If we did not get the lock, we simply stop without an error. The other relay is doing the job. Not getting the lock is not a failure.`,
        guide: 'errors',
      },
      {
        snippet: `if err := pub.Publish(ctx, e); err != nil {
			break // keep order: everything after this one waits`,
        why: `On a publishing error we stop the loop with break. If we skipped the failed event and sent the next ones, they would arrive out of order. Everything after the failure waits for the next run.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1udz6j8',
    starts: '// Handle applies a "paid" event at most once per event id, even with duplicate or racing deliveries.',
    points: [
      {
        snippet: `INSERT INTO processed_events (consumer, event_id) VALUES ('notifications', $1) ON CONFLICT DO NOTHING`,
        why: `Messages can be delivered more than once. We first record that this consumer has handled this event id. The primary key makes the second insert do nothing, so the record is also the lock that decides which of two racing copies wins.`,
      },
      {
        snippet: `if tag.RowsAffected() == 0 {
		return nil // already handled: acknowledge and do nothing
	}`,
        why: `Zero rows means we handled this event before. We return nil, which means success, so the broker stops redelivering it. Doing nothing is the right result for a duplicate.`,
        guide: 'errors',
      },
      {
        snippet: `// Same transaction: "handled" and the effect commit together or not at all.`,
        why: `The effect, creating a notification, uses the same transaction as the marker. If it fails, the marker is undone too, so the event will be tried again. Either both happen or neither does.`,
      },
      {
        snippet: `func Handle(ctx context.Context, tx pgx.Tx, e outbox.Event) error {`,
        why: `The caller owns the transaction and passes it in, so the caller decides when to commit. A function that takes a transaction as an argument is easy to combine with other work.`,
        guide: 'functions',
      },
    ],
  },
  {
    key: 'jjg5y0',
    starts: '// NewClient builds a client with the safe producer defaults: wait for all in-sync replicas, and idempotent',
    points: [
      {
        snippet: `func NewClient(brokers []string, opts ...kgo.Opt) (*kgo.Client, error) {`,
        why: `opts ...kgo.Opt is variadic: the caller can add any number of extra options, or none. This pattern, called functional options, lets a function have safe defaults that callers can still change.`,
        guide: 'functions',
      },
      {
        snippet: `return kgo.NewClient(append(base, opts...)...)`,
        why: `opts... spreads a slice into separate arguments. We join our safe defaults with the caller's options. The final dots spread the combined slice into NewClient, which takes options one by one.`,
        guide: 'slices-maps',
      },
      {
        snippet: `kgo.RequiredAcks(kgo.AllISRAcks()),`,
        why: `We ask Kafka to confirm only when all the in-sync copies of the message have it. This is slower than confirming from one machine, but a broker failure cannot lose an event that we were told was safe.`,
      },
      {
        snippet: `Key:     []byte(e.Aggregate + ":" + e.AggregateID), // same order, same partition, same sequence`,
        why: `The key decides the partition. All events of one order share a key, so they go to the same partition and keep their order. Different orders can be processed in parallel. Kafka keys are bytes, so the text is converted.`,
        guide: 'strings',
      },
      {
        snippet: `rec := &kgo.Record{`,
        why: `The & makes a pointer to a new Record, which is what the client expects. Fields are named in the literal, so reading the code tells you what each value is.`,
        guide: 'pointers',
      },
      {
        snippet: `return p.Client.ProduceSync(ctx, rec).FirstErr()`,
        why: `ProduceSync waits for the broker to confirm. Only after it returns nil is the outbox row marked as sent, so a failure means the event is sent again later. That may produce a duplicate, which the consumers are built to handle.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'papv0m',
    starts: 'func outOfOrder(t *testing.T, key []byte, opts ...kgo.Opt) int {',
    points: [
      {
        snippet: `func outOfOrder(t *testing.T, key []byte, opts ...kgo.Opt) int {`,
        why: `A helper that sends 30 events with the key it is given, reads them back, and returns how many arrived out of order. The test calls it twice: with a real key and with no key. Passing the key and options in lets one helper run both experiments.`,
        guide: 'testing',
      },
      {
        snippet: `defer prod.Close()`,
        why: `Close the producer when the function ends, on every path, so a failing test does not leave connections open.`,
        guide: 'defer',
      },
      {
        snippet: `var highest int64 = -1
	bad, got := 0, 0`,
        why: `highest remembers the biggest id seen so far. The second line declares two variables at once with :=. If an event arrives with an id lower than one already seen, it was delivered out of order.`,
        guide: 'variables',
      },
      {
        snippet: `cl.PollFetches(ctx).EachRecord(func(r *kgo.Record) {`,
        why: `EachRecord calls our function for every record fetched. The function is a closure, so it can change the variables bad, got and highest from outside. The closure sees the real variables, not copies.`,
        guide: 'closures',
      },
      {
        snippet: `ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()`,
        why: `A test that waits for messages needs a deadline, or a mistake makes it hang for ever. After 20 seconds the context cancels, polling returns, and the test fails with a clear message.`,
        guide: 'context',
      },
      {
        snippet: `cl := consumer(t, tp, "g-"+uuid.NewString()[:8])`,
        why: `Each run uses a new consumer group name, so old committed positions from earlier runs cannot interfere. [:8] takes the first 8 characters of the string.`,
        guide: 'strings',
      },
    ],
  },
];
