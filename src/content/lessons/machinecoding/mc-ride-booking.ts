import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcRideBooking: LessonSource = {
  id: 'mc-ride-booking',
  title: 'Machine coding: ride sharing and cab booking (driver matching and fares)',
  level: 'Intermediate',
  summary:
    'Cab booking appears in Flipkart and Uber-style rounds. A Java solution with pluggable driver-selection and fare strategies, a ride state machine, and an atomic driver assignment that stops two riders being given the same driver. Covers nearest-driver search, cancellation, and the extensions asked for.',
  objectives: [
    'Model riders, drivers, locations and a ride lifecycle as a state machine',
    'Put driver selection and fare calculation behind two strategy interfaces',
    'Assign a driver atomically so concurrent requests never share one driver',
    'Handle cancellation, driver unavailability and the extension to a new selection rule',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it first. Commands: `ADD_DRIVER id x y`, `ADD_RIDER id`, `REQUEST riderId fromX fromY toX toY` (assign the nearest available driver within 5 units, print the driver id or `No drivers available`), `START rideId`, `END rideId` (print the fare, 10 per unit of distance plus a 20 base), `CANCEL rideId`, `DRIVERS` (list drivers with their state). Locations are integer grid points, and distance is Euclidean.',
  sections: [
    {
      heading: 'The problem and its seams',
      paragraphs: [
        'A rider asks for a cab from point A to point B. The system finds an available driver near A, assigns them, tracks the ride from `REQUESTED` through `STARTED` to `COMPLETED` (or `CANCELLED`), and computes a fare. The domain is rich, but the machine-coding version is small: a list of drivers with a position and an availability flag, rides with a state, and two decisions that clearly **vary**: **which driver** to pick and **how to price** the ride. The statement above names a rule for each ("nearest within 5 units", "10 per unit plus a base of 20"), and the standard extension asks for another ("pick the highest-rated driver", "apply surge pricing"). Those two decisions are therefore the strategy seams: `DriverSelectionStrategy` and `FareStrategy`.',
        'The ride is a **state machine**. A ride may only move along legal transitions: `REQUESTED -> STARTED -> COMPLETED`, and `REQUESTED -> CANCELLED` (cancelling a started ride is a business decision the statement should settle, and the solution rejects it). Encoding the legal transitions in the `Ride` class (an enum with `canMoveTo`, or methods that check the current state) turns a whole class of bugs ("completed a ride that never started", "started a cancelled ride") into one clear exception. It also makes the driver\'s availability follow the ride: a driver becomes busy on assignment and available again on completion or cancellation.',
        'The concurrency issue is specific and well worth naming. Two riders requesting at the same moment can both find the same nearest driver and both assign them, a **check-then-act race** on the driver\'s availability. The fix is to make claiming a driver **atomic**: each `Driver` holds an `AtomicBoolean available`, and assignment uses `compareAndSet(true, false)`, which succeeds for exactly one caller. If the claim fails, the service tries the next-best candidate. No global lock is needed, and the pattern generalises to anything with a single exclusive owner (a table, a seat, a parking spot).',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'The selection strategy receives the rider\'s location and the list of **available** drivers, and returns the candidates **ordered by preference**, not a single driver. Returning an ordered list matters because the first choice may be claimed by someone else a moment later, and the service simply walks down the list. `NearestDriverStrategy` filters by the maximum distance and sorts by distance (with the driver id as a tie-breaker for deterministic output). A `HighestRatedStrategy` would sort by rating instead, and the service code would not change.',
        'The fare strategy takes the distance and returns a `long` amount, which keeps money out of floating point (the distance is rounded to whole units as the statement describes). `PerUnitFare` returns `base + perUnit * distance`. A `SurgeFare` decorator that multiplies another fare strategy by a factor is a natural extension, and an example of the Decorator pattern. The `RideService` ties it together: it keeps drivers and rides in concurrent maps, claims a driver, creates the ride, and moves it through its lifecycle, freeing the driver at the end.',
      ],
      code: [
        {
          lang: 'java',
          file: 'RideBooking.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

record Point(int x, int y) {
  double distanceTo(Point o) { return Math.hypot(x - o.x, y - o.y); }
}

class Driver {
  final String id;
  private volatile Point location;
  private final AtomicBoolean available = new AtomicBoolean(true);        // claimed atomically: exactly one rider wins
  Driver(String id, Point location) { this.id = id; this.location = location; }
  Point location() { return location; }
  void moveTo(Point p) { this.location = p; }
  boolean isAvailable() { return available.get(); }
  boolean tryClaim() { return available.compareAndSet(true, false); }
  void release() { available.set(true); }
}

enum RideState {
  REQUESTED, STARTED, COMPLETED, CANCELLED;
  boolean canMoveTo(RideState next) {
    return switch (this) {
      case REQUESTED -> next == STARTED || next == CANCELLED;
      case STARTED -> next == COMPLETED;
      case COMPLETED, CANCELLED -> false;
    };
  }
}

class Ride {
  final long id; final String riderId; final Driver driver; final Point from, to;
  private RideState state = RideState.REQUESTED;
  Ride(long id, String riderId, Driver driver, Point from, Point to) { this.id = id; this.riderId = riderId; this.driver = driver; this.from = from; this.to = to; }
  synchronized RideState state() { return state; }
  synchronized void moveTo(RideState next) {
    if (!state.canMoveTo(next)) throw new IllegalStateException("Ride " + id + " is " + state + ", cannot become " + next);
    state = next;
  }
}

interface DriverSelectionStrategy {
  /** Candidates in order of preference. The service walks the list until one can be claimed. */
  List<Driver> rank(Point rider, Collection<Driver> availableDrivers);
}

class NearestDriverStrategy implements DriverSelectionStrategy {
  private final double maxDistance;
  NearestDriverStrategy(double maxDistance) { this.maxDistance = maxDistance; }
  public List<Driver> rank(Point rider, Collection<Driver> drivers) {
    return drivers.stream()
        .filter(d -> d.location().distanceTo(rider) <= maxDistance)
        .sorted(Comparator.<Driver>comparingDouble(d -> d.location().distanceTo(rider)).thenComparing(d -> d.id))   // id breaks ties: stable output
        .toList();
  }
}

interface FareStrategy { long fare(double distance); }
class PerUnitFare implements FareStrategy {
  private final long base, perUnit;
  PerUnitFare(long base, long perUnit) { this.base = base; this.perUnit = perUnit; }
  public long fare(double distance) { return base + perUnit * Math.round(distance); }
}
class SurgeFare implements FareStrategy {                                  // Decorator: same interface, added behaviour
  private final FareStrategy inner; private final double factor;
  SurgeFare(FareStrategy inner, double factor) { this.inner = inner; this.factor = factor; }
  public long fare(double distance) { return Math.round(inner.fare(distance) * factor); }
}

class RideService {
  private final Map<String, Driver> drivers = new ConcurrentHashMap<>();
  private final Map<Long, Ride> rides = new ConcurrentHashMap<>();
  private final AtomicLong ids = new AtomicLong();
  private final DriverSelectionStrategy selection;
  private final FareStrategy fares;
  RideService(DriverSelectionStrategy selection, FareStrategy fares) { this.selection = selection; this.fares = fares; }

  void addDriver(String id, Point p) { if (drivers.putIfAbsent(id, new Driver(id, p)) != null) throw new IllegalArgumentException("Driver " + id + " exists"); }

  Optional<Ride> request(String riderId, Point from, Point to) {
    List<Driver> available = drivers.values().stream().filter(Driver::isAvailable).toList();
    for (Driver candidate : selection.rank(from, available)) {
      if (candidate.tryClaim()) {                                          // atomic: if another rider got there first, try the next one
        Ride ride = new Ride(ids.incrementAndGet(), riderId, candidate, from, to);
        rides.put(ride.id, ride);
        return Optional.of(ride);
      }
    }
    return Optional.empty();
  }

  void start(long rideId) { ride(rideId).moveTo(RideState.STARTED); }

  long end(long rideId) {
    Ride r = ride(rideId);
    r.moveTo(RideState.COMPLETED);
    r.driver.moveTo(r.to);                                                 // the driver is now at the destination
    r.driver.release();
    return fares.fare(r.from.distanceTo(r.to));
  }

  void cancel(long rideId) {
    Ride r = ride(rideId);
    r.moveTo(RideState.CANCELLED);                                         // throws if the ride has already started
    r.driver.release();
  }

  private Ride ride(long id) { Ride r = rides.get(id); if (r == null) throw new NoSuchElementException("No ride " + id); return r; }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;

/** Try it: javac RideBooking.java Demo.java && java Demo */
public class Demo {
  static String who(Optional<Ride> ride) { return ride.map(r -> "ride " + r.id + " with " + r.driver.id).orElse("no driver nearby"); }

  public static void main(String[] args) {
    RideService service = new RideService(
        new NearestDriverStrategy(10),                       // only drivers within 10 units
        new SurgeFare(new PerUnitFare(50, 12), 1.5));        // base 50 + 12 per unit, times 1.5 for surge
    service.addDriver("d1", new Point(1, 1));
    service.addDriver("d2", new Point(5, 5));
    service.addDriver("d3", new Point(20, 20));

    Optional<Ride> first = service.request("asha", new Point(0, 0), new Point(3, 4));
    System.out.println("asha  at (0,0)   -> " + who(first));
    System.out.println("ravi  at (6,6)   -> " + who(service.request("ravi", new Point(6, 6), new Point(7, 7))));
    System.out.println("meera at (20,19) -> " + who(service.request("meera", new Point(20, 19), new Point(20, 25))));
    System.out.println("kiran at (0,1)   -> " + who(service.request("kiran", new Point(0, 1), new Point(1, 1))));   // every driver is busy

    long id = first.get().id;
    service.start(id);
    System.out.println("fare for ride " + id + " = " + service.end(id));          // distance 5: (50 + 12 * 5) * 1.5
    try {
      service.cancel(id);                                                         // a finished ride cannot be cancelled
    } catch (IllegalStateException e) {
      System.out.println("error: " + e.getMessage());
    }
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Two riders race for the same nearest driver',
        steps: [
          'Drivers: D1 at (1,1), D2 at (4,4). Rider R1 at (0,0) and rider R2 at (0,1) request at nearly the same instant, on two threads. Both threads call `drivers.values()` and filter by availability: both see D1 and D2 as available.',
          'The strategy ranks candidates for each rider. For R1: D1 (distance 1.41) then D2 (5.66, filtered out by the 5-unit maximum). For R2: D1 (distance 1.0), D2 (4.24). Both riders\' first choice is D1.',
          'Thread 1 calls `D1.tryClaim()`: `compareAndSet(true, false)` succeeds, and the ride for R1 is created. Thread 2 calls `D1.tryClaim()` a microsecond later: the value is already false, so it returns **false**.',
          'Thread 2 does not fail. It moves to its next candidate, D2, whose `tryClaim` succeeds, and R2 gets a ride with D2 (4.24 units away, within range). If there had been no second candidate, it would return `Optional.empty()` and the driver would print `No drivers available`.',
          'R1 calls `START` and then `END`. `end` moves the ride to `COMPLETED` (legal from `STARTED`), moves the driver to the destination, releases the driver, and returns the fare: base 20 plus 10 times the rounded distance.',
          'If R1 had instead called `CANCEL` after `START`, `moveTo(CANCELLED)` would throw `IllegalStateException` (the transition from `STARTED` is not allowed), and the driver would stay busy, so the error protects the invariant.',
        ],
      },
    },
    {
      heading: 'Extensions and what is tested',
      paragraphs: [
        '**"Add a rating-based selection."** A new `HighestRatedStrategy implements DriverSelectionStrategy`, which needs a rating on `Driver`. The service and fare code do not change. **"Add surge pricing"**: wrap the fare strategy, `new SurgeFare(new PerUnitFare(20, 10), 1.5)`, and discuss deciding the factor from the ratio of open requests to available drivers (computed in a small `DemandTracker`). **"Different vehicle types"**: filter candidates by a requested type, either inside the strategy or as a pre-filter, and price per type with a `Map<VehicleType, FareStrategy>`. **"Driver acceptance"**: a driver may decline, which turns assignment into an offer: offer to the first candidate, wait for a response with a timeout, and fall through to the next, which is a small state machine of its own.',
        '**Scale questions.** Scanning all drivers is O(n) per request, which is fine for the exercise. The follow-up "what if there are a million drivers?" wants a **spatial index**: a grid of cells (or geohash or H3), where a request looks at its own cell and then the neighbouring ones in rings, so only nearby drivers are examined. State that the strategy interface is where such an index would plug in, since `rank` receives candidates and could receive them from the index instead of a full list. The design lesson on location services covers the real systems.',
        'Check these cases before you stop: no drivers at all, all drivers busy, the only driver outside the radius, the same driver claimed by two riders at once (a stress test with many threads, asserting that no driver has two active rides), `END` before `START`, `CANCEL` twice, unknown ride ids, and the tie-break when two drivers are equally near (the output must be deterministic). Print clear messages for each, and keep the driver loop alive after errors.',
      ],
    },
  ],
  takeaways: [
    'Driver selection and fare calculation are the two decisions that vary, so each sits behind a strategy interface.',
    'Return candidates in preference order, so that when the first is claimed elsewhere, the service tries the next.',
    'Claim a driver with `AtomicBoolean.compareAndSet`, which lets exactly one concurrent request win without a global lock.',
    'Encode the ride lifecycle as a state machine with legal transitions, and tie driver availability to it.',
    'Keep money in integers and give equal distances a deterministic tie-break such as the driver id.',
    'A spatial index (grid, geohash or H3) replaces the linear scan at scale and plugs in behind the selection strategy.',
  ],
  recall: [
    {
      prompt: 'Why does the selection strategy return a ranked list rather than one driver?',
      answer: 'The best driver may be claimed by another rider a moment later. A ranked list lets the service try the next candidate, instead of failing the request.',
    },
    {
      prompt: 'How do you stop two riders getting the same driver?',
      answer: 'Make claiming atomic with an AtomicBoolean compareAndSet(true, false). Exactly one caller succeeds; the other moves to its next candidate.',
    },
    {
      prompt: 'Why model the ride as a state machine?',
      answer: 'Legal transitions are explicit, so illegal actions such as completing an unstarted ride or starting a cancelled one throw a clear error, and driver availability can follow the state.',
    },
    {
      prompt: 'How do you add surge pricing without changing the fare logic?',
      answer: 'Wrap the existing FareStrategy in a SurgeFare decorator that multiplies its result by a factor, since both implement the same interface.',
    },
    {
      prompt: 'How do you find nearby drivers among a million?',
      answer: 'A spatial index such as a grid, geohash or H3 cells: examine the rider\'s cell and neighbouring rings only, instead of scanning all drivers.',
    },
  ],
  exercises: [
    {
      title: 'Add driver acceptance and a rating strategy',
      prompt:
        'Extend the solution: (1) `HighestRatedStrategy` that prefers the higher rating among drivers within range (nearest as the tie-break); (2) an acceptance step where a chosen driver may decline: model `OFFERED` as a ride state, offer to the first candidate, and if it is declined or a 10-second timeout passes, offer to the next, never offering to a driver who is busy with another ride; (3) say which parts of the existing code you had to change.',
      hints: [
        'A rating is a field on Driver, and a strategy can sort on it.',
        'Offering needs the driver to be claimed during the offer so another rider cannot offer to the same driver.',
        'A decline releases the claim and moves to the next candidate; a timeout is the same as a decline.',
        'Count which classes changed: the ride state enum and the request method, but not the fare or the strategy interface.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) New strategy only; Driver gets a rating field
class HighestRatedStrategy implements DriverSelectionStrategy {
  private final double maxDistance;
  HighestRatedStrategy(double maxDistance) { this.maxDistance = maxDistance; }
  public List<Driver> rank(Point rider, Collection<Driver> drivers) {
    return drivers.stream()
        .filter(d -> d.location().distanceTo(rider) <= maxDistance)
        .sorted(Comparator.<Driver>comparingDouble(d -> -d.rating())                       // highest rating first
                .thenComparingDouble(d -> d.location().distanceTo(rider)).thenComparing(d -> d.id))
        .toList();
  }
}

// (2) Offer flow: OFFERED is a state before REQUESTED is confirmed; the driver is claimed for the duration of the offer
enum RideState { OFFERED, REQUESTED, STARTED, COMPLETED, CANCELLED;
  boolean canMoveTo(RideState n) { return switch (this) {
    case OFFERED -> n == REQUESTED || n == CANCELLED;
    case REQUESTED -> n == STARTED || n == CANCELLED;
    case STARTED -> n == COMPLETED;
    default -> false; }; } }

Optional<Ride> requestWithAcceptance(String riderId, Point from, Point to, Duration offerTimeout) {
  for (Driver candidate : selection.rank(from, drivers.values().stream().filter(Driver::isAvailable).toList())) {
    if (!candidate.tryClaim()) continue;                                  // someone else is offering to this driver
    Ride ride = new Ride(ids.incrementAndGet(), riderId, candidate, from, to, RideState.OFFERED);
    rides.put(ride.id, ride);
    boolean accepted = candidate.awaitDecision(ride, offerTimeout);       // blocks up to the timeout; false = declined or timed out
    if (accepted) { ride.moveTo(RideState.REQUESTED); return Optional.of(ride); }
    ride.moveTo(RideState.CANCELLED);
    candidate.release();                                                  // free the driver and try the next candidate
  }
  return Optional.empty();
}
// (3) Changed: RideState (one new value and transitions), Ride constructor, and the request method.
// Unchanged: FareStrategy, SurgeFare, the strategy interface, start/end/cancel (cancel from OFFERED is already legal).`,
        },
      ],
      explanation:
        'A new ranking is a new strategy class. Acceptance adds a state and a loop that claims the driver for the duration of the offer, so no other rider can offer to the same driver, and releases it on a decline or timeout. The fare code and the strategy interface are untouched, which is the benefit of the seams.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A cab-booking program with nearest and highest-rated strategies, surge pricing as a decorator, a ride state machine, and a stress test that proves no driver is ever assigned to two rides.',
    minutes: 90,
    steps: [
      'Attempt the problem in 60 minutes without looking at the solution. Prepare a sample input with a tie in distance, a driver outside the radius, and an `END` before `START`.',
      'Compare with the solution. Refactor your selection and fare logic behind strategy interfaces if they were inline, and add the `SurgeFare` decorator.',
      'Write a stress test with 200 riders and 50 drivers on 16 threads. Assert that each driver has at most one active ride at any time and that the number of assigned rides equals the number of drivers.',
      'Add the highest-rated strategy and the acceptance flow from the exercise, with a fake driver that declines half of the offers.',
      'Replace the linear driver scan with a grid index (cell size 5) and show that the results are identical on random data.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Under load, two riders are sometimes assigned the same driver. What is the defect?',
      [
        'The check and the claim are separate, so both threads pass',
        'The drivers map should be a TreeMap so that iteration order is stable',
        'The fare is stored as a long instead of a double in the ride class',
        'The ride id counter should be a plain int instead of an AtomicLong',
      ],
      0,
      'Both threads see the driver as available and both claim them. The claim must be atomic, such as `compareAndSet(true, false)`, so only one succeeds.',
      `Driver d = nearest(available);\nif (d.isAvailable()) {\n  d.setAvailable(false);\n  return createRide(rider, d);\n}`,
    ),
    q(
      undefined,
      'Why does DriverSelectionStrategy.rank return a list instead of a single driver?',
      [
        'The best candidate may be taken concurrently, so the service needs the next one',
        'A list is required so that the fare can be summed over all the drivers',
        'Java strategies are not allowed to return a single object from a method',
        'The ranking must be shown to the rider before the ride is requested',
      ],
      0,
      'Claiming can fail when another request gets there first. An ordered list lets the service fall through to the next best candidate instead of failing.',
    ),
    q(
      'Predict the output',
      'A ride is STARTED and the rider calls CANCEL. With the lesson\'s state machine, what happens?',
      [
        'IllegalStateException: a started ride cannot be cancelled',
        'The ride is cancelled and the driver is released immediately',
        'The ride is cancelled but the fare is still charged to the rider',
        'The cancel is silently ignored and the ride continues as before',
      ],
      0,
      'Legal transitions are enforced by the enum: only REQUESTED can become CANCELLED. The exception protects the invariant that the driver is busy during a started ride.',
      `ride.moveTo(RideState.STARTED);\nride.moveTo(RideState.CANCELLED);   // ?`,
    ),
    q(
      'Which is better',
      'The interviewer asks for surge pricing on top of the per-unit fare. Which change is best?',
      [
        'A SurgeFare class implementing FareStrategy that wraps the existing strategy',
        'An if statement inside PerUnitFare that checks the current demand level',
        'A copy of PerUnitFare with a different multiplier and a new name',
        'A global static variable that every fare calculation multiplies by',
      ],
      0,
      'A decorator keeps the interface and adds behaviour, so no existing fare code changes and surge can be composed with other strategies.',
    ),
    q(
      undefined,
      'How should equal distances be handled when two drivers are equally near?',
      [
        'Break ties deterministically, for example by driver id',
        'Choose a random driver, so that no driver is treated unfairly',
        'Assign both drivers to the same ride to make sure one arrives',
        'Reject the request and ask the rider to move to another location',
      ],
      0,
      'The interviewer compares output with expected results, so the choice must be reproducible. A fixed tie-break such as the id gives the same result every run.',
    ),
    q(
      undefined,
      'A follow-up asks how to find nearby drivers among one million. What is the best answer?',
      [
        'A spatial index (grid, geohash or H3) that scans nearby cells',
        'Sort the million drivers by distance on every request and take the first one',
        'Keep a separate thread for each driver and ask every thread for its distance',
        'Limit the service so that it never has more than a thousand active drivers',
      ],
      0,
      'A spatial index restricts the search to nearby cells, instead of examining every driver. It plugs in behind the selection strategy without changing the service.',
    ),
  ],
};
