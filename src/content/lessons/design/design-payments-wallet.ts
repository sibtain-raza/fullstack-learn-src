import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designPaymentsWallet: LessonSource = {
  id: 'design-payments-wallet',
  title: 'Worked design: a wallet and payments system (UPI-style transfers)',
  level: 'Advanced',
  summary:
    'The design where mistakes cost money: a double-entry ledger, idempotent transfers, a state machine for payments that cross systems, the "unknown status" problem when a bank times out, reconciliation, limits and fraud hooks, and a simplified view of how a UPI-style payment moves through apps, switch and banks.',
  objectives: [
    'Model money with a double-entry ledger that cannot lose or create value',
    'Make transfers idempotent and atomic inside one system, and safe across systems with a state machine',
    'Handle timeouts and unknown outcomes by querying and reconciling, never by guessing',
    'Explain a simplified UPI-style flow and the controls (limits, fraud, audit) around it',
  ],
  designFirst:
    'Before reading on, sketch your own answer. A wallet app lets users add money, pay other users and merchants, and withdraw to a bank. The balance must always be right, a retried request must never move money twice, and the bank sometimes takes 30 seconds or times out after debiting the user. List the tables, how a transfer between two wallets stays consistent, and what the system does when a call to the bank returns no answer.',
  sections: [
    {
      heading: 'Step 1: scope, and an honest note on sources',
      paragraphs: [
        '**A note first.** The research behind this track found no first-hand SDE-2 interview report asking for "design UPI" or a payment gateway at the target companies, though Indian prep guides often claim it. This lesson is included because it is the central domain of Indian fintech employers and because it teaches the strictest version of ideas used everywhere else (idempotency, state machines, reconciliation). Treat it as a high-value bet, and treat the UPI description below as a **simplified model**, not the official specification, which you should read from the NPCI documents if you work in this area.',
        '**Functional requirements.** Users hold a **wallet** with a balance. They can **top up** from a bank or card, **transfer** to another wallet (peer to peer), **pay** a merchant, **withdraw** to a bank, and see a transaction history. Transfers show a clear final status: success, failed, or pending. Out of scope: card networks, KYC onboarding detail, and merchant settlement. **Non-functional:** **correctness above all** (no lost money, no duplicate debits, a balance that equals the sum of history), **durability**, **auditability** (every movement explainable), **high availability** for reads and payments, and **latency** of a second or two for in-system transfers. Scale: say 50 million users and 20 million transactions a day, about 230 a second on average and several thousand at peaks such as festival sales. That is a **modest write rate**, so the challenge is correctness, not throughput.',
        'The consequence is a design choice that surprises people: use a **relational database with ACID transactions** for the ledger, and scale by sharding on account id only if needed. Do not reach for an eventually consistent store for balances. Money systems earn their reliability from simple, strongly consistent cores surrounded by careful handling of everything that is asynchronous.',
      ],
    },
    {
      heading: 'Step 2: the ledger, idempotency and in-system transfers',
      paragraphs: [
        '**A double-entry ledger.** Never store only a balance and update it with `balance = balance - x`. Store **immutable ledger entries**, where every transfer produces at least two entries that **sum to zero**: a debit on the payer\'s account and a credit on the payee\'s. `ledger_entry(id, transaction_id, account_id, amount, direction, created_at)`. The balance is the **sum of entries** for an account (and, for speed, a cached `balance` column updated in the same transaction). Because entries are append-only, you never lose history, can audit any balance, and can detect corruption by checking that all entries of a transaction sum to zero and that the sum of all balances equals the money that entered the system. Corrections are new reversing entries, never edits. Money is stored as **integers** (paise) or a decimal type with currency, never floating point.',
        '**An atomic in-system transfer.** Inside one database, a wallet-to-wallet transfer is one transaction: lock both accounts in a **consistent order** (lowest id first, to avoid deadlock), check that the payer has enough balance, insert the two ledger entries, update both cached balances, and insert a `transaction` row with status `SUCCESS`. Alternatively use the atomic conditional update (`UPDATE account SET balance = balance - :x WHERE id = :payer AND balance >= :x`, check rows affected) from the contention lesson, and add a database `CHECK (balance >= 0)` as a last line of defence. All of it commits or none of it does, so the system never shows money leaving one account without arriving in the other.',
        '**Idempotency.** Mobile clients retry, networks duplicate, and a user may double-tap. Every transfer request carries an **idempotency key** generated by the client (a UUID per user intent). The server stores `(user_id, idempotency_key)` with a **unique constraint** together with the request fingerprint and the result. The first request executes and records the response; a repeat with the same key returns the **stored response** without moving money again, and a repeat with the same key but different parameters is rejected as misuse. Insert the key **in the same transaction** as the ledger entries, so that "key recorded" and "money moved" cannot disagree. The idempotency key is the single most important idea in this design.',
        '**Limits, fraud and audit hooks.** Before moving money, check **limits** (per transaction, daily total, velocity: five transfers in a minute), **account status** (frozen, KYC incomplete) and a **risk score** from a fraud service with a strict timeout (decide in advance whether a timeout means allow, block or step-up authentication). Record every decision. Every state change goes to an **audit log** that is append-only and tamper-evident. These are cross-cutting steps in front of the ledger, not part of it, so they can evolve without touching the money core.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'ledger.sql',
          code: `CREATE TABLE account (
  id        bigint PRIMARY KEY,
  owner_id  bigint NOT NULL,
  currency  char(3) NOT NULL DEFAULT 'INR',
  balance   bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),   -- paise; the database refuses an overdraft
  status    text   NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE payment_txn (
  id               uuid PRIMARY KEY,
  idempotency_key  text   NOT NULL,
  payer_id         bigint NOT NULL,
  payee_id         bigint NOT NULL,
  amount           bigint NOT NULL CHECK (amount > 0),
  status           text   NOT NULL,                  -- PENDING | SUCCESS | FAILED | UNKNOWN | REVERSED
  response         jsonb,                            -- stored result, returned again for a duplicate request
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payer_id, idempotency_key)                 -- the guard against double processing
);

CREATE TABLE ledger_entry (
  id          bigserial PRIMARY KEY,
  txn_id      uuid   NOT NULL REFERENCES payment_txn(id),
  account_id  bigint NOT NULL REFERENCES account(id),
  amount      bigint NOT NULL,                       -- negative = debit, positive = credit
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- Invariant, checkable at any time: every transaction nets to zero
--   SELECT txn_id FROM ledger_entry GROUP BY txn_id HAVING sum(amount) <> 0;    -- must return no rows

-- One in-system transfer, one transaction. Accounts locked in id order so two opposite transfers cannot deadlock.
BEGIN;
INSERT INTO payment_txn (id, idempotency_key, payer_id, payee_id, amount, status)
VALUES (:txn, :key, :payer, :payee, :amt, 'SUCCESS');                     -- unique violation = duplicate request
UPDATE account SET balance = balance - :amt WHERE id = :payer AND balance >= :amt AND status = 'ACTIVE';   -- 0 rows: insufficient
UPDATE account SET balance = balance + :amt WHERE id = :payee AND status = 'ACTIVE';
INSERT INTO ledger_entry (txn_id, account_id, amount) VALUES (:txn, :payer, -:amt), (:txn, :payee, :amt);
COMMIT;`,
        },
      ],
    },
    {
      heading: 'Step 3: crossing systems, unknown outcomes and reconciliation',
      paragraphs: [
        '**Why external calls change everything.** A top-up or withdrawal involves a **bank or payment network**, which you cannot include in your database transaction. You cannot hold a database lock while waiting for a bank, and you cannot roll back a bank\'s debit by aborting your transaction. So money movement across systems is a **state machine** with explicit states, persisted before and after each external call: `INITIATED` (recorded, nothing sent), `PENDING` (sent, awaiting a result), then `SUCCESS` or `FAILED`, plus the crucial **`UNKNOWN`** and later `REVERSED` or `REFUNDED`. Persist **before** you call the bank, so a crash never forgets an attempt, and use the **same idempotency key toward the bank**, so a retry is recognised there too.',
        '**The unknown-status problem.** The hardest case is a **timeout**: you asked the bank to debit the customer and received no answer. The debit may have happened, may not, or may happen a moment later. The rule is: **a timeout is not a failure.** Do not mark the transaction failed and do not retry the debit blindly (a second debit may double-charge). Mark it `PENDING` or `UNKNOWN` and **resolve it by asking**: call the bank\'s **status or enquiry API** with the same reference, on a schedule (after 5 s, 30 s, 5 min, with backoff), and wait for the bank\'s **callback or webhook**. Show the user "Payment pending, we will confirm shortly" and **do not release the goods or credit the wallet** until the outcome is known. Only a definite answer moves the state to `SUCCESS` or `FAILED`, and money is credited to the ledger only on `SUCCESS`.',
        '**Sagas for multi-step flows.** A withdrawal to a bank is a sequence: debit the wallet (ledger), then instruct the bank, then confirm. If the bank step fails definitively, run a **compensating transaction**: credit the wallet back with a `REVERSAL` entry that references the original, never by deleting the debit. The **transactional outbox** (from the Kafka delivery lesson) makes "wallet debited" and "send the bank instruction" atomic: the instruction is an outbox row written in the same transaction as the debit, and a relay delivers it at least once, with the idempotency key making duplicates harmless. This keeps the system consistent without a distributed transaction.',
        '**Reconciliation, the safety net.** Even with all this, the internal records and the bank\'s records will sometimes disagree (a callback was lost, a bank retried, an operator fixed something by hand). Every payments company runs **reconciliation**: each day (or hour) compare your transactions with the settlement files from banks and networks, match them by reference id and amount, and classify differences: **in ours, not theirs** (we think it succeeded, they have nothing, so reverse or investigate), **in theirs, not ours** (they moved money we did not record, so create the entry), and **amount mismatch**. Each class has a workflow and a queue for operations staff, and nothing is silently adjusted. Reconciliation is not an afterthought, it is how you prove that the system is correct.',
        '**A simplified UPI-style flow.** In a simplified model of an interoperable instant-payment network such as UPI: the payer uses an app (a third-party app provider) that sends a pay request through its **sponsor bank (PSP)** to the **central switch** (NPCI), which routes it to the payer\'s bank to **debit**, then to the payee\'s bank to **credit**, and returns the result along the same path, with a collect-request and PIN-authorisation step handled in the app and bank. Each hop can time out, and the network provides **status-check** and **reversal** mechanisms for the resulting uncertainty, which is why the status-enquiry and reconciliation machinery above is not optional. Verify the exact message flow and rules against official NPCI documentation before relying on this description.',
      ],
      code: [
        {
          lang: 'java',
          file: 'WithdrawalSaga.java',
          code: `enum Status { INITIATED, PENDING, SUCCESS, FAILED, UNKNOWN, REVERSED }

@Service
class WithdrawalService {
  private final JdbcTemplate jdbc;
  private final BankClient bank;
  WithdrawalService(JdbcTemplate jdbc, BankClient bank) { this.jdbc = jdbc; this.bank = bank; }

  /** Step 1, one DB transaction: debit the wallet and record the intent plus an outbox message. Nothing external yet. */
  @Transactional
  UUID initiate(long accountId, long amount, String idempotencyKey) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO withdrawal(id, account_id, amount, key, status) VALUES (?,?,?,?, 'INITIATED')",
        id, accountId, amount, idempotencyKey);                          // unique(account_id, key): duplicates stop here
    int rows = jdbc.update("UPDATE account SET balance = balance - ? WHERE id = ? AND balance >= ?", amount, accountId, amount);
    if (rows == 0) throw new InsufficientFundsException();
    jdbc.update("INSERT INTO ledger_entry(txn_id, account_id, amount) VALUES (?,?,?)", id, accountId, -amount);
    jdbc.update("INSERT INTO outbox(topic, payload) VALUES ('bank.withdraw', ?)", id.toString());   // same transaction
    return id;
  }

  /** Step 2, from the outbox consumer: call the bank with the SAME key. Never decide on a timeout. */
  void send(UUID id) {
    Withdrawal w = load(id);
    try {
      BankResult r = bank.transfer(w.reference(), w.amount(), w.bankAccount());     // idempotent by reference
      if (r.definitelySucceeded()) setStatus(id, Status.SUCCESS);
      else if (r.definitelyFailed()) refund(id);                                    // compensating entry
      else setStatus(id, Status.UNKNOWN);                                           // pending: resolve by enquiry
    } catch (TimeoutException e) {
      setStatus(id, Status.UNKNOWN);                                                // a timeout is NOT a failure
    }
  }

  /** Scheduled resolver: ask the bank what happened to every UNKNOWN withdrawal. */
  void resolveUnknowns() {
    for (Withdrawal w : findByStatus(Status.UNKNOWN)) {
      switch (bank.status(w.reference())) {                                         // enquiry API
        case SUCCEEDED -> setStatus(w.id(), Status.SUCCESS);
        case FAILED    -> refund(w.id());                                           // credit back with a REVERSAL entry
        case NOT_FOUND, PENDING -> { /* still unknown: try again later with backoff, alert after a deadline */ }
      }
    }
  }

  private void refund(UUID id) { /* in one transaction: status = REVERSED, credit the wallet, ledger entry referencing the original */ }
}`,
        },
      ],
      walkthrough: {
        title: 'A withdrawal where the bank times out after debiting',
        steps: [
          'The user withdraws 1,000 rupees with idempotency key `k-5`. In one transaction the service records a withdrawal as `INITIATED`, debits the wallet by 100,000 paise with the conditional update, writes the ledger entry, and writes an outbox row. If the app is double-tapped, the unique key makes the second request return the first result.',
          'The outbox relay delivers the message to the withdrawal worker, which calls the bank with the reference `W-5` (derived from the withdrawal id). The bank debits the wallet\'s settlement account and starts to send the result back, but the network drops and the worker\'s call **times out**.',
          'The worker does **not** mark the withdrawal failed and does not retry the transfer blindly. It sets `UNKNOWN` and the user sees "Withdrawal processing". Marking it failed would refund the wallet while the bank has already paid out, losing money for the company.',
          'The resolver runs after 30 seconds and calls the bank\'s enquiry API with `W-5`. The bank replies `SUCCEEDED`. The withdrawal becomes `SUCCESS`, the user is notified, and the wallet debit that was made at the start now matches reality.',
          'In another case the enquiry returns `FAILED`. The service runs the compensating transaction in one database transaction: status `REVERSED`, a credit to the wallet and a reversal ledger entry that references the original. The user sees the money back and the ledger still sums to zero.',
          'That night reconciliation compares the day\'s withdrawals with the bank\'s settlement file. A withdrawal the bank paid but the system had recorded as `FAILED` appears in "in theirs, not ours" and is routed to an operations queue, which is the last net for anything that slipped through.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never retry a debit you cannot prove failed',
        body: 'A timeout means "unknown". Retry only operations that are idempotent by key, resolve the outcome through an enquiry API or callback, and let reconciliation catch the rest. Crediting or releasing goods before the outcome is known is how payment systems lose money.',
      },
    },
    {
      heading: 'Step 4: scale, security and what to measure',
      paragraphs: [
        '**Scaling.** At a few thousand transactions per second, one well-tuned PostgreSQL primary with replicas can run the ledger. When it must scale, **shard by account id**; transfers between accounts on different shards then need a **saga** or a two-step flow (debit with a pending credit on the other shard, then credit), because distributed transactions across shards are slow and fragile. Many systems avoid this by routing a transfer through an internal **clearing account**: debit payer, credit clearing (shard A), then debit clearing, credit payee (shard B), each atomic locally and linked by the transaction id. Serve balance reads from the primary or a replica with a known lag, and cache history pages.',
        '**Security and compliance.** Authenticate and authorise every request (the payer owns the account), require a second factor or a PIN for transfers, encrypt data in transit and at rest, and never log card numbers or PINs. Keep an **immutable audit trail**, mask personal data in logs, apply rate limits and velocity checks, and keep secrets in a secrets manager. Idempotency keys and request signing stop replay attacks. Comply with the rules of your regulator on data retention and localisation, which you should check with a specialist.',
        '**What to measure.** Success rate by payment type and by bank (a falling rate for one bank is an incident), latency percentiles, the **count and age of UNKNOWN and PENDING transactions** (the headline operational metric), reconciliation break counts and value, duplicate-request rate caught by idempotency keys, ledger invariant checks (entries sum to zero, balances equal sums) run continuously, fraud-block rate and false positives. Alert on the age of unknown transactions and on any ledger invariant violation, which should page immediately.',
        'Round off with scope: you simplified refunds and chargebacks, multi-currency, KYC and merchant settlement. Likely follow-ups: how to scale beyond one database, how to add a new bank with a different protocol (an adapter behind a common interface), how to handle a bank outage (queue and show pending, circuit breaker), and how to make a ledger audit-proof.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Stripe\'s [Designing robust and predictable APIs with idempotency](https://stripe.com/blog/idempotency) is the standard explanation of idempotency keys, and Square\'s and Airbnb\'s engineering posts on payments (Airbnb\'s "Avoiding double payments in a distributed payments system") describe real designs. Razorpay\'s engineering blog covers Indian payment flows, and the NPCI website publishes UPI documentation, which you should read for the real specification. The earlier lessons on contention, the Kafka outbox and idempotency, and the booking design apply the same techniques. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Use a double-entry ledger of immutable entries that sum to zero, with integer money, and treat balances as derived from entries.',
    'A strongly consistent relational core with ACID transactions fits payments; scale by sharding on account id only when needed.',
    'Idempotency keys, stored with a unique constraint in the same transaction as the money movement, prevent double processing.',
    'Cross-system money movement is a state machine persisted before each external call, with the same idempotency key sent downstream.',
    'A timeout is not a failure: mark it unknown, resolve it with an enquiry API or callback, and never release value before the outcome is known.',
    'Reconciliation against bank files is how correctness is proved and repaired; compensate with reversal entries, never edits or deletes.',
  ],
  recall: [
    {
      prompt: 'Why use a double-entry ledger instead of just updating a balance?',
      answer: 'Immutable entries that sum to zero give a full audit trail, make corruption detectable, and let you reconstruct any balance. A bare balance update loses history and hides errors.',
    },
    {
      prompt: 'How do idempotency keys prevent double payments?',
      answer: 'The client sends a unique key per intent. The server stores it under a unique constraint in the same transaction as the money movement, so a repeat returns the stored result instead of moving money again.',
    },
    {
      prompt: 'What do you do when the bank times out after you asked it to debit?',
      answer: 'Treat it as unknown. Do not mark failed or retry blindly. Resolve through the bank\'s enquiry API or callback, then complete or reverse. Do not release value until the outcome is known.',
    },
    {
      prompt: 'How do you undo a failed withdrawal?',
      answer: 'A compensating transaction: credit the wallet and write a reversal ledger entry referencing the original, in one transaction. Never delete or edit the original debit.',
    },
    {
      prompt: 'What is reconciliation and what does it find?',
      answer: 'A periodic comparison of internal transactions with bank or network settlement files, matched by reference. It finds items present on one side only and amount mismatches, which go to an operations workflow.',
    },
  ],
  exercises: [
    {
      title: 'Walk through the failure cases',
      prompt:
        'For each case, state the status transitions, what the user sees, and what protects the money. (1) The user taps "Pay" twice within 200 ms. (2) The app crashes after your server committed the transfer but before the response reached the phone. (3) Two users send money to each other at the same instant. (4) The bank calls back "success" after you already marked the payment failed and refunded. (5) The nightly reconciliation shows a payment the bank settled that you have no record of.',
      hints: [
        'The idempotency key makes cases 1 and 2 the same problem.',
        'Lock accounts in a fixed order to avoid deadlock.',
        'Case 4 means you decided on a timeout, which the design forbids; show how the system recovers anyway.',
        'Reconciliation breaks go to a workflow, not a silent fix.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'failure-cases.md',
          code: `1. Double tap: both requests carry the same idempotency key. The first inserts payment_txn and moves money; the second hits UNIQUE(payer_id, key)
   and returns the stored response. One debit. The user sees one success.

2. Crash after commit: the phone retries with the same key (the key is stored on the device until a final status arrives). The server finds the
   committed txn and returns SUCCESS with the stored response. The ledger moved money once.

3. Opposite transfers at once: both transactions lock the two accounts in ascending id order, so one waits for the other and there is no deadlock.
   Each applies its conditional update and commits; both succeed if balances allow.

4. Late success callback after a refund: the payment is REVERSED but the bank reports SUCCESS. Do not credit or debit automatically.
   Record the callback, move the payment to a MISMATCH state, alert operations. Because a debit really happened at the bank, the fix is to
   re-debit the wallet (or recover the funds), which is a reviewed action with a ledger entry. Root cause to fix: do not refund on a timeout; only
   on a definite FAILED from the bank or an enquiry result.

5. Settled at the bank, unknown to us: reconciliation classes it "in theirs, not ours". Create a break record with the bank reference, investigate
   by reference and amount (a lost callback? a duplicate?), and, once understood, post a ledger entry with a reason and an approver. Nothing is adjusted silently.`,
        },
      ],
      explanation:
        'Idempotency keys handle retries from users, apps and networks. Consistent lock ordering removes deadlocks. A refund before the outcome is known creates a mismatch that cannot be fixed automatically, which is why timeouts stay unknown, and anything that still slips through is caught by reconciliation and fixed with an audited ledger entry.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres wallet service with a double-entry ledger, idempotent transfers under concurrent retries, a withdrawal state machine with an unknown-status resolver, and a reconciliation query that finds a deliberately injected mismatch.',
    minutes: 90,
    steps: [
      'Create the `account`, `payment_txn` and `ledger_entry` tables with the CHECK constraints. Implement the in-system transfer and write a test where 100 threads move money among 10 accounts in both directions. Assert that no deadlock occurs, no balance goes negative and the sum of all balances never changes.',
      'Send each request twice with the same idempotency key from different threads and assert that exactly one ledger movement happens and both callers see the same response.',
      'Implement the withdrawal saga with a fake bank that can respond success, failure, or time out after debiting. Verify the `UNKNOWN` state and the resolver for each case, including the reversal entry.',
      'Write the invariant queries (every transaction nets to zero, balances equal the sum of entries) and run them after each test.',
      'Generate a fake bank settlement file with one extra and one missing payment and write the reconciliation job that classifies the differences.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A user double-taps "Pay" and is charged twice. What is the defect?',
      [
        'There is no idempotency key enforced by a unique constraint',
        'The balance is stored as an integer number of paise in the table',
        'The transfer runs inside a single database transaction as required',
        'The ledger entries are appended and never edited after they are written',
      ],
      0,
      'Without a key recorded atomically with the money movement, a duplicate request is processed as a new transfer. A unique constraint on the key makes the repeat return the stored result.',
      `@PostMapping("/transfers")\nTransferResult pay(@RequestBody TransferRequest req) {\n  return ledger.transfer(req.payer(), req.payee(), req.amount());   // no idempotency key\n}`,
    ),
    q(
      undefined,
      'The bank times out after you asked it to debit the customer. What should the system do?',
      [
        'Mark the payment unknown and resolve it through an enquiry API or callback',
        'Mark the payment failed immediately and refund the wallet at once',
        'Mark the payment successful and release the goods to the customer',
        'Send the debit request again until the bank answers with a result',
      ],
      0,
      'A timeout does not say whether the debit happened. Refunding or releasing on a guess can lose money, and blind retries can double-charge. Query the bank and wait for a definite outcome.',
    ),
    q(
      'Which is better',
      'How should a failed withdrawal be undone in the ledger?',
      [
        'A reversal entry that credits the wallet and references the original',
        'Delete the original debit entry so that the balance is correct again',
        'Edit the original entry and change its amount to zero afterwards',
        'Adjust the cached balance column directly and leave the entries alone',
      ],
      0,
      'Ledger entries are immutable. A compensating reversal entry keeps the history and the audit trail intact and the entries still sum to zero.',
    ),
    q(
      'Predict the output',
      'Two transfers run at once, A to B and B to A, and each transaction locks the payer first. What can happen, and what is the fix?',
      [
        'A deadlock; lock both accounts in a consistent order such as ascending id',
        'A lost update; add a version column to every row of the ledger table',
        'A duplicate; add an idempotency key to the second transaction only',
        'Nothing; databases never deadlock when each transaction is atomic',
      ],
      0,
      'Each transaction holds one lock and waits for the other, a classic deadlock. A global lock order (lowest id first) means one transaction always waits for the other without a cycle.',
      `// T1: lock(A); lock(B)      // transfer A -> B\n// T2: lock(B); lock(A)      // transfer B -> A, at the same time`,
    ),
    q(
      undefined,
      'What is the purpose of the nightly reconciliation job?',
      [
        'Compare internal records with bank files and route differences to a workflow',
        'Delete old transactions so that the ledger tables stay small enough',
        'Recompute every balance by replaying the idempotency key table',
        'Retry all failed payments until they eventually succeed at the bank',
      ],
      0,
      'Reconciliation proves correctness by matching your records with external settlement data and surfacing breaks for investigation. It does not retry or silently adjust anything.',
    ),
    q(
      undefined,
      'Why does the lesson recommend a relational ACID store for balances instead of an eventually consistent store?',
      [
        'Balances need strict consistency, and the write rate is modest for one database',
        'Relational databases are always faster than every distributed store',
        'Eventually consistent stores cannot hold integer values for money',
        'Regulators forbid using any store other than a relational database',
      ],
      0,
      'Money cannot tolerate lost or duplicated updates, and a few thousand writes per second fits a tuned relational primary. Sharding by account is available if the rate grows.',
    ),
  ],
};
