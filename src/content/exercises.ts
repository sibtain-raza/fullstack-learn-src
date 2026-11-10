import type { Exercise } from './types';

/** Practice tasks keyed by lesson id. Attached to lessons in index.ts. */
export const exercises: Record<string, Exercise[]> = {
  // ---------------------------------------------------------------- Start here
  'frontend-to-backend': [
    {
      title: 'Map your own stack',
      prompt:
        'Pick the last frontend project you built. Fill in the right-hand column for **six** things it used (routing, state, validation, API calls, build tool, deployment). Use the concept map in this lesson, but name the *specific* Java or Spring tool you would reach for.',
      starter: {
        lang: 'text',
        file: 'my-stack.txt',
        code: `Frontend thing              Backend equivalent
React Router                ?
Redux / Zustand store       ?
zod schema                  ?
fetch + loading states      ?
Vite + npm scripts          ?
Vercel static deploy        ?`,
      },
      hints: [
        'Routing on the server is URL + HTTP method mapped to a method. Which annotation does that?',
        'A client-side store holds shared mutable state. On the server the shared state lives somewhere durable, not in a bean field.',
        'Vite is a build tool and dev server. Maven or Gradle builds; Spring Boot ships its own embedded server.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'my-stack.txt',
          code: `Frontend thing              Backend equivalent
React Router                @RestController + @GetMapping / @PostMapping
Redux / Zustand store       PostgreSQL (durable) + Redis (fast, shared) - never a bean field
zod schema                  Bean Validation (@NotBlank, @Size) on request records
fetch + loading states      RestClient / HttpClient with timeouts and retries
Vite + npm scripts          Maven or Gradle, with ./mvnw spring-boot:run for dev
Vercel static deploy        Container image + health probes + migrations + rollback`,
        },
      ],
      explanation:
        'The exact tools matter less than the pattern: each frontend concern has a server twin, and the twin usually adds durability, concurrency or operations that the browser never needed.',
    },
  ],

  'http-web': [
    {
      title: 'Read three responses with curl',
      prompt:
        'Run `curl -i` against the three URLs below and write down, for each one, the **status code**, one **response header**, and what the status means. Then predict what changes if you add `-X POST` to the first URL.',
      starter: {
        lang: 'bash',
        file: 'terminal',
        code: `curl -i https://httpbin.org/status/404
curl -i https://httpbin.org/get
curl -i https://httpbin.org/redirect-to?url=https://example.com`,
      },
      hints: [
        'The first line of the output is the status line. Headers come next, up to the first blank line.',
        'A 3xx response tells the client to go somewhere else. Which header says where?',
        'Many servers answer 405 when a path exists but does not support the method you sent.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'expected observations',
          code: `/status/404          -> 404 Not Found      (resource does not exist; client error)
/get                 -> 200 OK             Content-Type: application/json
/redirect-to?url=... -> 302 Found          Location: https://example.com

POST /status/404 still returns 404 (that endpoint ignores the method),
but POST /get returns 405 Method Not Allowed.`,
        },
      ],
      explanation:
        'Status line, headers, blank line, body. Once you can read that shape by eye, framework errors stop being mysterious: they are just different values in the same slots.',
    },
  ],

  'terminal-git': [
    {
      title: 'Branch, commit, undo',
      prompt:
        'In a scratch folder, create a repository, make a commit on `main`, create a branch `feature/greeting`, change a file, commit it, then **undo that last commit without losing the change** and finally discard the change entirely. Write the commands in order.',
      starter: {
        lang: 'bash',
        file: 'terminal',
        code: `mkdir git-practice && cd git-practice
git init -b main
# 1. first commit on main
# 2. branch + second commit
# 3. undo the commit, keep the edit
# 4. throw the edit away`,
      },
      hints: [
        '`git switch -c name` creates and switches to a branch.',
        '`git reset --soft HEAD~1` moves the branch back one commit but keeps your changes staged.',
        'To discard working-tree changes to a file, use `git restore <file>` (after un-staging it).',
      ],
      solution: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `mkdir git-practice && cd git-practice
git init -b main
echo "hello" > greeting.txt
git add greeting.txt && git commit -m "Add greeting"

git switch -c feature/greeting
echo "hello, ada" > greeting.txt
git commit -am "Personalise greeting"

git reset --soft HEAD~1          # commit undone, change still staged
git restore --staged greeting.txt
git restore greeting.txt         # change gone; file is back to "hello"
git status                       # clean`,
        },
      ],
      explanation:
        'Reset moves the branch pointer; restore changes files. Knowing which of the three places (working tree, index, HEAD) each command touches is the whole skill.',
    },
  ],

  'first-spring-app': [
    {
      title: 'A path-variable endpoint',
      prompt:
        'Add `GET /api/hello/{name}` to the controller. It should return JSON with `message` and `length` (the number of characters in the name). Return **400** for a blank name instead of a 200.',
      starter: {
        lang: 'java',
        file: 'shop/web/HelloController.java',
        code: `@RestController
@RequestMapping("/api/hello")
class HelloController {

    // TODO: GET /api/hello/{name}
    //   -> {"message":"Hello, ada","length":3}
    //   -> 400 when name is blank
}`,
      },
      hints: [
        '`@PathVariable String name` reads the path segment.',
        'A record is the simplest response type: `record Greeting(String message, int length) {}`.',
        '`ResponseEntity.badRequest().build()` or throwing `ResponseStatusException` both produce a 400.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'shop/web/HelloController.java',
          code: `@RestController
@RequestMapping("/api/hello")
class HelloController {

    record Greeting(String message, int length) {}

    @GetMapping("/{name}")
    Greeting hello(@PathVariable String name) {
        if (name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "name must not be blank");
        }
        return new Greeting("Hello, " + name, name.length());
    }
}`,
        },
        {
          lang: 'bash',
          file: 'terminal',
          code: `curl -i localhost:8080/api/hello/ada        # 200 {"message":"Hello, ada","length":3}
curl -i 'localhost:8080/api/hello/%20'      # 400`,
        },
      ],
      explanation:
        'Record in, record out, status code chosen on purpose. Spring serialises the record to JSON for you, and ResponseStatusException keeps the error path as visible as the happy path.',
    },
  ],

  // ------------------------------------------------------------ Java foundations
  'jvm-toolchain': [
    {
      title: 'Compile and run by hand',
      prompt:
        'Without an IDE, write `com.example.Sum` that adds all command-line arguments and prints the total. If an argument is not a number, print an error to **stderr** and exit with code **2**. Compile with `javac -d out` and run it with `java -cp out`. Check the exit code with `echo $?`.',
      starter: {
        lang: 'java',
        file: 'src/com/example/Sum.java',
        code: `package com.example;

public class Sum {
    public static void main(String[] args) {
        // TODO
    }
}`,
      },
      hints: [
        '`Long.parseLong` throws `NumberFormatException` on bad input.',
        '`System.err.println` writes to stderr; `System.exit(2)` ends the JVM with that code.',
        'Compile from the project root so the package folder structure is preserved under `out`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'src/com/example/Sum.java',
          code: `package com.example;

public class Sum {
    public static void main(String[] args) {
        long total = 0;
        for (String arg : args) {
            try {
                total += Long.parseLong(arg);
            } catch (NumberFormatException e) {
                System.err.println("not a number: " + arg);
                System.exit(2);
            }
        }
        System.out.println(total);
    }
}`,
        },
        {
          lang: 'bash',
          file: 'terminal',
          code: `javac -d out src/com/example/Sum.java
java -cp out com.example.Sum 1 2 3      # 6
java -cp out com.example.Sum 1 x; echo $?   # not a number: x, then 2`,
        },
      ],
      explanation:
        'javac writes out/com/example/Sum.class and java finds it through the classpath plus the fully qualified name. Exit codes are how scripts and CI know something failed.',
    },
  ],

  'types-control-flow': [
    {
      title: 'Shipping cost with a switch expression',
      prompt:
        'Write `shippingCents(Region region, int grams)`. DOMESTIC: 400 up to 500 g, otherwise 700. EUROPE: 900 plus 150 per full kilogram. WORLD: 1500 plus 200 per full 500 g. Reject non-positive weights. Use a **switch expression** with no `default` so adding a new region becomes a compile error.',
      starter: {
        lang: 'java',
        file: 'Shipping.java',
        code: `enum Region { DOMESTIC, EUROPE, WORLD }

long shippingCents(Region region, int grams) {
    // TODO
}`,
      },
      hints: [
        'A switch expression over an enum with every constant covered needs no default.',
        'Integer division gives you "full kilograms": `grams / 1000`.',
        'Validate first, then switch.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Shipping.java',
          code: `enum Region { DOMESTIC, EUROPE, WORLD }

long shippingCents(Region region, int grams) {
    if (grams <= 0) throw new IllegalArgumentException("grams must be positive");
    return switch (region) {
        case DOMESTIC -> grams <= 500 ? 400 : 700;
        case EUROPE -> 900 + (grams / 1000) * 150L;
        case WORLD -> 1500 + (grams / 500) * 200L;
    };
}`,
        },
      ],
      explanation:
        'Because the switch is exhaustive, adding ANTARCTICA to the enum breaks compilation right here, which is exactly where you want to be told.',
    },
  ],

  'oop-interfaces': [
    {
      title: 'Turn Money into a record',
      prompt:
        'Rewrite the `Money` class from this lesson as a **record** with a compact constructor. It must still reject negative amounts and non-ISO currencies, and normalise the currency to upper case. Then show that `new Money(100, "usd").equals(new Money(100, "USD"))` is true.',
      starter: {
        lang: 'java',
        file: 'Money.java',
        code: `public record Money(long cents, String currency) {
    // compact constructor + plus(Money)
}`,
      },
      hints: [
        'A compact constructor has no parameter list: `public Money { ... }`.',
        'Inside it you may reassign the parameter, for example `currency = currency.toUpperCase();`.',
        'equals and hashCode come free, and they compare the normalised values.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Money.java',
          code: `public record Money(long cents, String currency) {

    public Money {
        if (cents < 0) throw new IllegalArgumentException("amount must be >= 0");
        if (currency == null || currency.length() != 3) {
            throw new IllegalArgumentException("currency must be an ISO code");
        }
        currency = currency.toUpperCase();
    }

    public Money plus(Money other) {
        if (!currency.equals(other.currency)) {
            throw new IllegalArgumentException("currency mismatch");
        }
        return new Money(cents + other.cents, currency);
    }
}`,
        },
      ],
      explanation:
        'About thirty lines became fifteen, and equals, hashCode and toString are now correct by construction. Normalising in the compact constructor is why the two Money values compare equal.',
    },
  ],

  'collections-generics': [
    {
      title: 'Top words',
      prompt:
        'Write `topWords(String text, int n)` returning the `n` most frequent words as `"word=count"` strings, highest count first, ties broken alphabetically. Letters only, case-insensitive. Example: `topWords("the cat and the hat and the bat", 2)` gives `[the=3, and=2]`.',
      starter: {
        lang: 'java',
        file: 'Words.java',
        code: `List<String> topWords(String text, int n) {
    // TODO
}`,
      },
      hints: [
        '`text.toLowerCase().split("[^a-z]+")` splits on anything that is not a letter.',
        '`counts.merge(word, 1, Integer::sum)` counts without null checks.',
        'Sort the entry set with `comparingByValue().reversed()` then `thenComparing(comparingByKey())`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Words.java',
          code: `import java.util.*;

List<String> topWords(String text, int n) {
    var counts = new HashMap<String, Integer>();
    for (String word : text.toLowerCase().split("[^a-z]+")) {
        if (!word.isBlank()) counts.merge(word, 1, Integer::sum);
    }
    return counts.entrySet().stream()
            .sorted(Map.Entry.<String, Integer>comparingByValue().reversed()
                    .thenComparing(Map.Entry.comparingByKey()))
            .limit(n)
            .map(entry -> entry.getKey() + "=" + entry.getValue())
            .toList();
}`,
        },
      ],
      explanation:
        'HashMap.merge replaces the get/put/null-check dance, and a composed Comparator states the ordering rules in the order you would say them out loud.',
    },
  ],

  'exceptions-resources': [
    {
      title: 'Count non-blank lines safely',
      prompt:
        'Write `countNonBlank(Path path)`. Use **try-with-resources** so the file is always closed, and translate `IOException` into an `UncheckedIOException` that keeps the cause and names the path. Do not swallow anything.',
      starter: {
        lang: 'java',
        file: 'Lines.java',
        code: `long countNonBlank(Path path) {
    // TODO
}`,
      },
      hints: [
        '`Files.lines(path)` returns a Stream that must be closed.',
        'The stream is AutoCloseable, so it can go in the try header.',
        '`new UncheckedIOException(message, ioException)` preserves the cause.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Lines.java',
          code: `import java.io.*;
import java.nio.file.*;

long countNonBlank(Path path) {
    try (var lines = Files.lines(path)) {
        return lines.filter(line -> !line.isBlank()).count();
    } catch (IOException e) {
        throw new UncheckedIOException("cannot read " + path, e);
    }
}`,
        },
      ],
      explanation:
        'The stream holds a file handle, so leaking it leaks a descriptor. Wrapping with context turns a bare "NoSuchFileException" into a message you can act on at 3am.',
    },
  ],

  'streams-lambdas': [
    {
      title: 'Revenue per customer',
      prompt:
        'Given `record Order(String customer, long cents) {}` and a `List<Order>`, build a `Map<String, Long>` of total cents per customer, then find the name of the top spender. Return `"nobody"` for an empty list. No `get()` calls.',
      starter: {
        lang: 'java',
        file: 'Revenue.java',
        code: `record Order(String customer, long cents) {}

String topSpender(List<Order> orders) {
    // TODO
}`,
      },
      hints: [
        '`Collectors.groupingBy(key, Collectors.summingLong(...))` builds the totals.',
        '`max(Map.Entry.comparingByValue())` on the entry stream returns an Optional.',
        'Finish with `.map(Map.Entry::getKey).orElse("nobody")`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Revenue.java',
          code: `import java.util.*;
import java.util.stream.Collectors;

record Order(String customer, long cents) {}

String topSpender(List<Order> orders) {
    Map<String, Long> totals = orders.stream()
            .collect(Collectors.groupingBy(Order::customer,
                    Collectors.summingLong(Order::cents)));

    return totals.entrySet().stream()
            .max(Map.Entry.comparingByValue())
            .map(Map.Entry::getKey)
            .orElse("nobody");
}`,
        },
      ],
      explanation:
        'groupingBy with a downstream collector is a SQL GROUP BY in Java, and Optional.map/orElse handles the empty case without a single null check.',
    },
  ],

  concurrency: [
    {
      title: 'Fix the lost updates',
      prompt:
        'The program below starts 1,000 virtual threads that each add 1,000 to a counter. It should print 1,000,000 but usually prints less. Explain why, then fix it with a concurrency-safe counter. The pool must be closed so the main thread waits for every task.',
      starter: {
        lang: 'java',
        file: 'Race.java',
        code: `int[] count = {0};

try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
    for (int t = 0; t < 1_000; t++) {
        pool.submit(() -> {
            for (int i = 0; i < 1_000; i++) count[0]++;
        });
    }
}
System.out.println(count[0]);   // usually less than 1_000_000`,
      },
      hints: [
        '`count[0]++` is read, add, write: three steps, so two threads can read the same value.',
        'Use `LongAdder` (many writers) or `AtomicLong`.',
        'Closing an ExecutorService in try-with-resources waits for submitted tasks (Java 19+).',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Race.java',
          code: `import java.util.concurrent.*;
import java.util.concurrent.atomic.LongAdder;

var counter = new LongAdder();

try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
    for (int t = 0; t < 1_000; t++) {
        pool.submit(() -> {
            for (int i = 0; i < 1_000; i++) counter.increment();
        });
    }
}   // close() blocks until every task finishes

System.out.println(counter.sum());   // always 1000000`,
        },
      ],
      explanation:
        'Increment is a compound action, so it needs atomicity, not just visibility. LongAdder spreads contention across cells and is the right default for hot counters.',
    },
  ],

  // ----------------------------------------------------- Build tools & architecture
  'maven-gradle': [
    {
      title: 'Trace a transitive dependency',
      prompt:
        'In any Spring Boot project, find out **which dependency pulls in `jackson-databind`** and which version is used. Then add a library with `test` scope and prove it is missing from the packaged jar.',
      starter: {
        lang: 'bash',
        file: 'terminal',
        code: `./mvnw dependency:tree -Dincludes=com.fasterxml.jackson.core
# add org.assertj:assertj-core with <scope>test</scope> to pom.xml, then:
./mvnw -q package -DskipTests
# how do you list what is inside the jar?`,
      },
      hints: [
        'The tree shows the chain from your direct dependency down to jackson-databind.',
        'Jar files are zip files; there is a JDK tool that lists them.',
        'Spring Boot jars keep libraries under BOOT-INF/lib.',
      ],
      solution: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `# jackson-databind arrives through spring-boot-starter-web -> spring-boot-starter-json
./mvnw dependency:tree -Dincludes=com.fasterxml.jackson.core

./mvnw -q package -DskipTests
jar tf target/*.jar | grep 'BOOT-INF/lib' | grep -i assertj    # no output: test scope stayed out
jar tf target/*.jar | grep 'BOOT-INF/lib' | grep -i jackson-databind   # present`,
        },
      ],
      explanation:
        'The version comes from the Spring Boot BOM, not from anything you wrote. Scope is what keeps test tooling out of the artifact you ship.',
    },
  ],

  'project-structure': [
    {
      title: 'Package by feature',
      prompt:
        'This service is organised by layer. Redraw it **by feature** for two features (`orders`, `customers`), and decide where the shared exception handler and `Money` belong.',
      starter: {
        lang: 'text',
        file: 'before',
        code: `com.example.shop
  controller/  OrderController  CustomerController
  service/     OrderService     CustomerService
  repository/  OrderRepository  CustomerRepository
  model/       Order  Customer  Money
  exception/   ApiExceptionHandler`,
      },
      hints: [
        'Each feature folder should hold its own controller, service, repository and entity.',
        'Anything used by more than one feature goes in a small `common` package.',
        'Keep visibility tight: most classes in a feature can be package-private.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'after',
          code: `com.example.shop
  ShopApplication
  orders/
    OrderController  OrderService  OrderRepository  Order  OrderResponse
  customers/
    CustomerController  CustomerService  CustomerRepository  Customer
  common/
    ApiExceptionHandler  Money`,
        },
      ],
      explanation:
        'A change to orders now touches one folder, and package-private classes stop other features reaching into internals. common stays small on purpose.',
    },
  ],

  // -------------------------------------------------------------------- Spring Boot
  'di-ioc': [
    {
      title: 'Inject a Clock',
      prompt:
        'Write `GreetingService.greet(name)` returning "Good morning/afternoon/evening, name" (before 12, before 18, otherwise). It must take a `Clock` through the **constructor** so a unit test can freeze time. Write one test that proves 09:00 UTC gives "Good morning, ada".',
      starter: {
        lang: 'java',
        file: 'GreetingService.java',
        code: `@Service
class GreetingService {
    // TODO: constructor-injected Clock
    String greet(String name) {
        // TODO
    }
}`,
      },
      hints: [
        '`LocalTime.now(clock)` reads the time from the injected clock.',
        '`Clock.fixed(Instant.parse("2026-01-01T09:00:00Z"), ZoneOffset.UTC)` freezes it.',
        'No Spring context is needed in the test: just `new GreetingService(clock)`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'GreetingService.java',
          code: `@Service
class GreetingService {
    private final Clock clock;

    GreetingService(Clock clock) { this.clock = clock; }

    String greet(String name) {
        int hour = LocalTime.now(clock).getHour();
        String part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
        return "Good " + part + ", " + name;
    }
}`,
        },
        {
          lang: 'java',
          file: 'GreetingServiceTest.java',
          code: `class GreetingServiceTest {
    @Test
    void greets_in_the_morning() {
        var clock = Clock.fixed(Instant.parse("2026-01-01T09:00:00Z"), ZoneOffset.UTC);
        var service = new GreetingService(clock);

        assertThat(service.greet("ada")).isEqualTo("Good morning, ada");
    }
}`,
        },
      ],
      explanation:
        'Because dependencies arrive through the constructor, the class is a plain Java object in tests. Remember to expose a Clock bean (Clock.systemUTC()) for production.',
    },
  ],

  'rest-api': [
    {
      title: 'Create with 201 and Location',
      prompt:
        'Build `POST /api/notes` (body `{"text": "..."}`) and `GET /api/notes/{id}`. Validate that text is not blank and at most 200 characters. POST must return **201 with a Location header** and the created note; GET returns **404** for an unknown id. Store notes in memory.',
      starter: {
        lang: 'java',
        file: 'notes/NoteController.java',
        code: `record CreateNote(String text) {}
record Note(long id, String text) {}

@RestController
@RequestMapping("/api/notes")
class NoteController {
    // TODO
}`,
      },
      hints: [
        'Add `spring-boot-starter-validation`, then annotate the record component with `@NotBlank @Size(max = 200)` and the parameter with `@Valid`.',
        '`ResponseEntity.created(uri).body(note)` sets 201 and Location together.',
        'A `ConcurrentHashMap` plus an `AtomicLong` is a thread-safe in-memory store.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'notes/NoteController.java',
          code: `record CreateNote(@NotBlank @Size(max = 200) String text) {}
record Note(long id, String text) {}

@RestController
@RequestMapping("/api/notes")
class NoteController {
    private final Map<Long, Note> notes = new ConcurrentHashMap<>();
    private final AtomicLong nextId = new AtomicLong();

    @PostMapping
    ResponseEntity<Note> create(@Valid @RequestBody CreateNote request,
                                UriComponentsBuilder uris) {
        var note = new Note(nextId.incrementAndGet(), request.text());
        notes.put(note.id(), note);
        var location = uris.path("/api/notes/{id}").buildAndExpand(note.id()).toUri();
        return ResponseEntity.created(location).body(note);
    }

    @GetMapping("/{id}")
    ResponseEntity<Note> byId(@PathVariable long id) {
        var note = notes.get(id);
        return note == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(note);
    }
}`,
        },
      ],
      explanation:
        'The controller owns HTTP (status, headers, validation); the map stands in for a repository. Note the store is thread-safe because the controller is a singleton.',
    },
  ],

  'validation-errors': [
    {
      title: 'Map a duplicate to 409',
      prompt:
        'Add a handler to the `@RestControllerAdvice` so a unique-constraint violation returns a **409 Problem Detail** with title "Conflict" instead of a 500. Do not leak the SQL or constraint name to the client; log it instead.',
      starter: {
        lang: 'java',
        file: 'common/ApiExceptionHandler.java',
        code: `@RestControllerAdvice
class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    // TODO: DataIntegrityViolationException -> 409
}`,
      },
      hints: [
        'Spring translates the JDBC error to `DataIntegrityViolationException`.',
        '`ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "...")` builds the body.',
        'Log the exception, but give the client a generic detail message.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'common/ApiExceptionHandler.java',
          code: `@ExceptionHandler(DataIntegrityViolationException.class)
ProblemDetail conflict(DataIntegrityViolationException ex) {
    log.warn("data integrity violation", ex);
    var problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
            "The resource conflicts with existing data.");
    problem.setTitle("Conflict");
    return problem;
}`,
        },
      ],
      explanation:
        'A duplicate is an expected outcome, so it is a 4xx. Keeping the constraint name in the log but out of the response avoids leaking schema details.',
    },
  ],

  'config-profiles': [
    {
      title: 'Typed, validated properties',
      prompt:
        'Create `GreetingProperties` bound to the prefix `greeting` with `prefix` (not blank) and `maxLength` (at least 1). Set them in `application.yml`, then override `maxLength` with an **environment variable** and prove an invalid value (0) stops the app at startup.',
      starter: {
        lang: 'java',
        file: 'GreetingProperties.java',
        code: `// TODO: @ConfigurationProperties record with validation
// application.yml:
// greeting:
//   prefix: Hello
//   max-length: 20`,
      },
      hints: [
        'Records work with `@ConfigurationProperties`; add `@Validated` and constraints on the components.',
        'Register it with `@ConfigurationPropertiesScan` on the application class.',
        'For environment variables Spring drops dashes: `greeting.max-length` is `GREETING_MAXLENGTH`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'GreetingProperties.java',
          code: `@ConfigurationProperties(prefix = "greeting")
@Validated
public record GreetingProperties(@NotBlank String prefix, @Min(1) int maxLength) {}`,
        },
        {
          lang: 'bash',
          file: 'terminal',
          code: `./mvnw spring-boot:run                              # starts normally
GREETING_MAXLENGTH=0 ./mvnw spring-boot:run         # fails: Binding to target failed ... must be greater than or equal to 1`,
        },
      ],
      explanation:
        'Misconfiguration is caught at startup, not on the first unlucky request. Environment variables beat application.yml, which is exactly how containers override config.',
    },
  ],

  // ------------------------------------------------------------ Data & persistence
  'sql-indexes': [
    {
      title: 'Design the right index',
      prompt:
        'This query is slow on a 50-million-row table. Write **one** index that serves it, explain the column order, and say what `EXPLAIN ANALYZE` should show before and after.',
      starter: {
        lang: 'sql',
        file: 'query.sql',
        code: `SELECT id, created_at
FROM events
WHERE user_id = 42
  AND kind = 'login'
ORDER BY created_at DESC
LIMIT 10;`,
      },
      hints: [
        'Equality columns go first; the ORDER BY column goes last.',
        'An index that already delivers rows in created_at order lets the database skip the sort.',
        'Before: Seq Scan plus Sort. After: an Index Scan with no separate Sort node and a tiny actual time.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'index.sql',
          code: `CREATE INDEX idx_events_user_kind_time
    ON events (user_id, kind, created_at DESC);

EXPLAIN ANALYZE
SELECT id, created_at FROM events
WHERE user_id = 42 AND kind = 'login'
ORDER BY created_at DESC LIMIT 10;
-- expect: Index Scan using idx_events_user_kind_time, no Sort node`,
        },
      ],
      explanation:
        'user_id and kind narrow to one slice of the index, and created_at DESC means the first ten entries of that slice are the answer. Reversing the order would break that.',
    },
  ],

  'jpa-n-plus-one': [
    {
      title: 'Find and fix an N+1',
      prompt:
        'The loop below runs one query for the orders plus one per order for its customer. Turn on Hibernate statistics or SQL logging to **count the queries**, then fix it twice: once with a fetch join and once with `@EntityGraph`.',
      starter: {
        lang: 'java',
        file: 'OrderReport.java',
        code: `List<Order> orders = repository.findAll();
for (Order order : orders) {
    System.out.println(order.getCustomer().getName());   // query per order
}`,
      },
      hints: [
        'Set `spring.jpa.properties.hibernate.generate_statistics=true` and watch the statement count.',
        'A `@Query` with `join fetch o.customer` loads both in one SQL join.',
        '`@EntityGraph(attributePaths = "customer")` on a repository method does the same without writing JPQL.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'OrderRepository.java',
          code: `public interface OrderRepository extends JpaRepository<Order, Long> {

    @Query("select o from Order o join fetch o.customer")
    List<Order> findAllWithCustomer();

    @EntityGraph(attributePaths = "customer")
    List<Order> findByStatus(Status status);
}`,
        },
      ],
      explanation:
        'Both approaches ask the database for the join up front, so 101 queries become 1. Measure before and after; do not trust that you fixed it.',
    },
  ],

  transactions: [
    {
      title: 'Survive a lost update',
      prompt:
        'Two requests reserve the last unit of stock at the same time. Add optimistic locking to `Stock`, then write `reserveWithRetry` that retries up to three times when the version check fails. The retry must be **outside** the transaction.',
      starter: {
        lang: 'java',
        file: 'inventory/StockService.java',
        code: `@Service
class StockService {
    private final StockRepository stocks;
    private final TransactionTemplate tx;

    void reserveWithRetry(long skuId, int units) {
        // TODO
    }
}`,
      },
      hints: [
        'Add a `@Version private long version;` field to the entity.',
        'A failed version check surfaces as `ObjectOptimisticLockingFailureException`.',
        'Use `tx.executeWithoutResult(...)` inside a loop so each attempt gets a fresh transaction.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'inventory/StockService.java',
          code: `@Service
class StockService {
    private final StockRepository stocks;
    private final TransactionTemplate tx;

    StockService(StockRepository stocks, TransactionTemplate tx) {
        this.stocks = stocks;
        this.tx = tx;
    }

    void reserveWithRetry(long skuId, int units) {
        for (int attempt = 1; ; attempt++) {
            try {
                tx.executeWithoutResult(status -> {
                    var stock = stocks.findById(skuId).orElseThrow();
                    stock.reserve(units);      // dirty checking flushes on commit
                });
                return;
            } catch (ObjectOptimisticLockingFailureException e) {
                if (attempt == 3) throw e;
            }
        }
    }
}`,
        },
      ],
      explanation:
        'The losing writer fails its UPDATE ... WHERE version = ? and rolls back; the retry re-reads fresh data. Retrying inside the same transaction would just reuse the stale state.',
    },
  ],

  migrations: [
    {
      title: 'Rename a column without downtime',
      prompt:
        'The `customers.name` column must become `full_name` during a rolling deploy. Write the **three migrations** (expand, batched backfill, contract) and say which application release goes out between them.',
      starter: {
        lang: 'sql',
        file: 'db/migration',
        code: `-- V5__expand.sql
-- V6__backfill.sql
-- V7__contract.sql`,
      },
      hints: [
        'Expand adds the new nullable column; it must not break the old code.',
        'Backfill in batches of a few thousand rows, repeated until zero rows change.',
        'Contract only runs after no running version reads the old column.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'db/migration',
          code: `-- V5__expand.sql   (release N: code writes BOTH columns, reads the old one)
ALTER TABLE customers ADD COLUMN full_name text;

-- V6__backfill.sql (run repeatedly as a job until it updates 0 rows)
UPDATE customers SET full_name = name
WHERE id IN (
    SELECT id FROM customers WHERE full_name IS NULL ORDER BY id LIMIT 5000
);

-- release N+1: code reads and writes full_name only

-- V7__contract.sql (release N+2, after N is fully gone)
ALTER TABLE customers DROP COLUMN name;`,
        },
      ],
      explanation:
        'Every step is compatible with the code running at that moment, so a rolling deploy never sees a schema it cannot handle. A direct RENAME would break the old pods instantly.',
    },
  ],

  // ----------------------------------------------------------------------- Testing
  'unit-junit': [
    {
      title: 'Boundary tests for a discount',
      prompt:
        'Implement `DiscountPolicy.percentOff(int units)`: 100 or more units gets 20%, 10 or more gets 10%, otherwise 0. Reject non-positive units. Write a **parameterised** test for the boundaries (1, 9, 10, 99, 100) and one test for the rejection.',
      starter: {
        lang: 'java',
        file: 'DiscountPolicyTest.java',
        code: `class DiscountPolicy {
    int percentOff(int units) {
        // TODO
    }
}

class DiscountPolicyTest {
    // TODO
}`,
      },
      hints: [
        'Test both sides of each boundary: 9 and 10, 99 and 100.',
        '`@CsvSource({"1,0", "9,0"})` feeds rows to a `@ParameterizedTest`.',
        '`assertThatThrownBy(() -> ...).isInstanceOf(IllegalArgumentException.class)`.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'DiscountPolicyTest.java',
          code: `class DiscountPolicy {
    int percentOff(int units) {
        if (units <= 0) throw new IllegalArgumentException("units must be positive");
        if (units >= 100) return 20;
        if (units >= 10) return 10;
        return 0;
    }
}

class DiscountPolicyTest {
    private final DiscountPolicy policy = new DiscountPolicy();

    @ParameterizedTest(name = "{0} units -> {1}% off")
    @CsvSource({"1,0", "9,0", "10,10", "99,10", "100,20"})
    void bulk_discount_boundaries(int units, int expectedPercent) {
        assertThat(policy.percentOff(units)).isEqualTo(expectedPercent);
    }

    @Test
    void rejects_non_positive_units() {
        assertThatThrownBy(() -> policy.percentOff(0))
                .isInstanceOf(IllegalArgumentException.class);
    }
}`,
        },
      ],
      explanation:
        'Bugs cluster at boundaries, so the five rows cover every branch edge. The display name turns a failure into a sentence you can read in the report.',
    },
  ],

  'integration-testcontainers': [
    {
      title: 'Prove the unique constraint',
      prompt:
        'Write an integration test showing that saving two customers with the **same email** fails. Use a real Postgres via Testcontainers and `@ServiceConnection`. Remember the constraint has to exist in a migration, not just in your head.',
      starter: {
        lang: 'java',
        file: 'CustomerRepositoryIT.java',
        code: `// TODO: container, repository, test
// V2__customer_email_unique.sql:
// ALTER TABLE customers ADD CONSTRAINT customers_email_key UNIQUE (email);`,
      },
      hints: [
        'Use `saveAndFlush`; a plain `save` may not hit the database until commit.',
        'The expected exception is `DataIntegrityViolationException`.',
        'Name the file `*IT` so Failsafe runs it and Surefire does not.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'CustomerRepositoryIT.java',
          code: `@SpringBootTest
@Testcontainers
class CustomerRepositoryIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired CustomerRepository customers;

    @Test
    void rejects_duplicate_email() {
        customers.saveAndFlush(new Customer("ada@example.com"));

        assertThatThrownBy(() -> customers.saveAndFlush(new Customer("ada@example.com")))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}`,
        },
      ],
      explanation:
        'Only a real database enforces the constraint the way production does. H2 would pass here too, which is why this is not an H2 test.',
    },
  ],

  'test-strategy': [
    {
      title: 'Pick the cheapest test level',
      prompt:
        'For each bug below choose the **cheapest** test level that would have caught it: unit, web slice (`@WebMvcTest`), integration (Testcontainers), contract, end-to-end, or load test. One sentence of reasoning each.',
      starter: {
        lang: 'text',
        file: 'bugs.txt',
        code: `1. Bulk discount rounds the wrong way
2. A date-range query returns rows from the wrong day
3. Controller returns 200 instead of 201 on create
4. Service B renames a JSON field and Service A breaks
5. Checkout button does nothing after a frontend deploy
6. p95 latency triples at 200 requests per second`,
      },
      hints: [
        'Pure logic with no I/O is a unit test.',
        'If a real database or HTTP layer is needed to see the bug, go one level up.',
        'Capacity and latency under concurrency can only be seen with load.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `1. Unit              - pure arithmetic, no collaborators
2. Integration       - needs real SQL and a real timestamp type
3. Web slice         - status codes live in the MVC layer, no database needed
4. Contract          - the break is between two services, not inside one
5. End-to-end        - only a browser journey exercises the real UI
6. Load test         - behaviour under concurrency cannot be unit tested`,
        },
      ],
      explanation:
        'Choosing the lowest level that can see the bug keeps the suite fast. Moving a check up the pyramid should be a decision, not a habit.',
    },
  ],

  // ----------------------------------------------------------- Production backend
  'security-jwt': [
    {
      title: 'Close the IDOR hole',
      prompt:
        'This endpoint lets any authenticated user read any order by changing the id in the URL. Fix it so a user can only read **their own** orders, and decide whether a foreign order should return 403 or 404.',
      starter: {
        lang: 'java',
        file: 'orders/OrderService.java',
        code: `OrderResponse find(long id) {
    var order = orders.findById(id)
            .orElseThrow(() -> new OrderNotFoundException(id));
    return OrderResponse.from(order);
}`,
      },
      hints: [
        'The owner comes from the token subject, never from a request parameter.',
        'Push the ownership check into the query: `findByIdAndCustomerId(id, userId)`.',
        'Returning 403 confirms the order exists; 404 reveals nothing.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'orders/OrderService.java',
          code: `// repository
Optional<Order> findByIdAndCustomerId(long id, String customerId);

// service
OrderResponse find(long id, String userId) {
    var order = orders.findByIdAndCustomerId(id, userId)
            .orElseThrow(() -> new OrderNotFoundException(id));   // 404 for foreign orders too
    return OrderResponse.from(order);
}

// controller
@GetMapping("/{id}")
OrderResponse byId(@PathVariable long id, JwtAuthenticationToken auth) {
    return service.find(id, auth.getToken().getSubject());
}`,
        },
      ],
      explanation:
        'Putting the owner into the WHERE clause makes the unsafe version impossible to write. Treating "not yours" as "not found" also prevents id enumeration.',
    },
  ],

  caching: [
    {
      title: 'Stop the stampede',
      prompt:
        'When a hot product key expires, hundreds of requests hit the database at once. Change `find` so only **one** request reloads while the others briefly wait and re-check the cache. Use Redis `SET NX` through `setIfAbsent`, and always release the lock.',
      starter: {
        lang: 'java',
        file: 'catalog/CatalogService.java',
        code: `ProductView find(long id) throws Exception {
    String key = "catalog:product:" + id + ":v3";
    String cached = redis.opsForValue().get(key);
    if (cached != null) return json.readValue(cached, ProductView.class);

    var view = ProductView.from(products.findById(id).orElseThrow(() -> new ProductNotFound(id)));
    redis.opsForValue().set(key, json.writeValueAsString(view), TTL);
    return view;
}`,
      },
      hints: [
        '`redis.opsForValue().setIfAbsent(lockKey, "1", Duration.ofSeconds(3))` is SET NX PX.',
        'Losers should sleep briefly and loop back to the cache read, with a bounded number of tries.',
        'Release the lock in a `finally` block, and add random jitter to the TTL so keys do not all expire together.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'catalog/CatalogService.java',
          code: `ProductView find(long id) throws Exception {
    String key = "catalog:product:" + id + ":v3";
    String lockKey = "lock:" + key;

    for (int attempt = 0; attempt < 5; attempt++) {
        String cached = redis.opsForValue().get(key);
        if (cached != null) return json.readValue(cached, ProductView.class);

        Boolean won = redis.opsForValue().setIfAbsent(lockKey, "1", Duration.ofSeconds(3));
        if (Boolean.TRUE.equals(won)) {
            try {
                var view = load(id);
                var ttl = TTL.plusSeconds(ThreadLocalRandom.current().nextInt(60));
                redis.opsForValue().set(key, json.writeValueAsString(view), ttl);
                return view;
            } finally {
                redis.delete(lockKey);
            }
        }
        Thread.sleep(50);          // someone else is loading; check the cache again
    }
    return load(id);               // give up waiting rather than failing the request
}

private ProductView load(long id) {
    return ProductView.from(products.findById(id).orElseThrow(() -> new ProductNotFound(id)));
}`,
        },
      ],
      explanation:
        'One loader repopulates the cache while everyone else waits a few milliseconds. The lock has its own short TTL so a crashed loader cannot block the key forever.',
    },
  ],

  'messaging-kafka': [
    {
      title: 'An idempotent consumer table',
      prompt:
        'Create the `processed_events` table and implement `markIfNew(eventId)` so it returns **true only the first time** an id is seen, even when two consumers race. It must run inside the same transaction as the business change.',
      starter: {
        lang: 'java',
        file: 'billing/ProcessedEvents.java',
        code: `@Repository
class ProcessedEvents {
    private final JdbcClient jdbc;

    boolean markIfNew(String eventId) {
        // TODO
    }
}`,
      },
      hints: [
        'A primary key on `event_id` is what makes duplicates impossible.',
        'Postgres: `INSERT ... ON CONFLICT DO NOTHING`.',
        '`update()` returns the number of rows inserted: 1 for new, 0 for a duplicate.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'V8__processed_events.sql',
          code: `CREATE TABLE processed_events (
    event_id     text PRIMARY KEY,
    processed_at timestamptz NOT NULL DEFAULT now()
);`,
        },
        {
          lang: 'java',
          file: 'billing/ProcessedEvents.java',
          code: `@Repository
class ProcessedEvents {
    private final JdbcClient jdbc;

    ProcessedEvents(JdbcClient jdbc) { this.jdbc = jdbc; }

    boolean markIfNew(String eventId) {
        return jdbc.sql("""
                INSERT INTO processed_events (event_id) VALUES (:id)
                ON CONFLICT DO NOTHING
                """)
                .param("id", eventId)
                .update() == 1;
    }
}`,
        },
      ],
      explanation:
        'The database arbitrates the race, not your code. Because the insert shares the business transaction, a rollback also un-marks the event so the retry is processed.',
    },
  ],

  observability: [
    {
      title: 'A tagged failure counter',
      prompt:
        'Count failed orders **by reason** with Micrometer, then write the PromQL query that shows the failure rate per reason over five minutes. Explain why `reason` must never be a user id or a free-text message.',
      starter: {
        lang: 'java',
        file: 'orders/OrderMetrics.java',
        code: `enum FailureReason { PAYMENT_DECLINED, OUT_OF_STOCK, TIMEOUT }

void recordFailure(FailureReason reason) {
    // TODO
}`,
      },
      hints: [
        '`Counter.builder(name).tag("reason", value).register(registry)` creates one series per tag value.',
        'Micrometer exports `orders.failed` to Prometheus as `orders_failed_total`.',
        'Every distinct tag value is a new time series stored forever.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'orders/OrderMetrics.java',
          code: `void recordFailure(FailureReason reason) {
    Counter.builder("orders.failed")
            .tag("reason", reason.name().toLowerCase())
            .register(registry)
            .increment();
}`,
        },
        {
          lang: 'text',
          file: 'PromQL',
          code: `sum by (reason) (rate(orders_failed_total[5m]))`,
        },
      ],
      explanation:
        'An enum has a handful of values, so the series count stays small. A user id or message would create millions of series and take down the metrics store.',
    },
  ],

  'docker-deploy': [
    {
      title: 'Ship a non-root image',
      prompt:
        'Build the multi-stage Dockerfile from this lesson for one of your projects, then **prove** three things from the command line: the container runs as UID 1001, the image does not contain Maven or the JDK compiler, and the app logs a clean shutdown on `docker stop`.',
      starter: {
        lang: 'bash',
        file: 'terminal',
        code: `docker build -t shop:dev .
# 1. which user does it run as?
# 2. is javac in the image?
# 3. does it shut down gracefully?`,
      },
      hints: [
        'Override the entrypoint to run a one-off command: `docker run --rm --entrypoint id shop:dev -u`.',
        'Ask for javac the same way with `--entrypoint which`.',
        'Run detached, then `docker stop` and read `docker logs` for the shutdown messages.',
      ],
      solution: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `docker build -t shop:dev .

docker run --rm --entrypoint id shop:dev -u          # 1001
docker run --rm --entrypoint which shop:dev javac    # no output, exit code 1 (JRE only)

docker run -d --name shop -p 8080:8080 shop:dev
docker stop shop            # sends SIGTERM, waits up to 10s by default
docker logs shop | tail     # look for "Commencing graceful shutdown"`,
        },
      ],
      explanation:
        'A JRE-only final stage plus a non-root user shrinks both the image and the blast radius. SIGTERM reaching the JVM is what makes graceful shutdown possible.',
    },
  ],

  // ------------------------------------------------------------------ System design
  'scaling-load-balancing': [
    {
      title: 'Size a service on paper',
      prompt:
        'A product has **5 million daily active users**, each making about **30 requests a day**. Peak traffic is roughly 8 times the average. One instance handles about **500 requests per second**. Work out the average and peak rps, the instance count, and how many you would actually run.',
      starter: {
        lang: 'text',
        file: 'capacity.txt',
        code: `requests per day      = ?
average rps           = ?
peak rps              = ?
instances for peak    = ?
instances to run      = ? (and why)`,
      },
      hints: [
        'There are 86,400 seconds in a day.',
        'Divide peak rps by the per-instance capacity and round up.',
        'Never run exactly at capacity: add at least one spare for failures and deploys.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'capacity.txt',
          code: `requests per day      = 5,000,000 x 30      = 150,000,000
average rps           = 150,000,000 / 86,400 = ~1,736
peak rps              = 1,736 x 8            = ~13,900
instances for peak    = 13,900 / 500         = 27.8 -> 28
instances to run      = ~30  (N+2: one for a failure, one for a rolling deploy)

Then check the database: ~14k rps of reads needs a cache and replicas long
before it needs more app instances.`,
        },
      ],
      explanation:
        'Back-of-envelope math takes two minutes and tells you the database, not the app tier, is the real constraint. That is the conclusion an interviewer or an architect is looking for.',
    },
  ],

  consistency: [
    {
      title: 'Choose R and W',
      prompt:
        'You have **N = 5** replicas. Pick `(R, W)` for each need, and check that `R + W > N` where strong consistency is required: (a) reads must be as fast as possible but still strongly consistent, (b) writes must be as fast as possible but reads still strongly consistent, (c) a balanced setup that keeps working with **two nodes down**.',
      starter: {
        lang: 'text',
        file: 'quorum.txt',
        code: `(a) fast reads      R=?  W=?
(b) fast writes     R=?  W=?
(c) survive 2 down  R=?  W=?`,
      },
      hints: [
        'Strong consistency needs the read set and write set to overlap: R + W > N.',
        'The smallest R is 1, which forces W to be N.',
        'With two nodes down only three are reachable, so both R and W must be at most 3.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'quorum.txt',
          code: `(a) fast reads      R=1  W=5   (1 + 5 = 6 > 5)   but one dead node blocks every write
(b) fast writes     R=5  W=1   (5 + 1 = 6 > 5)   but one dead node blocks every read
(c) survive 2 down  R=3  W=3   (3 + 3 = 6 > 5)   three nodes are still reachable`,
        },
      ],
      explanation:
        'Every setting that is strongly consistent costs availability somewhere. Majority quorums (3 of 5) are the common compromise because they tolerate the most failures on both sides.',
    },
  ],

  'partitioning-idempotency': [
    {
      title: 'An idempotency-key table',
      prompt:
        'Design the table and the request flow for `Idempotency-Key`. Cover: first request, retry with the same body, same key with a **different** body, and two identical requests arriving at once.',
      starter: {
        lang: 'sql',
        file: 'idempotency.sql',
        code: `CREATE TABLE idempotency_keys (
    -- TODO columns and key
);`,
      },
      hints: [
        'Scope the key per customer so tenants cannot collide.',
        'Store a hash of the request body so you can detect a changed payload.',
        'Insert first and let the unique key decide who processes; losers wait or return the stored response.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'idempotency.sql',
          code: `CREATE TABLE idempotency_keys (
    customer_id     uuid        NOT NULL,
    key             text        NOT NULL,
    request_hash    text        NOT NULL,
    response_status int,
    response_body   jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, key)
);`,
        },
        {
          lang: 'text',
          file: 'flow',
          code: `1. INSERT (customer, key, hash) ... ON CONFLICT DO NOTHING
2. inserted a row     -> you own it: process, then UPDATE response_status/body, return it
3. conflict, same hash, response stored   -> return the stored response
4. conflict, same hash, no response yet   -> request in flight: wait briefly or return 409
5. conflict, different hash               -> 422/409: key reused with another body
6. delete rows older than 24h`,
        },
      ],
      explanation:
        'The primary key turns "two identical requests at once" into a database decision rather than a race in your code. The stored hash is what catches a client bug that reuses a key.',
    },
  ],

  resilience: [
    {
      title: 'Build a token bucket',
      prompt:
        'Implement `TokenBucket(capacity, refillPerSecond, clock)` with a thread-safe `tryAcquire()`. Inject the clock as a `LongSupplier` of nanoseconds so you can test without sleeping. Test: capacity 2 and 1 token per second allows two calls, rejects the third, and allows one again after one second.',
      starter: {
        lang: 'java',
        file: 'TokenBucket.java',
        code: `public final class TokenBucket {
    public TokenBucket(long capacity, double refillPerSecond, LongSupplier nanoClock) {
        // TODO
    }

    public synchronized boolean tryAcquire() {
        // TODO
    }
}`,
      },
      hints: [
        'On each call, add tokens for the elapsed time, capped at capacity.',
        'Take a token only if at least one is available.',
        'In the test, use a `long[] now = {0}` and `() -> now[0]` as the clock, then advance it by 1_000_000_000L.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'TokenBucket.java',
          code: `import java.util.function.LongSupplier;

public final class TokenBucket {
    private final long capacity;
    private final double refillPerNano;
    private final LongSupplier nanoClock;
    private double tokens;
    private long lastRefill;

    public TokenBucket(long capacity, double refillPerSecond, LongSupplier nanoClock) {
        this.capacity = capacity;
        this.refillPerNano = refillPerSecond / 1_000_000_000.0;
        this.nanoClock = nanoClock;
        this.tokens = capacity;
        this.lastRefill = nanoClock.getAsLong();
    }

    public synchronized boolean tryAcquire() {
        long now = nanoClock.getAsLong();
        tokens = Math.min(capacity, tokens + (now - lastRefill) * refillPerNano);
        lastRefill = now;
        if (tokens >= 1) {
            tokens -= 1;
            return true;
        }
        return false;
    }
}`,
        },
        {
          lang: 'java',
          file: 'TokenBucketTest.java',
          code: `class TokenBucketTest {
    @Test
    void allows_a_burst_then_refills() {
        long[] now = {0};
        var bucket = new TokenBucket(2, 1.0, () -> now[0]);

        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isFalse();

        now[0] += 1_000_000_000L;          // one second later
        assertThat(bucket.tryAcquire()).isTrue();
    }
}`,
        },
      ],
      explanation:
        'Capacity is the burst size and the refill rate is the sustained rate. Injecting the clock keeps the test instant and deterministic, the same trick as the Clock bean earlier.',
    },
  ],

  // ------------------------------------------------------------------ New lessons
  'java-time': [
    {
      title: 'Same time tomorrow, across a clock change',
      prompt:
        'Write `nextDayReminder(ZonedDateTime start)` returning the same **local time** on the next day, and `tokenExpiry(ZonedDateTime start)` returning exactly **24 elapsed hours** later. Check both with `2026-03-28T12:00` in `Europe/Berlin`, the day before clocks jump forward, and explain why the results differ.',
      starter: {
        lang: 'java',
        file: 'Reminders.java',
        code: `ZonedDateTime nextDayReminder(ZonedDateTime start) {
    // TODO: same local clock time tomorrow
}

ZonedDateTime tokenExpiry(ZonedDateTime start) {
    // TODO: exactly 24 hours of elapsed time
}`,
      },
      hints: [
        '`plusDays` works on the calendar and keeps the local time.',
        '`plus(Duration.ofHours(24))` adds elapsed time, whatever the clock says.',
        'Berlin moves from +01:00 to +02:00 on 2026-03-29, so one of the two results shifts by an hour.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Reminders.java',
          code: `ZonedDateTime nextDayReminder(ZonedDateTime start) {
    return start.plusDays(1);
}

ZonedDateTime tokenExpiry(ZonedDateTime start) {
    return start.plus(Duration.ofHours(24));
}

// ZoneId berlin = ZoneId.of("Europe/Berlin");
// var start = ZonedDateTime.of(2026, 3, 28, 12, 0, 0, 0, berlin);
// nextDayReminder(start) -> 2026-03-29T12:00+02:00
// tokenExpiry(start)     -> 2026-03-29T13:00+02:00`,
        },
      ],
      explanation:
        'Both are correct for their purpose. A reminder follows the wall clock, a token follows elapsed time, and on the night clocks change those two ideas disagree by an hour.',
    },
  ],

  'jvm-memory-gc': [
    {
      title: 'Find and bound the leak',
      prompt:
        'Run the program below with `-Xmx64m -XX:+HeapDumpOnOutOfMemoryError`. It should die with `OutOfMemoryError`. While it runs, use `jcmd <pid> GC.class_histogram` to see what dominates the heap. Then change it so it keeps only the **last 20** buffers and runs indefinitely.',
      starter: {
        lang: 'java',
        file: 'Leak.java',
        code: `import java.util.*;

public class Leak {
    private static final List<byte[]> HOLD = new ArrayList<>();

    public static void main(String[] args) throws Exception {
        for (int i = 0; ; i++) {
            HOLD.add(new byte[1_000_000]);
            if (i % 10 == 0) System.out.println(i + " MB held");
            Thread.sleep(20);
        }
    }
}`,
      },
      hints: [
        'The histogram will be dominated by `[B`, which is `byte[]`.',
        'Everything in the static list stays reachable, so nothing is ever collected.',
        'A bounded queue: add to the end and remove from the front once it has more than 20 entries.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Leak.java',
          code: `import java.util.*;

public class Leak {
    private static final int MAX = 20;
    private static final Deque<byte[]> WINDOW = new ArrayDeque<>();

    public static void main(String[] args) throws Exception {
        for (int i = 0; ; i++) {
            WINDOW.addLast(new byte[1_000_000]);
            if (WINDOW.size() > MAX) WINDOW.removeFirst();   // old buffers become unreachable
            if (i % 10 == 0) System.out.println(i + " buffers created, " + WINDOW.size() + " held");
            Thread.sleep(20);
        }
    }
}`,
        },
        {
          lang: 'bash',
          file: 'terminal',
          code: `javac Leak.java
java -Xmx64m -XX:+HeapDumpOnOutOfMemoryError Leak     # original version: OutOfMemoryError
jcmd -l
jcmd <pid> GC.class_histogram | head`,
        },
      ],
      explanation:
        'Capping the structure makes old buffers unreachable so the collector can reclaim them. For a shared cache use a library such as Caffeine, or a synchronised LinkedHashMap with removeEldestEntry.',
    },
  ],

  'entity-mapping': [
    {
      title: 'Model posts and comments',
      prompt:
        'Map a `Post` that owns many `Comment`s. Requirements: generated id; `PostStatus` stored as a string; `createdAt` as `Instant`; comments cascade and are removed when taken off the post; the comment holds the foreign key `post_id`; adding a comment through `post.addComment(...)` keeps both sides in sync; every to-one association is lazy.',
      starter: {
        lang: 'java',
        file: 'blog/Post.java',
        code: `enum PostStatus { DRAFT, PUBLISHED }

// TODO: Post and Comment entities`,
      },
      hints: [
        'The collection on Post is the inverse side: `mappedBy = "post"`.',
        'Comment owns the foreign key with `@ManyToOne(fetch = LAZY)` and `@JoinColumn(name = "post_id")`.',
        '`cascade = ALL` and `orphanRemoval = true` on the collection; a helper that sets both sides.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'blog/Post.java',
          code: `enum PostStatus { DRAFT, PUBLISHED }

@Entity
@Table(name = "posts")
public class Post {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PostStatus status = PostStatus.DRAFT;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @OneToMany(mappedBy = "post", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Comment> comments = new ArrayList<>();

    protected Post() {}

    public Post(String title) { this.title = title; }

    public void addComment(Comment comment) {
        comments.add(comment);
        comment.setPost(this);
    }
}

@Entity
@Table(name = "comments")
public class Comment {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "post_id")
    private Post post;

    @Column(nullable = false)
    private String body;

    protected Comment() {}

    public Comment(String body) { this.body = body; }

    void setPost(Post post) { this.post = post; }
}`,
        },
      ],
      explanation:
        'Comment owns the foreign key, so setPost is what actually persists the link. Cascading from Post to Comment is safe because comments live and die with their post.',
    },
  ],

  'mockmvc-slices': [
    {
      title: 'A slice test for the notes API',
      prompt:
        'Write a `@WebMvcTest` for the `NoteController` from the REST lesson. Test that POST returns **201** with a `Location` header ending in `/api/notes/1` and the created JSON, and that a blank text returns **400**.',
      starter: {
        lang: 'java',
        file: 'notes/NoteControllerTest.java',
        code: `@WebMvcTest(NoteController.class)
class NoteControllerTest {
    @Autowired MockMvc mvc;

    // TODO: two tests
}`,
      },
      hints: [
        '`post("/api/notes").contentType(MediaType.APPLICATION_JSON).content(...)` builds the request.',
        '`header().string("Location", endsWith("/api/notes/1"))` checks the header (static import `endsWith` from Hamcrest).',
        'A Java text block avoids escaping the quotes inside the JSON body.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'notes/NoteControllerTest.java',
          code: `@WebMvcTest(NoteController.class)
class NoteControllerTest {
    @Autowired MockMvc mvc;

    @Test
    void create_returns_201_with_location() throws Exception {
        mvc.perform(post("/api/notes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"text":"buy milk"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", endsWith("/api/notes/1")))
                .andExpect(jsonPath("$.text").value("buy milk"));
    }

    @Test
    void blank_text_is_rejected() throws Exception {
        mvc.perform(post("/api/notes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"text":"   "}
                                """))
                .andExpect(status().isBadRequest());
    }
}`,
        },
      ],
      explanation:
        'The controller holds its own in-memory store, so no service mock is needed here. Each test pins one part of the contract: the success shape and the validation failure.',
    },
  ],

  'design-url-shortener': [
    {
      title: 'How long should the code be?',
      prompt:
        'A larger service creates **1 billion links a year** and keeps them for **10 years**. What is the **minimum** base62 code length that can hold them all, and what length would you actually choose if you generate codes at random and retry on collisions? Show the arithmetic.',
      starter: {
        lang: 'text',
        file: 'key-length.txt',
        code: `total links        = ?
62^5, 62^6, 62^7   = ?
minimum length     = ?
chosen length      = ?  (why)`,
      },
      hints: [
        'Total links over ten years is 10 billion.',
        '62^6 is about 56.8 billion and 62^7 is about 3.5 trillion.',
        'With random codes the collision chance at the end is roughly used / total space.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'key-length.txt',
          code: `total links        = 1,000,000,000 x 10 = 10,000,000,000
62^5 = 916,132,832            (too small)
62^6 = 56,800,235,584         (fits: 10B < 56.8B)
62^7 = 3,521,614,606,208
minimum length     = 6
chosen length      = 7

Why 7: with 6 characters the table ends up ~18% full, so about 1 in 6 random
codes collides near the end. With 7 characters the final collision chance is
10B / 3.5T = ~0.3%, and one retry almost always succeeds. One extra character
buys a lot of headroom for growth.`,
        },
      ],
      explanation:
        'The minimum length is pure arithmetic, but the right length also considers collision behaviour and growth. State both numbers when you present a design.',
    },
  ],
};
