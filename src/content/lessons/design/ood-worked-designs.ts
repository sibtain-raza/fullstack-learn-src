import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oodWorkedDesigns: LessonSource = {
  id: 'ood-worked-designs',
  title: 'Worked low-level designs: an elevator controller and a rate limiter',
  level: 'Advanced',
  summary:
    'Two full object-oriented designs done in the order an interviewer expects: requirements, entities, behaviour, patterns, concurrency and tests. An elevator system shows state machines and scheduling strategies; a rate limiter shows interchangeable algorithms and thread safety.',
  objectives: [
    'Run a low-level design from requirements to classes in a repeatable order',
    'Model an elevator with a state machine and a replaceable scheduling strategy',
    'Implement a token-bucket and a sliding-window rate limiter behind one interface',
    'Make the design thread-safe and testable by injecting a clock',
  ],
  designFirst:
    'Before reading the worked designs, spend ten minutes on your own: for an elevator system with three elevators and ten floors, list the classes you would create, the states an elevator can be in, and how a hall call is assigned to an elevator. Then do the same for a rate limiter that allows 100 requests per minute per user. Compare your classes and your choices with the designs below.',
  sections: [
    {
      heading: 'The method, applied twice',
      paragraphs: [
        'A low-level design interview is judged on process as much as on code. The order that works is: **(1) clarify requirements** and fix the scope aloud; **(2) list the entities**, which are the nouns; **(3) list the behaviours**, which are the verbs, and decide which entity owns each; **(4) name the variations** that will change (the policies), and put each behind an interface; **(5) handle concurrency and failure**; and **(6) show how you would test it**. The parking-lot section of the previous OOD lesson followed the same steps. Interviewers also reward saying what you leave out: no UI, no persistence, no distributed deployment, unless asked.',
        'Both designs below follow it. The elevator is the classic **state machine** problem with a scheduling decision, and it tests whether you separate the *mechanism* (moving and opening doors) from the *policy* (which elevator takes which request). The rate limiter is a **small, concurrent component** that tests whether you can put interchangeable algorithms behind one interface and keep them correct under many threads.',
      ],
    },
    {
      heading: 'Design 1: an elevator system',
      paragraphs: [
        '**Requirements.** A building with N floors and M elevators. Passengers press a **hall call** (up or down) on a floor, then choose a destination **inside the car**. The system assigns each hall call to one elevator, and each elevator serves its stops in an efficient order. Out of scope: doors safety sensors, weight limits, maintenance mode, and the physical motor. Assumptions to state: floors are numbered from 0, an elevator serves requests in its direction of travel before reversing, and time is measured in ticks.',
        '**Entities and behaviour.** `Elevator` owns its current floor, direction, state and a sorted set of stops; it has `addStop(floor)` and `step()` to advance one tick. `Request` is a hall call (floor and direction). `Direction` and `ElevatorState` (`IDLE`, `MOVING_UP`, `MOVING_DOWN`, `DOORS_OPEN`) are enums. `ElevatorController` receives requests and decides **which elevator** gets each. The decision is a policy that will change (nearest car, least loaded, zoning for peak hours), so it is a **Strategy**: `DispatchStrategy` with one method `choose(List<Elevator>, Request)`. The elevator itself is a **State** machine: what it does on a `step()` depends on its state, and legal transitions are explicit.',
        'The movement rule inside one elevator is the **SCAN** algorithm, which is why real lifts do not zigzag: keep going in the current direction while there are stops ahead, serve them in order, and reverse only when none remain. Keeping stops in two sorted sets (`upStops` ascending, `downStops` descending) makes "next stop" an O(log n) lookup. The default dispatch policy is to pick the elevator with the lowest **cost**: zero if it is idle at the request floor, small if it is moving toward the floor in the same direction, and larger otherwise (distance plus the length of its remaining route).',
        '**Concurrency and failure.** Requests arrive from many floors while the elevators move, so the controller needs thread safety. The simplest correct design is a **single-threaded simulation loop** that owns all elevator state, with new requests placed on a thread-safe queue that the loop drains each tick. That avoids locks on every field, makes behaviour deterministic for tests, and is how many real schedulers work. Failure handling: an out-of-service elevator is excluded by the dispatcher (add an `isAvailable()` check), and its pending stops are redistributed. A request for an invalid floor is rejected at the boundary.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Elevator.java',
          code: `enum Direction { UP, DOWN, NONE }
record Request(int floor, Direction direction) {}

interface DispatchStrategy {
  Elevator choose(List<Elevator> elevators, Request request);       // the policy that will change
}

class NearestCarStrategy implements DispatchStrategy {
  public Elevator choose(List<Elevator> elevators, Request r) {
    return elevators.stream()
        .filter(Elevator::isAvailable)
        .min(Comparator.comparingInt(e -> e.costToServe(r)))
        .orElseThrow(() -> new IllegalStateException("No elevator available"));
  }
}

class Elevator {
  private int floor = 0;
  private Direction direction = Direction.NONE;
  private final TreeSet<Integer> upStops = new TreeSet<>();
  private final TreeSet<Integer> downStops = new TreeSet<>(Comparator.reverseOrder());
  private boolean available = true;

  boolean isAvailable() { return available; }

  void addStop(int target) {
    if (target == floor) return;                                    // already here
    (target > floor ? upStops : downStops).add(target);
    if (direction == Direction.NONE) direction = target > floor ? Direction.UP : Direction.DOWN;
  }

  int costToServe(Request r) {
    if (direction == Direction.NONE) return Math.abs(floor - r.floor());          // idle: just the distance
    boolean onTheWay = (direction == Direction.UP && r.floor() >= floor)
                    || (direction == Direction.DOWN && r.floor() <= floor);
    int routeLength = upStops.size() + downStops.size();
    return Math.abs(floor - r.floor()) + (onTheWay && direction == r.direction() ? 0 : 10 + routeLength);
  }

  /** One tick: SCAN. Keep going while stops remain ahead, then reverse. */
  void step() {
    if (direction == Direction.UP) {
      Integer next = upStops.ceiling(floor);
      if (next == null) { direction = downStops.isEmpty() ? Direction.NONE : Direction.DOWN; return; }
      if (next == floor) { upStops.remove(next); return; }          // doors open this tick
      floor++;
    } else if (direction == Direction.DOWN) {
      Integer next = downStops.ceiling(floor);                      // reverse order: first value <= floor
      if (next == null) { direction = upStops.isEmpty() ? Direction.NONE : Direction.UP; return; }
      if (next == floor) { downStops.remove(next); return; }
      floor--;
    }
  }
}

class ElevatorController {
  private final List<Elevator> elevators;
  private final DispatchStrategy strategy;
  private final BlockingQueue<Request> inbox = new LinkedBlockingQueue<>();   // safe to fill from any thread

  ElevatorController(List<Elevator> elevators, DispatchStrategy strategy) { this.elevators = elevators; this.strategy = strategy; }

  void requestElevator(Request r) { inbox.add(r); }

  /** Called by ONE simulation thread: it owns all elevator state, so no locks are needed. */
  void tick() {
    Request r;
    while ((r = inbox.poll()) != null) strategy.choose(elevators, r).addStop(r.floor());
    elevators.forEach(Elevator::step);
  }
}`,
        },
      ],
    },
    {
      heading: 'Design 2: a rate limiter',
      paragraphs: [
        '**Requirements.** Limit each user to N requests per time window and answer `allow(userId)` with true or false. It must be **fast** (called on every request), **thread-safe**, and support **different algorithms** chosen by configuration. Out of scope for the in-process design: sharing the limit across several servers (that needs Redis, as the building-for-scale and Redis lessons show), and the HTTP layer. State the single-process assumption aloud.',
        'The variation is the **algorithm**, so it goes behind an interface: `RateLimiter` with `boolean allow(String key)`. A **fixed window** counts requests in each clock minute; it is simple but allows a burst of twice the limit across a window boundary. A **sliding window log** keeps the timestamps of recent requests and is exact but costs memory per request. A **token bucket** holds up to `capacity` tokens that refill at a steady rate, and each request spends one; it allows controlled **bursts** up to the capacity while holding the long-run average, which is why it is the common default. Each is one class, a **Strategy**, and a small **Factory** or a configuration value picks one.',
        'Two details make the design good. First, **inject a clock** (`java.time.Clock` or a `LongSupplier`) instead of calling `System.nanoTime()` directly, so tests can move time forward instantly and the refill logic is deterministic. Second, **thread safety per key, without a global lock**: store each user\'s bucket in a `ConcurrentHashMap` via `computeIfAbsent`, and synchronise only on that bucket, so users do not block each other. Also address **memory**: a map entry per user that never expires is a leak, so evict idle buckets (a scheduled sweep, or a cache with `expireAfterAccess` such as Caffeine).',
        'Finish by naming the limitations and the next step: in-process limits are per instance, so with ten servers a user gets ten times the limit unless you use a shared store with an atomic operation (a Redis Lua script or `INCR` with `EXPIRE`) or put the limiter at the gateway. Also decide the response when the limit is hit: HTTP 429 with a `Retry-After` header, as the building-for-scale lesson describes.',
      ],
      code: [
        {
          lang: 'java',
          file: 'RateLimiter.java',
          code: `interface RateLimiter { boolean allow(String key); }

/** Token bucket: bursts up to capacity, steady average of refillPerSecond. */
class TokenBucketLimiter implements RateLimiter {
  private static final class Bucket { double tokens; long lastRefillNanos; }

  private final int capacity;
  private final double refillPerSecond;
  private final LongSupplier nanoClock;                              // injected: tests control time
  private final ConcurrentHashMap<String, Bucket> buckets = new ConcurrentHashMap<>();

  TokenBucketLimiter(int capacity, double refillPerSecond, LongSupplier nanoClock) {
    this.capacity = capacity; this.refillPerSecond = refillPerSecond; this.nanoClock = nanoClock;
  }

  public boolean allow(String key) {
    long now = nanoClock.getAsLong();
    Bucket b = buckets.computeIfAbsent(key, k -> { Bucket nb = new Bucket(); nb.tokens = capacity; nb.lastRefillNanos = now; return nb; });
    synchronized (b) {                                               // lock one user, not everyone
      double elapsedSeconds = (now - b.lastRefillNanos) / 1_000_000_000.0;
      b.tokens = Math.min(capacity, b.tokens + elapsedSeconds * refillPerSecond);
      b.lastRefillNanos = now;
      if (b.tokens >= 1) { b.tokens -= 1; return true; }
      return false;
    }
  }
}

/** Sliding window log: exact, but stores one timestamp per recent request. */
class SlidingWindowLimiter implements RateLimiter {
  private final int limit; private final long windowNanos; private final LongSupplier nanoClock;
  private final ConcurrentHashMap<String, ArrayDeque<Long>> logs = new ConcurrentHashMap<>();

  SlidingWindowLimiter(int limit, Duration window, LongSupplier nanoClock) {
    this.limit = limit; this.windowNanos = window.toNanos(); this.nanoClock = nanoClock;
  }

  public boolean allow(String key) {
    long now = nanoClock.getAsLong();
    ArrayDeque<Long> log = logs.computeIfAbsent(key, k -> new ArrayDeque<>());
    synchronized (log) {
      while (!log.isEmpty() && now - log.peekFirst() >= windowNanos) log.pollFirst();   // drop old entries
      if (log.size() >= limit) return false;
      log.addLast(now);
      return true;
    }
  }
}

// Test without sleeping: move the clock by hand
// var time = new AtomicLong();
// var limiter = new TokenBucketLimiter(2, 1.0, time::get);
// limiter.allow("u"); limiter.allow("u");           // true, true (bucket empty)
// limiter.allow("u");                                // false
// time.addAndGet(1_000_000_000L);                    // one second passes
// limiter.allow("u");                                // true (one token refilled)`,
        },
      ],
      walkthrough: {
        title: 'A token bucket in four calls (capacity 2, refill 1 token per second)',
        steps: [
          'The bucket for user "u" is created on the first call with **2 tokens** (full) and the current time. The first `allow("u")` refills nothing (no time has passed), spends one token, leaves **1**, and returns **true**.',
          'A second call at the same instant spends another token, leaves **0**, and returns **true**. The burst of two was allowed because the capacity is two.',
          'A third call at the same instant finds **0 tokens**. Elapsed time is zero, so nothing is refilled, and it returns **false**. This is the point where the caller would receive HTTP 429.',
          'The test advances the fake clock by one second. The next `allow("u")` computes `elapsed = 1s`, adds `1 × 1` token (capped at the capacity of 2), spends one, leaves **0**, and returns **true**.',
          'Throughout, only user "u"\'s bucket was locked. A call for user "v" at the same time uses its own bucket and does not wait, because `ConcurrentHashMap` finds the bucket without a global lock.',
          'Idle buckets would stay in the map forever, so a production version evicts entries unused for longer than the refill time (a scheduled sweep, or Caffeine with `expireAfterAccess`).',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Say what you left out',
        body: 'End each low-level design with two lines: what you simplified (single process, no persistence, no UI) and the first thing you would change at scale (a shared store for the limiter, a distributed scheduler for the elevators). It shows you know where the design stops.',
      },
    },
    {
      heading: 'Testing the designs, and what interviewers look for',
      paragraphs: [
        'Both designs are easy to test **because** time and policy are injected. The elevator controller is deterministic when one thread ticks it: submit a request, call `tick()` a known number of times, and assert the floor and the stops served. Policies can be tested alone (`NearestCarStrategy` with fake elevators that report fixed costs), and SCAN can be tested by adding stops 3, 7 and 5 while moving up and asserting the order 3, 5, 7. The rate limiter is tested with a fake clock (as in the code comment), plus one concurrency test that fires many threads at one key and asserts that no more than `capacity` calls succeed.',
        'Interviewers usually score the same things: that you **clarified scope first**, that your entities and ownership of behaviour are sensible, that **variation points are behind interfaces** (but not everything is), that you considered **concurrency** and said how you would keep it correct, and that you can **extend** the design on request ("add a priority elevator for fire service", "add a per-endpoint limit") by adding a class rather than editing many. They are rarely looking for a particular pattern name, so explain the problem each abstraction solves in plain words.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For more worked designs and a checklist, read the low-level design chapters of *Grokking the Object Oriented Design Interview* and the [awesome-low-level-design](https://github.com/ashishps1/awesome-low-level-design) repository, which has Java solutions for lifts, parking lots, ATMs, chess and vending machines. For the algorithms behind rate limiting, read [Stripe\'s engineering post on rate limiters](https://stripe.com/blog/rate-limiters) and the [token bucket article on Wikipedia](https://en.wikipedia.org/wiki/Token_bucket), and for Java concurrency details revisit the concurrency lesson of this path.',
      ],
    },
  ],
  takeaways: [
    'Run every low-level design in the same order: requirements, entities, behaviours, variation points, concurrency, tests.',
    'Separate mechanism from policy: the elevator moves, a `DispatchStrategy` decides which car takes a request.',
    'A state machine (idle, moving, doors open) and the SCAN rule keep an elevator\'s behaviour explicit and efficient.',
    'Put interchangeable algorithms behind one interface: token bucket, sliding window and fixed window are three Strategies.',
    'Inject the clock so time-dependent logic is testable, and lock per key rather than globally.',
    'State what you left out and what changes at scale: a shared store for limits, a distributed scheduler for lifts.',
  ],
  recall: [
    {
      prompt: 'List the six steps of a low-level design answer.',
      answer: 'Clarify requirements and scope; list entities (nouns); list behaviours (verbs) and their owners; put variation points behind interfaces; handle concurrency and failure; explain testing.',
    },
    {
      prompt: 'Why is the elevator dispatch decision a Strategy?',
      answer: 'The policy (nearest car, least loaded, zoning) is the part that will change. Behind a `DispatchStrategy` interface it can be swapped without touching the elevator movement code.',
    },
    {
      prompt: 'What does the SCAN rule say an elevator should do?',
      answer: 'Keep moving in the current direction while stops remain ahead, serve them in order, and reverse only when none are left, instead of zigzagging between requests.',
    },
    {
      prompt: 'How does a token bucket differ from a fixed window limiter?',
      answer: 'A token bucket refills continuously and allows bursts up to its capacity while holding the average rate. A fixed window can allow up to twice the limit across a window boundary.',
    },
    {
      prompt: 'Why inject a clock into a rate limiter?',
      answer: 'So tests can advance time instantly and deterministically instead of sleeping, which makes refill and expiry logic reliably testable.',
    },
  ],
  exercises: [
    {
      title: 'Extend both designs',
      prompt:
        'Extend the elevator: add a `PriorityStrategy` that sends the nearest **available** car for a fire-service request and clears its other stops. Extend the rate limiter: add a `FixedWindowLimiter` and a factory that builds a limiter from the string "token-bucket:10:5" (capacity 10, refill 5 per second) or "fixed-window:100:60". For each extension, state which existing classes you had to edit.',
      hints: [
        'A new strategy implements `DispatchStrategy`; clearing stops needs a small new method on `Elevator`.',
        'A fixed window stores a count and a window start per key.',
        'The factory can be a map from prefix to a function that takes the remaining parts.',
        'The goal of the exercise is that both extensions add classes and edit at most one line of wiring.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// Elevator: add a method, add a strategy. NearestCarStrategy and the controller are unchanged.
// in Elevator:
void clearStops() { upStops.clear(); downStops.clear(); direction = Direction.NONE; }

class FireServiceStrategy implements DispatchStrategy {
  public Elevator choose(List<Elevator> elevators, Request r) {
    Elevator best = new NearestCarStrategy().choose(elevators, r);
    best.clearStops();                                              // drop other passengers' stops
    return best;
  }
}

// Rate limiter: a new class and a factory, no existing limiter edited
class FixedWindowLimiter implements RateLimiter {
  private record Window(long start, int count) {}
  private final int limit; private final long windowNanos; private final LongSupplier clock;
  private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
  FixedWindowLimiter(int limit, Duration window, LongSupplier clock) { this.limit = limit; this.windowNanos = window.toNanos(); this.clock = clock; }

  public boolean allow(String key) {
    long now = clock.getAsLong();
    boolean[] allowed = new boolean[1];
    windows.compute(key, (k, w) -> {                                // compute is atomic per key
      if (w == null || now - w.start() >= windowNanos) { allowed[0] = true; return new Window(now, 1); }
      if (w.count() < limit) { allowed[0] = true; return new Window(w.start(), w.count() + 1); }
      allowed[0] = false; return w;
    });
    return allowed[0];
  }
}

final class RateLimiters {
  static RateLimiter parse(String spec, LongSupplier clock) {
    String[] p = spec.split(":");
    return switch (p[0]) {
      case "token-bucket"  -> new TokenBucketLimiter(Integer.parseInt(p[1]), Double.parseDouble(p[2]), clock);
      case "fixed-window"  -> new FixedWindowLimiter(Integer.parseInt(p[1]), Duration.ofSeconds(Long.parseLong(p[2])), clock);
      default -> throw new IllegalArgumentException("Unknown limiter " + p[0]);
    };
  }
}`,
        },
      ],
      explanation:
        'Both extensions add classes: the fire-service policy implements the existing interface and needs only one new method on Elevator, and the fixed window is a new RateLimiter. The factory is the single place that knows the specification format. Using `compute` makes the fixed-window update atomic per key without a global lock.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A working elevator simulation and a rate limiter with three algorithms, each covered by deterministic tests that use an injected clock or a single-threaded tick.',
    minutes: 60,
    steps: [
      'Implement `Elevator`, `NearestCarStrategy` and `ElevatorController` in a scratch project. Write a test where stops 3, 7 and 5 are added while moving up from floor 0 and assert the stops are served in the order 3, 5, 7.',
      'Add two elevators and a test that a request at floor 2 goes to the idle car at floor 1 rather than the car moving away at floor 9.',
      'Implement the token bucket, sliding window and fixed window limiters with an injected clock, and tests for burst, refill and the fixed-window boundary burst (two limits in two seconds).',
      'Write a concurrency test: 50 threads call `allow("u")` against a capacity of 10 and assert exactly 10 succeed. Then add the `FireServiceStrategy` and the limiter factory from the exercise.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The limiter has capacity 2 and refills 1 token per second. After the three calls below, then 1 second of fake time, what do the next two `allow` calls return?',
      [
        'true then false: one token refilled and then used',
        'true then true: the bucket refills to its full capacity',
        'false then false: tokens only refill on a wall-clock minute',
        'false then true: the first refilled token is always discarded',
      ],
      0,
      'After two calls the bucket is empty, and the third is rejected. One second refills exactly one token, so the next call succeeds and the one after that fails again.',
      `var time = new AtomicLong();\nvar l = new TokenBucketLimiter(2, 1.0, time::get);\nl.allow("u"); l.allow("u"); l.allow("u"); // true, true, false\ntime.addAndGet(1_000_000_000L);\n// l.allow("u"); l.allow("u");`,
    ),
    q(
      'Which is better',
      'You want the elevator assignment rule to be replaceable without touching the movement code. Which design is best?',
      [
        'A DispatchStrategy interface with the controller depending on it',
        'A boolean flag on the controller that switches between two rules',
        'A subclass of Elevator for every assignment rule you might need',
        'A switch on a rule name inside the elevator step method',
      ],
      0,
      'A Strategy puts the policy behind an interface, so rules are added as classes. A flag or a switch must be edited for every new rule, and subclasses of Elevator mix mechanism with policy.',
    ),
    q(
      'Spot the bug',
      'Under load, users block each other and throughput collapses. What is the problem?',
      [
        'One lock guards every user, so all calls are serialised',
        'The map should be a TreeMap so that keys stay sorted',
        'The tokens should be stored in an int instead of a double',
        'The method should be declared final to avoid being overridden',
      ],
      0,
      'A single synchronized method serialises every call across every user. Keep the buckets in a ConcurrentHashMap and synchronise only on the one user\'s bucket.',
      `class Limiter {\n  private final Map<String, Bucket> buckets = new HashMap<>();\n  public synchronized boolean allow(String key) {\n    Bucket b = buckets.computeIfAbsent(key, k -> new Bucket());\n    return b.tryTake();\n  }\n}`,
    ),
    q(
      undefined,
      'Why does the lesson inject a `LongSupplier` clock into the limiter rather than calling `System.nanoTime()`?',
      [
        'Tests can control time and avoid sleeping, so refill logic is deterministic',
        'System.nanoTime() cannot be called from more than one thread safely',
        'A supplier makes the limiter faster than reading the system clock',
        'Dependency injection frameworks refuse to build classes that call static methods',
      ],
      0,
      'An injected clock lets a test move time forward by hand. Calling the system clock directly forces tests to sleep or to be flaky.',
    ),
    q(
      undefined,
      'In the SCAN approach, an elevator moving up from floor 4 has stops at 9, 6 and 2 (pending down). What does it do?',
      [
        'Serves 6 then 9, then reverses and serves 2',
        'Serves 9 first because it is the furthest stop requested',
        'Serves 2 first because it is the nearest stop to the start',
        'Serves the stops in the order in which they were requested',
      ],
      0,
      'SCAN keeps its direction while stops remain ahead, in order (6 then 9), and reverses only when none are left, then serves the stop below.',
    ),
    q(
      'Fill the blank',
      'Which structure gives the elevator an efficient "next stop at or above this floor" lookup?',
      [
        'TreeSet, using ceiling(floor)',
        'ArrayList, using indexOf(floor)',
        'HashSet, using contains(floor)',
        'LinkedList, using removeFirst()',
      ],
      0,
      'A sorted set answers "smallest stop at or above the current floor" with `ceiling` in O(log n). A hash set has no order, and a list needs a scan or a re-sort.',
      `private final ___<Integer> upStops = ...;\nInteger next = upStops.ceiling(floor);`,
    ),
  ],
};
