import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcWalletBnpl: LessonSource = {
  id: 'mc-wallet-bnpl',
  title: 'Machine coding: a digital wallet with offers and buy-now-pay-later',
  level: 'Advanced',
  summary:
    'A fintech machine-coding problem seen at Flipkart and payments companies: wallets with balance, transfers, idempotent requests, a pluggable offer engine (cashback), and a BNPL credit line with limits and repayment. Covers ordered locking to avoid deadlock, integer money, and an auditable transaction history.',
  objectives: [
    'Model wallets, transactions and a credit line with integer money and a transaction history',
    'Transfer between wallets atomically using ordered locking so opposite transfers cannot deadlock',
    'Make requests idempotent with a request id, and apply offers through a strategy interface',
    'Add a BNPL limit with repayment, and keep invariants such as "balance never negative" checkable',
  ],
  designFirst:
    'Set a 75-minute timer and attempt it first. Commands: `CREATE_WALLET id`, `TOPUP id amount requestId`, `TRANSFER from to amount requestId`, `BALANCE id`, `HISTORY id`, and for BNPL: `SET_LIMIT id limit`, `PAY_LATER id merchantAmount requestId` (spend on credit, up to the limit) and `REPAY id amount requestId`. A repeated request with the same requestId must not apply twice. A wallet balance may never be negative. Apply a 2% cashback offer to transfers above 1000 through a pluggable offer rule.',
  sections: [
    {
      heading: 'The problem and the three things it tests',
      paragraphs: [
        'Wallet problems look simple and are a trap for the unwary, because money systems punish the shortcuts that other machine-coding problems forgive. Three ideas decide the round. **Correct money handling**: use integer paise, and treat every balance change as a **transaction record** (an entry in a history), not just a mutation of a number, so that the balance can be explained and checked (the sum of a wallet\'s entries equals its balance). **Atomic multi-account updates**: a transfer debits one wallet and credits another, and the two changes must happen together or not at all, even when many threads transfer at once. **Idempotency**: clients retry, so each money-moving command carries a `requestId` that makes a repeat harmless, which is the single most valuable idea from the payments design lesson.',
        'The concurrency problem is specific. If thread 1 transfers A to B and thread 2 transfers B to A, and each locks the **payer first**, thread 1 holds A\'s lock and waits for B\'s while thread 2 holds B\'s and waits for A\'s: a **deadlock**. The standard cure is **ordered locking**: always acquire the two locks in a fixed global order, such as ascending wallet id, regardless of which is the payer. Both threads then take the lower id first, one waits for the other, and there is no cycle. Saying "lock ordering" and showing it in code is the expected answer, and it appears in nearly every wallet or bank-transfer round.',
        'The seams are the **offer rule** (cashback today, other rewards tomorrow, so an `OfferRule` interface) and, if the statement allows, the **fee** calculation. BNPL adds a second account type: a credit line with a `limit` and `used` amount, where spending increases `used` (up to the limit) and repayment decreases it. Keeping `Wallet` (cash balance) and `CreditLine` (limit and used) as separate small objects, owned by one account holder, keeps each class simple, and a `PAY_LATER` is a transaction against the credit line, not the cash balance.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'Each `Wallet` has an id, a `long balance`, a list of `Txn` records, and its own `ReentrantLock`. `WalletService.transfer` validates the amount, looks up both wallets, locks them **in id order**, checks the idempotency table, checks the balance, applies both changes plus the history entries, applies the offer, records the request id with its result, and unlocks in a `finally`. The idempotency table maps `requestId` to the stored `Result`, and the check-and-record happens **inside the same critical section** as the money movement, so two concurrent retries of the same request cannot both pass.',
        'A global map of request ids is simple and correct for the exercise (a real system scopes it per user and expires old entries, and stores it in the same database transaction as the ledger). `OfferRule` returns the bonus for a transaction; `CashbackOffer` gives 2% of amounts above a threshold. The bonus is credited to the payer as a separate transaction with a reason (`CASHBACK`), which keeps the history honest: the cashback is not hidden inside the transfer. Invariants that you can assert in a test: no negative balance, and the sum of all wallet balances changes only by top-ups and cashback.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Wallet.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.locks.ReentrantLock;

enum TxnType { TOPUP, TRANSFER_OUT, TRANSFER_IN, CASHBACK, CREDIT_SPEND, REPAYMENT }
record Txn(long seq, TxnType type, long amount, String counterparty, String requestId) {}

class InsufficientFundsException extends RuntimeException { InsufficientFundsException(String m) { super(m); } }

class Wallet {
  final String id;
  private long balance;                                                  // paise
  private long creditLimit, creditUsed;                                  // BNPL
  private final List<Txn> history = new ArrayList<>();
  final ReentrantLock lock = new ReentrantLock();
  Wallet(String id) { this.id = id; }

  // All of these assume the caller holds the lock.
  long balance() { return balance; }
  void credit(long amt, TxnType t, String other, String req) { balance += amt; history.add(new Txn(history.size() + 1, t, amt, other, req)); }
  void debit(long amt, TxnType t, String other, String req) {
    if (balance < amt) throw new InsufficientFundsException(id + " has " + Money.format(balance) + ", needs " + Money.format(amt));
    balance -= amt; history.add(new Txn(history.size() + 1, t, -amt, other, req));
  }
  void setLimit(long limit) { if (limit < creditUsed) throw new IllegalArgumentException("Limit is below the amount already used"); creditLimit = limit; }
  void spendOnCredit(long amt, String merchant, String req) {
    if (creditUsed + amt > creditLimit) throw new InsufficientFundsException("Credit available " + Money.format(creditLimit - creditUsed));
    creditUsed += amt; history.add(new Txn(history.size() + 1, TxnType.CREDIT_SPEND, -amt, merchant, req));
  }
  void repay(long amt, String req) {
    if (amt > creditUsed) throw new IllegalArgumentException("Only " + Money.format(creditUsed) + " is owed");
    debit(amt, TxnType.REPAYMENT, "BNPL", req);                          // repayment comes out of the cash balance
    creditUsed -= amt;
  }
  List<Txn> history() { return List.copyOf(history); }
}

interface OfferRule { long bonus(long transferAmount); }                 // returns paise to credit to the payer, 0 for none
class CashbackOffer implements OfferRule {
  public long bonus(long amount) { return amount > 100_000 ? amount * 2 / 100 : 0; }     // 2% above 1000.00
}

final class Money { static String format(long p) { return String.format("%d.%02d", p / 100, Math.abs(p % 100)); } }

class WalletService {
  private final Map<String, Wallet> wallets = new ConcurrentHashMap<>();
  private final Map<String, String> processed = new ConcurrentHashMap<>();   // requestId -> result message (the idempotency table)
  private final OfferRule offer;
  WalletService(OfferRule offer) { this.offer = offer; }

  void create(String id) { if (wallets.putIfAbsent(id, new Wallet(id)) != null) throw new IllegalArgumentException("Wallet exists: " + id); }

  String topup(String id, long amount, String requestId) {
    positive(amount);
    Wallet w = wallet(id);
    w.lock.lock();
    try {
      String prior = processed.get(requestId);
      if (prior != null) return prior;                                      // a retry: return the stored result, move no money
      w.credit(amount, TxnType.TOPUP, "BANK", requestId);
      return remember(requestId, "OK balance " + Money.format(w.balance()));
    } finally { w.lock.unlock(); }
  }

  String transfer(String from, String to, long amount, String requestId) {
    positive(amount);
    if (from.equals(to)) throw new IllegalArgumentException("Cannot transfer to the same wallet");
    Wallet a = wallet(from), b = wallet(to);
    Wallet first = from.compareTo(to) < 0 ? a : b, second = first == a ? b : a;   // ORDERED locking: lowest id first, always
    first.lock.lock();
    try {
      second.lock.lock();
      try {
        String prior = processed.get(requestId);
        if (prior != null) return prior;                                    // check and record inside the same critical section
        a.debit(amount, TxnType.TRANSFER_OUT, to, requestId);               // throws if funds are insufficient: nothing has changed yet
        b.credit(amount, TxnType.TRANSFER_IN, from, requestId);
        long bonus = offer.bonus(amount);
        if (bonus > 0) a.credit(bonus, TxnType.CASHBACK, "OFFER", requestId);
        return remember(requestId, "OK sent " + Money.format(amount) + (bonus > 0 ? ", cashback " + Money.format(bonus) : ""));
      } finally { second.lock.unlock(); }
    } finally { first.lock.unlock(); }
  }

  String payLater(String id, long amount, String merchant, String requestId) {
    positive(amount);
    Wallet w = wallet(id);
    w.lock.lock();
    try {
      String prior = processed.get(requestId);
      if (prior != null) return prior;
      w.spendOnCredit(amount, merchant, requestId);
      return remember(requestId, "OK spent " + Money.format(amount) + " on credit");
    } finally { w.lock.unlock(); }
  }

  private String remember(String requestId, String result) { processed.put(requestId, result); return result; }
  private static void positive(long amount) { if (amount <= 0) throw new IllegalArgumentException("Amount must be positive"); }
  private Wallet wallet(String id) { Wallet w = wallets.get(id); if (w == null) throw new IllegalArgumentException("Unknown wallet " + id); return w; }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `/** Try it: javac Wallet.java Demo.java && java Demo */
public class Demo {
  static void attempt(String label, java.util.function.Supplier<String> action) {
    try {
      System.out.println(label + " -> " + action.get());
    } catch (RuntimeException e) {
      System.out.println(label + " -> rejected: " + e.getMessage());
    }
  }

  public static void main(String[] args) {
    WalletService service = new WalletService(new CashbackOffer());       // 2% cashback above 1000.00
    service.create("asha");
    service.create("ravi");

    attempt("top up asha 1500.00        ", () -> service.topup("asha", 150_000, "req-1"));
    attempt("same request sent again    ", () -> service.topup("asha", 150_000, "req-1"));      // a retry: no extra money moves
    attempt("send ravi 1200.00          ", () -> service.transfer("asha", "ravi", 120_000, "req-2"));
    attempt("send ravi 5000.00          ", () -> service.transfer("asha", "ravi", 500_000, "req-3"));
    attempt("top up ravi 50.00          ", () -> service.topup("ravi", 5_000, "req-4"));
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Opposite transfers at once, a retry, and a failed transfer',
        steps: [
          'Wallets A (balance 5,000.00) and B (3,000.00). Thread 1 runs `TRANSFER A B 1500 r1` and thread 2 runs `TRANSFER B A 500 r2` at the same moment. Without ordering, thread 1 would lock A then wait for B, thread 2 would lock B then wait for A, and both would hang.',
          'With **ordered locking**, both threads compute `first` as the wallet with the lower id (A), so both try to lock A first. One acquires A then B, completes, and unlocks; the other waits for A, then takes B. There is no cycle, so no deadlock. Both transfers complete, and the balances are 4,000.00 for A and 4,000.00 for B (5,000 - 1,500 + 500 and 3,000 + 1,500 - 500).',
          'The first transfer is above 1,000, so the offer adds 2% cashback of 30.00 to A as a separate `CASHBACK` entry. A\'s history shows `TRANSFER_OUT 1500`, `TRANSFER_IN 500` and `CASHBACK 30` with the request ids, so any balance can be explained from the entries.',
          'The client times out and retries `TRANSFER A B 1500 r1`. Inside the critical section, `processed.get("r1")` finds the stored result, and the method returns it immediately. **No money moves a second time**, and the check and record being in the same lock is what makes two simultaneous retries safe.',
          '`TRANSFER B A 9999 r3` calls `b.debit`, which throws `InsufficientFundsException` before any change is made, since the debit is the first mutation. The driver prints the message, `r3` is not recorded as processed (so a corrected retry with the same id is allowed), and both locks are released in the `finally` blocks.',
          'For BNPL: `SET_LIMIT A 2000`, then `PAY_LATER A 1500 shop p1` succeeds (used 1,500 of 2,000), and `PAY_LATER A 600 shop p2` fails because only 500.00 of credit is available. `REPAY A 1000 p3` debits the cash balance and reduces the used amount to 500.',
        ],
      },
    },
    {
      heading: 'Extensions, invariants and what to say about production',
      paragraphs: [
        '**Likely follow-ups.** **Offers**: more rules (first-transfer bonus, weekend double cashback) behind the `OfferRule` interface, combined with a `CompositeOffer` that sums or takes the best, and a cap per month. **Fees and limits**: a daily transfer limit needs per-wallet daily totals checked inside the same lock. **Statements**: `HISTORY` with filters by date and type, and pagination. **Interest on BNPL**: computed lazily from the due date when repaying, using a `Clock` for testability, or accrued by a scheduled job. **Reversals**: a failed downstream step needs a compensating transaction, as in the payments design: never delete history, append a reversal entry that references the original. **Refund of a credit spend** reduces the amount used.',
        '**Invariants you should be able to assert.** For every wallet, `balance >= 0`; the balance equals the sum of its history amounts (excluding credit-line entries, which track a separate account); across the system, the total of balances equals total top-ups plus total cashback minus total repayments leaving the system... in a closed test, transfers move money without creating it. A concurrency test that runs 50 threads of random transfers among 10 wallets and checks these invariants at the end, plus completion without a deadlock (use a timeout), is the strongest evidence that the design is right.',
        '**Production remarks.** In a real system the ledger is a database: the transfer is one SQL transaction with `SELECT ... FOR UPDATE` on both accounts in id order (the same ordered locking), the idempotency key is a row with a unique constraint inserted in the same transaction, and balances are derived or cached from immutable ledger entries, as in the payments design lesson. In the review, say that the in-memory solution is a faithful model of that design: the lock order, the idempotency check inside the critical section and the append-only history map one to one onto database mechanisms.',
      ],
    },
  ],
  takeaways: [
    'Represent money as integer paise, and record every change as a history entry so balances can be explained and checked.',
    'Lock both wallets in a fixed global order (lowest id first) so that opposite transfers cannot deadlock.',
    'Check and record the idempotency key inside the same critical section as the money movement.',
    'Validate and debit before any credit, so that a failure leaves nothing half-applied, and release locks in finally blocks.',
    'Put offers (cashback) behind an interface and record the bonus as its own history entry.',
    'BNPL is a separate credit line with a limit and used amount; repayment comes from cash and reduces the used amount.',
  ],
  recall: [
    {
      prompt: 'Why can opposite transfers deadlock, and how do you prevent it?',
      answer: 'Each thread locks its payer first and waits for the other\'s lock, forming a cycle. Always acquire the two locks in a fixed order such as ascending wallet id, so one thread waits for the other with no cycle.',
    },
    {
      prompt: 'Where must the idempotency check happen, and why?',
      answer: 'Inside the same critical section as the money movement, so two concurrent retries cannot both pass the check and both move money. The result is stored and returned for repeats.',
    },
    {
      prompt: 'Why keep a transaction history instead of just a balance?',
      answer: 'The history explains every balance, allows an invariant check (balance equals the sum of entries), supports statements and reversals, and mirrors a real ledger.',
    },
    {
      prompt: 'How does BNPL differ from the cash balance?',
      answer: 'It is a credit line with a limit and a used amount. Spending increases used (up to the limit); repayment debits the cash balance and decreases used.',
    },
    {
      prompt: 'How do you handle a failed transfer so that a retry is still possible?',
      answer: 'Validate and debit first so that nothing changes on failure, do not record the request id as processed, and release the locks in finally blocks. A corrected retry may then succeed.',
    },
  ],
  exercises: [
    {
      title: 'Daily limits, a composite offer and a reversal',
      prompt:
        'Extend the solution: (1) a daily outgoing transfer limit of 50,000.00 per wallet, enforced inside the lock using a `Clock` so that the day boundary is testable; (2) a `CompositeOffer` that returns the **maximum** bonus of several rules; (3) `REVERSE requestId` that undoes a completed transfer by appending reversing entries (never deleting), failing if the recipient no longer has the funds; (4) say which invariants a concurrency test should assert.',
      hints: [
        'Keep the day number and the sum for that day on the wallet, reset when the day changes.',
        'The composite offer implements OfferRule and delegates to a list.',
        'A reversal needs the original transfer details: store them with the processed request.',
        'Invariants: no negative balance, no deadlock, balance equals the sum of entries, no money created by transfers.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) Daily limit, checked inside the wallet lock. The Clock is injected so tests control the date.
private long dailyDay = -1, dailyOut = 0;
void checkDailyLimit(long amount, java.time.Clock clock, long limit) {
  long today = java.time.LocalDate.now(clock).toEpochDay();
  if (today != dailyDay) { dailyDay = today; dailyOut = 0; }                  // a new day resets the counter
  if (dailyOut + amount > limit) throw new IllegalStateException("Daily limit exceeded");
  dailyOut += amount;                                                          // only reached if the debit below succeeds, so call it after debit()
}

// (2) Composite offer: the best single bonus
class CompositeOffer implements OfferRule {
  private final List<OfferRule> rules;
  CompositeOffer(List<OfferRule> rules) { this.rules = rules; }
  public long bonus(long amount) { return rules.stream().mapToLong(r -> r.bonus(amount)).max().orElse(0); }
}

// (3) Reversal: append compensating entries, never delete. Needs the original details stored with the request.
record TransferRecord(String from, String to, long amount, String requestId) {}
private final Map<String, TransferRecord> transfers = new ConcurrentHashMap<>();   // filled by transfer()

String reverse(String requestId, String reverseRequestId) {
  TransferRecord t = Optional.ofNullable(transfers.get(requestId)).orElseThrow(() -> new NoSuchElementException("No transfer " + requestId));
  Wallet a = wallet(t.from()), b = wallet(t.to());
  Wallet first = t.from().compareTo(t.to()) < 0 ? a : b, second = first == a ? b : a;
  first.lock.lock();
  try {
    second.lock.lock();
    try {
      String prior = processed.get(reverseRequestId);
      if (prior != null) return prior;                                         // idempotent
      b.debit(t.amount(), TxnType.TRANSFER_OUT, t.from(), reverseRequestId);   // throws if the recipient has spent the money
      a.credit(t.amount(), TxnType.TRANSFER_IN, t.to(), reverseRequestId);     // history now shows the original AND the reversal
      return remember(reverseRequestId, "OK reversed " + Money.format(t.amount()));
    } finally { second.lock.unlock(); }
  } finally { first.lock.unlock(); }
}

// (4) Concurrency test: 50 threads of random transfers among 10 wallets, then assert:
//   - no wallet balance < 0;  - for every wallet, balance == sum of history amounts;
//   - the total of all balances equals top-ups plus cashback (transfers move money but never create it);
//   - the test finishes within a timeout (no deadlock);  - replaying every request id a second time changes nothing.`,
        },
      ],
      explanation:
        'The daily counter lives inside the wallet lock and uses an injected clock, so the check and the update are atomic and testable. The composite offer is another OfferRule. A reversal appends compensating entries under the same ordered locks, and fails honestly if the funds are gone. The invariants cover safety (no negatives, no creation of money), liveness (no deadlock) and idempotency.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A wallet service with ordered locking and idempotent requests, a pluggable offer rule and a BNPL credit line, proved correct by a concurrency test with invariant checks and a deadlock timeout.',
    minutes: 100,
    steps: [
      'Attempt the problem in 75 minutes without looking at the solution. Write the sample input first, with a repeated request id, an insufficient-funds transfer and an over-limit credit spend.',
      'Compare with the solution. First write the transfer with payer-first locking and demonstrate the deadlock with two threads and a timeout. Then fix it with ordered locking.',
      'Write the invariant test: 50 threads of random transfers among 10 wallets, with a 10-second timeout, asserting no negative balance, balance equals the sum of entries, and a conserved total.',
      'Replay every request id a second time and assert that nothing changes. Then make the idempotency check non-atomic on purpose and watch two concurrent retries both apply.',
      'Add the daily limit, the composite offer and reversals from the exercise.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Two opposite transfers between the same two wallets sometimes hang the program. What is the defect?',
      [
        'Each transfer locks the payer first, so the two can wait for each other',
        'The wallets map should be a TreeMap so that iteration order is fixed',
        'The balance should be an AtomicLong instead of a long field in the wallet',
        'The history list should be a CopyOnWriteArrayList instead of an ArrayList',
      ],
      0,
      'Thread 1 holds A and waits for B while thread 2 holds B and waits for A. Always lock in a fixed order, such as ascending id, so a cycle cannot form.',
      `from.lock.lock();\nto.lock.lock();      // transfer A->B and B->A at the same time\ntry { debit(from); credit(to); } finally { to.lock.unlock(); from.lock.unlock(); }`,
    ),
    q(
      undefined,
      'A client retries TRANSFER with the same requestId after a timeout. What must happen?',
      [
        'The stored result is returned and no money moves a second time',
        'The transfer is applied again, because each message is a new payment',
        'The request is rejected with an error and the client is blocked',
        'The first transfer is reversed and the retry replaces it entirely',
      ],
      0,
      'The request id makes retries idempotent: the first execution records its result, and repeats return it without changing any balance.',
    ),
    q(
      'Which is better',
      'Where should the idempotency check be placed relative to the money movement?',
      [
        'Inside the same critical section as the debit and credit',
        'Before taking any lock, using a plain HashMap to avoid waiting',
        'After the money has moved, so that failures can be ignored',
        'In the driver, before the command is passed to the service',
      ],
      0,
      'If the check and the record are outside the lock, two concurrent retries can both pass the check and both move money. One critical section makes them mutually exclusive.',
    ),
    q(
      'Predict the output',
      'Wallet A has 1,000.00 and a transfer of 1,500.00 is requested. What are the balances afterwards, and is the request id recorded as processed?',
      [
        'Unchanged balances; the id is not recorded, so a retry is possible',
        'A is negative by 500.00; recorded, so the transfer cannot be retried',
        'Unchanged balances; recorded, so that the failure is permanent',
        'A is zero and B is credited 1,000.00; recorded as processed',
      ],
      0,
      'The debit throws before any mutation, so nothing changes. The request id is recorded only after success, so a corrected request using the same id is still allowed.',
      `a.debit(150_000, TxnType.TRANSFER_OUT, "B", "r9");   // balance is 100_000 paise\nb.credit(150_000, TxnType.TRANSFER_IN, "A", "r9");\nremember("r9", "OK");`,
    ),
    q(
      undefined,
      'Why is cashback recorded as its own history entry rather than added into the transfer amount?',
      [
        'The history must explain every change to the balance and show its reason',
        'Cashback is not part of the wallet balance so it must be hidden',
        'The history is limited to one entry per request in this design',
        'Separate entries make the transfer faster by avoiding a lock',
      ],
      0,
      'An honest ledger shows each effect with a reason. Mixing the bonus into the transfer would hide it and make reconciliation and reversals harder.',
    ),
    q(
      undefined,
      'A user has a credit limit of 2,000.00 and has used 1,500.00. What happens on PAY_LATER 600.00?',
      [
        'It fails: only 500.00 of credit is still available',
        'It succeeds, and the used amount becomes 2,100.00 in the credit line',
        'It succeeds by debiting the difference from the cash balance',
        'It succeeds, and the credit limit is raised automatically',
      ],
      0,
      'Spending on credit may not take the used amount above the limit: 1,500 + 600 exceeds 2,000, so the request is rejected with the available amount.',
    ),
  ],
};
