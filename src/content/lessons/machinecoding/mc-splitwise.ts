import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcSplitwise: LessonSource = {
  id: 'mc-splitwise',
  title: 'Machine coding: Splitwise (expenses, split strategies and balances)',
  level: 'Intermediate',
  summary:
    'The most repeated machine-coding problem in the reports. A complete Java solution with equal, exact and percentage splits behind a strategy, a balance sheet in paise with correct rounding, a command-driven driver, concurrency, and the extension interviewers ask for (debt simplification).',
  objectives: [
    'Model users, expenses and a pairwise balance sheet without floating-point errors',
    'Implement equal, exact and percentage splits behind one strategy interface and validate them',
    'Produce the SHOW output a driver is graded on, and keep balances consistent under concurrency',
    'Add debt simplification as the extension, using net balances and a greedy match',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it before reading the design. Commands: `ADD_USER id name`, `EXPENSE payer amount N u1..uN EQUAL|EXACT a1..aN|PERCENT p1..pN`, `SHOW` (all balances) and `SHOW userId`. Output lines look like `u2 owes u1: 250.00`; print `No balances` if all are settled. Amounts have two decimals. Reject invalid splits (exact amounts that do not add up, percentages that do not total 100) with a clear message.',
  sections: [
    {
      heading: 'The problem, the output and the traps',
      paragraphs: [
        'Splitwise appears in reports from Swiggy and Meesho (twice each), usually in a two-hour machine-coding round. A group shares expenses: one person pays, and the cost is split among a set of participants in one of several ways. The program keeps track of **who owes whom how much**, and prints it on demand. The interviewer runs your program on their own input and compares the output, so formatting and rounding matter as much as the design.',
        'The traps are consistent. **Money**: use integer paise (`long`), never `double`, because 100.00 split three ways is 33.33 + 33.33 + 33.33 = 99.99, so one paisa has to go somewhere. Decide the rule (give the remainder to the first participant, or spread it one paisa at a time) and apply it the same way every time. **Validation**: exact amounts must add up to the total and percentages to 100, and the payer need not be a participant. **Direction**: if u2 owes u1 50 and u1 owes u2 30, the output should say u2 owes u1 20, which means storing a **net** balance per pair. **Self-debts**: the payer paying for their own share creates no debt.',
        'The seam, as the drill lesson taught, is the list of variants in the statement: equal, exact, percentage. That is a `SplitStrategy`. Everything else (users, the ledger, the commands) is plain classes. A new split type, such as share-based splitting ("2 shares for Alice, 1 for Bob"), then costs one class and one line of registration, and that is exactly the extension interviewers ask for.',
      ],
    },
    {
      heading: 'Design and a complete solution',
      paragraphs: [
        'The entities are tiny: `User(id, name)` and `Expense(payer, total, shares)`, where `shares` maps each participant to the amount (in paise) they owe, as computed by the strategy. The **ledger** is the interesting class. It stores `balance[a][b]`, the amount `a` owes `b`, and on each expense updates it for every participant except the payer: `participant owes payer share`. To keep one number per pair, a new debt first **cancels** an opposite debt: if `b` already owes `a`, reduce that before increasing `a` owes `b`. The `SHOW` command walks the map and prints each positive entry.',
        'The service validates users, asks the strategy for the shares, and updates the ledger. Strategies receive the total and the participant list and return a `Map<String, Long>`, throwing `IllegalArgumentException` for invalid input. The driver parses a line, calls the service, and prints errors without crashing. The complete code below is about 110 lines, which is the size to aim for in the first hour.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Splitwise.java',
          code: `import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

record User(String id, String name) {}

interface SplitStrategy {
  /** Returns each participant's share in paise; the shares must add up to total. */
  Map<String, Long> split(long total, List<String> participants, List<String> params);
}

class EqualSplit implements SplitStrategy {
  public Map<String, Long> split(long total, List<String> users, List<String> params) {
    long each = total / users.size();
    long remainder = total - each * users.size();          // 100.00 / 3 leaves 1 paisa: give leftovers one each, from the front
    Map<String, Long> out = new LinkedHashMap<>();
    for (int i = 0; i < users.size(); i++) out.put(users.get(i), each + (i < remainder ? 1 : 0));
    return out;
  }
}

class ExactSplit implements SplitStrategy {
  public Map<String, Long> split(long total, List<String> users, List<String> params) {
    if (params.size() != users.size()) throw new IllegalArgumentException("Need one amount per participant");
    Map<String, Long> out = new LinkedHashMap<>();
    long sum = 0;
    for (int i = 0; i < users.size(); i++) { long a = Money.parse(params.get(i)); out.put(users.get(i), a); sum += a; }
    if (sum != total) throw new IllegalArgumentException("Exact amounts add up to " + Money.format(sum) + ", not " + Money.format(total));
    return out;
  }
}

class PercentSplit implements SplitStrategy {
  public Map<String, Long> split(long total, List<String> users, List<String> params) {
    if (params.size() != users.size()) throw new IllegalArgumentException("Need one percentage per participant");
    double pctSum = params.stream().mapToDouble(Double::parseDouble).sum();
    if (Math.abs(pctSum - 100.0) > 1e-9) throw new IllegalArgumentException("Percentages add up to " + pctSum + ", not 100");
    Map<String, Long> out = new LinkedHashMap<>();
    long assigned = 0;
    for (int i = 0; i < users.size(); i++) {
      long share = Math.round(total * Double.parseDouble(params.get(i)) / 100.0);
      out.put(users.get(i), share); assigned += share;
    }
    long diff = total - assigned;                          // rounding drift: give it to the first participant so the sum is exact
    if (diff != 0) out.merge(users.get(0), diff, Long::sum);
    return out;
  }
}

final class Money {
  static long parse(String s) { return Math.round(Double.parseDouble(s) * 100); }   // fine for input like 12.50; use BigDecimal for stricter parsing
  static String format(long paise) { return String.format("%d.%02d", paise / 100, Math.abs(paise % 100)); }
}

/** balance.get(a).get(b) = how much a owes b, always positive, one direction per pair. */
class Ledger {
  private final Map<String, Map<String, Long>> owes = new HashMap<>();

  synchronized void addDebt(String debtor, String creditor, long amount) {      // synchronized: both directions change together
    if (debtor.equals(creditor) || amount == 0) return;
    long reverse = owes.getOrDefault(creditor, Map.of()).getOrDefault(debtor, 0L);   // does the creditor already owe the debtor?
    if (reverse > 0) {
      long cancel = Math.min(reverse, amount);
      adjust(creditor, debtor, -cancel);
      amount -= cancel;
    }
    if (amount > 0) adjust(debtor, creditor, amount);
  }

  private void adjust(String a, String b, long delta) {
    Map<String, Long> row = owes.computeIfAbsent(a, k -> new TreeMap<>());
    long v = row.getOrDefault(b, 0L) + delta;
    if (v == 0) row.remove(b); else row.put(b, v);
  }

  synchronized List<String> lines(Optional<String> user, Map<String, User> users) {
    List<String> out = new ArrayList<>();
    new TreeMap<>(owes).forEach((debtor, row) -> row.forEach((creditor, amt) -> {
      if (user.isEmpty() || user.get().equals(debtor) || user.get().equals(creditor))
        out.add(users.get(debtor).name() + " owes " + users.get(creditor).name() + ": " + Money.format(amt));
    }));
    return out;
  }
}

class ExpenseService {
  private final Map<String, User> users = new ConcurrentHashMap<>();
  private final Map<String, SplitStrategy> strategies = Map.of("EQUAL", new EqualSplit(), "EXACT", new ExactSplit(), "PERCENT", new PercentSplit());
  private final Ledger ledger = new Ledger();

  void addUser(String id, String name) { users.put(id, new User(id, name)); }

  void expense(String payer, long total, List<String> participants, String type, List<String> params) {
    if (!users.containsKey(payer)) throw new IllegalArgumentException("Unknown user " + payer);
    for (String p : participants) if (!users.containsKey(p)) throw new IllegalArgumentException("Unknown user " + p);
    SplitStrategy s = strategies.get(type);
    if (s == null) throw new IllegalArgumentException("Unknown split type " + type);
    s.split(total, participants, params).forEach((who, share) -> ledger.addDebt(who, payer, share));
  }

  List<String> show(Optional<String> user) {
    List<String> lines = ledger.lines(user, users);
    return lines.isEmpty() ? List.of("No balances") : lines;
  }
}

public class Main {
  public static void main(String[] args) {
    ExpenseService service = new ExpenseService();
    try (Scanner in = new Scanner(System.in)) {
      while (in.hasNextLine()) {
        String line = in.nextLine().trim();
        if (line.isEmpty()) continue;
        String[] t = line.split("\\\\s+");
        try {
          switch (t[0]) {
            case "ADD_USER" -> service.addUser(t[1], t[2]);
            case "EXPENSE" -> {                                       // EXPENSE u1 1000 4 u1 u2 u3 u4 EQUAL | EXACT a.. | PERCENT p..
              int n = Integer.parseInt(t[3]);
              List<String> who = Arrays.asList(t).subList(4, 4 + n);
              String type = t[4 + n];
              List<String> params = Arrays.asList(t).subList(5 + n, t.length);
              service.expense(t[1], Money.parse(t[2]), who, type, params);
            }
            case "SHOW" -> service.show(t.length > 1 ? Optional.of(t[1]) : Optional.empty()).forEach(System.out::println);
            default -> System.out.println("Unknown command " + t[0]);
          }
        } catch (RuntimeException e) { System.out.println("Error: " + e.getMessage()); }
      }
    }
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Running three commands through the design',
        steps: [
          '`EXPENSE u1 100.00 3 u1 u2 u3 EQUAL`. The service parses 10,000 paise, finds the participants, and `EqualSplit` computes 3,333 each with a remainder of 1, so shares are 3,334 / 3,333 / 3,333. The ledger records u2 owes u1 3,333 and u3 owes u1 3,333; u1\'s own share creates no debt.',
          '`SHOW` prints `u2 owes u1: 33.33` and `u3 owes u1: 33.33`, in sorted order so that the output is deterministic for the interviewer\'s comparison.',
          '`EXPENSE u2 60.00 2 u1 u2 EXACT 20.00 40.00`. `ExactSplit` verifies that 2,000 + 4,000 = 6,000 and returns the shares. u1 owes u2 20.00, but u2 already owes u1 33.33, so `addDebt` **cancels** 20.00 against the reverse debt: u2 now owes u1 13.33, and no entry in the other direction exists.',
          '`EXPENSE u1 90 3 u1 u2 u3 PERCENT 50 30 30`. `PercentSplit` sees that the percentages total 110, throws `IllegalArgumentException`, and the driver prints `Error: Percentages add up to 110.0, not 100` and carries on. The ledger is untouched, because validation happens before any update.',
          '`SHOW u2` prints only the lines that involve u2. If every pair nets to zero the ledger is empty and the service prints `No balances`.',
          'The interviewer says "add share-based splits". You add `ShareSplit implements SplitStrategy`, which divides the total in proportion to the shares and assigns remainders with the same rule, register `"SHARE"` in the map, and add one sample command. No other class changes.',
        ],
      },
    },
    {
      heading: 'The extensions: concurrency and simplifying debts',
      paragraphs: [
        '**Thread safety.** The shared mutable state is the ledger. Two concurrent expenses touch overlapping pairs, and `addDebt` reads the reverse debt and then adjusts two entries, a check-then-act sequence. Making `Ledger`\'s methods `synchronized` is the smallest correct fix, as in the solution. A finer lock per user pair would let unrelated expenses proceed in parallel, taking locks in a consistent order (the pair sorted by id) to avoid deadlock, and the contention lesson explains the trade-off. Say this out loud in the review, and show a test with many threads whose total of all balances stays zero.',
        '**Debt simplification** is the favourite extension: "minimise the number of transactions needed to settle everyone". Compute each person\'s **net balance** (total they are owed minus total they owe). People with a positive net are creditors, negative are debtors, and the nets sum to zero. A **greedy** algorithm repeatedly matches the largest debtor with the largest creditor: the debtor pays `min(|debt|, credit)` to the creditor, one or both reach zero, and you repeat. It uses at most `n - 1` payments and is optimal in practice for interviews (finding the true minimum is NP-hard, which is worth mentioning). Use two priority queues, or sort two lists and walk them.',
        'Other follow-ups to be ready for: **groups** (a `Group` with members, with the participant list defaulting to members), **expense history and undo** (store `Expense` objects, and undo by applying the reverse debts), **settle up** (an explicit payment that reduces a debt), and **multiple currencies**. Each is a small class and a method on the service if the structure is clean, which is the point of the exercise.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Simplify.java',
          code: `// Add to Ledger: minimise the number of payments needed to settle everyone (greedy on net balances)
synchronized List<String> simplify(Map<String, User> users) {
  Map<String, Long> net = new HashMap<>();                       // net > 0: is owed money, net < 0: owes money
  owes.forEach((debtor, row) -> row.forEach((creditor, amt) -> {
    net.merge(debtor, -amt, Long::sum);
    net.merge(creditor, amt, Long::sum);
  }));
  PriorityQueue<Map.Entry<String, Long>> creditors = new PriorityQueue<>((a, b) -> Long.compare(b.getValue(), a.getValue()));
  PriorityQueue<Map.Entry<String, Long>> debtors   = new PriorityQueue<>((a, b) -> Long.compare(a.getValue(), b.getValue()));
  net.entrySet().forEach(e -> { if (e.getValue() > 0) creditors.add(new AbstractMap.SimpleEntry<>(e)); else if (e.getValue() < 0) debtors.add(new AbstractMap.SimpleEntry<>(e)); });

  List<String> payments = new ArrayList<>();
  while (!creditors.isEmpty() && !debtors.isEmpty()) {
    var c = creditors.poll(); var d = debtors.poll();
    long pay = Math.min(c.getValue(), -d.getValue());
    payments.add(users.get(d.getKey()).name() + " pays " + users.get(c.getKey()).name() + ": " + Money.format(pay));
    c.setValue(c.getValue() - pay);
    d.setValue(d.getValue() + pay);
    if (c.getValue() > 0) creditors.add(c);                       // still owed something: back in the queue
    if (d.getValue() < 0) debtors.add(d);
  }
  return payments;                                                // at most (people - 1) payments
}`,
        },
      ],
    },
    {
      heading: 'What gets scored, and what to practise',
      paragraphs: [
        'On this problem the usual losses are in the details: floating-point money, an `EXACT` split that silently accepts amounts which do not add up, output that is not in a stable order, a crash on the first invalid command, and one giant `switch` that mixes parsing with business logic. The recovery is the checklist from the drill lesson: validate before mutating, throw clear exceptions, print errors in the driver, keep the strategy seam, and run your sample input after each feature.',
        'Practise by doing it twice. First time, under a 60 minute timer with no help; then compare with the solution above and note what you missed. Second time, a week later, do it in 45 minutes and add debt simplification. Write five sample inputs, including an invalid percentage, an exact split that does not add up, an opposite debt that cancels, and a three-way equal split with a remainder, and keep the expected outputs next to them.',
      ],
    },
  ],
  takeaways: [
    'Use integer paise, and decide one rounding rule for the remainder so that shares always sum to the total.',
    'Equal, exact and percentage splits are a `SplitStrategy`; a new split type is a new class and one registration line.',
    'Store one net balance per pair, cancelling an opposite debt before creating a new one.',
    'Validate before mutating: bad amounts, percentages and unknown users produce an error and leave the ledger unchanged.',
    'The ledger is the shared state, so synchronise its check-then-act methods; lock pairs in a consistent order if you refine it.',
    'Debt simplification is a greedy match of the largest creditor and debtor over net balances, with at most n - 1 payments.',
  ],
  recall: [
    {
      prompt: 'Why is a double wrong for money here, and what do you do with the remainder of 100.00 / 3?',
      answer: 'Binary floating point cannot represent most decimals exactly. Use integer paise, and give the leftover paisa to the first participants (or the first one) by a fixed rule so the shares sum exactly to the total.',
    },
    {
      prompt: 'Why store one net balance per pair?',
      answer: 'So the output is a single clear line per pair. A new debt first cancels an opposite debt, otherwise the program would show u1 owing u2 and u2 owing u1 at once.',
    },
    {
      prompt: 'Which validations does each split need?',
      answer: 'Equal: at least one participant. Exact: one amount per participant and the sum equals the total. Percent: one value per participant and the total is 100. All: known users.',
    },
    {
      prompt: 'How do you simplify debts?',
      answer: 'Compute net balances, split into creditors and debtors, and repeatedly match the largest of each, paying the smaller amount, until all are settled. At most n - 1 payments.',
    },
    {
      prompt: 'What state needs thread safety, and what is the smallest fix?',
      answer: 'The ledger, because addDebt reads a reverse debt and then updates two entries. Make the ledger methods synchronized; refine with per-pair locks in consistent order if needed.',
    },
  ],
  exercises: [
    {
      title: 'Add share-based splits and settle-up',
      prompt:
        'Without changing existing classes except the registration map and the driver: (1) add `SHARE` splits (`EXPENSE u1 90 3 u1 u2 u3 SHARE 2 1 1`) where participants pay in proportion to their shares, with a remainder rule that keeps the sum exact; (2) add `SETTLE payer payee amount`, which reduces the debt of payer to payee (rejecting an amount larger than what is owed); (3) write the sample input and expected output for a case with a remainder and an opposite-direction cancellation.',
      hints: [
        'Compute each share as total * shares / totalShares using integer maths, then give the leftover paise out one at a time.',
        'Settle-up is a negative debt in the other direction: reuse addDebt with the roles swapped, after checking the current balance.',
        'To check the owed amount you need a read method on the ledger.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'ShareSplit.java',
          code: `class ShareSplit implements SplitStrategy {
  public Map<String, Long> split(long total, List<String> users, List<String> params) {
    if (params.size() != users.size()) throw new IllegalArgumentException("Need one share count per participant");
    long[] shares = params.stream().mapToLong(Long::parseLong).toArray();
    long totalShares = Arrays.stream(shares).sum();
    if (totalShares <= 0) throw new IllegalArgumentException("Shares must be positive");
    Map<String, Long> out = new LinkedHashMap<>();
    long assigned = 0;
    for (int i = 0; i < users.size(); i++) {
      long part = total * shares[i] / totalShares;               // integer division: floor
      out.put(users.get(i), part); assigned += part;
    }
    long left = total - assigned;                                // fewer than 'users.size()' paise remain
    for (int i = 0; left > 0; i = (i + 1) % users.size(), left--) out.merge(users.get(i), 1L, Long::sum);
    return out;
  }
}
// registration: Map.of("EQUAL", ..., "EXACT", ..., "PERCENT", ..., "SHARE", new ShareSplit())

// In Ledger
synchronized long owed(String debtor, String creditor) { return owes.getOrDefault(debtor, Map.of()).getOrDefault(creditor, 0L); }

// In ExpenseService
void settle(String payer, String payee, long amount) {
  synchronized (ledger) {                                        // check and update as one step
    if (amount > ledger.owed(payer, payee)) throw new IllegalArgumentException("Payer owes only " + Money.format(ledger.owed(payer, payee)));
    ledger.addDebt(payee, payer, amount);                       // the payee now "owes" the payer, which cancels the debt
  }
}

// Sample: EXPENSE u1 100.00 3 u1 u2 u3 EQUAL   -> shares 33.34 / 33.33 / 33.33
//         EXPENSE u2 20.00 2 u1 u2 EXACT 10.00 10.00 -> u1 owes u2 10.00, cancels part of u2 owes u1 33.34 -> u2 owes u1 23.34
//         SHOW  -> "u2 owes u1: 23.34", "u3 owes u1: 33.33"`,
        },
      ],
      explanation:
        'The share split uses integer division and then distributes the few leftover paise so the shares sum exactly to the total. Settle-up reuses the cancellation logic by recording the opposite debt, and the check and the update are done under the same lock so that two settlements cannot both pass the check. The sample shows the remainder and the cancellation.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A working Splitwise program with three split types, validation, a stable SHOW output, debt simplification and a concurrency test, checked against five sample inputs with expected outputs.',
    minutes: 90,
    steps: [
      'Attempt the problem under a 60-minute timer in your IDE without looking at the solution, with `input.txt` and `expected.txt` that you write first. Note where you were at minutes 20, 40 and 60.',
      'Compare with the solution. Fix any differences in rounding, validation and output order, and add the share split and settle-up.',
      'Add `SIMPLIFY` and test it on a chain (A owes B, B owes C) and a cycle (A owes B, B owes C, C owes A), asserting that the cycle needs no payments.',
      'Write a concurrency test: 20 threads add 1,000 random expenses each, and assert that the sum of all net balances is zero and that no pair has debts in both directions.',
      'Record the three mistakes you made and put them on your personal checklist.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What are the three shares for a total of 10000 paise split equally among three people, using the lesson\'s remainder rule?',
      [
        '3334, 3333, 3333',
        '3333, 3333, 3333',
        '3333, 3333, 3334',
        '3334, 3334, 3332',
      ],
      0,
      '10000 / 3 is 3333 with a remainder of 1. The remainder is given to the first participant, so the shares sum exactly to 10000. Dropping it would lose a paisa.',
      `long each = total / users.size();                 // 3333\nlong remainder = total - each * users.size();    // 1\n// first 'remainder' participants get one extra paisa`,
    ),
    q(
      'Spot the bug',
      'After u2 owes u1 50 and then u1 owes u2 30, the output shows both lines. What is the defect?',
      [
        'The new debt does not cancel the opposite debt before it is stored',
        'The ledger map should use a TreeMap instead of a HashMap for rows',
        'The amounts should be stored as doubles to avoid integer overflow',
        'The strategy should return a List instead of a Map of shares',
      ],
      0,
      'A new debt must first reduce an existing opposite debt, so only one net direction remains per pair: here u2 owes u1 20.',
      `void addDebt(String debtor, String creditor, long amount) {\n  owes.computeIfAbsent(debtor, k -> new HashMap<>()).merge(creditor, amount, Long::sum);\n}`,
    ),
    q(
      undefined,
      'An EXACT split of 100.00 is given amounts 40.00, 30.00 and 20.00. What should the program do?',
      [
        'Reject it with a message, and leave all balances unchanged',
        'Accept it and treat the missing 10.00 as paid by the payer',
        'Accept it and scale each amount up to reach a total of 100.00',
        'Accept it and print a warning, but record the incorrect debts',
      ],
      0,
      'Invalid input must be rejected before any state changes, with a clear message. Silently guessing creates wrong balances that are hard to notice.',
    ),
    q(
      'Which is better',
      'The statement lists equal, exact and percentage splits. What is the best structure?',
      [
        'One SplitStrategy interface and a class per split type, chosen by name',
        'One method with an if/else chain on the split name inside the service',
        'Three copies of the expense method, one for each of the split types',
        'An abstract factory that builds a separate factory for every split type',
      ],
      0,
      'A list of variants is a strategy seam. A new split type becomes one class and one registration line, without editing existing logic.',
    ),
    q(
      undefined,
      'Which approach to minimising the number of settlement payments is correct and simple enough for the round?',
      [
        'Compute net balances, then match the largest debtor and creditor',
        'Pay every debt separately, in the order in which the expenses were entered',
        'Ask each person to pay the group organiser, who pays everyone else',
        'Remove all debts that are smaller than 1.00 and ignore the remainder',
      ],
      0,
      'Net balances make the problem a matching of creditors and debtors. The greedy approach uses at most n - 1 payments, and finding the true minimum is NP-hard.',
    ),
    q(
      undefined,
      'Why are the Ledger methods synchronized in the lesson\'s solution?',
      [
        'addDebt is a check-then-act sequence over shared entries',
        'HashMap cannot store more than one entry for the same pair of users',
        'The driver reads the commands from several threads at the same time',
        'Synchronized methods make the output sorted by user name automatically',
      ],
      0,
      'Without a lock, two concurrent expenses can both read the same reverse debt and corrupt the net balance. Making the sequence atomic fixes it.',
    ),
  ],
};
