import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const transactionIsolationLocking: LessonSource = {
  id: 'transaction-isolation-locking',
  title: 'Isolation, lost updates and locking',
  level: 'Advanced',
  summary:
    'Transactions that run at the same time can still corrupt each other\'s work. This lesson walks through the lost update on a timeline, explains what isolation levels do and do not prevent, and gives you the three standard defences: an atomic update, optimistic locking with a version column, and pessimistic row locks.',
  objectives: [
    'Trace a lost update between two transactions and explain why the default isolation level allows it',
    'Describe what READ COMMITTED, REPEATABLE READ and SERIALIZABLE each prevent',
    'Choose between an atomic UPDATE, optimistic locking with `@Version`, and `SELECT ... FOR UPDATE`',
  ],
  sections: [
    {
      heading: 'Atomic is not the same as isolated',
      paragraphs: [
        'The previous lesson made a transfer atomic: all of its changes commit or none do. That says nothing about what happens when **two** transactions run at once and touch the same row. You have seen this problem before. In the concurrency lesson, two threads both read a counter, both added one, and one update vanished. The same thing happens between two database transactions, on two different servers, with no shared Java memory for a `synchronized` block to protect.',
        'This is the check-then-act bug again, moved into the database: read a value, decide in Java, write the result. Between your read and your write, another transaction can read the same value and make its own decision.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ReservationService.java',
          code: `@Transactional
public boolean reserve(String sku, int units) {
    Stock stock = stocks.findById(sku).orElseThrow();   // read
    if (stock.getAvailable() < units) return false;     // decide, in Java
    stock.take(units);                                  // write (at commit)
    return true;
}`,
        },
      ],
      walkthrough: {
        title: 'Two customers, one unit left',
        steps: [
          'The row for `A-1` says `available = 1`. Requests from Asha and Ben arrive together, each in its own transaction, possibly on different servers.',
          'Asha\'s transaction runs `SELECT ... WHERE sku = \'A-1\'` and reads 1.',
          'Ben\'s transaction runs the same `SELECT` and also reads 1. Asha has not written anything yet, and even if she had, Ben would not see uncommitted changes.',
          'Asha\'s code checks 1 >= 1, sets available to 0, and commits: `UPDATE stock SET available = 0 WHERE sku = \'A-1\'`.',
          'Ben\'s code, still holding the 1 it read, also passes the check, sets available to 0, and commits the same `UPDATE`. The database accepts it: it is a perfectly valid statement.',
          'Both requests returned `true`. One unit was sold twice, the stock shows 0 instead of -1, and no error was raised anywhere. This is a **lost update**: Ben\'s write was based on a value that was already out of date.',
        ],
      },
    },
    {
      heading: 'Isolation levels',
      paragraphs: [
        'The "I" in ACID is adjustable. The SQL standard defines **isolation levels**, each of which rules out more kinds of interference at a higher cost. They are described by the anomalies they prevent.',
        'A **dirty read** is seeing another transaction\'s uncommitted changes, which may later be rolled back. A **non-repeatable read** is reading the same row twice in one transaction and getting different values, because someone committed in between. A **phantom** is running the same range query twice and getting additional rows.',
        '**READ COMMITTED** is the default in PostgreSQL and many other databases. It prevents dirty reads: each statement sees only committed data, as of the moment that statement starts. It allows non-repeatable reads and phantoms, and, as the walkthrough showed, it allows lost updates of the read-decide-write kind. **REPEATABLE READ** gives the transaction a snapshot taken at its first query, so every read sees the same data throughout. In PostgreSQL this level also detects the lost update: Ben\'s `UPDATE` would fail with a serialisation error and his transaction would have to be retried. **SERIALIZABLE** guarantees the result is the same as if the transactions had run one after another, again by aborting one of them when that cannot be upheld.',
        'Modern databases implement this with **MVCC** (multi-version concurrency control): writers create new versions of rows instead of overwriting them, so readers never block writers and writers never block readers. Only two writers to the same row wait for each other.',
        'It is tempting to raise the isolation level and stop thinking. That rarely works out. Higher levels do not make the conflict disappear; they turn it into an error you must catch and retry, for every transaction in the application, including the ones that had no problem. The usual practice is to stay on READ COMMITTED and protect the specific operations that read-decide-write, with one of the three techniques below.',
      ],
      code: [
        {
          lang: 'text',
          file: 'isolation levels',
          code: `Level              Dirty read   Non-repeatable read   Phantom     Lost update (read-decide-write)
READ COMMITTED     prevented    possible              possible    possible          <- common default
REPEATABLE READ    prevented    prevented             (varies)    detected in PostgreSQL: one aborts
SERIALIZABLE       prevented    prevented             prevented   prevented: one aborts, retry`,
        },
      ],
    },
    {
      heading: 'Defence 1: let the database do the check',
      paragraphs: [
        'The simplest fix removes the gap between reading and writing by doing both in **one statement**. An `UPDATE` with the condition in its `WHERE` clause is atomic: the database locks the row, re-checks the condition against the current committed value, and changes it, all as one step. The number of rows affected tells you whether it worked.',
        'When Ben\'s statement runs after Asha\'s commit, `available >= 1` is false for the row, zero rows are updated, and the method returns false. No version column, no retry, no exception. Whenever an operation can be expressed as "change this row if it is still in a suitable state", this is the first tool to reach for. It is also the fastest, because it is a single round trip.',
        'Its limit is that the decision must fit in SQL. When the rule needs Java logic over several entities, you need one of the next two.',
      ],
      code: [
        {
          lang: 'java',
          file: 'StockRepository.java',
          code: `@Modifying
@Query("update Stock s set s.available = s.available - :units " +
       "where s.sku = :sku and s.available >= :units")
int reserve(@Param("sku") String sku, @Param("units") int units);    // rows updated: 1 or 0

@Transactional
public boolean reserve(String sku, int units) {
    return stocks.reserve(sku, units) == 1;
}`,
        },
      ],
    },
    {
      heading: 'Defence 2: optimistic locking',
      paragraphs: [
        '**Optimistic locking** assumes conflicts are rare, lets everyone proceed without waiting, and detects a conflict at write time. Add a numeric field annotated `@Version` to the entity. Hibernate then includes it in every update: `UPDATE stock SET available = ?, version = 6 WHERE sku = ? AND version = 5`. If another transaction changed the row in the meantime, its version is no longer 5, the statement updates zero rows, and Hibernate throws `ObjectOptimisticLockingFailureException`. The transaction rolls back.',
        'In the walkthrough, Asha\'s update succeeds and bumps the version from 5 to 6. Ben\'s update says `WHERE version = 5`, matches nothing, and fails. The loser then has a choice: tell the user "this changed, please reload", which is right when a human is editing a record, or **retry** the operation, which is right for something like a reservation.',
        'A retry must start a **new transaction**. The failed one is rolled back and its persistence context holds stale entities, so repeating the work inside it would fail the same way. Structure it as a non-transactional method that loops, calling a `@Transactional` method on **another bean** for each attempt. Remember self-invocation from the previous lesson: a retry loop that calls a transactional method on `this` gets no new transaction at all. Bound the number of attempts.',
        'Optimistic locking costs nothing when there is no conflict and never makes a request wait. It is the default choice for web applications, including the common case of two people editing the same record in two browser tabs: send the version to the client with the data and require it back with the update.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Optimistic.java',
          code: `@Entity
public class Stock {
    @Id private String sku;
    private int available;
    @Version private long version;          // checked and incremented on every update
}

@Service
public class ReservationService {              // NOT transactional: it owns the retry loop
    private final ReservationAttempt attempts; // another bean, so each call gets a fresh transaction

    public boolean reserve(String sku, int units) {
        for (int attempt = 1; ; attempt++) {
            try {
                return attempts.tryReserve(sku, units);
            } catch (ObjectOptimisticLockingFailureException conflict) {
                if (attempt == 3) throw conflict;
            }
        }
    }
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Never retry inside the failed transaction',
        body: 'After an optimistic lock failure the transaction is marked for rollback and its entities are stale. The retry must re-read inside a new transaction. A loop inside one `@Transactional` method cannot recover.',
      },
    },
    {
      heading: 'Defence 3: pessimistic locking',
      paragraphs: [
        '**Pessimistic locking** assumes a conflict is likely and prevents it by making others wait. `SELECT ... FOR UPDATE` reads a row and locks it until the transaction ends. Any other transaction that tries to lock or update that row blocks until then. In Spring Data you annotate a repository query with `@Lock(LockModeType.PESSIMISTIC_WRITE)`.',
        'With it, Ben\'s `SELECT ... FOR UPDATE` waits while Asha holds the lock. When she commits, Ben\'s query continues and reads the fresh value, 0, so his check fails correctly. Nobody has to retry. This suits operations where conflicts are frequent and a retry would be wasteful or impossible, such as handing out the next number in a sequence or draining a job queue.',
        'The costs are the ones you already know from Java locks. Requests queue behind each other, so keep the locked section short and never make a remote call while holding a row lock. Two transactions that lock rows in opposite orders **deadlock**; the database detects it and aborts one of them with an error, so lock rows in a consistent order, for example by ascending id. And set a lock timeout so that a stuck transaction makes others fail quickly instead of hanging.',
        'A way to choose: can the rule be written in one `UPDATE ... WHERE`? Use that. Otherwise, are conflicts rare, or is a human involved? Use `@Version`. Are conflicts expected and must every caller succeed in turn? Use `FOR UPDATE`.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Pessimistic.java',
          code: `public interface SequenceRepository extends JpaRepository<NumberSequence, String> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)                       // SELECT ... FOR UPDATE
    @Query("select s from NumberSequence s where s.name = :name")
    Optional<NumberSequence> findForUpdate(@Param("name") String name);
}

@Transactional
public long nextInvoiceNumber() {
    NumberSequence sequence = sequences.findForUpdate("invoice").orElseThrow();   // others wait here
    return sequence.takeNext();                                                    // released at commit
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Atomicity does not stop two transactions from reading the same value and overwriting each other.',
    'READ COMMITTED, the usual default, prevents dirty reads and allows read-decide-write lost updates.',
    'Stricter isolation turns conflicts into errors you must retry; it does not remove them.',
    'First choice: a single `UPDATE ... WHERE` that includes the condition, checking rows affected.',
    'Optimistic locking (`@Version`) detects conflicts at write time; retry in a new transaction from another bean.',
    'Pessimistic locking (`FOR UPDATE`) makes others wait: keep it short and lock in a consistent order.',
  ],
  exercises: [
    {
      title: 'Pick the defence',
      prompt:
        'For each operation, say which defence you would use (atomic UPDATE, optimistic `@Version`, or pessimistic `FOR UPDATE`) and why. Then, for (a), write the SQL.\n\n(a) Decrement a user\'s remaining API quota by 1, refusing when it is 0. (b) Two support agents may open the same ticket and edit its description; the second save must not silently overwrite the first. (c) Assign the oldest unassigned job in a queue table to a worker; many workers poll at once and each job must go to exactly one. (d) A coupon may be redeemed at most once.',
      hints: [
        'Which of these can be expressed as "change the row only if it is still in state X"?',
        'Where is a human waiting for the answer, and would they want to see the other person\'s change?',
        'Where are conflicts the normal case, not the exception?',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'answers.sql',
          code: `-- (a) Atomic UPDATE: the rule fits in the WHERE clause. 1 row = allowed, 0 rows = quota exhausted.
UPDATE api_quota SET remaining = remaining - 1
WHERE user_id = ? AND remaining > 0;

-- (b) Optimistic @Version: conflicts are rare and a person should be told
--     "this ticket changed, reload" instead of overwriting or waiting.

-- (c) Pessimistic: conflicts are the normal case. Lock the row while claiming it:
--     SELECT ... WHERE status = 'NEW' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
--     (SKIP LOCKED lets other workers take the next job instead of queueing).

-- (d) Atomic UPDATE:
--     UPDATE coupons SET redeemed_by = ? WHERE code = ? AND redeemed_by IS NULL;
--     plus the rows-affected check. A unique constraint is the backstop.`,
        },
      ],
      explanation:
        'Two of the four need no locking code at all once the condition moves into the UPDATE. Reach for versions and row locks only when the decision cannot be made by the database in one statement.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'The last unit of stock is sold exactly once using optimistic locking with a retry, and invoice numbers are never duplicated using a pessimistic row lock.',
    minutes: 50,
    steps: [
      'Run `./lab transaction-isolation-locking`. The tests run two transactions at once and use a hook (`Pause`) to make both read before either writes, so the lost update happens every time.',
      '`theLastUnitIsSoldOnlyOnce`: add a `@Version` field to `Stock`. Run again: one of the two reservations now fails with an optimistic locking exception instead of silently succeeding.',
      'Turn that failure into the right answer: in `ReservationService.reserve`, retry up to three times. The retry must call `ReservationAttempt.tryReserve` (another bean) so each attempt gets a new transaction.',
      '`invoiceNumbersAreNeverDuplicated`: here retries are not wanted. Add a query to `SequenceRepository` with `@Lock(LockModeType.PESSIMISTIC_WRITE)` and use it in `InvoiceNumbers.next`, so the second transaction waits for the first.',
      'Leave the calls to `pause.afterRead()` where they are; the tests depend on them.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Stock starts at `available = 1`, with no version column, at READ COMMITTED. Two requests run this at the same moment and both read before either commits. What is the result?',
      [
        'One returns true, one false',
        'Both return true; stock is 0',
        'Both return true; stock is -1',
        'One fails with a lock error',
      ],
      1,
      'Both read 1, both pass the check, and both write 0. The second write is a valid UPDATE based on stale data: a lost update. The unit is sold twice with no error.',
      `@Transactional
public boolean reserve(String sku) {
    Stock stock = stocks.findById(sku).orElseThrow();
    if (stock.getAvailable() < 1) return false;
    stock.setAvailable(stock.getAvailable() - 1);
    return true;
}`,
    ),
    q(
      'Predict the output',
      'The entity has `@Version long version`, currently 5. Two transactions load it, and the first commits its change. What happens when the second commits?',
      [
        'It overwrites the first change',
        'It waits for the first to finish',
        'It fails: zero rows matched version 5',
        'It merges both changes together',
      ],
      2,
      'The second update is `... WHERE id = ? AND version = 5`, but the row is now at version 6. Zero rows are updated, and Hibernate throws an optimistic locking exception.',
    ),
    q(
      'Spot the bug',
      'This retry never succeeds after a conflict. Why?',
      [
        'The loop needs four attempts',
        'It retries inside the failed transaction',
        'The exception type is wrong',
        'Optimistic locks cannot be retried',
      ],
      1,
      'The whole loop runs in one transaction, which is marked for rollback after the first failure and still holds stale entities. Each attempt must be a new transaction, started by calling a transactional method on another bean.',
      `@Transactional
public boolean reserve(String sku, int units) {
    for (int attempt = 1; attempt <= 3; attempt++) {
        try {
            Stock stock = stocks.findById(sku).orElseThrow();
            stock.take(units);
            stocks.flush();
            return true;
        } catch (ObjectOptimisticLockingFailureException e) { }
    }
    return false;
}`,
    ),
    q(
      'Which is better',
      'A "like" counter on a post must be incremented by many users at once. Which is the simplest correct approach?',
      [
        'Load the post, add one, save it',
        'SERIALIZABLE for the whole app',
        '`SELECT ... FOR UPDATE`, then save',
        '`UPDATE posts SET likes = likes + 1`',
      ],
      3,
      'A single UPDATE that computes the new value in the database is atomic and needs no read, lock or retry in application code.',
    ),
    q(
      undefined,
      'What does READ COMMITTED guarantee?',
      [
        'No two transactions run at once',
        'Reads see only committed data',
        'Repeated reads return the same rows',
        'Lost updates are always detected',
      ],
      1,
      'It prevents dirty reads: each statement sees data committed before it started. It still allows non-repeatable reads, phantoms and read-decide-write lost updates.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe a lost update between two transactions, step by step, and say why READ COMMITTED does not prevent it.',
      answer:
        'Both transactions read the same row value. The first decides, writes and commits. The second, still holding the old value, decides and writes its own result, overwriting the first. READ COMMITTED only guarantees that reads see committed data; it does not re-check a value a transaction read earlier, so a write based on stale data is accepted.',
    },
    {
      prompt: 'How does optimistic locking with `@Version` work, and how must a retry be structured?',
      answer:
        'Every update includes `WHERE version = <the value read>` and increments the version. If another transaction changed the row, zero rows match and Hibernate throws `ObjectOptimisticLockingFailureException`, rolling back. A retry must run in a new transaction: a non-transactional loop that calls a `@Transactional` method on another bean, with a bounded number of attempts.',
    },
    {
      prompt: 'Give the three defences against lost updates and when each is the right choice.',
      answer:
        'An atomic `UPDATE ... WHERE condition`, checking rows affected: when the rule fits in SQL (first choice). Optimistic locking with a version column: when conflicts are rare or a human should be told about the conflict. Pessimistic `SELECT ... FOR UPDATE`: when conflicts are frequent and callers should wait their turn; keep it short and lock in a consistent order to avoid deadlocks.',
    },
  ],
};
