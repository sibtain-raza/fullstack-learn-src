import type { LessonSource as Lesson } from './types';

export interface ExtraLesson {
  trackId: string;
  /** Insert after this lesson id; appended to the track when missing. */
  after: string;
  lesson: Lesson;
}

export const extraLessons: ExtraLesson[] = [
  // ------------------------------------------------------------------ Java: time
  {
    trackId: 'java',
    after: 'streams-lambdas',
    lesson: {
      id: 'java-time',
      title: 'Dates, times and time zones',
      minutes: 18,
      level: 'Intermediate',
      summary:
        'Instant, LocalDate, ZonedDateTime and Duration: which one to store, which one to show, and the daylight-saving traps that cause off-by-an-hour bugs.',
      objectives: [
        'Choose between Instant, LocalDate, LocalDateTime and ZonedDateTime',
        'Store UTC and convert to a zone only for display',
        'Explain why adding a day and adding 24 hours can differ',
      ],
      sections: [
        {
          heading: 'Pick the type that matches the meaning',
          paragraphs: [
            '`Instant` is one point on the timeline, measured in UTC. It is the right type for "when did this happen": created-at, expires-at, event time. `LocalDate` is a calendar date with no time and no zone: an invoice date or a birthday. `ZonedDateTime` is an instant plus a zone and its rules, and is for showing a time to a person.',
            '`LocalDateTime` has no zone at all, so it does not identify a moment. Two servers in different zones will read the same value as different instants. Use it only for things like "the shop opens at 09:00" where the zone is supplied separately.',
            'Forget `java.util.Date`, `Calendar` and `SimpleDateFormat`: they are mutable, confusing and the formatter is not thread-safe. Everything in `java.time` is immutable, so it is safe to share between threads and cheap to pass around.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Times.java',
              code: `Instant createdAt = Instant.now();                      // store and transmit this
ZoneId berlin = ZoneId.of("Europe/Berlin");
ZonedDateTime shown = createdAt.atZone(berlin);         // convert only to display

LocalDate invoiceDate = LocalDate.of(2026, 3, 31);      // a calendar date, no zone

Duration timeout = Duration.ofSeconds(30);              // exact elapsed time
Period trial = Period.ofDays(14);                       // calendar amount
LocalDate trialEnds = invoiceDate.plus(trial);`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Store UTC, display local',
            body: 'Persist `Instant` (Postgres `timestamptz`) and let the client or the presentation layer pick the zone. A plain `timestamp` column without a zone is a trap: it silently depends on whoever wrote the row.',
          },
        },
        {
          heading: 'Daylight saving and other traps',
          paragraphs: [
            'A "day" is not always 24 hours. On the night clocks change, a local day is 23 or 25 hours long. `ZonedDateTime.plusDays(1)` keeps the same local clock time, while `plus(Duration.ofHours(24))` adds exactly 24 elapsed hours, so the local time can end up an hour off.',
            'Use `plusDays` for "same time tomorrow" (a reminder at 12:00) and `Duration` for elapsed time (a token that expires in 24 hours). Choosing the wrong one is how a daily job starts running at 13:00 for a week every spring.',
            '`LocalDateTime.now()` and `LocalDate.now()` read the JVM default zone, which differs between a laptop and a container. Inject a `Clock` and call `Instant.now(clock)` so tests can freeze time and production behaviour does not depend on server settings.',
          ],
          code: [
            {
              lang: 'java',
              file: 'DstDemo.java',
              code: `ZoneId berlin = ZoneId.of("Europe/Berlin");
// Clocks in Berlin jump forward on 2026-03-29 at 02:00.
ZonedDateTime start = ZonedDateTime.of(2026, 3, 28, 12, 0, 0, 0, berlin);

start.plusDays(1);                    // 2026-03-29T12:00+02:00  same local time
start.plus(Duration.ofHours(24));     // 2026-03-29T13:00+02:00  24 real hours later`,
            },
          ],
        },
        {
          heading: 'Parsing, formatting and JSON',
          paragraphs: [
            'Use ISO-8601 on the wire: `2026-03-29T10:15:30Z`. `Instant.parse` reads it, and Spring Boot\'s Jackson setup writes `Instant` and `LocalDate` as ISO strings rather than numeric timestamps. Clients in any language can parse that without guessing.',
            '`DateTimeFormatter` is immutable and thread-safe, so keep it in a constant. For display, attach a zone and a locale explicitly; never rely on the machine defaults.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Formatting.java',
              code: `private static final DateTimeFormatter SHORT =
        DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.UK)
                .withZone(ZoneId.of("Europe/Berlin"));

Instant parsed = Instant.parse("2026-03-29T10:15:30Z");
String shown = SHORT.format(parsed);        // 29 Mar 2026, 12:15`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Which type should you persist for a "created at" timestamp?',
          options: ['LocalDateTime', 'Instant', 'java.util.Date', 'A formatted String'],
          answer: 1,
          explanation:
            'Instant identifies one moment in UTC, so every server and client agrees on it. LocalDateTime has no zone and is ambiguous.',
        },
        {
          question: 'Why can `plusDays(1)` and `plus(Duration.ofHours(24))` differ on a ZonedDateTime?',
          options: [
            'plusDays is deprecated',
            'On a daylight-saving change a local day is not 24 hours, so adding a day keeps the clock time while adding 24 hours shifts it',
            'Duration ignores the time zone entirely and uses seconds since 1970 only',
            'They never differ',
          ],
          answer: 1,
          explanation:
            'A calendar day follows the local clock; a Duration is exact elapsed time. They match except when the offset changes inside the interval.',
        },
      ],
      takeaways: [
        'Instant for moments, LocalDate for calendar dates, ZonedDateTime for display.',
        'Store UTC; convert to a zone at the edge, with the zone passed in explicitly.',
        'Inject a Clock instead of calling now() so time is testable and not tied to the server zone.',
      ],
    },
  },

  // ------------------------------------------------------- Java: memory and GC
  {
    trackId: 'java',
    after: 'concurrency',
    lesson: {
      id: 'jvm-memory-gc',
      title: 'Memory, garbage collection and diagnosing a slow JVM',
      minutes: 24,
      level: 'Advanced',
      summary:
        'What lives on the heap, what a Java memory leak really is, which flags matter in a container, and the jcmd commands to run before you touch any tuning option.',
      objectives: [
        'Explain stack, heap and what the garbage collector can and cannot free',
        'Recognise a reachability leak and fix it with a bounded structure',
        'Take a heap dump and a thread dump from a running process',
      ],
      sections: [
        {
          heading: 'Heap, stack and reachability',
          paragraphs: [
            'Each thread has a **stack** of frames holding local variables and references. Every object lives on the **heap**, which all threads share. The garbage collector frees an object when nothing reachable from a thread stack, a static field or another live object points at it.',
            'So a Java "memory leak" is not forgotten memory. It is memory that is still **reachable** but no longer useful: an ever-growing static map, a listener nobody unregisters, a `ThreadLocal` never cleared on a pooled thread, an unbounded in-memory cache. The GC cannot help because, as far as it can tell, you still want that object.',
            'Collectors differ in how they trade throughput against pause time. G1 is the default and fine for most services. ZGC and Shenandoah target very short pauses for large heaps; Java 21 added generational ZGC behind a flag and newer releases make it the default. Measure pauses before you change collector.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Sessions.java',
              code: `// Leak: every id stays reachable through the static map, forever.
class Sessions {
    private static final java.util.Map<String, byte[]> CACHE = new java.util.HashMap<>();

    static void remember(String id) {
        CACHE.put(id, new byte[1_000_000]);
    }
}`,
            },
          ],
        },
        {
          heading: 'Sizing a JVM in a container',
          paragraphs: [
            'The heap is not the whole process. The JVM also uses metaspace for class data, a stack per thread, direct buffers and the JIT code cache. If the container limit equals the maximum heap, the kernel kills the process for exceeding the limit long before the heap fills.',
            'Express the heap as a fraction of the container: `-XX:MaxRAMPercentage=75` leaves room for everything else. Add `-XX:+HeapDumpOnOutOfMemoryError` so an out-of-memory crash leaves evidence, and `-XX:+ExitOnOutOfMemoryError` so the orchestrator restarts a process that is no longer healthy instead of leaving it half-working.',
            'Turn on GC logging in production. It is cheap, and it is the first thing anyone will ask for when latency spikes.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'JAVA_TOOL_OPTIONS',
              code: `java -XX:MaxRAMPercentage=75 \\
     -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/tmp/heap.hprof \\
     -XX:+ExitOnOutOfMemoryError \\
     -Xlog:gc*:file=/tmp/gc.log:time,uptime \\
     -jar app.jar`,
            },
          ],
        },
        {
          heading: 'Diagnose before you tune',
          paragraphs: [
            'Start from the symptom. Latency spikes that line up with GC pauses point at allocation rate or heap sizing. A steadily rising used-heap after every collection points at a leak. High CPU with low throughput often means threads are blocked or spinning, which a thread dump shows immediately.',
            '`jcmd` talks to a running JVM without restarting it. Take a thread dump to see what every thread is doing, a heap summary for a quick look, and a heap dump when you need to know **what** is holding memory. Open dumps in Eclipse MAT or VisualVM and look at the largest retained sets.',
            'Most "GC problems" are allocation problems: loading 10,000 rows to return 20, building a giant JSON string, an N+1 that creates a million short-lived objects. Fix the code path first, then change one flag at a time and compare p99 latency and pause time before and after.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `jcmd -l                                   # list JVMs and their pids
jcmd 8123 GC.heap_info                    # heap usage by region
jcmd 8123 GC.class_histogram | head -20   # which classes hold the most memory
jcmd 8123 Thread.print > threads.txt      # look for BLOCKED threads and lock owners
jcmd 8123 GC.heap_dump /tmp/heap.hprof    # open in Eclipse MAT or VisualVM
jcmd 8123 JFR.start duration=60s filename=/tmp/rec.jfr   # low-overhead profile`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Do not copy flags from a blog post',
            body: 'A flag that fixed someone else\'s workload on another JDK version can make yours worse. Reproduce the problem, change one thing, measure, and keep the change only if the numbers improve.',
          },
        },
      ],
      quiz: [
        {
          question: 'In Java, a memory leak usually means…',
          options: [
            'The GC forgot to run',
            'Objects remain reachable, for example in a static map, so they can never be collected',
            'The stack is too small',
            'Memory was freed twice',
          ],
          answer: 1,
          explanation:
            'The collector frees only unreachable objects. A leak is a reachability bug in your code, not a collector bug.',
        },
        {
          question: 'Why set `-XX:MaxRAMPercentage` below 100 in a container?',
          options: [
            'It makes the GC faster',
            'The process also needs native memory (metaspace, thread stacks, direct buffers) inside the container limit',
            'Docker requires it',
            'It disables swapping',
          ],
          answer: 1,
          explanation:
            'Heap is only part of the footprint. If heap alone can reach the container limit, the kernel kills the process for exceeding it.',
        },
      ],
      takeaways: [
        'The GC frees unreachable objects; a leak is something still reachable but useless.',
        'Size the heap as a percentage of the container and leave room for native memory.',
        'Use jcmd thread and heap dumps to diagnose first; tune one flag at a time afterwards.',
      ],
    },
  },

  // ----------------------------------------------------- Data: entity mapping
  {
    trackId: 'data',
    after: 'sql-indexes',
    lesson: {
      id: 'entity-mapping',
      title: 'Mapping entities and relationships',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Identity, enums, lazy relations, the owning side of an association, cascades and equals: the mapping decisions that decide how well JPA behaves later.',
      objectives: [
        'Map an entity with a generated id, an enum and timestamps correctly',
        'Explain the owning side of a bidirectional association',
        'Limit cascades to the aggregate and keep both sides in sync',
      ],
      sections: [
        {
          heading: 'An entity is a row with an identity',
          paragraphs: [
            'An `@Entity` maps a class to a table. It needs an `@Id`, a no-argument constructor that JPA can call (protected is enough) and non-final fields. With Postgres, `GenerationType.IDENTITY` uses an identity column and is the simplest choice.',
            'Store enums with `EnumType.STRING`. The default, `ORDINAL`, saves the position of the constant, so inserting a value in the middle of the enum silently corrupts every existing row. Store timestamps as `Instant`, and declare nullability and uniqueness in the mapping so it matches the schema.',
            'Set `fetch = LAZY` on `@ManyToOne` explicitly: the default is `EAGER`, which loads the related row whether you need it or not and is a common source of N+1 queries.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/Order.java',
              code: `@Entity
@Table(name = "orders")
public class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "public_id", nullable = false, unique = true, updatable = false)
    private UUID publicId = UUID.randomUUID();

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.PENDING;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    protected Order() {}   // required by JPA

    public Order(Customer customer) { this.customer = customer; }
}`,
            },
          ],
        },
        {
          heading: 'Associations, the owning side and cascades',
          paragraphs: [
            'In a bidirectional `@OneToMany(mappedBy = "order")`, the **many** side owns the foreign key. Hibernate writes `order_id` from `OrderLine.order`; the list on `Order` is only a convenience view. If you add a line to the list but never set `line.order`, nothing is saved. Keep both sides in sync with a helper method.',
            'Cascade only within an aggregate, the group of objects that live and die together. An order owns its lines, so `CascadeType.ALL` with `orphanRemoval = true` fits. Never cascade from an order to its customer: deleting an order must not delete a person.',
            'Avoid `@ManyToMany`. Model the join as its own entity so you can add columns such as the date or the role later. And do not join-fetch two `List` collections in one query: Hibernate throws `MultipleBagFetchException`. Fetch one collection per query, or use a projection.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderLine.java',
              code: `@Entity
@Table(name = "order_lines")
public class OrderLine {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id")        // this side owns the foreign key
    private Order order;

    private String sku;
    private int quantity;

    protected OrderLine() {}

    void setOrder(Order order) { this.order = order; }
}

// inside Order
@OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
private List<OrderLine> lines = new ArrayList<>();

public void addLine(OrderLine line) {
    lines.add(line);
    line.setOrder(this);                  // keep both sides in sync
}`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Think in aggregates',
            body: 'Load and save an aggregate through one root (the order). References between aggregates can be plain ids instead of object links, which keeps loading predictable and avoids accidental cascades.',
          },
        },
        {
          heading: 'Equality and schema ownership',
          paragraphs: [
            'Entities need a stable `equals` and `hashCode`. Using the generated id is awkward because it is null until the first save. A natural or public id assigned at construction works well. Compare through a getter, not a field: Hibernate may hand you a proxy whose fields are not populated.',
            'Let migrations own the schema and set `ddl-auto: validate` so the application refuses to start if mappings and tables disagree. Mapping annotations describe the schema; they should not be the only thing creating it.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/Order.java (equality)',
              code: `public UUID getPublicId() { return publicId; }

@Override
public boolean equals(Object o) {
    return o instanceof Order other && publicId.equals(other.getPublicId());
}

@Override
public int hashCode() { return publicId.hashCode(); }`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why prefer `EnumType.STRING` over `ORDINAL`?',
          options: [
            'Strings are faster to compare',
            'Reordering or inserting enum constants would otherwise corrupt stored values',
            'ORDINAL is not supported by Postgres',
            'STRING saves disk space',
          ],
          answer: 1,
          explanation:
            'ORDINAL stores the constant\'s position. Changing the enum order changes the meaning of existing rows; names do not move.',
        },
        {
          question: 'In `@OneToMany(mappedBy = "order")`, which side writes the foreign key?',
          options: [
            'The collection on the one side',
            'The `@ManyToOne` field on the many side',
            'Both equally',
            'Neither: the database does it',
          ],
          answer: 1,
          explanation:
            'mappedBy marks the inverse side. The many side owns the foreign key, so its field must be set or nothing is persisted.',
        },
      ],
      takeaways: [
        'EnumType.STRING, Instant, explicit nullability, and LAZY on every to-one association.',
        'The many side owns the foreign key: keep both sides in sync with a helper.',
        'Cascade only inside an aggregate, and let migrations own the schema.',
      ],
    },
  },

  // ----------------------------------------------------- Testing: MockMvc
  {
    trackId: 'testing',
    after: 'unit-junit',
    lesson: {
      id: 'mockmvc-slices',
      title: 'Testing controllers with MockMvc',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'A web slice test loads only the HTTP layer. Check routing, JSON, validation and error bodies in milliseconds, without a server or a database.',
      objectives: [
        'Write a @WebMvcTest with a mocked service',
        'Assert status codes, headers and JSON paths',
        'Test the validation and error contract',
      ],
      sections: [
        {
          heading: 'A web slice test',
          paragraphs: [
            '`@WebMvcTest(OrderController.class)` starts a Spring context containing only web-layer beans: controllers, `@ControllerAdvice`, JSON converters and filters. Services and repositories are not created, so you supply them as mocks. The test runs in a fraction of a second because there is no server and no database.',
            '`MockMvc` sends a request straight into the dispatcher servlet and gives back the response to assert on. In Spring Boot 3.4 and later use `@MockitoBean` to replace a bean; older code uses `@MockBean`, which is deprecated.',
            'Assert on the contract a client sees: status, headers and the fields they rely on. `jsonPath` lets you check a field without comparing the entire document, so adding a new field does not break the test.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderControllerTest.java',
              code: `@WebMvcTest(OrderController.class)
class OrderControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean OrderService service;

    @Test
    void returns_order_as_json() throws Exception {
        given(service.find("o1")).willReturn(new OrderResponse(
                "o1", "ada", 2_500, "PAID", Instant.parse("2026-01-01T00:00:00Z")));

        mvc.perform(get("/api/v1/orders/o1").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("o1"))
                .andExpect(jsonPath("$.totalCents").value(2500));
    }
}`,
            },
          ],
        },
        {
          heading: 'Test the error contract',
          paragraphs: [
            'Error responses are part of your API. The slice includes your `@RestControllerAdvice`, so you can assert that invalid input produces a 400 Problem Detail with the offending field named, and that a domain exception becomes a 404 with the right body.',
            'If Spring Security is on the classpath, the slice also loads its filter chain and every request will get a 401. Add `@WithMockUser` for authenticated cases and test the real rules deliberately; do not switch security off to make a test pass.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderControllerErrorsTest.java',
              code: `@Test
void rejects_blank_customer_with_problem_details() throws Exception {
    mvc.perform(post("/api/v1/orders")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                            {"customer":"","items":[{"sku":"A-1","quantity":1}],"totalCents":1000}
                            """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("Invalid request"))
            .andExpect(jsonPath("$.errors[0].field").value("customer"));
}

@Test
void unknown_order_is_404() throws Exception {
    given(service.find("missing")).willThrow(new OrderNotFoundException(42));

    mvc.perform(get("/api/v1/orders/missing"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.orderId").value(42));
}`,
            },
          ],
        },
        {
          heading: 'What does not belong here',
          paragraphs: [
            'Do not test business rules through the controller: that belongs in plain unit tests of the service. Do not test SQL here either, because the repository is not even loaded. This level answers one question: does the HTTP layer map requests and responses the way the contract says?',
            'Spring 6.2 also offers `MockMvcTester`, which wraps the same machinery in AssertJ-style assertions. Either style works; pick one and keep the suite consistent.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What does `@WebMvcTest` load?',
          options: [
            'The whole application context',
            'Only the web layer: controllers, advice, converters and filters',
            'Only repositories',
            'A real embedded database',
          ],
          answer: 1,
          explanation:
            'It is a slice. Everything else, including services, must be provided as mocks.',
        },
        {
          question: 'Why mock the service in a controller slice test?',
          options: [
            'Mocks are faster than real objects in every case',
            'To isolate HTTP concerns (routing, JSON, validation, status codes) from business logic and the database',
            'Because controllers cannot call real services',
            'Spring forbids real services in tests',
          ],
          answer: 1,
          explanation:
            'The slice checks the HTTP contract only. Business rules and SQL have their own tests at the cheaper or more realistic level.',
        },
      ],
      takeaways: [
        'Use @WebMvcTest with @MockitoBean for fast tests of routing, JSON and validation.',
        'Assert on the client-visible contract with jsonPath, including error bodies.',
        'Keep business rules and SQL out of controller tests.',
      ],
    },
  },

  // ------------------------------------------------- Design: URL shortener
  {
    trackId: 'design',
    after: 'resilience',
    lesson: {
      id: 'design-url-shortener',
      title: 'Worked design: a URL shortener',
      minutes: 28,
      level: 'Advanced',
      summary:
        'One complete design from requirements to failure modes: capacity numbers, key generation, the redirect path, caching and abuse. Practice for interviews and real services.',
      objectives: [
        'Turn requirements into capacity numbers',
        'Compare ways to generate short codes and justify one',
        'Design a cached, observable redirect path with abuse controls',
      ],
      sections: [
        {
          heading: 'Requirements and numbers',
          paragraphs: [
            'Functional: create a short link for a long URL, redirect from the short code, optionally expire links. Non-functional: redirects must be fast (p99 under 50 ms) and highly available, creation can be slower. Reads dominate: assume 100 reads for every write.',
            'Assume 100 million new links a month. That is about 100,000,000 / 2,592,000 seconds ≈ 39 writes per second and ≈ 3,900 redirects per second on average. Peak is often ten times that, so plan for roughly 40,000 redirects per second. Storage at about 500 bytes a link is ~50 GB a month, or ~3 TB over five years: large, but one partitioned database can hold it.',
            'Key space: seven characters of base62 (digits, upper and lower case letters) give 62^7 ≈ 3.5 trillion codes. Five years of links is about 6 billion, so seven characters leave plenty of room.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'links.sql',
              code: `CREATE TABLE links (
    code       varchar(10) PRIMARY KEY,          -- the short code is the lookup key
    target_url text        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz
);`,
            },
          ],
        },
        {
          heading: 'Generating the short code',
          paragraphs: [
            '**Hash the URL** and take a prefix: the same URL always gives the same code, but different URLs can collide and you still need a collision check. **Counter plus base62** is compact and collision-free, but sequential codes are guessable and the counter needs coordination between instances (hand each instance a block of numbers). **Random code plus a unique constraint** is the simplest: generate seven random characters, insert, and retry on a duplicate.',
            'With random codes the chance of a collision grows as the table fills: near 0.2% when 6 billion of 3.5 trillion codes are used. A retry loop handles that cheaply, and the primary key is the single source of truth, so concurrent writers cannot both win.',
            'Whichever you choose, encode with a fixed alphabet and never put user-supplied text into a code without validating it.',
          ],
          code: [
            {
              lang: 'java',
              file: 'links/Base62.java',
              code: `final class Base62 {
    private static final String ALPHABET =
            "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    static String encode(long value) {
        if (value == 0) return "0";
        var sb = new StringBuilder();
        while (value > 0) {
            sb.append(ALPHABET.charAt((int) (value % 62)));
            value /= 62;
        }
        return sb.reverse().toString();
    }
}`,
            },
          ],
        },
        {
          heading: 'The redirect path',
          paragraphs: [
            'Redirect with **302** if you want to count clicks or be able to change the target: browsers cache a **301** permanently, so later clicks never reach you. Look up the code in Redis first (cache-aside with a TTL), fall back to the database, and cache a short negative entry for unknown codes so typos cannot hammer the database.',
            'Never do analytics on the request path. Publish a click event to Kafka and return the redirect immediately; a consumer aggregates counts later. If the broker is down, drop or buffer the event: a lost click is better than a slow redirect.',
            'Abuse is part of the design. Accept only `http` and `https` targets, rate-limit creation per user, and if you ever fetch the target (for a preview) block internal addresses to avoid SSRF. Offer a way to disable a link quickly, because malicious ones will be created.',
          ],
          code: [
            {
              lang: 'java',
              file: 'links/RedirectController.java',
              code: `@GetMapping("/{code}")
ResponseEntity<Void> redirect(@PathVariable String code) {
    return links.resolve(code)            // Redis, then database; empty if unknown or expired
            .map(url -> ResponseEntity.status(HttpStatus.FOUND)
                    .location(URI.create(url))
                    .<Void>build())
            .orElseGet(() -> ResponseEntity.notFound().build());
}`,
            },
            {
              lang: 'text',
              file: 'architecture',
              code: `client -> CDN / edge (short s-maxage for hot links)
       -> load balancer -> stateless app instances
            -> Redis (code -> url, TTL + negative cache)
            -> PostgreSQL (links table, partitioned by code range or hash)
            -> Kafka (click events) -> analytics consumer`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Name the failure modes',
            body: 'Redis down: fall back to the database with a concurrency limit. Database down: serve cached links only and reject creation. Kafka down: drop click events. A design is finished when each dependency has a stated degraded behaviour.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why use a 302 rather than a 301 when you want click analytics?',
          options: [
            '302 is faster',
            'Browsers cache a 301 permanently, so repeat clicks never reach your server',
            '301 is not allowed for short links',
            '302 hides the target URL',
          ],
          answer: 1,
          explanation:
            'A cached permanent redirect bypasses you entirely. A temporary redirect keeps every click visible and the target changeable.',
        },
        {
          question: 'Roughly how many distinct codes do seven base62 characters give?',
          options: ['About 49', 'About 3.5 trillion', 'About 5,000', 'About 7 million'],
          answer: 1,
          explanation:
            '62^7 is about 3.5 x 10^12, far more than the ~6 billion links in the five-year estimate.',
        },
      ],
      takeaways: [
        'Start from requirements and arithmetic, then pick the simplest design that meets them.',
        'Random code plus a unique constraint and retry is a sound default for key generation.',
        'Keep analytics off the redirect path, cache aggressively, and state every failure mode.',
      ],
    },
  },
];
