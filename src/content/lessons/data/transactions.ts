import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const transactions: LessonSource = {
  id: 'transactions',
  title: 'Transactions and how @Transactional works',
  level: 'Advanced',
  summary:
    'A transaction makes several changes succeed or fail as one. This lesson covers what the database guarantees, how Spring\'s `@Transactional` wraps your method in a proxy, and the three ways the annotation silently does less than you think: checked exceptions, self-invocation and missing boundaries.',
  objectives: [
    'Explain atomicity, consistency, isolation and durability with a concrete example of each',
    'Describe how the `@Transactional` proxy begins, commits and rolls back a transaction',
    'Predict when a rollback happens, and recognise self-invocation and checked-exception pitfalls',
  ],
  sections: [
    {
      heading: 'All or nothing',
      paragraphs: [
        'Moving money between two accounts takes two updates: subtract from one, add to the other. If the process crashes, the network drops or a rule fails between the two, you have subtracted money that never arrived. No amount of careful Java prevents this, because the failure can happen between any two lines. The database has to offer a way to say "these statements are one unit". That unit is a **transaction**.',
        'In SQL a transaction starts with `BEGIN`, and ends with either `COMMIT`, which makes every change in it permanent together, or `ROLLBACK`, which undoes all of them. Until the commit, nobody else sees the changes. The guarantees a transaction provides are summarised as **ACID**, and each letter is a promise you rely on daily.',
        '**Atomicity**: all the changes happen, or none do. The half-finished transfer is impossible. **Consistency**: the database\'s own rules, its constraints, hold at the end of every transaction; a transfer that would break a `CHECK (balance >= 0)` is rejected as a whole. **Isolation**: transactions running at the same time do not see each other\'s unfinished work; how strictly is configurable, and is the subject of the next lesson. **Durability**: once a commit is acknowledged, the change survives a crash or power loss, because it was written to disk first.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'a transfer in SQL',
          code: `BEGIN;
UPDATE accounts SET balance_cents = balance_cents - 5000 WHERE id = 1;
UPDATE accounts SET balance_cents = balance_cents + 5000 WHERE id = 2;
COMMIT;        -- both changes become visible and permanent together

-- If anything fails before COMMIT:
ROLLBACK;      -- neither change happened`,
        },
      ],
    },
    {
      heading: 'What @Transactional actually does',
      paragraphs: [
        'In Spring you rarely write `BEGIN` and `COMMIT`. You annotate a service method with `@Transactional`, and the framework does it around the method call. The mechanism matters, because every surprise in this lesson follows from it.',
        'When Spring creates a bean whose class has `@Transactional` methods, it does not hand out the bean itself. It hands out a **proxy**: a generated object with the same methods that wraps the real one. Every other bean that injects your service receives the proxy. A call to a transactional method therefore goes to the proxy first, which starts the transaction, calls your real method, and finishes the transaction based on how the method ended.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TransferService.java',
          code: `@Service
public class TransferService {

    private final AccountRepository accounts;

    @Transactional
    public void transfer(long fromId, long toId, long cents) {
        Account from = accounts.findById(fromId).orElseThrow(() -> new AccountNotFoundException(fromId));
        Account to = accounts.findById(toId).orElseThrow(() -> new AccountNotFoundException(toId));
        from.withdraw(cents);      // throws InsufficientFundsException (unchecked) if too little
        to.deposit(cents);
    }                              // dirty checking writes both updates at commit
}`,
        },
      ],
      walkthrough: {
        title: 'A controller calls `transferService.transfer(1, 2, 5000)`',
        steps: [
          'The controller holds the **proxy**, not the real `TransferService`. The call lands on the proxy.',
          'The proxy sees `@Transactional`. It takes a connection from the pool, starts a transaction on it, and binds that connection to the current thread. A persistence context is opened with it.',
          'The proxy calls the real `transfer` method. Every repository call inside finds the thread-bound connection and uses it, so they are all in the same transaction.',
          'Both accounts are loaded and changed in memory. No `UPDATE` has been sent yet.',
          '**The method returns normally.** The proxy commits: the persistence context flushes two `UPDATE` statements and the database commits them together. The connection goes back to the pool.',
          '**Or the method throws `InsufficientFundsException`.** The proxy catches it, rolls the transaction back, returns the connection, and rethrows the exception to the controller. Neither account changed.',
        ],
      },
    },
    {
      heading: 'Pitfall 1: checked exceptions commit',
      paragraphs: [
        'By default the proxy rolls back only for **unchecked** exceptions (`RuntimeException` and its subclasses) and for `Error`s. If your method throws a **checked** exception, the proxy treats that as a normal, expected outcome and **commits**. Whatever the method changed before throwing is saved.',
        'This rule is inherited from an older design in which checked exceptions stood for business outcomes. It is the opposite of what almost everyone expects, and it produces half-applied operations with no error in the log. There are two fixes. The better one is the advice from the exceptions lesson: make your domain exceptions unchecked, and the default does the right thing. If you must throw a checked exception, state the rule explicitly: `@Transactional(rollbackFor = Exception.class)`.',
        'A related trap: **catching** an exception inside the transactional method. If the method catches a failure and returns normally, the proxy sees a normal return and commits. That is correct if you really handled the problem, and a bug if you logged it and carried on with half the work done.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Rollback rules',
          code: `@Transactional
public void payFee(long accountId, long cents) throws FeeTooHighException {   // checked
    Account account = accounts.findById(accountId).orElseThrow();
    account.withdraw(cents);
    if (cents > MAX_FEE) throw new FeeTooHighException(cents);   // COMMITS: the withdrawal is saved
}

@Transactional(rollbackFor = FeeTooHighException.class)          // now it rolls back
public void payFee(long accountId, long cents) throws FeeTooHighException { ... }`,
        },
      ],
    },
    {
      heading: 'Pitfall 2: self-invocation skips the proxy',
      paragraphs: [
        'The proxy only gets involved when a call comes **through it**, that is, from another bean. When a method inside the class calls another method of the same class, it is an ordinary Java call on `this`, the real object. The proxy never sees it, so the second method\'s `@Transactional` annotation has no effect at all. No transaction is started, no propagation setting is applied, and nothing warns you.',
        'The classic case is an audit record that must survive a rollback. You write a method annotated `@Transactional(propagation = Propagation.REQUIRES_NEW)`, meaning "run this in its own separate transaction", and call it from the main method of the same class. Because of self-invocation it simply runs inside the caller\'s transaction, and when the caller rolls back, the audit record disappears with it.',
        'The fix is structural: move the method into **another bean** and inject it. The call then crosses a bean boundary, goes through that bean\'s proxy, and the annotation works. This is usually a design improvement too, since an audit log is a separate responsibility. For the same reason, `@Transactional` on a `private` method does nothing (a proxy cannot intercept it), and it does nothing on an object you created yourself with `new`, because Spring never wrapped it.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Self-invocation',
          code: `@Service
public class TransferService {

    @Transactional
    public void transfer(long fromId, long toId, long cents) {
        recordAttempt("transfer " + cents);     // this.recordAttempt(...): bypasses the proxy
        ...
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)   // IGNORED when called from transfer()
    public void recordAttempt(String message) { audits.save(new AuditEntry(message)); }
}

// Fix: a separate bean. The call now goes through AuditLog's proxy.
@Service
public class AuditLog {
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String message) { audits.save(new AuditEntry(message)); }
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'An ignored annotation gives no error',
        body: 'Self-invocation, a private method, or an object made with `new` all leave `@Transactional` silently inactive. If a rollback does not happen or a change is not saved, first ask whether the call actually passed through a Spring proxy.',
      },
    },
    {
      heading: 'Propagation, and where boundaries belong',
      paragraphs: [
        '**Propagation** decides what happens when a transactional method is called while a transaction is already running. The default, `REQUIRED`, means "join the existing transaction, or start one if there is none". Two transactional service methods called one from the other therefore share a single transaction and succeed or fail together, which is nearly always what you want. `REQUIRES_NEW` suspends the current transaction and runs the method in a separate one that commits or rolls back independently. Use it sparingly, for things like audit records. It needs a second database connection while the first is held, so heavy use can exhaust the pool.',
        'Put `@Transactional` on **service methods**, one per use case. That makes the transaction match the business operation: "transfer money" is one unit. On a repository method it is too small, since each call would commit separately. On a controller it is too large, and it ties the web layer to persistence. Mark read-only use cases `@Transactional(readOnly = true)`: you get a consistent view for the whole method and one persistence context, and Hibernate skips dirty checking.',
        'Keep transactions **short**. A transaction holds a database connection for its whole duration, and often row locks as well. Calling a payment provider or sending an email inside one means the connection, and the locks, are held for as long as that remote call takes. A slow provider then exhausts your connection pool and blocks other users\' updates. The pattern is: do the database work and commit; call the outside world; record the result in a second, short transaction. And an email sent inside a transaction that later rolls back has still been sent. Side effects that cannot be undone belong after the commit.',
      ],
    },
  ],
  takeaways: [
    'A transaction makes several statements atomic: all are committed together or all rolled back.',
    '`@Transactional` works through a proxy that begins the transaction, calls your method, then commits or rolls back.',
    'By default only unchecked exceptions roll back; a checked exception commits unless you set `rollbackFor`.',
    'A call from one method to another in the same class bypasses the proxy, so its annotation is ignored.',
    'Put transaction boundaries on service methods, one per use case, and keep them short.',
    'Never call remote systems inside a transaction; do irreversible side effects after commit.',
  ],
  exercises: [
    {
      title: 'What is in the database afterwards?',
      prompt:
        'Account 1 has 100, account 2 has 0. For each method, say what the two balances are after it is called with `(1, 2, 60)` and why. `ReportException` is a checked exception; `IllegalStateException` is unchecked.',
      starter: {
        lang: 'java',
        file: 'Cases.java',
        code: `// A
@Transactional
public void a(long from, long to, long cents) {
    accounts.findById(from).orElseThrow().withdraw(cents);
    accounts.findById(to).orElseThrow().deposit(cents);
    throw new IllegalStateException("boom");
}

// B
@Transactional
public void b(long from, long to, long cents) throws ReportException {
    accounts.findById(from).orElseThrow().withdraw(cents);
    accounts.findById(to).orElseThrow().deposit(cents);
    throw new ReportException("report failed");
}

// C   (no annotation on c)
public void c(long from, long to, long cents) {
    move(from, to, cents);
}
@Transactional
public void move(long from, long to, long cents) {
    Account source = accounts.findById(from).orElseThrow();
    source.withdraw(cents);
    accounts.save(source);
    throw new IllegalStateException("boom");
}`,
      },
      hints: [
        'For A and B, which kind of exception makes the proxy roll back?',
        'For C, does the call to `move` go through the proxy?',
        'Without a surrounding transaction, when does `accounts.save(source)` commit?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `A   100 and 0.   Unchecked exception: the proxy rolls back both changes.

B   40 and 60.   Checked exception: the proxy COMMITS. The transfer is saved even
                 though the method failed. Use rollbackFor, or an unchecked exception.

C   40 and 0.    c() calls move() on "this", so @Transactional on move is ignored.
                 There is no transaction around the method; save() runs in its own
                 short transaction and commits the withdrawal. The exception then
                 leaves the money withdrawn and never deposited.`,
        },
      ],
      explanation:
        'B and C are the two silent failures: in both the code "has" `@Transactional`, and in both the data ends up half-changed without any warning.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A money-transfer service never loses or creates money: a failed transfer changes nothing, a checked exception rolls back, and an audit record survives the rollback of the transfer it describes.',
    minutes: 45,
    steps: [
      'Run `./lab transactions`. `TransferService` has three problems; each failing test names the guarantee that is broken.',
      '`transfer` debits one account and then fails to find the other. The money has gone. Make the transfer atomic.',
      '`payFee` is already `@Transactional` and still saves the withdrawal when it throws `FeeTooHighException`. Look at what kind of exception that is.',
      'Every transfer attempt must leave an audit entry even when the transfer fails. `recordAttempt` is marked `REQUIRES_NEW`, yet its entry vanishes on rollback. Work out why, then move it to where the annotation can take effect: `AuditLog` is waiting.',
      'The last test checks the invariant: after any mix of successful and failed transfers, the total of all balances is unchanged.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      '`ExportException` is a checked exception. Account 1 starts with 100. What is its balance after this method throws?',
      ['100', '70', '0', 'It depends on the driver'],
      1,
      'The proxy rolls back only for unchecked exceptions by default. A checked exception counts as a normal outcome, so the transaction commits and the withdrawal of 30 is saved.',
      `@Transactional
public void charge() throws ExportException {
    accounts.findById(1L).orElseThrow().withdraw(30);
    throw new ExportException("could not write receipt");
}`,
    ),
    q(
      'Spot the bug',
      'The audit entry is meant to survive when `placeOrder` rolls back, but it is rolled back too. Why?',
      [
        'REQUIRES_NEW needs a second database',
        'The call does not go through the proxy',
        'Audit entries cannot use transactions',
        '`placeOrder` must be read-only',
      ],
      1,
      '`audit(...)` is called on `this`, bypassing the Spring proxy, so its `@Transactional` settings are ignored and it runs inside the caller\'s transaction. Move it to another bean.',
      `@Service
class OrderService {
    @Transactional
    public void placeOrder(Order order) {
        audit("placing " + order.id());
        orders.save(order);
        throw new IllegalStateException("payment failed");
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void audit(String message) { audits.save(new AuditEntry(message)); }
}`,
    ),
    q(
      'Which is better',
      'A checkout must reserve stock, charge a card through an external provider, and mark the order paid. How should the transaction be arranged?',
      [
        'One transaction around all three steps',
        'A transaction on each repository call',
        'Commit the reservation, then call out',
        'No transaction: use retries instead',
      ],
      2,
      'Holding a transaction open during a remote call keeps a connection and row locks for as long as the provider takes. Commit the reservation, call the provider outside any transaction, then record the result in a second short transaction.',
    ),
    q(
      undefined,
      'Method A is `@Transactional` and calls method B on another bean, also `@Transactional` with default settings. B throws a runtime exception that A does not catch. What is rolled back?',
      [
        'Only B\'s changes',
        'Only A\'s changes',
        'Nothing is rolled back',
        'Both A\'s and B\'s changes',
      ],
      3,
      'Default propagation is `REQUIRED`, so B joins A\'s transaction. There is one transaction, and the exception rolls all of it back.',
    ),
    q(
      undefined,
      'Which ACID property guarantees that a committed order is still there after the database server loses power?',
      ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
      3,
      'Durability: a commit is acknowledged only after the change is safely on disk, so it survives a crash. Atomicity is about all-or-nothing within a transaction.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe how a call to a `@Transactional` method is handled, from the caller to commit or rollback.',
      answer:
        'The caller holds a proxy. The proxy obtains a connection, begins a transaction and binds it to the thread, then calls the real method; all repository calls use that connection. On a normal return the proxy flushes and commits. On an unchecked exception it rolls back and rethrows. Either way the connection returns to the pool.',
    },
    {
      prompt: 'What are the default rollback rules, and how do you change them?',
      answer:
        'Rollback for unchecked exceptions (`RuntimeException`) and `Error`; commit for checked exceptions. An exception caught inside the method also leads to a commit. Use unchecked domain exceptions, or declare `@Transactional(rollbackFor = SomeCheckedException.class)`.',
    },
    {
      prompt: 'What is self-invocation, why does it break `@Transactional`, and how is it fixed?',
      answer:
        'A method calling another method of the same class calls it on `this`, not through the Spring proxy, so the callee\'s transactional settings (including `REQUIRES_NEW`) are ignored without any error. Fix it by moving the method to a separate bean and injecting it, so the call passes through that bean\'s proxy.',
    },
  ],
};
