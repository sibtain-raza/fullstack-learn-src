import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const machineCodingDrill: LessonSource = {
  id: 'machine-coding-drill',
  title: 'The machine-coding round: format, skeleton, pacing and the changed requirement',
  level: 'Intermediate',
  summary:
    'How the 90 to 120 minute runnable-code round works at Indian product companies, what it scores, and a reusable Java skeleton (entities, services, in-memory repositories, strategy seams, a command-driven main) with a pacing plan, a checklist of what fails candidates, and how to survive the extension request at the end.',
  objectives: [
    'Describe the round format and what gets scored, in order of importance',
    'Build a runnable skeleton with entities, services, repositories and a driver in the first 20 minutes',
    'Spot the strategy seam in a requirement and make it pluggable without over-engineering',
    'Pace 90 minutes so that mandatory features work before extras, and handle the extension request',
  ],
  sections: [
    {
      heading: 'What the round is, and what it is not',
      paragraphs: [
        'A **machine-coding round** gives you a problem statement (a Splitwise clone, a cache with eviction, a ride-booking system, a conference-room booker) and 90 to 120 minutes to build a **working, runnable program** in your own IDE, in a language you choose (Java is common and welcome). It is usually followed by a 30 to 60 minute review in which you demo the program and explain your design, and the interviewer asks you to extend it with one new requirement. Reports from Flipkart, Swiggy, Meesho, PhonePe and Groww describe this shape, and Uber and Atlassian run shorter 45 to 60 minute live versions. It is different from a classic **LLD discussion** (draw classes and talk), which Amazon and Zepto lean towards: in machine coding, the code must run.',
        'The requirements are deliberately specific about **inputs and outputs**. You receive a command format (`ADD_EXPENSE u1 1000 4 u1 u2 u3 u4 EQUAL`) and sample output, and the interviewer will run your program against their own test cases. Typical constraints: **in-memory only** (no database), **no UI or REST layer** unless asked, a driver class that reads commands from standard input or a file, and sometimes multithreading as a stated requirement. Extras such as persistence or a web framework earn nothing, and they burn time you need for the mandatory features.',
        'Evaluators score, in rough order of importance (reconstructed from candidate reports, since no company publishes a rubric): **working code for the mandatory requirements** (a gate: unfinished features are the most common rejection reason in reports), **separation of concerns and modularity**, **extensibility** (can a new rule be added without rewriting everything), **readability and naming**, **edge cases and error handling**, and how well you **explain** the design. Running code gets you through the gate, and structure decides how strong a hire you look.',
      ],
    },
    {
      heading: 'A reusable skeleton for any problem',
      paragraphs: [
        'Almost every machine-coding problem fits one skeleton, and building it automatically in the first 20 minutes is the biggest advantage you can give yourself. Read the statement twice and list the **nouns** (entities such as `User`, `Expense`, `Room`) and the **verbs** (commands such as add, book, cancel, show). Each noun becomes a small class. Each verb becomes a method on a **service** that owns the business rules. State lives in **in-memory repositories**: wrappers around a `Map<Id, Entity>` so that business code does not know it is in memory (and so that you could swap in a database). A **driver** (`Main`) parses command lines and calls services, printing the required output. Keep the layers separate: entities hold data and simple invariants, services hold rules, repositories hold storage, the driver holds parsing and printing.',
        'Then find the **seams**: places where the statement lists variants, because those are where the extension request will land. "Equal, exact and percentage splits" means a `SplitStrategy` interface with three implementations. "Evict the least recently used item, but support other policies" means an `EvictionPolicy`. "Pick the nearest driver, or the highest rated" means a `DriverSelectionStrategy`. A noun followed by a list of variants is a **strategy**, as in the design patterns lesson. Do **not** create abstractions for things the statement does not vary: one `BookingService` class is fine, and an `AbstractBookingServiceFactory` will cost you time and cost you marks for over-engineering.',
        'Use the language well. In Java: **records** or small final classes for immutable values, **enums** for fixed sets of states, **interfaces** for the strategy seams, `Optional` for lookups that may fail, custom **unchecked exceptions** with clear messages (`UserNotFoundException`, `SeatUnavailableException`) instead of returning null or printing and continuing, and **`BigDecimal`** (or integer paise) for money, never `double`. Validate inputs at the service boundary. Name things after the domain (`settle`, `allocate`), and keep methods short enough to explain in one sentence. If concurrency is mentioned, make shared state safe from the start: `ConcurrentHashMap`, `compute` for atomic updates, a lock per resource, and acquire multiple locks in a consistent order, as the contention lesson showed.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Skeleton.java',
          code: `// ---- entities: data and simple invariants only
record User(String id, String name) {}
record Money(long paise) {                       // never double for money
  Money plus(Money o) { return new Money(paise + o.paise); }
  Money minus(Money o) { return new Money(paise - o.paise); }
}

// ---- strategy seam: the statement lists variants ("equal, exact, percent"), so this is the extension point
interface SplitStrategy {
  Map<String, Money> split(Money total, List<String> participants, List<String> params);
}
class EqualSplit implements SplitStrategy {
  public Map<String, Money> split(Money total, List<String> users, List<String> params) {
    long each = total.paise() / users.size();
    long remainder = total.paise() - each * users.size();          // rounding: give the leftover paise to the first user
    Map<String, Money> out = new LinkedHashMap<>();
    for (int i = 0; i < users.size(); i++) out.put(users.get(i), new Money(each + (i == 0 ? remainder : 0)));
    return out;
  }
}

// ---- repository: storage hidden behind an interface; in-memory today, anything tomorrow
interface UserRepository {
  void save(User u);
  Optional<User> find(String id);
}
class InMemoryUserRepository implements UserRepository {
  private final Map<String, User> users = new ConcurrentHashMap<>();
  public void save(User u) { users.put(u.id(), u); }
  public Optional<User> find(String id) { return Optional.ofNullable(users.get(id)); }
}

// ---- service: business rules, validation, domain exceptions
class ExpenseService {
  private final UserRepository users;
  private final Map<String, SplitStrategy> strategies;                 // chosen by name from the command
  ExpenseService(UserRepository users, Map<String, SplitStrategy> strategies) { this.users = users; this.strategies = strategies; }

  void addExpense(String payer, Money total, List<String> participants, String type, List<String> params) {
    users.find(payer).orElseThrow(() -> new IllegalArgumentException("Unknown user " + payer));
    SplitStrategy s = Optional.ofNullable(strategies.get(type)).orElseThrow(() -> new IllegalArgumentException("Unknown split " + type));
    s.split(total, participants, params).forEach((user, share) -> { /* update balances */ });
  }
}

// ---- driver: parse commands, call services, print exactly what the statement asks for
public class Main {
  public static void main(String[] args) {
    var users = new InMemoryUserRepository();
    var service = new ExpenseService(users, Map.of("EQUAL", new EqualSplit()));
    try (var in = new Scanner(System.in)) {
      while (in.hasNextLine()) {
        String[] t = in.nextLine().trim().split("\\\\s+");
        try {
          switch (t[0]) {
            case "ADD_USER" -> users.save(new User(t[1], t[2]));
            case "ADD_EXPENSE" -> { /* parse and call service.addExpense(...) */ }
            default -> System.out.println("Unknown command " + t[0]);
          }
        } catch (RuntimeException e) { System.out.println("Error: " + e.getMessage()); }   // never crash the driver
      }
    }
  }
}`,
        },
      ],
    },
    {
      heading: 'Pacing 90 minutes, the changed requirement, and what fails people',
      paragraphs: [
        'Time is the real constraint, so decide the plan before you start typing. A pacing that works for a 90-minute round: **first 10 minutes** read the statement, list nouns, verbs, commands and the variants (the seams), and note the edge cases the statement mentions, and if allowed, ask the interviewer two or three clarifying questions; **minutes 10 to 30** build the skeleton above and get **one command working end to end** (the simplest one, such as adding a user), so you have a running program early; **minutes 30 to 65** implement the mandatory features one at a time, running the sample input after each; **minutes 65 to 80** handle edge cases and errors, add the pluggable seams you postponed, and tidy names; **last 10 minutes** run all the sample commands, fix bugs, and prepare your explanation. Never leave the code not compiling: commit to a working state after each feature.',
        'The **extension request** at the end is the most informative part of the round. Typical forms: "add a new split type", "support a different eviction policy", "make it thread-safe", "add a waitlist", "add undo", "support a second payment method". If you built the seams, the answer is a new class and one line of registration, and you can say so and show it. If you did not, you are asked to restructure under pressure, which is what the weaker candidate reports describe (a hard-coded FIFO policy that had to be rewritten into an interface when the interviewer said FIFO was not enough). Prepare for **thread-safety** specifically, since it is a common follow-up: identify the shared mutable state, say which operations must be atomic, and show the smallest change that makes them so (a `ConcurrentHashMap.compute`, a lock per resource, or an `AtomicLong`).',
        'The failures that show up in reports are consistent, and all are avoidable. **Unfinished mandatory features** because time went into design or into extras: the single biggest cause. **Everything in one class**, or a `Main` with all the logic in `if` branches. **Hard-coding a variant** that the statement already hinted would change. **Over-engineering**: a factory for a factory, interfaces for classes that never vary, a database or REST layer nobody asked for. **Ignoring edge cases** the statement lists (duplicate users, insufficient funds, a full capacity). **Wrong core data structure**, such as a list scan where a map or a priority queue was needed (reported in a snake-game round). **Silent failures**: returning null or printing nothing for an invalid command, instead of a clear error message. And **no tests or demo input**: ten sample commands in a text file take minutes and let you prove that it works.',
        'Finally, practise the way the round is run: under a timer, in your normal IDE, with an input file. After each practice problem, spend ten minutes comparing your design with a reference and writing down which seam you missed. The problem lessons that follow in this track (Splitwise, a cache, slot booking, ride sharing and more) are written to be done this way: attempt the problem first within the time limit, then read the design.',
      ],
      walkthrough: {
        title: 'Handling the changed requirement: "now add percentage splits"',
        steps: [
          'You built `SplitStrategy` with `EqualSplit` because the statement listed several split types. The interviewer says: "add percentage split, for example 40% / 30% / 30%."',
          'You write a new class `PercentSplit implements SplitStrategy`. In `split` it reads the percentages from `params`, validates that they add up to 100 (throwing `IllegalArgumentException` otherwise), and converts each to paise with `BigDecimal` rounding, giving the rounding remainder to the first user so that the shares add up exactly to the total.',
          'You register it in one place: `Map.of("EQUAL", new EqualSplit(), "PERCENT", new PercentSplit())`. No other class changes, and the service, repository and driver are untouched.',
          'You add the command to your sample input file (`ADD_EXPENSE u1 1000 3 u1 u2 u3 PERCENT 40 30 30`), run it, and compare the output with a hand calculation. You also run an invalid case (percentages totalling 90) to show the error message.',
          'You tell the interviewer what made it cheap: the statement listed variants, so you made them a strategy at the start. You mention the next extension you would expect (exact amounts, share-based splits) and that it would again be one class.',
          'If asked "now make it thread-safe", you point at the shared state (the balance map), say that updating two users\' balances must be atomic together, and show a lock per group or a `synchronized` method on a `Ledger` class, with a concurrency test.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A running simple program beats a beautiful unfinished one',
        body: 'Reports of rejections include candidates with good class design and unfinished features. Get the mandatory commands working first, with clean structure as you go, and add extras only if time is left.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'workat.tech publishes machine-coding problems with sample input and an article on [what a machine coding round is](https://workat.tech/machine-coding/article/what-is-a-machine-coding-round-omfn1w54ojlg); its practice problems are the closest public match to the Flipkart format. The [awesome-low-level-design](https://github.com/ashishps1/awesome-low-level-design) repository has Java solutions for many problems, and Refactoring.Guru is the clearest reference for the patterns used here. If you already have a takeUforward subscription, its low-level design course covers the textbook problems (parking lot, vending machine, elevator); use the problems in this track for the formats reported more recently. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Machine coding means 90 to 120 minutes of runnable, in-memory code, then a demo and one extension request.',
    'Working mandatory features are the gate; structure, extensibility and edge cases decide how strong you look.',
    'Use one skeleton: entities, services, repository interfaces with in-memory implementations, and a command-driven `Main`.',
    'A noun followed by a list of variants is a strategy seam; do not abstract what the statement does not vary.',
    'Pace it: skeleton and one working command by minute 30, mandatory features by 65, edge cases and polish after.',
    'Prepare for thread-safety follow-ups, and avoid the common failures: unfinished features, god classes, over-engineering, silent errors.',
  ],
  recall: [
    {
      prompt: 'What is the difference between a machine-coding round and an LLD discussion?',
      answer: 'Machine coding requires a working, runnable program (usually in-memory, 90 to 120 minutes, then a demo). An LLD discussion draws classes and talks through the design without needing running code.',
    },
    {
      prompt: 'In what order do evaluators typically score the round?',
      answer: 'Working code for mandatory features (the gate), then modularity, extensibility, readability, edge cases and handling, and finally how well you explain it. This order is reconstructed from reports, not an official rubric.',
    },
    {
      prompt: 'Which parts of a requirement become strategy interfaces?',
      answer: 'Any noun followed by a list of variants, such as equal, exact and percentage splits, or LRU and LFU eviction. Do not create abstractions for things the statement does not vary.',
    },
    {
      prompt: 'Give the 90-minute pacing plan.',
      answer: '0 to 10 read and list nouns, verbs and seams; 10 to 30 skeleton and one command working; 30 to 65 mandatory features, running samples after each; 65 to 80 edge cases and seams; last 10 test everything and prepare the explanation.',
    },
    {
      prompt: 'Name four common failures in this round.',
      answer: 'Unfinished mandatory features, everything in one class, hard-coding a variant that will change, over-engineering (extra layers nobody asked for), ignored edge cases, wrong data structure, and silent failures.',
    },
  ],
  exercises: [
    {
      title: 'Build the skeleton for an unseen problem',
      prompt:
        'Statement: "Build an in-memory parking-slot booking system. Commands: ADD_SLOT id type (SMALL|LARGE), BOOK vehicleId type, RELEASE vehicleId, STATUS. A vehicle takes the lowest-numbered free slot of its type. Support picking slots by a different rule later (nearest to exit). Booking an already parked vehicle must fail with a clear message." In 30 minutes, with a timer: (1) list nouns, verbs and the seam; (2) write the entities, the strategy interface, the repository interface with an in-memory class, the service and the driver; (3) run ten sample commands; (4) write down what you would change for a thread-safe version.',
      hints: [
        'Nouns: slot, vehicle, booking. Verbs: add, book, release, status. The seam is "pick which slot".',
        'Keep slot selection behind a SlotSelectionStrategy that returns an Optional slot.',
        'Booking must be atomic if concurrent: check free and mark taken in one step.',
        'Print errors from the driver; the service throws.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Parking.java',
          code: `enum SlotType { SMALL, LARGE }
record Slot(int id, SlotType type) {}

interface SlotSelectionStrategy {                       // the seam: "pick which slot"
  Optional<Slot> pick(List<Slot> freeSlots);
}
class LowestNumberStrategy implements SlotSelectionStrategy {
  public Optional<Slot> pick(List<Slot> free) { return free.stream().min(Comparator.comparingInt(Slot::id)); }
}

class ParkingService {
  private final Map<Integer, Slot> slots = new TreeMap<>();
  private final Map<Integer, String> occupiedBy = new HashMap<>();      // slotId -> vehicleId
  private final Map<String, Integer> vehicleToSlot = new HashMap<>();
  private final SlotSelectionStrategy strategy;
  ParkingService(SlotSelectionStrategy strategy) { this.strategy = strategy; }

  synchronized void addSlot(int id, SlotType type) { slots.put(id, new Slot(id, type)); }

  synchronized Slot book(String vehicleId, SlotType type) {          // synchronized: check and mark in one atomic step
    if (vehicleToSlot.containsKey(vehicleId)) throw new IllegalStateException("Vehicle " + vehicleId + " is already parked");
    List<Slot> free = slots.values().stream()
        .filter(s -> s.type() == type && !occupiedBy.containsKey(s.id())).toList();
    Slot slot = strategy.pick(free).orElseThrow(() -> new IllegalStateException("No free " + type + " slot"));
    occupiedBy.put(slot.id(), vehicleId);
    vehicleToSlot.put(vehicleId, slot.id());
    return slot;
  }

  synchronized void release(String vehicleId) {
    Integer slotId = vehicleToSlot.remove(vehicleId);
    if (slotId == null) throw new NoSuchElementException("Vehicle " + vehicleId + " is not parked");
    occupiedBy.remove(slotId);
  }
}
// Driver: same loop as the skeleton, switch on ADD_SLOT/BOOK/RELEASE/STATUS and print "Error: ..." for exceptions.
// Extension "nearest to exit": a new class NearestToExitStrategy; only the constructor argument in Main changes.`,
        },
      ],
      explanation:
        'The seam is slot selection, so it is the only interface. State changes happen inside synchronized methods so the check and the update are one atomic step (a finer lock per slot type is the next refinement). Errors are domain exceptions printed by the driver, and the extension is one new class.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Three timed practice runs of the skeleton on different statements, each with a sample input file, a working driver and a written note on the seam you found.',
    minutes: 120,
    steps: [
      'Set a 30-minute timer and build the parking-slot exercise from scratch in your IDE without looking at the solution. Write ten commands in `input.txt`, including two invalid ones, and run it with `java Main < input.txt`.',
      'Compare with the solution. Note which seam, exception or edge case you missed, and fix your version. Then add the nearest-to-exit strategy and measure how many lines changed.',
      'Pick a second statement (a key-value store with TTL, or a meeting-room booker) and run a full 90-minute simulation with the pacing plan. Keep a log of where you were at minutes 30, 65 and 80.',
      'Add a concurrency test: 20 threads call the main operation on the same resource and assert that the invariant holds. Fix any race you find.',
      'Write a one-page checklist of your own failure modes from the three runs, and review it before each later problem in this track.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'The statement says "support equal, exact and percentage splits". What is the best structure?',
      [
        'A SplitStrategy interface with one class per split type',
        'A single method with a long if/else chain on the split name',
        'A separate Main branch that duplicates the logic for each type',
        'An abstract factory that builds a factory for each split type',
      ],
      0,
      'A noun followed by a list of variants is a strategy seam. One interface with a class per variant makes a new type a new class, without the over-engineering of nested factories.',
    ),
    q(
      'Spot the bug',
      'The interviewer runs your program with an unknown user id and it crashes with a stack trace. What is the problem?',
      [
        'The driver does not catch service exceptions and print a clear error message',
        'The in-memory repository should have been a database for this case',
        'The service should return null for an unknown user instead of throwing',
        'The input should have been validated by a separate REST controller layer',
      ],
      0,
      'Services should throw clear domain exceptions, and the driver should catch them, print a readable message and continue with the next command. A crash fails the demo.',
      `while (in.hasNextLine()) {\n  String[] t = in.nextLine().split(" ");\n  service.addExpense(t[1], ...);   // throws IllegalArgumentException for an unknown user\n}`,
    ),
    q(
      undefined,
      'Which approach to money is correct in a machine-coding solution?',
      [
        'Integer paise or BigDecimal, with the rounding remainder assigned explicitly',
        'A double value, because the sample input only uses whole numbers',
        'A float value, which is precise enough for amounts under one lakh',
        'A String that is parsed again every time an amount is needed',
      ],
      0,
      'Binary floating point cannot represent most decimal amounts exactly. Use integers or BigDecimal and decide where a leftover paisa goes so that shares sum to the total.',
    ),
    q(
      undefined,
      'You are 60 minutes into a 90-minute round and two mandatory commands are not working. What should you do?',
      [
        'Finish the mandatory commands first and skip extras such as persistence',
        'Add a database layer so that the design looks more complete',
        'Rewrite the project with a new framework for better structure',
        'Start the thread-safety work, because it will be asked in the review',
      ],
      0,
      'Unfinished mandatory features are the most reported cause of rejection. Working code is the gate, and extras that nobody asked for cost time and earn nothing.',
    ),
    q(
      'Predict the output',
      'The interviewer asks: "now support a different eviction policy". The code has an EvictionPolicy interface. How much has to change?',
      [
        'Add one new class and change the single line where policies are registered',
        'Rewrite the cache class so that it no longer depends on any interface',
        'Change every method of the cache that touches the stored entries',
        'Nothing can be done in the review time, so describe it verbally',
      ],
      0,
      'When the variant was made a seam from the start, an extension is a new class plus one registration line. That is exactly what the changed-requirement test measures.',
      `interface EvictionPolicy { void onAccess(String key); String evict(); }\nclass LruPolicy implements EvictionPolicy { /* ... */ }\n// new requirement: LFU`,
    ),
    q(
      undefined,
      'Which sequence matches the recommended start of a 90-minute round?',
      [
        'Read, list nouns, verbs and seams; skeleton; one command end to end',
        'Design every class in detail; write all code; run once at the end',
        'Write the driver last; test only after all the features are finished',
        'Choose a framework; set up a database; then read the requirements',
      ],
      0,
      'A running program early lets you test each feature as you add it. Writing everything before running anything hides bugs until the last minutes.',
    ),
  ],
};
