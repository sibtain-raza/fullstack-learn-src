import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designMint: LessonSource = {
  id: 'design-mint',
  title: 'Worked design: a personal finance aggregator',
  level: 'Advanced',
  summary:
    'Design a service that pulls transactions from many banks, categorises them, and alerts users when they near a budget. The hard parts are unreliable external sources, idempotent ingestion, categorisation at scale and money correctness.',
  objectives: [
    'Design ingestion from slow, unreliable third-party sources with pull jobs and queues',
    'Make imports idempotent so re-fetching never double-counts a transaction',
    'Design a rule-plus-override categoriser and a budget alert pipeline that fires once',
    'Represent money correctly and partition data by user',
  ],
  designFirst:
    'Design a Mint-style service: users link their bank and card accounts, the service imports their transactions, labels each with a category (food, rent, travel), and warns them when they approach a monthly budget. Write your assumptions (users, accounts per user, transactions per day), how data gets in from banks that you do not control, how you avoid counting a transaction twice, how categories are chosen, and what the hardest correctness problem is. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** A user links accounts (bank, card). The service **imports** new transactions regularly, **categorises** each, shows spending by category and month, and lets the user set **budgets** per category and get **alerts** at, say, 80% and 100% of a budget. Users can correct a category, and the correction should stick. **Out of scope**: moving money, investment accounts, credit scores. **Non-functional.** **Correctness of money** comes first (a missing or doubled transaction is a trust-destroying bug). Data is **sensitive**, so security matters. Freshness within hours is fine; the system does not need to be real time.',
        '**Numbers.** Assume 10 million users, each with 3 accounts, so 30 million accounts. Each account produces about 50 transactions a month, so **1.5 billion transactions a month**, about **600 a second** on average. A transaction record is about 200 bytes, so 300 GB a month and **3.6 TB a year**: modest. The expensive part is not volume but **the external calls**: refreshing 30 million accounts daily is 350 account refreshes a second against bank interfaces that are slow (seconds), rate-limited, and sometimes down. Budget checks are cheap by comparison.',
        'The key observation: you **do not control the source**. Banks expose slow APIs or screen-scrape, return inconsistent data, change formats without notice and go offline. The design must treat every fetch as something that fails, is slow, and may return the same data twice.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'A **scheduler** decides which accounts to refresh and when (the rate depends on how active the account is: daily for most, more often for accounts the user just opened the app for). It puts **refresh jobs** on a queue. A pool of **connector workers** takes a job, calls the bank through an adapter (one adapter per bank or aggregator), and emits the raw transactions to another queue. An **ingestion service** normalises them into one internal format, **deduplicates** them, stores them, and emits a "transaction added" event. A **categoriser** labels each transaction. A **budget service** consumes the events, updates running totals and fires **alerts** through a notification service. The **read API** serves the app: transactions, spending by category, budgets.',
        'Queues between the stages isolate the slow, failing bank calls from everything else, let each stage scale on its own, and allow safe retries. Use **per-user partitioning** (shard by user id) for transactions and budgets: nearly every query is "this user\'s data", so all of a user\'s data lives together, there are no cross-shard joins, and a user\'s transactions are processed **in order** by one consumer partition (which makes running totals simple). Store credentials and tokens encrypted, in a separate secrets store, never in logs.',
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Idempotent ingestion.** Refreshing an account re-reads recent history, so you will see the same transaction again and again, and retries after a timeout make it worse. Every import must be safe to repeat. Give each transaction a **stable identity**: the bank\'s transaction id where it exists, otherwise a hash of `(account, date, amount, normalised description, a sequence number for identical lines on the same day)`. Insert with a **unique constraint** on `(account_id, external_id)` and treat a conflict as "already have it". Pending transactions that later settle often **change id or amount**, so model a pending-to-posted transition explicitly (match and replace) instead of adding both. Without this, spending totals drift upward and users stop trusting the app.',
        '**Categorisation.** Start with **rules**: a table of merchant keywords to categories (`"starbucks" → coffee`, `"uber" → transport`), matching case-insensitively against the cleaned description, with the **longest match winning** (so "uber eats" is food, not transport). Add **per-user overrides**: when a user recategorises "ACME CAFE 4412", store that mapping for that user, which beats the global rules, and apply it to past and future transactions. Fall back to "uncategorized". Rules cover most volume cheaply and predictably. For the long tail, add a **machine-learning classifier** that suggests a category from the description, amount and merchant code, used only when no rule matches and with confidence thresholds. Keep the whole thing **explainable** (store which rule matched) so a user complaint can be debugged.',
        '**Budgets and alerts.** A budget is a limit per category per month. Maintain **running totals** per `(user, category, month)` updated when a transaction is added, rather than summing history on every event. Alert when the total **crosses** a threshold (80%, 100%), and fire each threshold **once per month**: record which thresholds have been sent, or you will alert on every later transaction. Recategorising or deleting a transaction changes totals, so apply the **delta** (subtract from the old category, add to the new). Process a user\'s events in order and idempotently, so a redelivered event does not double-count.',
        '**Money.** Never use floating point for money. Store **integer minor units** (cents) and the **currency code** with every amount; `0.1 + 0.2` is not `0.3` in binary floating point and cents add up. Keep the sign convention explicit and consistent (money out as positive spend or negative amount), and round only at the edge of display, with a defined rule. Handle multiple currencies by storing the original amount and, if needed, a converted amount with the rate and date used.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Ingest.java',
          code: `// Idempotent import: the unique key makes a repeated or retried fetch harmless.
@Transactional
public boolean importTransaction(long accountId, RawTransaction raw) {
    String externalId = raw.bankId() != null ? raw.bankId()
        : sha256(accountId + "|" + raw.date() + "|" + raw.cents() + "|" + normalise(raw.description()) + "|" + raw.sameDaySeq());
    try {
        repository.insert(accountId, externalId, raw.date(), raw.cents(), raw.description());   // UNIQUE(account_id, external_id)
    } catch (DuplicateKeyException e) {
        return false;                       // already imported: do nothing, do not count twice
    }
    events.publish(new TransactionAdded(accountId, externalId));
    return true;
}`,
        },
      ],
      walkthrough: {
        title: 'A refresh that overlaps, and a budget that crosses 80%',
        steps: [
          'The scheduler enqueues a refresh for Priya\'s card. The connector fetches the **last 30 days** (banks only offer ranges), returning 42 transactions, 40 of which were imported yesterday.',
          'The ingestion service computes each transaction\'s external id and inserts with a unique constraint. **40 inserts conflict and are ignored**; 2 are new and emitted as events. The totals do not move for the duplicates.',
          'The categoriser sees "UBER EATS HELP.UBER.COM". Keywords "uber" (transport) and "uber eats" (food) both match; the **longest keyword wins**, so it is food. (No user override exists for this description.)',
          'The budget service receives the event for user 7 in order (events for one user go to one partition). Food spend for the month goes from 7,600 to 8,300 cents against a budget of 10,000: it **crosses 80%**, which has not been sent this month. It emits an alert and records "80% sent".',
          'Priya later fixes a different transaction from "transport" to "food". The service applies the **delta**: transport total minus 1,500, food total plus 1,500. Food is now over 8,000 again, but 80% was already sent, so **no second alert**; at 10,000 she would get the single 100% alert.',
          'If the same "transaction added" event is redelivered after a consumer restart, the service finds the transaction id already applied to the totals and skips it, so totals stay correct.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and security',
      paragraphs: [
        '**Scale.** Shard transactions, totals and budgets by user id. Scale connector workers with queue depth; the limit is external rate limits, so manage **per-bank concurrency caps and backoff** (a bank returning errors gets fewer requests, via a circuit breaker per connector). Use a batch or stream job to recompute totals from raw transactions as a periodic **reconciliation**, so any drift from a bug or a lost event is detected and corrected.',
        '**Failure.** A bank is down: mark the account "stale", show the last refresh time to the user, retry with backoff. A connector worker crashes mid-job: the job returns to the queue after its lease expires, and idempotent ingestion makes the retry harmless. The categoriser is down: store transactions as uncategorised and categorise when it returns. Alert delivery fails: retry, and keep the "sent" marker separate from "delivered".',
        '**Security.** Treat this as highly sensitive data: encrypt it at rest and in transit, keep bank credentials or OAuth tokens in a secrets store with narrow access, use tokenised access (open banking APIs) rather than storing passwords, log with care (never full account numbers), give users the ability to delete their data, and audit access. **Measure**: import success rate per bank, freshness (age of last successful refresh), duplicate-rate, categorisation coverage (share not "uncategorized"), alert latency and reconciliation mismatches.',
      ],
      callout: {
        tone: 'warn',
        title: 'Money bugs destroy trust',
        body: 'Use integer cents with a currency, make every import idempotent with a unique key, apply changes as deltas, and reconcile totals against raw transactions regularly. A total that is wrong by one duplicate is a support ticket; one that drifts silently is a lost customer.',
      },
    },
  ],
  takeaways: [
    'You do not control the source: bank calls are slow, rate-limited and flaky, so isolate them behind queues, connectors and circuit breakers.',
    'Make ingestion idempotent with a stable external id and a unique constraint; model pending-to-posted explicitly.',
    'Categorise with keyword rules (longest match wins), per-user overrides, and an ML fallback; keep it explainable.',
    'Keep running totals per user, category and month, applied as deltas, and fire each threshold once.',
    'Shard by user id: all of a user\'s data lives together and events for a user are processed in order.',
    'Store money as integer minor units with a currency; reconcile derived totals against raw data.',
  ],
  exercises: [
    {
      title: 'Find the double count',
      prompt:
        'A user reports that their April "Food" total is 340 higher than their statement. Investigation shows the nightly refresh sometimes times out and is retried, and the bank returns the last 30 days each time. List at least three causes of double counting that fit these facts, and the fix for each. Then run the lab to build an idempotent budget tracker.',
      hints: [
        'What identifies a transaction across two fetches?',
        'What if two genuine purchases are identical on the same day?',
        'What happens to a pending transaction when it posts?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. No stable id / no unique constraint: the overlapping 30-day fetch inserts the same transaction again.
   Fix: external id (bank id or a hash of the fields) with UNIQUE(account_id, external_id).
2. Hash-based ids without a same-day sequence either merge two real identical purchases (undercount) or the
   sequence changes between fetches (double count). Fix: number identical lines per day in a stable order.
3. Pending transactions that later post with a new id or amount are stored twice (pending + posted).
   Fix: match pending to posted (account, amount, merchant, date window) and replace, do not add.
4. A retried event updates the running total twice. Fix: record the applied transaction id with the total
   (or recompute from raw rows) so redelivery is skipped; reconcile nightly.`,
        },
      ],
      explanation:
        'Double counting almost always comes from the lack of a stable identity at some stage of the pipeline: the fetch, the stored row, or the event that updates totals.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A rule-based transaction categoriser with per-user overrides, and a budget tracker that ingests transactions idempotently, tracks monthly totals in cents and fires each 80% and 100% alert exactly once per category per month.',
    minutes: 55,
    steps: [
      'Run `./lab design-mint`. `Categorizer` and `BudgetTracker` are skeletons. Amounts are `long` cents (spend is positive).',
      '`Categorizer.categorize(userId, description)`: a user override for the normalised description (trimmed, lower case) wins; otherwise the **longest** matching keyword (case-insensitive substring) wins, ties broken by the alphabetically first keyword; otherwise `"uncategorized"`.',
      '`BudgetTracker.record(userId, tx)`: ignores a transaction id already seen for the user (returns an empty list); otherwise categorises it, adds to the total for `(user, category, month of tx.date())` and returns the alerts newly triggered.',
      'An alert (80 or 100) fires when the total reaches that percentage of the category\'s monthly budget (`total * 100 >= budget * percent`), once per user, category and month; one transaction can trigger both, 80 first. Categories without a budget never alert. `recategorize(userId, txId, newCategory)` moves the amount between categories as a delta.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Priya\'s description "UBER EATS" matches the keywords "uber" (transport) and "uber eats" (food). Which rule gives the right result?',
      [
        'First keyword in the list wins',
        'Longest matching keyword wins',
        'Shortest matching keyword wins',
        'Keywords are chosen at random',
      ],
      1,
      'The longer keyword is more specific, so it is more likely to describe the merchant correctly. Taking the shortest or first match would misfile food deliveries as transport.',
    ),
    q(
      'Spot the bug',
      'Totals drift upward over weeks. The importer fetches the last 30 days on every refresh and inserts each row. What is missing?',
      [
        'A faster database index',
        'A unique key per transaction',
        'A larger connector timeout',
        'A second budget alert threshold level',
      ],
      1,
      'Overlapping fetches see old transactions again. Without a stable external id and a unique constraint each refresh adds duplicates, so totals only grow.',
      `for (RawTransaction raw : bank.fetchLast30Days(account)) {
    repository.insert(account.id(), raw);        // no uniqueness check
}`,
    ),
    q(
      'Predict the output',
      'A food budget is 10,000 cents. Spend goes 7,000 then +1,500 then +600. How many alerts (80% and 100% thresholds) fire in total?',
      ['0', '1', '2', '3'],
      1,
      'After 8,500 the total passes 8,000 (80%), so that alert fires once. The final 9,100 is still under 10,000, and 80% has already been sent, so there is exactly one alert.',
    ),
    q(
      undefined,
      'Why store money as integer cents rather than double?',
      [
        'Integers use less memory always',
        'Doubles cannot represent 0.1 exactly',
        'Databases reject floating point values',
        'Cents sort faster than decimals',
      ],
      1,
      'Binary floating point cannot represent most decimal fractions exactly, so sums drift (0.1 + 0.2 is not 0.3). Integer minor units add exactly.',
    ),
    q(
      undefined,
      'Why shard transactions and budgets by user id?',
      [
        'Banks always require per-user databases',
        'Queries and ordering are per user',
        'It makes categories unnecessary',
        'It removes the need for queues',
      ],
      1,
      'Almost every read and update concerns one user, so keeping their data together avoids cross-shard joins and lets one consumer process a user\'s events in order.',
    ),
  ],
  recall: [
    {
      prompt: 'How do you make transaction import idempotent, including pending transactions?',
      answer:
        'Give each transaction a stable external id (the bank\'s id, or a hash of account, date, amount, normalised description and a per-day sequence), insert with UNIQUE(account_id, external_id) and treat a conflict as already imported. Model pending-to-posted by matching and replacing instead of adding both. Retried events must also be skipped when applying totals.',
    },
    {
      prompt: 'Describe the categorisation approach.',
      answer:
        'Keyword rules matched case-insensitively against the cleaned description with the longest match winning, then per-user overrides that beat global rules (and apply to past and future transactions), then uncategorized. An ML classifier can suggest a category when no rule matches, with a confidence threshold. Store which rule matched so results are explainable.',
    },
    {
      prompt: 'How do budget alerts and money correctness work?',
      answer:
        'Keep running totals per user, category and month, updated as deltas when a transaction is added, recategorised or deleted. Alert when a total crosses 80% or 100% and record which thresholds were sent so each fires once per month. Store money as integer minor units with a currency code, never floating point, and reconcile totals against raw transactions periodically.',
    },
  ],
};
