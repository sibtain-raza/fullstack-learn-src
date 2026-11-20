import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const orderSaga: LessonSource = {
  id: 'mk-order-saga',
  title: 'The payment saga: coordinating an order and a charge without a distributed transaction',
  level: 'Advanced',
  summary:
    'An order lives in your database and a charge lives in the provider\'s. They cannot share a transaction, so build a saga: record intent, call out with no locks held, settle atomically, compensate on failure, and reconcile what is stuck. Includes the edge case of money arriving for a cancelled order.',
  objectives: [
    'Explain why a database transaction cannot span a database and an external API',
    'Implement a saga with durable intent, an idempotent external call, atomic settlement and a compensating action',
    'Resolve stuck payments with webhooks and a reconciliation job that uses the database clock',
    'Handle "money arrived for something we cancelled" explicitly instead of ignoring it',
  ],
  sections: [
    {
      heading: 'Two systems, one outcome, no shared transaction',
      paragraphs: [
        'Paying for an order changes two systems. In your database, the order moves from `pending` to `paid`. At the provider, a charge is created. You want both or neither, which is exactly what a transaction promises, but a transaction needs one system that can roll everything back. The provider\'s API is not part of your database\'s transaction: a `COMMIT` cannot un-charge a card. This is the problem of **distributed consistency**, and the honest answer is that **you cannot have an atomic update across two independent systems**.',
        'The answer in practice is a **saga**: a sequence of local steps, each of which is atomic by itself, with a **compensating action** for each step that can be undone, and a way to resume after a crash. Instead of preventing every inconsistent moment, a saga makes sure inconsistency is always **recorded, bounded and repaired**. For a payment the steps are small, and getting their order exactly right is the whole lesson.',
        'Three principles do most of the work. **Persist the intent before the side effect**: write down "we are about to charge order X" and commit it, so that a crash leaves evidence. **Make the external call idempotent**: send an idempotency key so repeating it is harmless. **Never hold a lock or an open transaction across the network call**: the provider might take ten seconds, and a hot order or product row locked for that long blocks everyone else.',
      ],
    },
    {
      heading: 'The four steps of `Pay`',
      paragraphs: [
        '**Step 1, record the intent.** Insert a `payments` row for the order with status `processing`, `UNIQUE (order_id)` so there is only ever one payment per order, and `ON CONFLICT` returning the existing row so a repeated "pay" call finds it. Commit. The payment\'s **own id becomes the idempotency key** for the provider. If the process dies right after this commit, the row remains and the reconciler can find it.',
        '**Step 2, call the provider** with no transaction open. There are three outcomes from the previous lesson. **Succeeded**: go to step 3. **Declined**: run the compensation. **Unknown** (timeout): do nothing except return "processing" (HTTP 202) to the buyer. Do **not** guess.',
        '**Step 3, settle atomically.** In one transaction: `UPDATE payments SET status = \'succeeded\' WHERE id = $1 AND status = \'processing\'`, then `UPDATE orders SET status = \'paid\' WHERE id = $2 AND status = \'pending\'`, then insert the "paid" event into the outbox. The `AND status = ...` guards make it **idempotent and race-safe**: whichever of the synchronous response, the webhook or the reconciler gets there first wins, and the others find nothing to update. This is why all three paths call the same `markSucceeded` function.',
        '**Compensation, on a decline.** The reserved stock must go back and the order must not stay pending forever. `markFailed` runs in one transaction: payment to `failed`, order to `cancelled`, stock restored, a "payment_failed" event written. A compensating action is a **new forward step that semantically undoes** an earlier one; it is not a rollback, and it must itself be idempotent, which the same status guard provides.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/payments/payments.go',
          code: `func (s *Service) Pay(ctx context.Context, buyerID, orderID, source string) (Payment, error) {
	o, err := s.Orders.ByID(ctx, orderID)
	if err != nil || o.BuyerID != buyerID {
		return Payment{}, ErrNotPayable // not yours and not found look the same
	}

	// Step 1: record the INTENT to charge, and commit it, before talking to the provider.
	var p Payment
	err = s.Pool.QueryRow(ctx,
		\`INSERT INTO payments (order_id, amount_cents, currency) VALUES ($1, $2, $3)
		 ON CONFLICT (order_id) DO UPDATE SET updated_at = now()
		 RETURNING id, order_id, amount_cents, currency, status, coalesce(provider_ref, '')\`,
		orderID, o.TotalCents, o.Currency).Scan(&p.ID, &p.OrderID, &p.AmountCents, &p.Currency, &p.Status, &p.ProviderRef)
	if err != nil {
		return Payment{}, err
	}
	if p.Status != Processing {
		return p, nil // already decided: a repeat call just reports it
	}

	// Step 2: call the provider with NO transaction open. The payment id is the idempotency key.
	c, err := s.PSP.Charge(ctx, p.ID, money.New(p.AmountCents, p.Currency), source)
	switch {
	case errors.Is(err, ErrDeclined):
		return p, s.markFailed(ctx, p.ID) // compensation: cancel the order, restore stock
	case errors.Is(err, ErrUnknown):
		return p, ErrPending // do NOT guess: the webhook or the reconciler will tell us
	}
	// Step 3: record the outcome, atomically with the order's status change.
	return p, s.markSucceeded(ctx, p.ID, c.ID)
}`,
        },
      ],
      walkthrough: {
        title: 'A payment whose response is lost, from click to paid',
        steps: [
          'The buyer submits payment for order O. Step 1 commits a `payments` row (`processing`, amount 50.00) and the stock stays reserved for the pending order.',
          'Step 2 calls the provider with the payment id as the idempotency key. The provider charges the card but the answer arrives after our timeout, so the client returns `ErrUnknown`.',
          '`Pay` returns `ErrPending` and the HTTP layer answers **202 Accepted**: "the payment is processing". The order stays `pending`, the stock stays reserved.',
          'The provider\'s webhook `charge.succeeded` arrives (or, if it never does, the reconciler runs and asks the provider by key). Either path calls `markSucceeded`.',
          '`markSucceeded` flips the payment and the order in one transaction and writes the "paid" event to the outbox. A second webhook or a reconciler run later finds the payment no longer `processing` and does nothing.',
        ],
      },
    },
    {
      heading: 'Reconciliation and the awkward cases',
      paragraphs: [
        'Webhooks can be delayed or lost, so a saga needs a **reconciler**: a job that finds payments stuck in `processing` for longer than a few minutes and asks the provider what happened, using `Lookup(key)`. If the provider says succeeded, settle; if failed, compensate; if the provider **never heard of the key** and enough time has passed, the request never arrived (we crashed between step 1 and step 2), so it is safe to mark the payment failed and release the order. Both the test for a lost response and the test for "the provider never saw it" exercise this.',
        'One practical trap: **which clock?** The reconciler selects "payments older than N minutes". If it compares a timestamp stored by the database against the application server\'s clock, any clock difference between the two machines shifts the window; in our own tests a Docker VM and the host disagreed by enough to make "older than zero seconds" false. Do the arithmetic in SQL with `now()` and let the database be the only clock for ages.',
        'The ugly case is **money arriving for something you have already given up on**. The buyer cancels the order while the charge is in flight, then the provider confirms the charge. The order is now `cancelled` and cannot become `paid` (the status guard refuses), yet you hold the buyer\'s money. The code does not pretend this cannot happen. `markSucceeded` notices that the order transition failed, marks the payment **`needs_refund`**, and writes a "needs_refund" event, so that a refund job or a person acts on it. The rule: when an invariant cannot be restored automatically, **record the discrepancy explicitly**; an invisible inconsistency is the worst kind.',
        'Finally, think about what the buyer sees. 200 means paid. **402** means declined and the order is cancelled. **202** means processing: show "we are confirming your payment" and let the order page poll or update when the "paid" event is delivered. Never tell a buyer "payment failed, try again" in the unknown case, or they will pay twice (the same payment row and provider key stops a double charge on our side, but not a buyer who creates a second order).',
      ],
      callout: {
        tone: 'deep',
        title: 'Orchestration and choreography',
        body: 'Here one service (payments) drives the steps: orchestration. In a larger system, services can instead react to each other\'s events without a central driver: choreography. Orchestration is easier to follow and debug; choreography couples services less. Workflow engines such as Temporal make long-running orchestrations durable so you write the steps as ordinary code.',
      },
    },
  ],
  takeaways: [
    'A database transaction cannot include an external API call, so coordinate with a saga: local atomic steps, compensations and recovery.',
    'Persist the intent before the side effect, make the external call idempotent, and never hold locks across it.',
    'Settle payment and order in one transaction guarded by status = processing, so webhook, response and reconciler can all call it safely.',
    'Compensate a decline by cancelling the order and restoring stock in one idempotent transaction.',
    'Reconcile stuck payments by asking the provider with the same key, use the database clock for ages, and flag money received for a cancelled order as needs_refund.',
  ],
  recall: [
    {
      prompt: 'What are the four steps of the Pay saga?',
      answer: 'Record intent (committed payment row), call the provider with no locks held, settle payment and order atomically on success, or compensate by cancelling and restoring stock on a decline.',
    },
    {
      prompt: 'Why is the payment id used as the idempotency key?',
      answer: 'It is created before the call and is unique per order, so repeating the call (retry, reconciler) identifies the same charge and cannot create a second one.',
    },
    {
      prompt: 'Why do webhook, response and reconciler all call the same markSucceeded?',
      answer: 'Its status guard (WHERE status = processing) makes it idempotent, so whichever path runs first settles the payment and the others do nothing.',
    },
    {
      prompt: 'What happens if a charge succeeds for an order that was cancelled meanwhile?',
      answer: 'The order cannot become paid, so the payment is marked needs_refund and an event is written, making the discrepancy visible for a refund.',
    },
  ],
  exercises: [
    {
      title: 'Refund a paid order',
      prompt:
        'Add `Refund(ctx, paymentID)` that handles a payment in `needs_refund` or `succeeded` status. It must (1) record intent by setting the payment status to `refunding` (add it to the CHECK), (2) call a `PSP.Refund(ctx, key, chargeID)` with idempotency key `"refund-"+paymentID`, then (3) settle with `refunded` in one guarded transaction. Write the happy path test and the test where the refund call times out: the payment stays `refunding` and a later call settles it without refunding twice.',
      hints: [
        'The guard for step 1 is `UPDATE payments SET status = \'refunding\' WHERE id = $1 AND status IN (\'needs_refund\', \'succeeded\')`; if no row is updated the refund is not applicable (or already underway).',
        'Add `POST /refunds` to the stub keyed by idempotency key, returning the same refund for the same key.',
        'Treat an unknown outcome exactly as for charges: leave `refunding` and resolve by calling again with the same key.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/payments/refund.go',
          code: `// Refund returns money for a payment, using the same saga shape as Pay:
// intent first, then an idempotent external call, then an atomic settlement.
func (s *Service) Refund(ctx context.Context, paymentID string) error {
	var providerRef string
	err := s.Pool.QueryRow(ctx,
		\`UPDATE payments SET status = 'refunding', updated_at = now()
		  WHERE id = $1 AND status IN ('needs_refund', 'succeeded', 'refunding')
		  RETURNING coalesce(provider_ref, '')\`, paymentID).Scan(&providerRef)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotPayable
	}
	if err != nil {
		return err
	}
	// The key is derived from the payment, so repeating this whole function never refunds twice.
	if err := s.PSP.Refund(ctx, "refund-"+paymentID, providerRef); err != nil {
		return err // ErrUnknown leaves the payment in 'refunding'; calling Refund again resolves it
	}
	_, err = s.Pool.Exec(ctx,
		\`UPDATE payments SET status = 'refunded', updated_at = now() WHERE id = $1 AND status = 'refunding'\`, paymentID)
	return err
}`,
        },
      ],
      explanation:
        'A refund is just another two-system update, so it gets the same saga shape. Because the key is derived from the payment id and each step is guarded, the whole function can be run again after any failure without refunding twice.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A payment saga in your marketplace with durable intent, an idempotent provider call, atomic settlement, a compensating cancel on decline, a reconciler that resolves a lost response, and a needs_refund path, each proven by a test.',
    minutes: 120,
    steps: [
      'Write the `payments` table with `UNIQUE (order_id)` and the `Pay` function: insert intent with `ON CONFLICT`, call the provider with the payment id as key, and map the three outcomes.',
      'Write `markSucceeded` and `markFailed` with status guards and outbox events; test the decline restores stock and 20 concurrent settlements produce one event.',
      'Write `Reconcile` using the database clock; test a lost response is settled and a payment the provider never saw is failed and the stock released.',
      'Test the cancelled-while-charging case ends in `needs_refund`, then implement `Refund` from the exercise with an idempotent key.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why can one database transaction not cover "mark order paid" and "charge the card"?',
      [
        'The provider\'s API is outside the database, so COMMIT cannot undo it',
        'PostgreSQL does not allow more than one UPDATE in a transaction',
        'Payments must always run in a separate database for security',
        'Network calls are forbidden inside any transaction by the driver',
      ],
      0,
      'A rollback cannot un-charge a card. Two independent systems cannot be updated atomically, which is why a saga is needed.',
    ),
    q(
      undefined,
      'Why is the payments row inserted and committed before calling the provider?',
      [
        'So the provider can read it from our database directly',
        'To make the HTTP response to the buyer a little faster',
        'To leave evidence of the intent in case we crash afterwards',
        'Because PostgreSQL requires an insert before any update',
      ],
      2,
      'If the process dies after the charge, the committed row is how the reconciler discovers and resolves what happened.',
    ),
    q(
      undefined,
      'The provider times out. What does Pay return and what is the order\'s status?',
      [
        'ErrDeclined, and the order is cancelled with stock restored',
        'Success, and the order moves to paid after a short delay',
        'ErrPending, and the order stays pending with stock reserved',
        'A 500 error, and the payment row is deleted immediately',
      ],
      2,
      'The outcome is unknown, so nothing is decided: the payment stays processing and the webhook or reconciler settles it.',
    ),
    q(
      'Spot the bug',
      'What is wrong with how this code settles a successful payment?',
      [
        'The two updates are separate statements, not one transaction',
        'It uses UPDATE where it should use an INSERT for the payment',
        'It calls the provider before it has read the order record',
        'It returns the payment before the order has been loaded',
      ],
      0,
      'A crash between the two statements leaves a succeeded payment on a pending order. Both updates, and the outbox row, must commit together with status guards.',
      `pool.Exec(ctx, "UPDATE payments SET status='succeeded' WHERE id=$1", paymentID)
// <- a crash here leaves the money taken and the order still pending
pool.Exec(ctx, "UPDATE orders SET status='paid' WHERE id=$1", orderID)`,
    ),
    q(
      undefined,
      'The reconciler\'s "older than 5 minutes" test compares a database timestamp with the app server clock. What can go wrong?',
      [
        'Nothing, because every machine clock always agrees',
        'Clock skew between machines moves the window and breaks the test',
        'The comparison is always true after the first five minutes',
        'PostgreSQL stores timestamps as text so comparison is invalid',
      ],
      1,
      'Different machines disagree by seconds or more. Compute ages in SQL with now() so the database is the only clock involved.',
    ),
    q(
      undefined,
      'A charge succeeds for an order the buyer cancelled while it was in flight. What should the system do?',
      [
        'Mark the order paid anyway and ship it to the buyer',
        'Ignore the event because the order is already cancelled',
        'Delete the payment record so the books look consistent',
        'Mark the payment needs_refund and emit an event for it',
      ],
      3,
      'The order cannot become paid, but the money is held. Recording the discrepancy explicitly lets a refund process or a person fix it.',
    ),
  ],
};
