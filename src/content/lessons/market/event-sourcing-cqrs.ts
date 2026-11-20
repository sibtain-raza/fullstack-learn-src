import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const eventSourcingCqrs: LessonSource = {
  id: 'mk-event-sourcing-cqrs',
  title: 'Event sourcing and CQRS: an order as a log of facts, optimistic appends and a read model you can rebuild',
  level: 'Advanced',
  summary:
    'Store an order as the list of things that happened to it instead of a row that is overwritten. Decide with pure functions, append with a version check so two writers cannot both win, fold the log into current state, replay the past, and build a separate read model with a projector that can be thrown away and rebuilt identically. Learn when this earns its complexity and when it does not.',
  objectives: [
    'Explain event sourcing and CQRS, and how they differ from CRUD and from the outbox pattern',
    'Implement decide and apply functions and an append-only store with optimistic concurrency',
    'Build a projector with a transactional checkpoint and prove a rebuild gives identical results',
    'Weigh the costs (schema evolution, eventual consistency, tooling) against the benefits (audit, replay, new read models)',
  ],
  sections: [
    {
      heading: 'Store what happened, not what is',
      paragraphs: [
        'In the CRUD style an order is a row. Pay for it and the status column changes from `placed` to `paid`; the previous value is gone. If someone asks "when was it paid, by whom, and was it ever cancelled and re-opened?" the row cannot say, so you add audit tables and triggers and hope they stay in step. **Event sourcing** turns this around. The **source of truth is an append-only log of events**: `order.placed`, `order.paid`, `order.shipped`. Nothing is ever updated or deleted. The current state is not stored at all; it is computed by **folding** the events from the beginning.',
        'This is how an accountant already works. A ledger is a list of entries that are never erased; a correction is a new entry; the balance is the sum. You gain properties for free. A complete **audit trail**, because the history is the data. **Time travel**: replay only the first two events and you know the order as it was after payment. **Debuggability**: reproduce any bug by replaying the events that led to it. And **new views later**: a report nobody thought of in year one can be built by reading the same old events.',
        'Do not confuse it with the **outbox** from Phase 5. The outbox is a small table that makes a change and its announcement atomic; the order row remains the source of truth and the outbox row is a message about it. In event sourcing the events **are** the truth and other things (read models, other services) are derived from them. They combine well, since the event log can also feed other contexts, but they solve different problems.',
        '**CQRS**, command query responsibility segregation, is the companion idea: use different models for changing data (the **command** side, which enforces rules) and for reading it (the **query** side, shaped for the screens). A list of "my orders with totals and status" is awkward to produce by folding events on every request, so a **read model**, an ordinary table kept up to date by a projector, serves it. CQRS can be used without event sourcing, but event sourcing nearly always needs it.',
      ],
    },
    {
      heading: 'Decide, apply, append',
      paragraphs: [
        'The package `internal/eventsrc` separates three jobs. **Apply** is a pure function from the current state and one event to the next state: `placed` sets buyer, total and status, `paid` sets the status to paid. It does no validation, because an event is a **fact that already happened**; refusing it now would make history unreplayable. **Decide** functions hold the business rules. `Pay(state)` returns a `paid` event only if the status is `placed`, `Ship` only if paid, `Cancel` only before shipping, and a `Place` on an existing order is refused. A refusal is an error wrapping `ErrRule`. Because both are plain functions of values, they need no database to test: a test places, pays and ships an order, checks the folded state, and replays only the first two events to see it was `paid`.',
        'The **store** writes events with `(stream_id, version)` as a unique key. To append, you pass the version you read; the events are inserted as versions `expected+1`, `expected+2` and so on in one transaction. If another writer got there first, the unique key rejects the insert and you get `ErrConcurrent`. This is **optimistic concurrency** without any lock held during the decision. We tested the worst case: both a `Pay` and a `Cancel` decided from version 1 and tried to append version 2 at the same moment. Exactly **one** won; the stream held two events, not three. The loser must re-read, because its decision was made on facts that are no longer current.',
        '`Store.Do` packages that loop: load events, fold, call the decide function, append, and on `ErrConcurrent` try again with fresh state, up to five times. A business refusal (`ErrRule`) is **final** and is returned immediately, since retrying cannot change the rules. A second test raced a `Pay` against a `Cancel` through `Do`. Either order is legal and both outcomes were handled: pay then cancel produced three events and a cancelled order, or cancel first made the pay fail with `ErrRule` and left two events. The invariant "a shipped order cannot be cancelled" can never be violated, because the decision always runs against the state that includes every earlier event.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/eventsrc/store.go',
          code: `// Append writes events as versions expected+1, expected+2, ... in one transaction. The unique key on
// (stream_id, version) is the optimistic lock: of two writers that read version 3, only one can write 4.
func (s Store) Append(ctx context.Context, stream string, expected int, evs []Event) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	for i, e := range evs {
		_, err := tx.Exec(ctx, \`INSERT INTO order_events (stream_id, version, kind, data) VALUES ($1,$2,$3,$4)\`,
			stream, expected+i+1, e.Kind, []byte(e.Data))
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			return ErrConcurrent // someone else wrote this version first: our decision used old facts
		}
		if err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}`,
        },
      ],
      walkthrough: {
        title: 'Paying an order, start to finish',
        steps: [
          'A payment webhook arrives for order `o-9`. The handler calls `store.Do(ctx, "o-9", Pay...)`. `Do` loads the events of the stream: `[placed]`, version 1.',
          'It folds them into the state: status `placed`, total 5000, version 1. It calls `Pay(state, "card")`, which checks the status is `placed` and returns one event, `order.paid`.',
          '`Append` inserts that event as version 2 inside a transaction. The unique key accepts it because nobody else wrote version 2, and the transaction commits.',
          'If a cancel had committed version 2 a moment earlier, the insert would have hit the unique key and returned `ErrConcurrent`. `Do` would reload (now `[placed, cancelled]`), fold to `cancelled`, and `Pay` would refuse with `ErrRule`.',
          'The projector, running separately, later reads the new event by its global sequence number and updates the `order_summary` row that the "my orders" screen reads.',
        ],
      },
    },
    {
      heading: 'The read model, and what it costs',
      paragraphs: [
        'The `Projector` keeps the table `order_summary(order_id, buyer, status, total_cents, events)` up to date. It reads events with a global `seq` greater than its **checkpoint**, applies each to the summary and advances the checkpoint, all in **one transaction**. That detail is what makes it crash-safe: after a crash the checkpoint and the summary are either both ahead or both behind, never one without the other, and applying `placed` uses `ON CONFLICT DO NOTHING` so a retry is harmless. The read model is **eventually consistent**: between an append and the next projector run, the summary is behind. Our test shows it: before the projector ran the read model had zero rows; after one run with a batch of 7 it was partway; after catching up it held all 20 orders.',
        'The decisive test is the **rebuild**. We seeded 20 orders with a mix of paid, shipped and cancelled, producing 38 events. The test compared every summary row with the fold of that order\'s events (they agreed), then ran `Rebuild`, which truncates the summary, deletes the checkpoint and replays the whole log. It replayed all **38** events and every row came out **identical**. That is the superpower: a read model is disposable. When a bug corrupts it, or a new screen needs a different shape, you fix the projector and rebuild, with no data migration and no fear.',
        'Be honest about the costs. **Eventual consistency**: a user who just paid may briefly see the old status, so the screen should read from the command side or wait for the projector for the order they just touched. **Schema evolution**: events are immutable and live for ever, so a change to `order.placed` must stay readable; you version event types and write **upcasters** that translate old events when loading, and an unknown kind must stop the fold loudly (a test checks this) rather than be skipped silently. **Log growth**: long streams fold slowly, so you add **snapshots** every N events and replay only the tail. **Deleting data**: a privacy request cannot edit an immutable log, so personal data is often kept out of events (reference it by id) or encrypted with a key you can destroy. And **tooling and thinking**: your team must learn a different model for a benefit that not every domain needs.',
        'So when is it worth it? When history is the product (finance, orders with disputes, compliance), when many different read shapes are needed, or when replaying events to find bugs is valuable. When it is not: simple CRUD data such as a seller\'s profile, settings, or a product description. The marketplace keeps catalog and identity as plain tables and uses events for the order lifecycle only, which is the usual, sensible compromise. Adopt it per aggregate, not per company.',
      ],
      callout: {
        tone: 'warn',
        title: 'Events are public API',
        body: 'Once other services or projectors read an event, its shape is a contract. Add fields rather than change them, version the kind, and test that old events still decode. Treat the log like a database migration history that you can never rewrite.',
      },
    },
  ],
  takeaways: [
    'Event sourcing stores immutable events as the source of truth and computes state by folding them; you get audit, replay and new views for free.',
    'Apply is pure and never validates (events are facts); decide functions hold the rules and return events or refuse with a business error.',
    'A unique (stream_id, version) key is the optimistic lock: of two writers deciding on version 1, exactly one appended version 2, and the loser re-reads.',
    'The projector moves the read model and its checkpoint in one transaction; a rebuild replayed 38 events and gave identical rows for 20 orders.',
    'Count the costs (eventual consistency, event versioning, snapshots, privacy) and use it only for aggregates where history is valuable.',
  ],
  recall: [
    {
      prompt: 'How is event sourcing different from the outbox pattern?',
      answer: 'In event sourcing the events are the source of truth and state is derived; the outbox is only a message table that makes a change and its announcement atomic while the row stays the truth.',
    },
    {
      prompt: 'Why does the apply function not validate?',
      answer: 'An event is a fact that already happened; refusing it during replay would make the history impossible to rebuild.',
    },
    {
      prompt: 'What stops two writers from both appending version 2?',
      answer: 'The unique key on (stream_id, version): one insert succeeds and the other gets a unique violation, reported as ErrConcurrent.',
    },
    {
      prompt: 'Why can the read model be rebuilt safely?',
      answer: 'It is derived entirely from the log, so truncating it and replaying every event reproduces it exactly.',
    },
  ],
  exercises: [
    {
      title: 'Snapshots for long streams',
      prompt:
        'Folding a stream of 10,000 events on every command is slow. Add `Snapshot{Version int; State Order}` and a function `ReplayFrom(snap Snapshot, tail []Event) (Order, error)` that starts from the snapshot and applies only the events after it. Test that for a stream of 50 events with a snapshot taken at version 30, replaying from the snapshot plus the last 20 events gives exactly the same `Order` as replaying all 50.',
      hints: [
        'The snapshot is just the folded Order at some version; the tail is the events with a higher version.',
        'Start the fold from `snap.State` instead of the zero value, and keep `Version` counting from the snapshot.',
        'Build the 50 events by alternating legal decisions, or use a long sequence of the same kind that Apply accepts.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/eventsrc/order.go',
          code: `type Snapshot struct {
	Version int
	State   Order
}

// ReplayFrom folds only the events after the snapshot. The result must equal a full replay.
func ReplayFrom(snap Snapshot, tail []Event) (Order, error) {
	o := snap.State
	var err error
	for _, e := range tail {
		if o, err = o.Apply(e); err != nil {
			return o, err
		}
	}
	return o, nil
}`,
        },
      ],
      explanation:
        'A snapshot is only a cache of a fold, so correctness is easy to test: the cached path must equal the full path. Take one every few hundred events and replay just the tail.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An event-sourced order in your marketplace: pure apply and decide functions, an append-only table with a unique version key, a Do loop that retries on concurrency conflicts and stops on business refusals, a projector that moves a read model and its checkpoint in one transaction, and tests proving one winner among racing writers and an identical rebuild.',
    minutes: 130,
    steps: [
      'Write the events, `Apply`, `Replay` with an optional cut-off, and the four decide functions; test the folded state, a replay to version 2 and every refused transition.',
      'Create the `order_events`, `order_summary` and `projection_checkpoints` tables; write `Append`, `Load` and `Do`; race a pay and a cancel from the same version and assert exactly one append wins.',
      'Write the projector with a batch size and a transactional checkpoint; assert the lag, the catch-up, that a caught-up run applies nothing, and that every summary row equals the fold.',
      'Write `Rebuild`, seed 20 orders, assert identical results after rebuilding, and add a test that an unknown event kind stops the fold.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two requests read an order at version 1 and both try to append version 2. What happens?',
      [
        'One append succeeds and the other fails on the unique key and must re-read',
        'Both appends succeed and the database stores two events that are both version 2',
        'Both appends fail so that neither request can change the order by mistake',
        'The second append replaces the first event so that only the last one is kept',
      ],
      0,
      'The unique (stream_id, version) key lets one insert in and rejects the other, which is optimistic concurrency.',
    ),
    q(
      undefined,
      'Why must the apply function not check business rules?',
      [
        'Events are facts that already happened, and refusing one would break replaying history',
        'Business rules are not allowed to run in a function that has no database access at all',
        'Validation is too slow to run on every event when the state is being rebuilt from the log',
        'Go does not let a function return an error when it is used to fold a list of events',
      ],
      0,
      'Rules belong in the decide step, before the event exists. Once it is in the log, replay must always accept it.',
    ),
    q(
      undefined,
      'The order_summary table is corrupted by a projector bug. What is the safest fix?',
      [
        'Fix the projector, then truncate the summary and replay the whole event log',
        'Edit the corrupted rows by hand until they match what the screens should show',
        'Delete the events that produced the corrupted rows so the summary can be redone',
        'Restore the event log from yesterday\'s backup and run the old projector again',
      ],
      0,
      'The read model is derived from the log, so it can be discarded and rebuilt; the log itself must never be edited.',
    ),
    q(
      'Predict the output',
      'What status does the folded order have after these events?',
      [
        'cancelled, because each event is applied in order and the last one sets the status',
        'paid, because the first payment event cannot be changed by a later event of a kind',
        'placed, because the order is only changed when the events are saved to the table',
        'shipped, because the status always goes forward and never returns to a lower value',
      ],
      0,
      'Apply processes events in order. The cancellation is the last fact, so the status is cancelled.',
      `events := []Event{
	ev("order.placed", Placed{"ana", 5000}),
	ev("order.paid", Paid{"card"}),
	ev("order.cancelled", Cancelled{"changed mind"}),
}
state, _ := Replay(events, 0)
fmt.Println(state.Status)`,
    ),
    q(
      undefined,
      'A user pays and immediately reloads the orders list, which still shows "placed". What explains this?',
      [
        'The read model is eventually consistent and the projector has not caught up yet',
        'The payment failed silently, so the order was never changed in the event log',
        'The event log keeps the old status until the next scheduled backup is taken',
        'The browser cached the page because events are not allowed to change a status',
      ],
      0,
      'The projector updates the read model after the append, so there is a short window where the list is behind the log.',
    ),
    q(
      undefined,
      'Which aggregate is the best fit for event sourcing in the marketplace?',
      [
        'The order lifecycle, because its history matters for disputes and audits',
        'A seller\'s display name, because it changes rarely and has no real history',
        'The list of country names, because it is read often and updated almost never',
        'A product description, because the latest text is the only version that counts',
      ],
      0,
      'Event sourcing pays off where history is valuable. Simple profile and reference data are better as plain tables.',
    ),
  ],
};
