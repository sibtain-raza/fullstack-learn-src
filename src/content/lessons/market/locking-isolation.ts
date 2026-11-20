import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const lockingIsolation: LessonSource = {
  id: 'mk-locking-isolation',
  title: 'Locking strategies and isolation levels: pessimistic, optimistic, atomic updates and retries',
  level: 'Advanced',
  summary:
    'Compare the four ways to protect a shared row (row locks, atomic conditional updates, compare-and-swap with a version or status, and higher isolation with retries), see lost updates happen silently under READ COMMITTED, and learn when each tool is the right one.',
  objectives: [
    'Describe the main isolation levels and the anomalies they allow',
    'Show a lost update under READ COMMITTED and a refused one under REPEATABLE READ',
    'Choose between pessimistic locking, atomic updates, compare-and-swap and retries for a given contention pattern',
    'Write a retry loop for serialization failures and deadlocks that is safe and bounded',
  ],
  sections: [
    {
      heading: 'Isolation levels in plain terms',
      paragraphs: [
        'Isolation answers one question: how much of what other transactions are doing is visible to me while I run? The SQL standard defines levels by which odd behaviours, called **anomalies**, they permit. A **dirty read** sees another transaction\'s uncommitted data. A **non-repeatable read** reads the same row twice and gets different values because someone committed in between. A **phantom** runs the same query twice and gets different **rows** for the same reason. A **lost update** is two read-then-write cycles overwriting each other. PostgreSQL implements three levels in practice.',
        '**READ COMMITTED** (the default) gives each *statement* a fresh view of data committed so far. It prevents dirty reads, but a non-repeatable read, a phantom and a lost update are all possible across statements. **REPEATABLE READ** gives the whole transaction one snapshot taken at its start (in PostgreSQL it also prevents phantoms), and if you try to update a row that someone else changed since your snapshot it **refuses** with a serialization failure (SQLSTATE 40001) instead of letting you overwrite it. **SERIALIZABLE** goes further and guarantees the outcome is as if transactions had run one at a time, aborting any that would break that illusion (also 40001).',
        'Higher isolation is not simply "safer and slower". It changes the **contract**: weaker levels let anomalies through silently, stronger levels turn them into **errors you must handle by retrying**. The cost of REPEATABLE READ and SERIALIZABLE is not mainly speed; it is that your code must be written to retry. The test below makes the difference visible.',
      ],
    },
    {
      heading: 'Silent versus loud: measuring a lost update',
      paragraphs: [
        'The test runs 20 concurrent transactions, each doing a read-modify-write in application code: read the stock, wait three milliseconds, write `stock + 1`. The right final value is 20. Under **READ COMMITTED**, all 20 transactions reported success, and the final value was **5**. Fifteen increments vanished and nobody was told. Under **REPEATABLE READ** with a retry loop, **14 reported success and the final value was 14**: six transactions gave up after exhausting their retries, but every increment that was acknowledged really happened.',
        'Read those two results carefully, because they show the real guarantee. REPEATABLE READ did not make all 20 succeed. It made **failure loud**. A transaction that would have overwritten someone else\'s change got an error instead, so the number of successes equalled the final value. Under READ COMMITTED the number of "successes" (20) and the truth (5) disagreed, which in a shop is overselling, double refunds and wrong balances that no log will ever show.',
        'It also shows the limit of retries. Twenty transactions fighting over **one row** serialise through it, and each retry round lets only one through, so with a budget of five attempts six callers lost. Retrying is a tool for **occasional** conflicts. If one row is contended by many writers all the time (a global counter, a hot product), retrying degrades into a thundering crowd, and you should switch to a method that **queues** the writers (a row lock) or does the arithmetic in the database (an atomic update).',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/orders/orders.go',
          code: `// retrySerialization re-runs fn when PostgreSQL aborts a transaction to keep it correct
// (serialization failure 40001 or deadlock 40P01). The work is safe to repeat because the whole
// transaction was rolled back.
func retrySerialization(ctx context.Context, fn func() error) error {
	var err error
	for attempt := 0; attempt < 5; attempt++ {
		if err = fn(); err == nil || !isRetryable(err) {
			return err
		}
		select {
		case <-time.After(time.Duration(attempt+1) * 10 * time.Millisecond):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return err
}

func isRetryable(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && (pgErr.Code == "40001" || pgErr.Code == "40P01")
}`,
        },
      ],
    },
    {
      heading: 'Four tools, and how to choose',
      paragraphs: [
        '**1. Pessimistic locking** (`SELECT ... FOR UPDATE`). Assume conflict will happen: lock first, then decide. Writers on the same row queue up and never see a conflict. Use it when contention is real and when you must read several rows and decide before writing (the multi-item checkout). Keep transactions short and lock in a fixed order.',
        '**2. Atomic conditional update.** Let the database do the arithmetic: `UPDATE ... SET stock = stock - $2 WHERE id = $1 AND stock >= $2`, then check the affected row count. No read in your code means nothing to go stale. It is the simplest and fastest for a single row and a simple rule, and it needs no explicit transaction.',
        '**3. Optimistic compare-and-swap.** Assume conflict is rare: read without locking, remember a **version** (a counter, a timestamp or the **status** itself), and write with `WHERE id = $1 AND version = $v`. If zero rows changed, someone got there first, and you reread and retry or report a conflict. The order `Transition` method is exactly this with the status as the version, and 20 concurrent callers produced exactly one winner. It holds no locks while the user thinks, so it suits **long** interactions (an admin editing a form for two minutes) where holding a lock would be absurd.',
        '**4. Higher isolation plus retries.** Wrap the code in REPEATABLE READ or SERIALIZABLE and retry on 40001. It protects **logic you cannot easily express** as one statement or lock, at the price of conflicts surfacing as errors. Use it for rare, complex invariants rather than a hot row.',
      ],
      walkthrough: {
        title: 'Choosing a tool for each marketplace case',
        steps: [
          '**Decrementing stock for a single product with a simple rule**: use the atomic conditional update. One statement, no stale read, `RowsAffected()` tells you if it worked.',
          '**Checkout of a cart with several products that must all succeed or all fail**: use `FOR UPDATE` in a transaction, ordered by id, because you read many rows and decide before writing any.',
          '**Moving an order from pending to paid when the payment webhook may arrive twice**: use compare-and-swap on the status, so only the first confirmation wins and the second is a harmless no-op.',
          '**A seller editing a product description in a form for several minutes**: use an optimistic version column and reject the save with a conflict if someone else saved first; never hold a database lock across human time.',
          '**A rare reconciliation that checks totals across several tables**: SERIALIZABLE with a retry loop, because writing every lock by hand is error-prone and conflicts are uncommon.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Always bound and shape your retries',
        body: 'Retry only errors that are safe to repeat (40001 and 40P01, where the whole transaction was rolled back), cap the attempts, add a growing delay with random jitter so retrying callers do not collide again in lockstep, and stop when the request context is cancelled. Never retry a statement that had a side effect outside the database.',
      },
    },
  ],
  takeaways: [
    'READ COMMITTED lets lost updates through silently; REPEATABLE READ and SERIALIZABLE refuse them with 40001, so you must retry.',
    'In the measured test, 20 "successful" increments under READ COMMITTED left a value of 5, while REPEATABLE READ left a value equal to its acknowledged successes (14).',
    'Row locks queue writers, atomic conditional updates move the arithmetic into the database, and compare-and-swap detects conflicts without holding locks.',
    'Retries suit rare conflicts; for a hot row use a lock or an atomic update instead.',
    'Retry only 40001 and 40P01, with a cap, growing jittered delay and context cancellation.',
  ],
  recall: [
    {
      prompt: 'What is the difference in how READ COMMITTED and REPEATABLE READ treat a lost update?',
      answer: 'READ COMMITTED lets the overwrite happen silently. REPEATABLE READ refuses it with a serialization failure (40001), so the application must retry.',
    },
    {
      prompt: 'When is optimistic locking better than pessimistic locking?',
      answer: 'When conflicts are rare or the interaction is long (a person editing a form), because it holds no locks while waiting; a conflict is detected at save time by a version check.',
    },
    {
      prompt: 'Why do retries fail for a hot row?',
      answer: 'Only one writer can succeed per round, so many contenders keep conflicting and exhaust their attempts. Use a lock or an atomic update that queues them instead.',
    },
    {
      prompt: 'Which errors are safe to retry for a database transaction?',
      answer: 'Serialization failure (40001) and deadlock detected (40P01), because the whole transaction was rolled back and can be run again.',
    },
  ],
  exercises: [
    {
      title: 'Optimistic edit with a version column',
      prompt:
        'Add `version integer NOT NULL DEFAULT 0` to `products` (migration `008`). Change `catalog.Store.Update` to accept the version the client read, run `UPDATE ... SET ..., version = version + 1 WHERE id = $1 AND seller_id = $2 AND version = $3`, and return `ErrConflict` when nothing changed but the product exists. Write a test where two sellers\' sessions (the same seller on two devices) both read version 0 and both save: the first gets 200 and the second gets a conflict, and nothing is overwritten.',
      hints: [
        'Distinguish "not found" from "stale version": if the update changes no rows, run a `SELECT 1 FROM products WHERE id = $1 AND seller_id = $2` to see whether the product exists.',
        'Return the new version in the response, and expose it as an ETag header or a field so clients can send it back.',
        'Map `ErrConflict` to HTTP 409 (or 412 when you use If-Match) in the handler.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/catalog/version.go',
          code: `var ErrConflict = errors.New("catalog: the product changed since you read it")

// UpdateIfVersion saves only if the product is still at the version the caller read.
func (s Store) UpdateIfVersion(ctx context.Context, id, sellerID string, version int, in Input) (Product, error) {
	p, err := scan(s.Pool.QueryRow(ctx,
		\`UPDATE products
		    SET name = $4, description = $5, price_cents = $6, stock = $7,
		        version = version + 1, updated_at = now()
		  WHERE id = $1 AND seller_id = $2 AND version = $3
		  RETURNING \` + columns,
		id, sellerID, version, in.Name, in.Description, in.PriceCents, in.Stock))
	if !errors.Is(err, ErrNotFound) {
		return p, err
	}
	var exists bool
	_ = s.Pool.QueryRow(ctx, \`SELECT true FROM products WHERE id = $1 AND seller_id = $2\`, id, sellerID).Scan(&exists)
	if exists {
		return Product{}, ErrConflict // it is there, but at a different version
	}
	return Product{}, ErrNotFound
}`,
        },
      ],
      explanation:
        'The version is the conflict detector: a stale writer matches zero rows instead of overwriting. The follow-up SELECT only runs on the failure path to give the client the right reason, a conflict versus a missing product.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A test suite in your marketplace that demonstrates a silent lost update under READ COMMITTED and a loud one under REPEATABLE READ, a retry helper restricted to 40001 and 40P01, and an optimistic version check on product edits.',
    minutes: 90,
    steps: [
      'Write `incrementOnce` (read, sleep 3 ms, write read+1) and run 20 concurrent copies under READ COMMITTED; record the reported successes and the final value.',
      'Run the same under REPEATABLE READ with `retrySerialization`; assert the final value equals the number of acknowledged successes.',
      'Write `isRetryable` using `errors.As` on `*pgconn.PgError` for 40001 and 40P01, and a unit test that a unique violation (23505) is not retried.',
      'Add the version column and `UpdateIfVersion`, and test two stale writers produce one success and one conflict.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Twenty read-modify-write increments run under READ COMMITTED and all report success. What is the likely final value?',
      [
        'Exactly twenty, because every call reported success',
        'Less than twenty, because some updates overwrote others',
        'More than twenty, because retries add extra increments',
        'Zero, because READ COMMITTED cancels concurrent writes',
      ],
      1,
      'Each transaction wrote a value computed from a stale read, so updates overwrote each other silently (the test measured 5).',
    ),
    q(
      undefined,
      'What does REPEATABLE READ do when you update a row that another transaction changed after your snapshot?',
      [
        'It silently applies your update on top of their change',
        'It waits forever until the other transaction is rolled back',
        'It refuses with a serialization failure so you can retry',
        'It merges the two changes using the column default values',
      ],
      2,
      'The conflicting update is rejected with SQLSTATE 40001, turning a silent lost update into a handled error.',
    ),
    q(
      undefined,
      'A seller edits a product form for two minutes. Which protection is the best fit?',
      [
        'Hold SELECT ... FOR UPDATE until the seller presses save',
        'Run the whole session under SERIALIZABLE isolation level',
        'Use a version column and reject a stale save as a conflict',
        'Disable editing while any other seller views the product',
      ],
      2,
      'Optimistic locking holds nothing while the person thinks and detects the conflict at save time. A held lock across human time would block everyone.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this retry loop?',
      [
        'It retries every error, including ones that were not rolled back',
        'It sleeps between attempts instead of retrying at once',
        'It runs the function inside a transaction it created itself',
        'It stops after a bounded number of attempts to avoid loops',
      ],
      0,
      'Only serialization failures and deadlocks are safe to retry. Retrying a unique violation or a bad query just repeats the failure, and an error after an external side effect could duplicate it.',
      `for i := 0; i < 5; i++ {
	if err = fn(); err == nil {
		return nil
	}
	time.Sleep(10 * time.Millisecond)
}
return err`,
    ),
    q(
      undefined,
      'Many writers constantly update the same single row. Which approach is the weakest choice?',
      [
        'An atomic UPDATE that does the arithmetic in the database',
        'SELECT FOR UPDATE so the writers queue behind each other',
        'Optimistic retries, because most attempts will conflict',
        'A queue that applies the changes one at a time instead',
      ],
      2,
      'With heavy contention only one writer wins each round, so retries multiply work and many callers give up.',
    ),
    q(
      undefined,
      'Which SQLSTATE codes mean "the whole transaction was rolled back and is safe to run again"?',
      [
        '40001 serialization failure and 40P01 deadlock detected',
        '23505 unique violation and 23503 foreign key violation',
        '22003 numeric out of range and 22012 division by zero',
        '42601 syntax error and 42703 undefined column name',
      ],
      0,
      'The 40xxx class means the database aborted the transaction to preserve correctness; the others are errors in the data or the query that will fail again.',
    ),
  ],
};
