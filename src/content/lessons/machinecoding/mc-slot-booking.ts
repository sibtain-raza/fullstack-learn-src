import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcSlotBooking: LessonSource = {
  id: 'mc-slot-booking',
  title: 'Machine coding: conference room and slot booking',
  level: 'Intermediate',
  summary:
    'A booking problem reported at Flipkart (conference rooms, July 2025) and in many variants (gym slots, interview allocation, doctor appointments). A Java solution with an interval store that checks overlaps in O(log n), per-resource locking, search for available rooms, cancellation, and the waitlist extension.',
  objectives: [
    'Model rooms, bookings and time intervals, and decide the overlap rule precisely',
    'Store bookings in a TreeMap so that an overlap check is O(log n)',
    'Make booking atomic per room with a lock, and search across rooms without a global lock',
    'Add cancellation and a waitlist that promotes the next request',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it first. Commands: `ADD_ROOM id capacity`, `BOOK user roomId start end` (times as integer minutes of the day), `CANCEL bookingId`, `AVAILABLE start end minCapacity` (rooms free for the whole interval, sorted by id), `SHOW roomId`. A booking conflicts with another in the same room if their intervals overlap; back-to-back bookings (one ends when the next starts) are allowed. Reject invalid input with a clear message.',
  sections: [
    {
      heading: 'The problem and the overlap rule',
      paragraphs: [
        'Resource-and-slot booking is the second most common machine-coding family after splits. A set of rooms, each with a capacity, can be booked for time intervals. The program must refuse a booking that clashes with an existing one, find free rooms for a requested interval, and let people cancel. The heart of the problem is a single decision: **what does "overlap" mean?** Use half-open intervals `[start, end)`: a booking from 10:00 to 11:00 and another from 11:00 to 12:00 do **not** conflict, because the first ends exactly when the second begins. Two intervals `[s1, e1)` and `[s2, e2)` overlap if and only if `s1 < e2 && s2 < e1`. State the rule aloud, and write it once in a small helper, because off-by-one errors here are the usual source of hidden bugs.',
        'The second decision is **data structure**. The naive solution keeps a `List<Booking>` per room and scans it on each request, which is O(n) per check and fine for the sample input. An interviewer who asks "what if a room has 100,000 bookings?" wants a **sorted structure**: a `TreeMap<Integer, Booking>` keyed by start time. Because bookings in one room never overlap, they are also ordered by end time, so a new interval can only conflict with its **predecessor** (the booking with the greatest start at or before the new start) or its **successor** (the booking with the smallest start after it). `floorEntry` and `higherEntry` find them in O(log n), which makes the check two comparisons.',
        'The third is **atomicity**. Two people booking the same room for the same time concurrently must not both succeed, and that is a check-then-act race on one room. A lock **per room** protects it: operations on different rooms proceed in parallel, and operations on the same room are serialised. Searching for available rooms reads many rooms, and it can do so without a global lock because a search result is a snapshot that may be stale by the time the user books, so the booking call re-checks under the room lock anyway.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'The classes are small. `Booking(id, roomId, user, start, end)` is an immutable record. `Room` owns its capacity, its `TreeMap` of bookings and its `ReentrantLock`, and exposes `tryBook`, `cancel` and `isFree`. `BookingService` holds the rooms and a map from booking id to booking (so `CANCEL` can find the room), generates ids with an `AtomicLong`, validates input, and implements `available`. The driver is the same loop as in the skeleton lesson.',
        'Validation covers `start < end`, times within the day (0 to 1440), a known room and a positive capacity. Errors are `IllegalArgumentException` or a specific `BookingConflictException`, and the driver prints the message. The `AVAILABLE` query filters rooms by capacity first (cheap), then asks each room whether the interval is free, and returns the ids sorted so that output is stable.',
      ],
      code: [
        {
          lang: 'java',
          file: 'SlotBooking.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

record Booking(long id, String roomId, String user, int start, int end) {}

class BookingConflictException extends RuntimeException {
  BookingConflictException(String msg) { super(msg); }
}

final class Interval {
  /** Half-open [start, end): back-to-back bookings do not overlap. */
  static boolean overlaps(int s1, int e1, int s2, int e2) { return s1 < e2 && s2 < e1; }
}

class Room {
  final String id;
  final int capacity;
  private final TreeMap<Integer, Booking> byStart = new TreeMap<>();     // bookings never overlap, so start order = end order
  private final ReentrantLock lock = new ReentrantLock();                 // one lock per room: different rooms run in parallel

  Room(String id, int capacity) { this.id = id; this.capacity = capacity; }

  /** Only the predecessor and the successor can conflict, so the check is O(log n). */
  private boolean free(int start, int end) {
    Map.Entry<Integer, Booking> before = byStart.floorEntry(start);        // greatest start <= our start
    if (before != null && Interval.overlaps(before.getValue().start(), before.getValue().end(), start, end)) return false;
    Map.Entry<Integer, Booking> after = byStart.higherEntry(start);        // smallest start > our start
    return after == null || !Interval.overlaps(after.getValue().start(), after.getValue().end(), start, end);
  }

  boolean isFree(int start, int end) {
    lock.lock();
    try { return free(start, end); } finally { lock.unlock(); }
  }

  void book(Booking b) {
    lock.lock();                                                           // check and insert as one atomic step
    try {
      if (!free(b.start(), b.end())) throw new BookingConflictException("Room " + id + " is not free for " + b.start() + "-" + b.end());
      byStart.put(b.start(), b);
    } finally { lock.unlock(); }
  }

  boolean cancel(Booking b) {
    lock.lock();
    try { return byStart.remove(b.start(), b); } finally { lock.unlock(); }
  }

  List<Booking> bookings() {
    lock.lock();
    try { return new ArrayList<>(byStart.values()); } finally { lock.unlock(); }
  }
}

class BookingService {
  private final Map<String, Room> rooms = new ConcurrentHashMap<>();
  private final Map<Long, Booking> bookings = new ConcurrentHashMap<>();
  private final AtomicLong ids = new AtomicLong();

  void addRoom(String id, int capacity) {
    if (capacity <= 0) throw new IllegalArgumentException("Capacity must be positive");
    if (rooms.putIfAbsent(id, new Room(id, capacity)) != null) throw new IllegalArgumentException("Room " + id + " already exists");
  }

  long book(String user, String roomId, int start, int end) {
    if (start < 0 || end > 24 * 60 || start >= end) throw new IllegalArgumentException("Invalid interval " + start + "-" + end);
    Room room = rooms.get(roomId);
    if (room == null) throw new IllegalArgumentException("Unknown room " + roomId);
    Booking b = new Booking(ids.incrementAndGet(), roomId, user, start, end);
    room.book(b);                                                          // throws on conflict, atomically
    bookings.put(b.id(), b);
    return b.id();
  }

  void cancel(long bookingId) {
    Booking b = bookings.remove(bookingId);
    if (b == null) throw new NoSuchElementException("No booking " + bookingId);   // also covers a second cancel of the same id
    rooms.get(b.roomId()).cancel(b);
  }

  /** A snapshot: it may be stale when the user books, so book() re-checks under the room lock. */
  List<String> available(int start, int end, int minCapacity) {
    return rooms.values().stream()
        .filter(r -> r.capacity >= minCapacity && r.isFree(start, end))
        .map(r -> r.id).sorted().toList();
  }

  List<Booking> show(String roomId) {
    Room r = rooms.get(roomId);
    if (r == null) throw new IllegalArgumentException("Unknown room " + roomId);
    return r.bookings();
  }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;

/** Try it: javac SlotBooking.java Demo.java && java Demo */
public class Demo {
  public static void main(String[] args) {
    BookingService service = new BookingService();
    service.addRoom("R1", 4);
    service.addRoom("R2", 10);

    long alice = service.book("alice", "R1", 540, 600);                 // 09:00 to 10:00, in minutes
    System.out.println("alice booked R1 09:00-10:00, booking " + alice);
    try {
      service.book("bob", "R1", 570, 630);                              // 09:30 to 10:30 overlaps alice
    } catch (BookingConflictException e) {
      System.out.println("bob rejected: " + e.getMessage());
    }
    service.book("bob", "R2", 570, 630);                                // so bob takes the bigger room
    System.out.println("free 10:00-10:20 for 2 people: " + service.available(600, 620, 2));
    System.out.println("free 10:00-10:20 for 6 people: " + service.available(600, 620, 6));
    System.out.println("R1 bookings: " + service.show("R1"));

    service.cancel(alice);
    System.out.println("after cancelling, R1 bookings: " + service.show("R1"));
    try {
      service.cancel(alice);                                            // cancelling twice
    } catch (NoSuchElementException e) {
      System.out.println("second cancel: " + e.getMessage());
    }
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Four bookings in room R1: the overlap check at work',
        steps: [
          '`BOOK ana R1 540 600` (09:00 to 10:00). The map is empty, so `floorEntry(540)` and `higherEntry(540)` are both null, the room is free, and booking 1 is stored under key 540.',
          '`BOOK ben R1 600 660` (10:00 to 11:00). `floorEntry(600)` returns booking 1 (start 540). `overlaps(540, 600, 600, 660)` is `540 < 660 && 600 < 600`, which is **false**, so back-to-back bookings are allowed. The new booking is stored under key 600.',
          '`BOOK cy R1 630 700`. `floorEntry(630)` returns ben\'s booking (600 to 660). `overlaps(600, 660, 630, 700)` is `600 < 700 && 630 < 660`, which is **true**, so the room throws `BookingConflictException` and the driver prints `Error: Room R1 is not free for 630-700`. Nothing was stored.',
          '`BOOK cy R1 500 560`. `floorEntry(500)` is null (nothing starts before 500), and `higherEntry(500)` returns booking 1 (540 to 600). `overlaps(540, 600, 500, 560)` is `540 < 560 && 500 < 600`, which is **true**, so it conflicts. A booking `500 540` would have been fine.',
          '`CANCEL 2` removes ben\'s booking from the id map and from R1\'s tree. `AVAILABLE 600 660 4` now lists R1 (if its capacity is at least 4) because the 600 to 660 gap is free again.',
          'Two threads call `BOOK` for R1 at 700 to 760 at once. Both reach `room.book`, but the room lock lets one run the check-and-insert; the second then sees the first\'s booking, finds an overlap, and gets the conflict error. A booking for R2 at the same time proceeds in parallel, because R2 has its own lock.',
        ],
      },
    },
    {
      heading: 'The extensions: cancellation, waitlist and search',
      paragraphs: [
        '**Waitlist.** "If a slot is taken, let the user join a waitlist, and when a cancellation frees it, book the first waiter automatically." Add `Queue<WaitRequest>` per room (FIFO). When a booking is cancelled, the room scans its waitlist in order and books the **first request that now fits** (a waiter for 10:00 to 11:00 does not fit a freed slot of 09:00 to 09:30). This must happen **inside the same room lock** as the cancellation, so that a concurrent new booking cannot slip into the freed slot ahead of the waiter. Notifying the waiter is a callback or an event (an `Observer`, as in the patterns lesson) so that the room does not depend on any notification code.',
        '**Other variants of the same problem**: a booking with a **recurring** rule (every Monday), which expands into several intervals that must all be free, or none are booked (all-or-nothing, so lock the room and check every interval before inserting any); **multiple resources** per booking (a room plus a projector), which must lock in a consistent order to avoid deadlock; **capacity-based slots** (a gym class with 20 places), where an interval holds a counter instead of one booking; **doctor or interview slots** where the slot grid is fixed (30 minutes), so a `Set<Integer>` of taken slots replaces the tree. Each is a small change to the `Room` class if the interval logic is isolated, which is why it is isolated.',
        'Be ready for **"what if there are millions of rooms?"** and **"how would you persist this?"**. The per-room lock and per-room tree shard naturally by room id; a database version of `book` is the unique-constraint or conditional-update pattern from the contention lesson, with an exclusion constraint on a time range in PostgreSQL (`EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)`) letting the database enforce no-overlap. Saying this shows that you see the machine-coding solution as the in-memory form of a real design.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Waitlist.java',
          code: `// Added to Room: a FIFO waitlist, promoted inside the same lock as the cancellation
record WaitRequest(String user, int start, int end, java.util.function.Consumer<Booking> onBooked) {}

private final Deque<WaitRequest> waitlist = new ArrayDeque<>();

void joinWaitlist(WaitRequest w) { lock.lock(); try { waitlist.addLast(w); } finally { lock.unlock(); } }

boolean cancel(Booking b, LongSupplier idGen) {
  lock.lock();
  try {
    if (!byStart.remove(b.start(), b)) return false;
    Iterator<WaitRequest> it = waitlist.iterator();                       // arrival order
    while (it.hasNext()) {
      WaitRequest w = it.next();
      if (free(w.start(), w.end())) {                                     // the first waiter that now fits gets the slot
        Booking promoted = new Booking(idGen.getAsLong(), id, w.user(), w.start(), w.end());
        byStart.put(promoted.start(), promoted);
        it.remove();
        w.onBooked().accept(promoted);                                    // notify through a callback; the room knows no channels
      }
    }
    return true;
  } finally { lock.unlock(); }
}`,
        },
      ],
    },
    {
      heading: 'What to check before you say you are done',
      paragraphs: [
        'Run these cases against your solution, because they are what the interviewer\'s tests contain: back-to-back bookings (allowed), identical intervals (conflict), an interval fully inside another (conflict), one that fully contains another (conflict), a booking that touches the start of the day (0) and the end (1440), `start == end` (invalid), an unknown room, a repeated `CANCEL` of the same id (error, not a crash), and `AVAILABLE` with a capacity larger than any room (empty result, printed as a clear message such as `No rooms available`). Then run a concurrent test: 50 threads book the same room and interval, and assert that exactly one succeeds.',
        'If you finish early, spend the time on correctness and explanation instead of features: add the half-open rule as a comment, write a unit test for each overlap case, and prepare two sentences on how this would become a database exclusion constraint. Remember what the reports say: working mandatory features are the gate, and structure is what sets the level.',
      ],
    },
  ],
  takeaways: [
    'Use half-open intervals [start, end): two intervals overlap iff `s1 < e2 && s2 < e1`, and back-to-back bookings are allowed.',
    'Store a room\'s bookings in a TreeMap by start; only the predecessor and successor can conflict, so the check is O(log n).',
    'Check and insert under a per-room lock so concurrent bookings cannot both succeed, while different rooms run in parallel.',
    'Search is a snapshot without a global lock; the booking call re-checks atomically.',
    'A waitlist is promoted inside the cancellation lock, first fit in arrival order, notifying through a callback.',
    'In a real system, a database exclusion constraint on a time range enforces the same no-overlap rule.',
  ],
  recall: [
    {
      prompt: 'State the overlap condition and what it means for back-to-back bookings.',
      answer: 'For half-open intervals [s1, e1) and [s2, e2): overlap iff s1 < e2 and s2 < e1. A booking ending at 11:00 and another starting at 11:00 do not overlap.',
    },
    {
      prompt: 'Why is a TreeMap check O(log n), and which entries do you inspect?',
      answer: 'Bookings in a room never overlap, so start order equals end order. Only the entry with the greatest start at or before the new start (floorEntry) and the one with the smallest start after it (higherEntry) can conflict.',
    },
    {
      prompt: 'Why a lock per room instead of one global lock?',
      answer: 'Bookings for different rooms are independent, so per-room locks allow them to run in parallel. A global lock serialises everything for no benefit.',
    },
    {
      prompt: 'Why can AVAILABLE be a snapshot, and what makes booking still correct?',
      answer: 'A listing is only advice and may be stale a moment later. book() re-checks and inserts atomically under the room lock, so correctness never depends on the search result.',
    },
    {
      prompt: 'Where must waitlist promotion happen, and why?',
      answer: 'Inside the same room lock as the cancellation, so no new booking can take the freed slot before the first fitting waiter.',
    },
  ],
  exercises: [
    {
      title: 'Add recurring bookings and a capacity-based slot',
      prompt:
        'Extend the solution: (1) `BOOK_WEEKLY user roomId start end weeks` books the same slot for N consecutive weeks (use day numbers 0, 7, 14, as offsets in minutes added per week) all-or-nothing; (2) a `Class` resource such as a gym session has capacity 20, and `JOIN user classId` succeeds until it is full, with no double joins by one user and a clean `LEAVE`. For each, name the lock you use and the invariant it protects.',
      hints: [
        'For all-or-nothing, hold the room lock, check every interval, then insert them all.',
        'For the class, a Set of users plus the capacity check must be one atomic step.',
        'Think about what happens if the same user joins twice at the same time.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) In Room: all-or-nothing recurring booking. The room lock covers checking and inserting every interval.
List<Booking> bookAll(List<Booking> requested) {
  lock.lock();
  try {
    for (Booking b : requested) {
      if (!free(b.start(), b.end())) throw new BookingConflictException("Conflict at " + b.start() + "-" + b.end() + ", nothing booked");
    }
    for (Booking b : requested) byStart.put(b.start(), b);              // only reached if every interval was free
    return requested;
  } finally { lock.unlock(); }
}
// Service: build one Booking per week with start + week * 10080 and end + week * 10080 (minutes in a week), then room.bookAll(list).
// Keys are minutes from a fixed origin here, so the day-of-minutes validation moves to the first interval only.

// (2) A class with capacity: the check and the add are one atomic step, per class.
class ClassSession {
  private final int capacity;
  private final Set<String> members = new HashSet<>();
  ClassSession(int capacity) { this.capacity = capacity; }

  synchronized void join(String user) {                                   // one lock per class: invariant members.size() <= capacity
    if (members.contains(user)) throw new IllegalStateException(user + " already joined");
    if (members.size() >= capacity) throw new IllegalStateException("Class is full");
    members.add(user);
  }
  synchronized void leave(String user) {
    if (!members.remove(user)) throw new NoSuchElementException(user + " is not in the class");
  }
}`,
        },
      ],
      explanation:
        'Recurring bookings need atomicity across several intervals, so the room lock spans all the checks and then all the inserts. The class capacity invariant (size at most capacity, no duplicates) is protected by locking the session while checking and adding, so two joiners cannot both take the last place.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A conference-room booking program with correct overlap handling, per-room locking, a stress test where 50 threads race for one slot, and the waitlist extension.',
    minutes: 90,
    steps: [
      'Attempt the problem with a `List` per room first, in 45 minutes, with a sample input that includes back-to-back, nested and containing intervals. Write the expected output before you run.',
      'Replace the list with the `TreeMap` check and prove equivalence by running a randomised test that compares both implementations on 10,000 random operations.',
      'Add per-room locks and a test where 50 threads book the same room and slot; assert that exactly one succeeds. Then book 50 different rooms concurrently and assert that all succeed.',
      'Implement cancellation and the waitlist with promotion inside the room lock, and a test where a waiter is promoted exactly once when two cancellations happen at the same time.',
      'Write two sentences, in a comment, describing the PostgreSQL exclusion constraint that would replace the in-memory check.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Room R1 has a booking from 600 to 660. What does `BOOK R1 660 720` do, using half-open intervals?',
      [
        'It succeeds, because the first booking ends exactly when the new one starts',
        'It fails, because the two bookings share the minute 660',
        'It fails, because a room cannot hold two bookings in one hour',
        'It succeeds only if the first booking is cancelled before it starts',
      ],
      0,
      'With [start, end) intervals, 660 belongs to the second booking only. `600 < 720 && 660 < 660` is false, so there is no overlap.',
      `// existing: [600, 660)\n// new:      [660, 720)\nboolean overlaps = 600 < 720 && 660 < 660;`,
    ),
    q(
      'Spot the bug',
      'Two users book the same room and time at once and both succeed. What is the defect?',
      [
        'The conflict check and the insert are not done atomically under a lock',
        'The map should be keyed by end time instead of start time',
        'The booking id should be generated from the current system clock',
        'The overlap helper should use less-than-or-equal comparisons instead',
      ],
      0,
      'Both threads pass the free check before either inserts. The check and the insert must be one atomic step per room, for example under a ReentrantLock.',
      `void book(Booking b) {\n  if (!free(b.start(), b.end())) throw new BookingConflictException("busy");\n  byStart.put(b.start(), b);\n}   // called from many threads`,
    ),
    q(
      undefined,
      'Which entries of the sorted map can conflict with a new interval, given that stored bookings never overlap?',
      [
        'Only the entry at or before the new start and the entry right after it',
        'Every entry in the map, so all of them must be checked in turn',
        'Only the entry with the same start time as the new interval has',
        'Only the first and the last entries stored in the whole map',
      ],
      0,
      'Because stored intervals are disjoint, start order equals end order, so only the nearest neighbours on each side can overlap, which gives an O(log n) check.',
    ),
    q(
      'Which is better',
      'Many rooms are booked concurrently. Which locking scheme is best?',
      [
        'One lock per room, so different rooms never wait for each other',
        'One global lock around every booking and every search in the service',
        'No locks, since a ConcurrentHashMap makes the booking safe on its own',
        'A lock per user, so that each user can only book one room at a time',
      ],
      0,
      'The invariant is per room, so a lock per room is sufficient and allows parallelism. A global lock serialises independent work, and a concurrent map alone does not make check-then-insert atomic.',
    ),
    q(
      undefined,
      'A booking is cancelled and the room has a waitlist. Where must the promotion of the first fitting waiter happen?',
      [
        'Inside the same room lock that removes the cancelled booking',
        'In a separate thread that runs after a one second delay',
        'In the driver, after the cancel command has been printed',
        'In the search method, the next time that AVAILABLE is called',
      ],
      0,
      'If promotion happened after releasing the lock, a new booking could take the freed slot first. Doing it under the same lock makes cancellation and promotion one atomic step.',
    ),
    q(
      undefined,
      'How would a database enforce "no two bookings of a room overlap"?',
      [
        'An exclusion constraint on room id and the time range',
        'A unique constraint on the start time column alone',
        'A foreign key from each booking to the previous booking',
        'A check constraint that start is smaller than end only',
      ],
      0,
      'PostgreSQL exclusion constraints with a range overlap operator reject overlapping ranges for the same room. A unique start time or a start-before-end check does not prevent overlaps.',
    ),
  ],
};
