import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const javaTime: LessonSource = {
  id: 'java-time',
  title: 'Dates, times and time zones',
  level: 'Intermediate',
  summary:
    'Which type to store, which to show, and why "add a day" and "add 24 hours" are different operations. Time bugs pass every test written in your own time zone and surface twice a year in production.',
  objectives: [
    'Choose between Instant, LocalDate, LocalDateTime and ZonedDateTime by what the value means',
    'Store and transmit UTC, and convert to a zone only for display',
    'Handle daylight-saving changes, month ends and "now" in a way that can be tested',
  ],
  sections: [
    {
      heading: 'Pick the type that matches the meaning',
      paragraphs: [
        'JavaScript has one `Date` type and leaves you to remember what each value represents. `java.time` has several types, and the difference between them is not precision, it is **meaning**. Choosing the right one makes a whole class of bugs impossible to write.',
        'An **`Instant`** is one point on the global timeline, independent of any location. Two servers on different continents agree on it. This is the type for "when did this happen": created-at, paid-at, expires-at. A **`LocalDate`** is a calendar date with no time and no zone: a birthday, an invoice date, a public holiday. A **`ZonedDateTime`** is an instant together with a zone and that zone\'s rules; it is how you show a moment to a person in a place.',
        'The dangerous one is **`LocalDateTime`**: a date and a clock time with **no zone at all**. "2026-03-29 10:00" is not a moment. It is a different moment in Pune, Berlin and New York. Stored in a database and read by a server in another zone, it silently shifts by hours. Use `LocalDateTime` only when the zone is supplied separately and on purpose, such as "the shop opens at 09:00" for a shop whose zone is stored in another column.',
        'Forget the old `java.util.Date`, `Calendar` and `SimpleDateFormat`. They are mutable, their names mislead (a `Date` is really an instant), and the formatter is not safe to share between threads. Everything in `java.time` is immutable: every "change" returns a new object, which makes these types safe to share and to use as map keys.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Types.java',
          code: `Instant paidAt = Instant.now();                        // a moment: store and transmit this
LocalDate invoiceDate = LocalDate.of(2026, 3, 31);     // a calendar date: no time, no zone

ZoneId berlin = ZoneId.of("Europe/Berlin");
ZonedDateTime shown = paidAt.atZone(berlin);           // the same moment, as Berlin sees it

Duration tokenLife = Duration.ofMinutes(15);           // exact elapsed time
Period trial = Period.ofDays(14);                      // calendar amount
LocalDate trialEnds = invoiceDate.plus(trial);`,
        },
      ],
    },
    {
      heading: 'Store UTC, convert at the edge',
      paragraphs: [
        'The rule that prevents most time bugs fits in one line: **store and transmit instants in UTC; convert to a local zone only when showing a value to a person.** The database column is `timestamptz` (PostgreSQL) holding an `Instant`. The API sends ISO-8601 text with a `Z`, such as `2026-03-29T08:30:00Z`. The frontend, or the one piece of server code that renders an email, applies the user\'s zone.',
        'A **zone** is not the same as an **offset**. An offset is a fixed distance from UTC, like `+02:00`. A zone, like `Europe/Berlin`, is a place with a history of rules: Berlin is `+01:00` in winter and `+02:00` in summer, and governments change these rules from time to time. If you store only the offset, you cannot compute a correct future local time, because you do not know when the offset will change. Store the instant, plus the zone id if the user\'s wall-clock time matters, such as for a recurring meeting.',
        'Never rely on the server\'s default zone. `LocalDateTime.now()` and `ZonedDateTime.now()` read it from the machine, so the same code behaves differently on your laptop and in a container set to UTC. Pass the zone explicitly every time.',
      ],
      callout: {
        tone: 'warn',
        title: 'A timestamp column without a zone is a trap',
        body: 'A plain `timestamp` column stores a date and time with no zone, the database equivalent of `LocalDateTime`. What moment a row means depends on whichever application wrote it. Use `timestamptz`, and map it to `Instant`.',
      },
    },
    {
      heading: 'A day is not always 24 hours',
      paragraphs: [
        'Daylight saving time means that twice a year a local day is 23 or 25 hours long. On the night clocks go forward, the local times between 02:00 and 03:00 do not exist. On the night they go back, the hour between 02:00 and 03:00 happens twice. Code that treats "tomorrow" as "24 hours later" is off by an hour for part of the year.',
        '`java.time` gives you two different operations, and you must choose. Adding a **`Period`** (or calling `plusDays`) on a `ZonedDateTime` moves along the calendar and keeps the local clock time. Adding a **`Duration`** (or `plusHours`) moves along the timeline by an exact amount of elapsed time.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Dst.java',
          code: `ZoneId berlin = ZoneId.of("Europe/Berlin");
// Clocks in Berlin go forward on 29 March 2026: 02:00 becomes 03:00.
ZonedDateTime saturdayNoon = ZonedDateTime.of(2026, 3, 28, 12, 0, 0, 0, berlin);

saturdayNoon.plusDays(1);                    // 2026-03-29T12:00+02:00   same clock time
saturdayNoon.plus(Duration.ofHours(24));     // 2026-03-29T13:00+02:00   24 elapsed hours`,
        },
      ],
      walkthrough: {
        title: 'Why the two results differ by an hour',
        steps: [
          'Saturday 28 March, 12:00 in Berlin is winter time, offset `+01:00`. As an instant that is 11:00 UTC.',
          'During the night, at 02:00 local time, Berlin\'s clocks jump to 03:00. From then on the offset is `+02:00`.',
          '`plusDays(1)` works on the calendar: it asks for "12:00 on 29 March in Berlin". That local time now has offset `+02:00`, so the instant is 10:00 UTC. Only 23 real hours have passed.',
          '`plus(Duration.ofHours(24))` works on the timeline: 11:00 UTC plus 24 hours is 11:00 UTC on 29 March. Converted to Berlin at `+02:00`, that is 13:00.',
          'Both are correct answers to different questions. "Remind me at noon every day" needs the first. "This token is valid for 24 hours" needs the second.',
        ],
      },
    },
    {
      heading: 'Month arithmetic and other calendar edges',
      paragraphs: [
        'Months have different lengths, so adding a month cannot always land on the same day number. `LocalDate.of(2026, 1, 31).plusMonths(1)` is 28 February: `java.time` clamps to the last valid day. That is sensible, and it produces a subtle bug when you chain it. If you compute each billing date from the previous one, 31 January becomes 28 February, then 28 March, then 28 April, and a customer who signed up on the 31st is billed on the 28th for ever. Compute each date from the **original** anchor instead: `start.plusMonths(n)` gives 28 February, 31 March, 30 April.',
        'To count time between two values, use `ChronoUnit`: `ChronoUnit.DAYS.between(start, end)` for calendar days between two dates, or `Duration.between(a, b)` for elapsed time between two instants. Do not subtract epoch milliseconds and divide by 86,400,000, which is exactly the "a day is 24 hours" assumption again.',
        'For "the start of today for this user", the answer is a zone question: `date.atStartOfDay(zone).toInstant()`. It is not always midnight, because in a few zones the clock change happens at midnight and that time does not exist on that date. `atStartOfDay` handles it; hard-coding `T00:00` does not.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Calendar.java',
          code: `LocalDate start = LocalDate.of(2026, 1, 31);

// Chained: drifts to the 28th and stays there
LocalDate second = start.plusMonths(1);       // 2026-02-28
LocalDate third  = second.plusMonths(1);      // 2026-03-28   wrong

// From the anchor: correct each time
start.plusMonths(2);                          // 2026-03-31

long days = ChronoUnit.DAYS.between(LocalDate.of(2026, 3, 1), LocalDate.of(2026, 4, 1));  // 31
Instant startOfDay = LocalDate.of(2026, 3, 29).atStartOfDay(ZoneId.of("Asia/Kolkata")).toInstant();`,
        },
      ],
    },
    {
      heading: 'Make "now" testable',
      paragraphs: [
        'Any method that calls `Instant.now()` has a hidden input: the current time. You cannot write a reliable test for "the token expires after 15 minutes" if the code reads the real clock, short of sleeping for 15 minutes. And tests that happen to depend on today\'s date fail on the 31st, on leap day, or during the DST hour.',
        'The fix is the seam from the interfaces lesson. `java.time.Clock` is an object that supplies the current instant. Give the class a `Clock` in its constructor and call `clock.instant()` or `Instant.now(clock)`. In production you pass `Clock.systemUTC()`. In a test you pass `Clock.fixed(instant, zone)`, or a small clock you can move forward by hand, and time becomes an ordinary input you control.',
        'One more practical point. When JSON is produced from Java objects, date-time types should be written as ISO-8601 strings, not as numbers or arrays. Spring Boot configures this for you, so an `Instant` field appears as `"2026-03-29T08:30:00Z"`. If you ever see `[2026, 3, 29, 8, 30]` in a response, the JSON library is missing its date-time support.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Tokens.java',
          code: `public class TokenService {
    private final Clock clock;

    public TokenService(Clock clock) { this.clock = clock; }

    public boolean isExpired(Instant issuedAt, Duration lifetime) {
        return !clock.instant().isBefore(issuedAt.plus(lifetime));
    }
}

// Test: no sleeping, no dependence on today's date
Clock fixed = Clock.fixed(Instant.parse("2026-03-29T10:15:00Z"), ZoneOffset.UTC);
new TokenService(fixed).isExpired(Instant.parse("2026-03-29T10:00:00Z"), Duration.ofMinutes(15));  // true`,
        },
      ],
    },
  ],
  takeaways: [
    '`Instant` for moments, `LocalDate` for calendar dates, `ZonedDateTime` for display; avoid bare `LocalDateTime`.',
    'Store and send UTC instants; apply a zone only when showing a time to a person.',
    'A zone has rules that change; an offset is just a number. Store zone ids, not offsets.',
    '`plusDays` keeps the clock time; adding a `Duration` adds exact elapsed time. They differ on DST days.',
    'Compute recurring monthly dates from the original start date, not from the previous one.',
    'Inject a `Clock` so that "now" is an input you can control in tests.',
  ],
  exercises: [
    {
      title: 'Choose the type and the operation',
      prompt:
        'For each requirement, say which `java.time` type you would store, and which operation computes the next value. One sentence of reasoning each.\n\n(a) The moment a payment was captured. (b) A user\'s date of birth. (c) A password-reset link that works for 30 minutes. (d) A daily reminder at 08:00 in the user\'s own city, all year round. (e) A subscription billed monthly, started on 31 August. (f) "Orders placed today" for a user in Sydney.',
      hints: [
        'Ask whether the value is a moment on the timeline or a position on a calendar.',
        'For (c) and (d), one needs elapsed time and the other needs a clock time. Which is which?',
        'For (f), "today" starts and ends at different instants depending on the zone.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Instant.            A moment; the same for everyone. Stored as timestamptz.
(b) LocalDate.          A calendar date; no time or zone is meaningful.
(c) Instant issuedAt,   expiry = issuedAt.plus(Duration.ofMinutes(30)).  Elapsed time.
(d) LocalTime 08:00 + the user's ZoneId. Next = today's date at 08:00 in that zone,
    then plusDays(1) on the ZonedDateTime, which keeps 08:00 across DST changes.
(e) LocalDate start.    n-th billing date = start.plusMonths(n): 30 Sep, 31 Oct, 30 Nov.
    Never previous.plusMonths(1), which would drift to the 30th for good.
(f) Instants.           from = today.atStartOfDay(sydney).toInstant(),
                        to = today.plusDays(1).atStartOfDay(sydney).toInstant().`,
        },
      ],
      explanation:
        'Every answer follows from one question: is this a point on the timeline, or a position on someone\'s calendar? Timeline values use `Instant` and `Duration`; calendar values use `LocalDate`, a `ZoneId` and `Period`-style arithmetic.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A scheduling module gets reminders, token expiry, monthly billing and "start of day" right across daylight-saving changes and month ends.',
    minutes: 35,
    steps: [
      'Run `./lab java-time`. Two methods contain bugs that only show on particular dates; the others are yours to write.',
      '`Reminders.nextDaily` is an hour off on the day clocks change. Decide whether it needs calendar or elapsed time.',
      '`Billing.dueDate` drifts after a short month. Compute from the anchor date.',
      'Implement `Tokens.isExpired` using the injected `Clock`. A token is expired at exactly its expiry instant.',
      'Implement `Days.startOfDay`, `Days.daysBetween` and `Days.display`. Pass the zone explicitly; never use the system default.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Clocks in Berlin go forward one hour on the night of 28 to 29 March 2026. What local time does `next` show?',
      ['11:00', '12:00', '13:00', '14:00'],
      2,
      'Adding a `Duration` of 24 hours adds exact elapsed time. Because one local hour was skipped overnight, 24 real hours after 12:00 is 13:00 on the clock. `plusDays(1)` would give 12:00.',
      `ZonedDateTime noon = ZonedDateTime.of(2026, 3, 28, 12, 0, 0, 0, ZoneId.of("Europe/Berlin"));
ZonedDateTime next = noon.plus(Duration.ofHours(24));`,
    ),
    q(
      'Predict the output',
      'What is the value of `third`?',
      ['2026-03-31', '2026-03-30', '2026-03-28', '2026-03-29'],
      2,
      '31 January plus one month is clamped to 28 February. Adding another month to the 28th gives 28 March. Computing `start.plusMonths(2)` from the anchor would give 31 March.',
      `LocalDate start = LocalDate.of(2026, 1, 31);
LocalDate second = start.plusMonths(1);
LocalDate third = second.plusMonths(1);`,
    ),
    q(
      'Which is better',
      'Which type should hold `createdAt` for an order, stored in the database and returned by the API?',
      ['LocalDateTime', 'Instant', 'LocalDate', 'java.util.Date'],
      1,
      'An order is created at one moment on the global timeline, which is exactly what `Instant` represents. `LocalDateTime` has no zone, so the same value means different moments on different servers.',
    ),
    q(
      'Spot the bug',
      'This test passes on the developer\'s laptop in Pune and fails in CI, which runs in UTC. Why?',
      [
        'It reads the machine\'s default zone',
        '`LocalDateTime` cannot be compared',
        'CI servers have inaccurate clocks',
        'The hour must be given as a `long`',
      ],
      0,
      '`LocalDateTime.now()` uses the system default zone, so "the current hour" differs between machines. Pass a `Clock` and an explicit `ZoneId` instead.',
      `boolean isBusinessHours() {
    int hour = LocalDateTime.now().getHour();
    return hour >= 9 && hour < 18;
}`,
    ),
    q(
      undefined,
      'Why store a zone id such as `Europe/Berlin` and not just the offset `+01:00` for a recurring meeting?',
      [
        'Offsets take more space to store',
        'Zone ids are easier to parse',
        'The offset changes during the year',
        'Offsets cannot be negative values',
      ],
      2,
      'A zone carries the rules for when its offset changes (daylight saving). A fixed offset would be wrong for half the year, so future local times could not be computed correctly.',
    ),
  ],
  recall: [
    {
      prompt: 'What does each of `Instant`, `LocalDate`, `LocalDateTime` and `ZonedDateTime` represent, and when is each appropriate?',
      answer:
        '`Instant`: one moment on the global timeline, for timestamps you store and transmit. `LocalDate`: a calendar date without time or zone, for birthdays and invoice dates. `LocalDateTime`: date and clock time without a zone, not a moment, to be used only when the zone is supplied separately. `ZonedDateTime`: a moment with a zone and its rules, for display and local-time arithmetic.',
    },
    {
      prompt: 'Explain the difference between `plusDays(1)` and `plus(Duration.ofHours(24))` on a `ZonedDateTime`, with a use for each.',
      answer:
        '`plusDays(1)` moves on the calendar and keeps the local clock time, so on a DST change day it spans 23 or 25 real hours: use it for "same time tomorrow". Adding a `Duration` adds exact elapsed time, so the clock time shifts by an hour on those days: use it for expiry and timeouts.',
    },
    {
      prompt: 'How do you make code that depends on the current time testable?',
      answer:
        'Inject a `java.time.Clock` and read the time with `clock.instant()` or `Instant.now(clock)`. Production passes `Clock.systemUTC()`; tests pass `Clock.fixed(...)` or a manually advanced clock, so time is an input the test controls.',
    },
  ],
};
