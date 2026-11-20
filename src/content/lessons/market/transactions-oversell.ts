import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const transactionsOversell: LessonSource = {
  id: 'mk-transactions-oversell',
  title: 'Transactions and the oversell bug: reproducing a race, then fixing it',
  level: 'Advanced',
  summary:
    'Write the naive "check the stock, then reduce it" checkout and watch it sell 50 units of a 10-unit product, then fix it with a single transaction and row locks, and read the numbers that prove it. This is the most important concurrency lesson in the course.',
  objectives: [
    'State the ACID properties and what a transaction does and does not give you',
    'Reproduce a check-then-act race with a test and read its result',
    'Fix it with SELECT ... FOR UPDATE in a fixed order and an all-or-nothing transaction',
    'Explain why locking in a consistent order prevents deadlocks',
  ],
  sections: [
    {
      heading: 'What a transaction promises',
      paragraphs: [
        'A **transaction** groups several statements so that they behave as one. The textbook promise is **ACID**. **Atomicity**: all the statements take effect or none do; if the fifth statement fails, the first four are undone. **Consistency**: the transaction takes the database from one valid state to another, meaning no constraint is violated at commit. **Isolation**: concurrent transactions do not see each other\'s half-finished work, to a degree set by the isolation level. **Durability**: once the commit returns, the data survives a crash.',
        'Checkout needs atomicity badly. Placing an order means writing an `orders` row, writing the lines, reducing stock for each product, emptying the cart and recording an event. If the server dies after reducing stock but before writing the order, stock has vanished for nothing. The `inTx` helper wraps all of it: any error rolls back every statement, and our test `TestOutOfStockRollsEverythingBack` proves that a checkout failing on the second product leaves the first product\'s stock, the cart and the order table exactly as they were.',
        'But be careful about what **isolation** really gives you, because the common belief, "I used a transaction, so I am safe from concurrent users", is false by default. The default PostgreSQL level, **READ COMMITTED**, only promises that you never read data that another transaction has not committed. It does **not** promise that what you read stays true until you write. That gap is where the oversell lives.',
      ],
    },
    {
      heading: 'The naive checkout, and the race it hides',
      paragraphs: [
        'Here is checkout written the way it comes naturally: read the stock, decide in Go, write the new value. Every step is correct for **one** buyer, and a single-user test passes. The comment about latency matters: in production the gap between the read and the write includes network time, other queries and garbage collection, so the window where another request can slip in is never zero.',
        'Now run it for real. The test creates a product with **10 units** and **50 buyers**, each with one unit in the cart, and checks out all 50 at the same time. The measured result for the naive version: **50 orders placed and 2 units left in stock**. Fifty promises were made for ten items, and the stock counter even went *up* relative to what it should be (negative would have been rejected by the CHECK; instead lost updates left a positive number). That is **overselling**: you owe 40 buyers goods you do not have.',
        'Why did it happen? Many of the 50 transactions read `stock = 10` before any had written. Each saw "enough stock", each inserted an order, and each wrote `stock - 1` computed from its own stale read, so they overwrote one another\'s results. This is a **lost update**, and the underlying pattern is **check-then-act**: a decision made on data that can change before the action. It is the same family of bug as an unsynchronised counter in threaded code; a database does not make it go away.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/orders/orders_test.go',
          code: `// naiveCheckout is the bug this phase is about: read the stock, decide in Go, write the result back.
func naiveCheckout(ctx context.Context, pool *pgxpool.Pool, buyerID, productID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var stock int
	if err := tx.QueryRow(ctx, \`SELECT stock FROM products WHERE id = $1\`, productID).Scan(&stock); err != nil {
		return err
	}
	if stock < 1 {
		return ErrOutOfStock
	}
	time.Sleep(5 * time.Millisecond) // the window: network and load make it real in production
	// ...insert the order...
	if _, err := tx.Exec(ctx, \`UPDATE products SET stock = $2 WHERE id = $1\`, productID, stock-1); err != nil {
		return err
	}
	return tx.Commit(ctx)
}`,
        },
      ],
      walkthrough: {
        title: 'Two buyers, one unit left, without locks',
        steps: [
          'Buyer A and buyer B both begin a transaction. Stock is 1.',
          'A reads `stock = 1`, B reads `stock = 1`. Under READ COMMITTED neither sees the other\'s future write, and both pass the `stock >= 1` check.',
          'A writes `stock = 0` and commits. B, still holding its stale read, inserts its order and writes `stock = 0` (1 - 1) as well.',
          'Both commits succeed. Two orders exist for one unit, and the stock row says 0, as if only one had sold.',
          'Nothing errored, nothing is in the logs, and the discrepancy appears only when the warehouse cannot ship the second parcel.',
        ],
      },
    },
    {
      heading: 'The fix: lock the rows, then decide',
      paragraphs: [
        'The fix is to make the check and the write one indivisible step with respect to other buyers. PostgreSQL offers **row locks**: `SELECT ... FOR UPDATE` reads rows **and locks them** until the transaction ends; any other transaction trying to lock the same rows **waits**. In the fixed checkout the first statement selects the cart\'s products joined to the cart with `FOR UPDATE OF p`. Now buyer B\'s transaction **blocks** on that product until buyer A commits, and after A commits B reads the **new** stock value (0) and correctly fails with "not enough stock". The decision is made on data nobody can change underneath you.',
        'The measured result for the locked version, same 50 buyers and 10 units: **10 orders placed, 0 left in stock**, and 40 buyers receive a clean out-of-stock answer. The cost is waiting: buyers of a very hot product are serialised one after another through that row, so its throughput is bounded by how fast a single checkout transaction finishes. That is the right trade for correctness, and it is why transactions must stay **short**: no HTTP calls, no sleeping and no payment-provider requests while holding a row lock.',
        'There are other correct fixes. A single conditional statement, `UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2`, is atomic by itself (the database re-checks the condition on the current row), and you look at `RowsAffected()` to see whether it worked; it is the leanest option for one product. The row lock approach used here shines when you must **read several things and decide** before writing, as a multi-item cart requires. The next lesson compares these fixes and the isolation levels more closely.',
        'One more trap, and the reason the query has `ORDER BY p.id`. If buyer 1 locks product A then wants B, while buyer 2 locked B and wants A, each waits for the other forever: a **deadlock**. PostgreSQL detects it after about a second and kills one transaction with error 40P01. The cure is simple and general: **always acquire locks in the same order**. Sorting by `id` means every checkout locks products in the same sequence, so no cycle can form. Our test sets up buyers who add the same two products to their carts in opposite orders, runs 20 checkouts together, and sees no failures.',
      ],
      callout: {
        tone: 'deep',
        title: 'The CHECK constraint is the backstop, not the plan',
        body: 'With `CHECK (stock >= 0)` the database would reject a write that took stock below zero, which protects you from a worst-case bug. But a rejected write is an error shown to a customer, not a graceful "sold out". Use the lock to decide correctly and the constraint to guarantee that even a mistake cannot create negative stock.',
      },
    },
  ],
  takeaways: [
    'A transaction gives atomicity, but the default READ COMMITTED isolation does not stop a check-then-act race between your read and your write.',
    'The naive checkout oversold: 50 orders for 10 units with 2 left in stock; the locked checkout produced exactly 10 orders and 0 left.',
    'Fix it with SELECT ... FOR UPDATE inside one transaction (or an atomic conditional UPDATE for a single row), so the decision uses data no one can change.',
    'Lock rows in a consistent order (ORDER BY id) so concurrent transactions cannot deadlock.',
    'Keep transactions short: never call the network or sleep while holding row locks, and keep a CHECK constraint as the backstop.',
  ],
  recall: [
    {
      prompt: 'What does READ COMMITTED guarantee, and what does it not?',
      answer: 'You never read uncommitted data from another transaction. It does not guarantee that what you read stays unchanged until you write, which allows check-then-act races and lost updates.',
    },
    {
      prompt: 'Why did the naive checkout sell 50 units of a 10-unit product?',
      answer: 'Many transactions read the same stock value before any wrote, each decided there was enough, and each wrote a result based on its own stale read, so updates overwrote one another.',
    },
    {
      prompt: 'How does SELECT ... FOR UPDATE fix it?',
      answer: 'It locks the rows until the transaction ends, so other buyers wait and then read the updated stock, making the check and the write one indivisible step.',
    },
    {
      prompt: 'Why ORDER BY id in the locking query?',
      answer: 'Locking in a fixed order means two transactions can never hold locks the other wants in a cycle, which prevents deadlocks.',
    },
  ],
  exercises: [
    {
      title: 'The single-statement version',
      prompt:
        'Write `Reserve(ctx, productID string, qty int) error` using one atomic statement, `UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2`, returning `ErrOutOfStock` when no row was changed. Then write a test with 50 goroutines each reserving 1 of 10 units, and prove exactly 10 succeed and stock ends at 0, without any explicit transaction or `FOR UPDATE`.',
      hints: [
        'Use `Exec` and look at `tag.RowsAffected()`; zero rows means the condition `stock >= $2` was false (or the product does not exist).',
        'The database re-evaluates the WHERE clause against the latest committed row version when it has to wait for a concurrent update, so the check and the write cannot be separated.',
        'Count successes with an atomic counter and assert both the count and the final stock.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/orders/reserve.go',
          code: `// Reserve takes qty units if, and only if, that many are available right now.
func (s Store) Reserve(ctx context.Context, productID string, qty int) error {
	tag, err := s.Pool.Exec(ctx,
		\`UPDATE products SET stock = stock - $2, updated_at = now()
		  WHERE id = $1 AND stock >= $2\`, productID, qty)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrOutOfStock
	}
	return nil
}`,
        },
      ],
      explanation:
        'The condition and the decrement are one statement, so no other transaction can slip between them. It is the leanest fix for a single product; use row locks when you must read several rows and decide before writing.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A checkout in your marketplace that places exactly as many orders as there are units under 50 concurrent buyers, with a test that first shows the naive version overselling, and a deadlock-free multi-item cart.',
    minutes: 100,
    steps: [
      'Write `naiveCheckout` in a test file with a short sleep between the read and the write, run 50 buyers against 10 units and record how many orders it placed.',
      'Write the real `Checkout` in one transaction with `FOR UPDATE OF p ... ORDER BY p.id`, stock check, order and lines, stock decrement, cart clear and outbox row.',
      'Assert in a test that the real version places exactly 10 orders and leaves stock 0, and that a failing second product rolls back the first.',
      'Add the opposite-order cart test with 20 buyers and confirm there are no deadlock errors; then temporarily remove `ORDER BY` and see what happens.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two transactions read stock = 1 under READ COMMITTED, both decide to sell, both write stock = 0 and commit. What is the outcome?',
      [
        'The second commit fails because the row was changed first',
        'Two orders exist for one unit and the stock shows zero',
        'PostgreSQL rolls both back and reports a serialization error',
        'Only the first order is stored and the second is dropped',
      ],
      1,
      'Neither transaction saw the other\'s write, and a plain UPDATE to a computed value does not conflict. Both succeed, which is the lost update.',
    ),
    q(
      undefined,
      'What does SELECT ... FOR UPDATE do?',
      [
        'It reads rows and locks them until the transaction ends',
        'It reads the rows as they were at the start of the day',
        'It copies the rows into a temporary table for the session',
        'It marks the rows as deleted but keeps them visible to all',
      ],
      0,
      'Other transactions that try to lock or change those rows wait, and then see the committed result.',
    ),
    q(
      undefined,
      'Why does the checkout query sort the locked rows by product id?',
      [
        'So the order lines appear in alphabetical order on screen',
        'So every transaction takes locks in the same order and cannot deadlock',
        'Because FOR UPDATE refuses to run without an ORDER BY clause',
        'To make the index on stock faster to use for the lookup',
      ],
      1,
      'A consistent lock order removes the circular wait that causes deadlocks.',
    ),
    q(
      'Predict the output',
      'Fifty goroutines each call Reserve for one unit of a product with stock 10. How many calls return nil?',
      [
        'All fifty, because each statement is individually atomic',
        'Exactly ten, and the stock ends at zero with no error otherwise',
        'Between one and ten, depending on which commit happens first',
        'Zero, because the update needs an explicit transaction to work',
      ],
      1,
      'The WHERE stock >= 1 condition is re-checked against the current row when a statement waits on a concurrent update, so exactly ten decrements succeed.',
      `tag, _ := pool.Exec(ctx,
	"UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2", id, 1)
if tag.RowsAffected() == 0 {
	return ErrOutOfStock
}
return nil`,
    ),
    q(
      undefined,
      'A teammate adds a call to the payment provider inside the checkout transaction, after locking the product rows. What is the problem?',
      [
        'Row locks are held across a slow network call, blocking other buyers',
        'The payment provider cannot be called from inside a transaction',
        'PostgreSQL will automatically commit before any network request',
        'The CHECK constraint on stock will stop applying to the update',
      ],
      0,
      'Locks last until the transaction ends. A slow external call turns a hot product into a queue of waiting buyers, and a failed call complicates rollback.',
    ),
    q(
      undefined,
      'What is the role of CHECK (stock >= 0) once checkout locks rows correctly?',
      [
        'It makes the FOR UPDATE lock unnecessary for correct results',
        'It is the backstop that prevents negative stock from any bug',
        'It rolls back the transaction before the lock is ever taken',
        'It tells the buyer how many units are still in stock now',
      ],
      1,
      'The lock lets the code decide correctly and give a graceful message. The constraint guarantees that even a mistake cannot create negative stock.',
    ),
  ],
};
