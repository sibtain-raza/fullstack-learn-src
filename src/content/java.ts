import type { TrackSource as Track } from './types';

export const javaTrack: Track = {
  id: 'java',
  title: 'Java foundations',
  kicker: 'Track 01',
  description:
    'The language, the runtime and the habits that make Java code readable. Start here even if you have written scripts in other languages.',
  accent: 'amber',
  requires: [],
  lessons: [
    {
      id: 'jvm-toolchain',
      title: 'How Java actually runs',
      minutes: 18,
      level: 'Beginner',
      summary:
        'Source code becomes bytecode, and the JVM turns bytecode into work. Understand that pipeline and every later debugging session gets easier.',
      objectives: [
        'Explain the difference between the JDK, the JRE and the JVM',
        'Compile and run a class by hand without an IDE',
        'Read a stack trace and know which file it points to',
      ],
      sections: [
        {
          heading: 'Source, bytecode, runtime',
          paragraphs: [
            'You write `.java` files. `javac` compiles them into `.class` files containing **bytecode**: instructions for a virtual machine rather than for your CPU. The JVM loads that bytecode, verifies it, and executes it with a JIT compiler that turns hot methods into native code.',
            'This indirection is why the same jar runs on Linux, macOS and Windows. It also explains two very different failure modes: compile errors (the bytecode was never produced) and runtime errors (the JVM hit a state your code did not expect).',
            'The **JDK** is the toolbox: compiler, launcher, `javadoc`, `jar`, `jlink`, plus the JRE. The **JRE** is the runtime: the JVM and the standard library. In modern Java you almost always install a JDK. Choose an LTS release — 17, 21 or 25 are the ones with long support windows.',
          ],
          code: [
            {
              lang: 'java',
              file: 'src/main/java/com/example/Hello.java',
              code: `package com.example;

public class Hello {
    public static void main(String[] args) {
        String target = args.length > 0 ? args[0] : "backend";
        System.out.printf("Hello, %s!%n", target);
    }
}`,
            },
            {
              lang: 'bash',
              file: 'terminal',
              code: `# Compile into an output directory, keeping the package structure
javac -d out src/main/java/com/example/Hello.java

# Run using the class name, not the file path
java -cp out com.example.Hello world

# Package it as an executable jar later in the course
jar --create --file hello.jar --main-class com.example.Hello -C out .`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Why `main` looks like that',
            body: '`public static void main(String[] args)` is public so the launcher can call it, static so no instance is needed, void because the exit code comes from `System.exit`. Anything else and the JVM reports "Main method not found".',
          },
        },
        {
          heading: 'The classpath and your first stack trace',
          paragraphs: [
            'The classpath is the list of directories and jars the JVM searches for classes. `java -cp out com.example.Hello` says: look inside `out`, then find `com/example/Hello.class`. Maven and Gradle build this list for you from the dependency graph.',
            'When something breaks, the JVM prints a stack trace. Read it **bottom-up for cause, top-down for location**: the last `Caused by` is usually the real problem, and the first frame in your own package is where to look.',
            'A `ClassNotFoundException` means the class is not on the classpath. A `NoSuchMethodError` usually means two versions of a library are present and the older one won the resolution. Both are build problems, not logic problems.',
          ],
          code: [
            {
              lang: 'text',
              file: 'a typical trace',
              code: `Exception in thread "main" java.lang.IllegalStateException: cart is empty
    at com.example.checkout.CheckoutService.pay(CheckoutService.java:42)
    at com.example.checkout.Main.main(Main.java:11)
Caused by: java.lang.ArithmeticException: / by zero
    at com.example.checkout.Price.total(Price.java:18)
    ... 2 more`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What does `javac` produce?',
          options: [
            'Native machine code for the current operating system',
            'Bytecode in `.class` files for the JVM',
            'A single executable binary',
            'JavaScript that runs in the browser',
          ],
          answer: 1,
          explanation:
            'javac emits JVM bytecode. Native code only appears later, at runtime, when the JIT compiler optimises hot paths.',
        },
        {
          question: 'A `NoSuchMethodError` at runtime most often means…',
          options: [
            'You forgot to call the method',
            'The method is private',
            'Two versions of a dependency are on the classpath and the wrong one was resolved',
            'The JVM needs a restart',
          ],
          answer: 2,
          explanation:
            'It is a linkage error: the class was compiled against an API that the runtime version does not have. Inspect the dependency tree for duplicate versions.',
        },
      ],
      takeaways: [
        'JDK ⊃ JRE ⊃ JVM: install a JDK, target an LTS release.',
        'Compile with `javac -d`, run with `java -cp`, using fully qualified class names.',
        'Read stack traces bottom-up for the cause and top-down for your own frame.',
      ],
    },
    {
      id: 'types-control-flow',
      title: 'Types, strings and control flow',
      minutes: 22,
      level: 'Beginner',
      summary:
        'Primitives, wrappers, `var`, text blocks and switch expressions. Small language details that decide whether your code is clear or subtly wrong.',
      objectives: [
        'Choose between primitives and wrapper types without boxing surprises',
        'Use switch expressions and pattern matching instead of long if-chains',
        'Handle strings efficiently and safely',
      ],
      sections: [
        {
          heading: 'Primitives, wrappers and null',
          paragraphs: [
            'Java has eight primitives: `byte`, `short`, `int`, `long`, `float`, `double`, `char`, `boolean`. They live on the stack or inline in objects and can never be null. Each has a wrapper class (`Integer`, `Long`, …) for use in generics and APIs that need objects.',
            'Autoboxing converts between them automatically, which hides allocation and, worse, null. Unboxing a null `Integer` throws `NullPointerException` at the point of use, far from where the null entered. Prefer primitives for local calculations and validate wrapper inputs at the boundary.',
            'Use `var` for locals when the right-hand side already states the type. `var users = new ArrayList<User>()` is clearer than repeating the type; `var x = service.load()` is worse than naming the type.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Numbers.java',
              code: `int quantity = 3;
long totalCents = 1_999L * quantity;      // underscores are ignored
double ratio = totalCents / 100.0;        // integer division would truncate

Integer maybeDiscount = null;
// int discount = maybeDiscount;          // NPE at runtime
int discount = maybeDiscount == null ? 0 : maybeDiscount;

// Money is not a double. Use long cents or BigDecimal.
var price = new java.math.BigDecimal("19.99");
var withTax = price.multiply(new java.math.BigDecimal("1.20"));`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Never use double for money',
            body: 'Binary floating point cannot represent 0.10 exactly. Use `long` cents or `BigDecimal`, and set an explicit scale and rounding mode when dividing.',
          },
        },
        {
          heading: 'Strings are immutable',
          paragraphs: [
            'A `String` never changes. Every `+` or `replace` creates a new object. That is safe to share between threads and cheap to use as a map key, but a loop that appends thousands of times is quadratic. Use `StringBuilder` when building text incrementally.',
            'Text blocks (three quotes) keep SQL and JSON readable without escaping. `formatted` and `String.format` handle interpolation. For null-safe comparisons put the literal first: `"OK".equals(status)`.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Strings.java',
              code: `var sql = """
        SELECT id, email
        FROM users
        WHERE created_at > ?
        ORDER BY created_at DESC
        """;

var sb = new StringBuilder();
for (String tag : java.util.List.of("java", "spring", "kafka")) {
    sb.append('#').append(tag).append(' ');
}
String text = sb.toString().trim();

boolean blank = text.isBlank();
String normalized = "  Ada@Example.com ".strip().toLowerCase(); // ada@example.com`,
            },
          ],
        },
        {
          heading: 'Control flow that reads well',
          paragraphs: [
            'Switch **expressions** return a value, use arrow labels, and are exhaustive. The compiler checks that every enum constant or sealed type is covered, which turns a forgotten case into a compile error instead of a silent default.',
            'Pattern matching for `instanceof` removes the cast and the temporary variable. Combined with records, it turns data-shaped branching into something close to a `match` expression.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Routing.java',
              code: `enum Plan { FREE, PRO, ENTERPRISE }

int monthlyLimit(Plan plan) {
    return switch (plan) {
        case FREE -> 100;
        case PRO -> 10_000;
        case ENTERPRISE -> Integer.MAX_VALUE;
    };
}

String describe(Object value) {
    if (value instanceof String s && !s.isBlank()) return "text(" + s.length() + ")";
    if (value instanceof Integer i && i > 0) return "positive int " + i;
    return "other";
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What happens when you assign a null `Integer` to an `int`?',
          options: [
            'It becomes 0',
            'It compiles and throws NullPointerException when unboxed',
            'It is a compile error',
            'It becomes -1',
          ],
          answer: 1,
          explanation:
            'Autounboxing calls `intValue()` on the null reference, which throws NPE at runtime. That is why boundary validation matters.',
        },
        {
          question: 'Why prefer `StringBuilder` inside a loop?',
          options: [
            'Strings are mutable, so Builder is unnecessary but faster',
            'Each String concatenation allocates a new immutable object, making the loop quadratic',
            'StringBuilder is thread-safe and String is not',
            'It compiles to the same bytecode either way',
          ],
          answer: 1,
          explanation:
            'Repeated concatenation copies the growing text each time. StringBuilder appends into a resizable buffer.',
        },
      ],
      takeaways: [
        'Primitives cannot be null; wrapper types can. Unboxing a null fails at runtime.',
        'Use `long` cents or `BigDecimal` for money, never `double`.',
        'Switch expressions are exhaustive and safer than if-chains over enums.',
      ],
    },
    {
      id: 'oop-interfaces',
      title: 'Objects, records and interfaces',
      minutes: 26,
      level: 'Beginner',
      summary:
        'Encapsulation, composition, records, sealed types and the equals/hashCode contract — the object model that Spring and JPA both assume you know.',
      objectives: [
        'Design small classes with explicit invariants',
        'Use records for immutable data carriers',
        'Choose interfaces, abstract classes and composition deliberately',
      ],
      sections: [
        {
          heading: 'Encapsulation and invariants',
          paragraphs: [
            'A class should protect its own invariants: the rules that must always hold. Private fields plus a constructor that validates mean no other code can put the object into an invalid state. Getters are fine; setters that let anyone change anything are not.',
            'Prefer **composition over inheritance**. Inheritance couples you to a superclass implementation forever. "Has a" via a field is almost always more flexible than "is a", and it keeps your class testable without a framework.',
            'Default access is package-private. Use `private` unless something genuinely needs wider visibility: that is the cheapest refactor you will ever do.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Money.java',
              code: `public final class Money {
    private final long cents;
    private final String currency;

    public Money(long cents, String currency) {
        if (cents < 0) throw new IllegalArgumentException("amount must be >= 0");
        if (currency == null || currency.length() != 3) {
            throw new IllegalArgumentException("currency must be an ISO code");
        }
        this.cents = cents;
        this.currency = currency.toUpperCase();
    }

    public Money plus(Money other) {
        requireSameCurrency(other);
        return new Money(cents + other.cents, currency);
    }

    private void requireSameCurrency(Money other) {
        if (!currency.equals(other.currency)) {
            throw new IllegalArgumentException("currency mismatch");
        }
    }

    public long cents() { return cents; }
    public String currency() { return currency; }
}`,
            },
          ],
        },
        {
          heading: 'Records and sealed interfaces',
          paragraphs: [
            'A `record` is a compact immutable data carrier: the compiler generates the constructor, accessors, `equals`, `hashCode` and `toString`. Use them for DTOs, API responses, events and value objects. Add a compact constructor when you need validation, and override accessors only when you must normalise.',
            'A `sealed interface` lists who may implement it. Together with records and switch pattern matching you get an algebraic data type: the compiler can prove your `switch` handles every case, so adding a new variant produces compile errors exactly where you need to handle it.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Payments.java',
              code: `public sealed interface Payment
        permits CardPayment, BankTransfer, WalletPayment {
    long amountCents();
}

public record CardPayment(String last4, long amountCents) implements Payment {}
public record BankTransfer(String iban, long amountCents) implements Payment {}
public record WalletPayment(String walletId, long amountCents) implements Payment {}

String describe(Payment payment) {
    return switch (payment) {
        case CardPayment c -> "card ending " + c.last4();
        case BankTransfer b -> "transfer from " + b.iban();
        case WalletPayment w -> "wallet " + w.walletId();
    };
}`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Records are shallowly immutable',
            body: 'A record holding a `List` still exposes a mutable list. Defensively copy in the constructor (`List.copyOf(items)`) if callers could mutate it.',
          },
        },
        {
          heading: 'equals, hashCode and toString',
          paragraphs: [
            '`equals` must be reflexive, symmetric, transitive and consistent. `hashCode` must agree with it: equal objects need equal hashes. Break that and objects vanish inside `HashMap` and `HashSet`.',
            'Records give you a correct implementation for free. For normal classes, use your IDE or `Objects.equals`/`Objects.hash`, and never include mutable fields that change after insertion into a set.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What does a sealed interface give you?',
          options: [
            'Runtime encryption of implementations',
            'A closed set of permitted implementations that the compiler can check exhaustively',
            'Automatic JSON serialization',
            'Thread-safe implementations',
          ],
          answer: 1,
          explanation:
            'Sealed types let the compiler know every permitted subtype, so pattern-matching switches can be checked for completeness.',
        },
        {
          question: 'Which pair must always be consistent?',
          options: ['equals and toString', 'equals and hashCode', 'hashCode and toString', 'clone and equals'],
          answer: 1,
          explanation:
            'If two objects are equal they must produce the same hash code, otherwise hash-based collections cannot find them.',
        },
      ],
      takeaways: [
        'Validate in the constructor so an object can never exist in an invalid state.',
        'Records for immutable data, sealed interfaces for closed families of variants.',
        'Override equals and hashCode together, or neither.',
      ],
    },
    {
      id: 'collections-generics',
      title: 'Collections and generics',
      minutes: 28,
      level: 'Beginner',
      summary:
        'Pick the right data structure, understand what HashMap costs, and write generic code that does not fight the compiler.',
      objectives: [
        'Choose List, Set, Map and Queue implementations by workload',
        'Explain how HashMap lookup and resizing work',
        'Apply bounded wildcards and comparator composition',
      ],
      sections: [
        {
          heading: 'The interfaces that matter',
          paragraphs: [
            '`List` keeps order and allows duplicates — `ArrayList` for almost everything, `LinkedList` only for heavy head/tail work (rarely worth it). `Set` rejects duplicates: `HashSet` for speed, `LinkedHashSet` for insertion order, `TreeSet` for sorted iteration.',
            '`Map` is the workhorse: `HashMap` by default, `LinkedHashMap` when order matters or you need an LRU cache, `TreeMap` for sorted keys, `EnumMap` for enum keys (fast and compact). `ArrayDeque` is the right queue and stack; `Stack` is legacy.',
            '`List.of(...)` and `Map.of(...)` create immutable collections. They reject nulls and any mutation — perfect for constants, unsafe for builders.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Inventory.java',
              code: `var counts = new java.util.HashMap<String, Integer>();
for (String sku : java.util.List.of("A1", "A2", "A1")) {
    counts.merge(sku, 1, Integer::sum);       // no null checks needed
}

var sorted = new java.util.TreeMap<>(counts); // keys in natural order
counts.forEach((sku, qty) -> System.out.println(sku + "=" + qty));

// Immutable snapshot for a response
var snapshot = java.util.Map.copyOf(counts);`,
            },
          ],
        },
        {
          heading: 'What HashMap actually does',
          paragraphs: [
            'A `HashMap` stores entries in an array of buckets. It spreads the key hash, picks a bucket, then compares keys with `equals`. When a bucket reaches eight entries (and the table has at least 64 slots) it converts to a red-black tree to keep worst-case lookup logarithmic. When the map is about 75% full it doubles the array and rehashes every entry.',
            'Lookup is O(1) on average but depends on good `hashCode` distribution and on keys not mutating after insertion. `ConcurrentHashMap` is the thread-safe alternative; it locks per bucket instead of the whole map.',
            '`ConcurrentModificationException` means you changed a collection while iterating it. Use `iterator.remove()`, `removeIf`, or collect into a new list.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Pitfalls.java',
              code: `var names = new java.util.ArrayList<>(java.util.List.of("ada", "alan", "grace"));

// Fail-fast: throws ConcurrentModificationException
// for (String name : names) if (name.length() < 4) names.remove(name);

names.removeIf(name -> name.length() < 4);   // correct and expressive

var grouped = names.stream()
        .collect(java.util.stream.Collectors.groupingBy(String::length,
                java.util.stream.Collectors.toList()));`,
            },
          ],
        },
        {
          heading: 'Generics without pain',
          paragraphs: [
            '`List<String>` is not a subtype of `List<Object>`, even though `String` is an `Object`. That invariance is what keeps the type system sound. Wildcards restore flexibility at call sites: `List<? extends Number>` accepts a list of integers and lets you read numbers; `List<? super Integer>` lets you write integers.',
            'Remember **PECS**: Producer Extends, Consumer Super. And prefer `Comparator.comparing(...).thenComparing(...)` over hand-written comparison logic — it handles nulls with `nullsFirst`/`nullsLast`.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Generics.java',
              code: `double sum(java.util.List<? extends Number> values) {
    double total = 0;
    for (Number value : values) total += value.doubleValue();
    return total;
}

void addAll(java.util.List<? super Integer> sink) {
    sink.add(1);
    sink.add(2);
}

record User(String name, int age) {}

var users = java.util.List.of(new User("Ada", 36), new User("Alan", 41), new User("Grace", 85));
users.stream()
        .sorted(java.util.Comparator.comparing(User::age).reversed()
                .thenComparing(User::name))
        .forEach(System.out::println);`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Which collection keeps insertion order while rejecting duplicates?',
          options: ['HashSet', 'TreeSet', 'LinkedHashSet', 'ArrayList'],
          answer: 2,
          explanation:
            'LinkedHashSet maintains a doubly linked insertion-order list on top of a hash table.',
        },
        {
          question: '`List<Integer>` can be passed to a parameter of type…',
          options: [
            '`List<Number>`',
            '`List<? extends Number>`',
            '`List<Object>`',
            '`List<? super Integer>` only',
          ],
          answer: 1,
          explanation:
            'Generics are invariant. An upper-bounded wildcard accepts a list of Integer and still allows reading as Number.',
        },
      ],
      takeaways: [
        'Default to ArrayList, HashMap, HashSet and ArrayDeque; justify anything else.',
        'Mutable keys and broken hashCode make map entries disappear.',
        'Use PECS wildcards and Comparator composition instead of casts.',
      ],
    },
    {
      id: 'exceptions-resources',
      title: 'Exceptions and resource safety',
      minutes: 20,
      level: 'Intermediate',
      summary:
        'Checked versus unchecked, try-with-resources, wrapping with context, and the difference between recovering and failing loudly.',
      objectives: [
        'Design an exception hierarchy with a clear boundary',
        'Use try-with-resources to close connections and streams',
        'Translate infrastructure errors into domain errors without losing the cause',
      ],
      sections: [
        {
          heading: 'Checked, unchecked, fatal',
          paragraphs: [
            'Everything below `Throwable` splits into `Error` (the JVM is in trouble — do not catch), `RuntimeException` (programming or state errors) and checked `Exception` (recoverable conditions the caller must handle).',
            'Modern Java style favours unchecked exceptions almost everywhere, plus a small number of domain exceptions. Checked exceptions force handling at every layer, and most layers cannot do anything useful except rethrow with context.',
            'Never swallow: `catch (Exception e) {}` throws away the only evidence you will have at 3am. At minimum log with the stack trace and a correlation id, then rethrow or convert.',
          ],
          code: [
            {
              lang: 'java',
              file: 'exceptions/OrderNotFoundException.java',
              code: `public class OrderNotFoundException extends RuntimeException {
    private final long orderId;

    public OrderNotFoundException(long orderId) {
        super("order " + orderId + " not found");
        this.orderId = orderId;
    }

    public long orderId() { return orderId; }
}

// Translate a low-level failure, keeping the cause:
try {
    return jdbc.queryForObject(SQL, mapper, id);
} catch (EmptyResultDataAccessException e) {
    throw new OrderNotFoundException(id);   // cause intentionally dropped
} catch (DataAccessException e) {
    throw new IllegalStateException("order lookup failed for " + id, e);
}`,
            },
          ],
        },
        {
          heading: 'Resources close themselves',
          paragraphs: [
            'Anything implementing `AutoCloseable` should be used in try-with-resources. It closes in reverse order even when the body throws, and it suppresses secondary close failures instead of hiding the original error.',
            'This applies to JDBC connections, files, streams, executors (Java 19+) and HTTP clients. If you see `finally { close(); }`, ask whether try-with-resources is clearer — it usually is.',
          ],
          code: [
            {
              lang: 'java',
              file: 'CsvReader.java',
              code: `import java.io.*;
import java.nio.file.*;

public java.util.List<String> readLines(Path path) {
    var lines = new java.util.ArrayList<String>();
    try (var reader = Files.newBufferedReader(path);
         var stream = reader.lines()) {
        stream.filter(line -> !line.isBlank()).forEach(lines::add);
    } catch (IOException e) {
        throw new UncheckedIOException("cannot read " + path, e);
    }
    return java.util.List.copyOf(lines);
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Do not catch and continue',
            body: 'Returning an empty list when the database is down hides an outage and produces wrong answers. Fail the request, let the caller retry, and record the failure.',
          },
        },
        {
          heading: 'Exceptions are not control flow',
          paragraphs: [
            'Throwing to break out of a loop, or using exceptions for expected validation misses, is slow and hard to read. Validate early and return a result type when a failure is ordinary.',
            'At the HTTP boundary, one handler turns domain exceptions into status codes. That keeps controllers free of try/catch and guarantees a consistent error body.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What is the main advantage of try-with-resources?',
          options: [
            'It makes code run faster',
            'Resources are closed reliably, in reverse order, even when exceptions occur',
            'It catches all exceptions automatically',
            'It removes the need for checked exceptions',
          ],
          answer: 1,
          explanation:
            'The compiler emits a close call in a finally block and preserves the original exception if closing also fails.',
        },
        {
          question: 'Which is the healthiest default for application exceptions?',
          options: [
            'Catch every Exception at each layer',
            'Throw checked exceptions from repositories',
            'Use unchecked domain exceptions and one boundary handler',
            'Return null to signal failure',
          ],
          answer: 2,
          explanation:
            'Unchecked domain exceptions avoid forced handling noise, and a single API advice maps them to responses.',
        },
      ],
      takeaways: [
        'Prefer unchecked domain exceptions with a single translation boundary.',
        'Always close with try-with-resources; preserve the original cause.',
        'Never swallow an exception silently.',
      ],
    },
    {
      id: 'streams-lambdas',
      title: 'Streams, Optional and functional style',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Turn loops into declarative pipelines, group and join data with collectors, and use Optional as a return type rather than a field.',
      objectives: [
        'Build stream pipelines with map, filter, flatMap and collect',
        'Use Optional without calling get()',
        'Know when a plain loop is the better answer',
      ],
      sections: [
        {
          heading: 'A pipeline, not a loop',
          paragraphs: [
            'A stream pipeline has a source, zero or more lazy intermediate operations, and one terminal operation that runs everything. Nothing executes until `collect`, `toList`, `count` or `forEach` is called.',
            'Lambdas implement functional interfaces: `Function<T,R>`, `Predicate<T>`, `Consumer<T>`, `Supplier<T>`. Method references (`User::name`) are the same thing with less punctuation.',
            'Streams are for transformation and queries, not for side effects. If the body mutates external state, a loop is clearer and easier to debug.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Orders.java',
              code: `record Item(String sku, int qty, long cents) {}
record Order(String id, String customer, java.util.List<Item> items) {}

var orders = java.util.List.of(
        new Order("o1", "ada", java.util.List.of(new Item("A1", 2, 500))),
        new Order("o2", "ada", java.util.List.of(new Item("B2", 1, 1200))),
        new Order("o3", "grace", java.util.List.of()));

long revenue = orders.stream()
        .flatMap(order -> order.items().stream())
        .mapToLong(item -> item.cents() * item.qty())
        .sum();

var byCustomer = orders.stream()
        .collect(java.util.stream.Collectors.groupingBy(
                Order::customer,
                java.util.stream.Collectors.counting()));

var topSpenders = byCustomer.entrySet().stream()
        .sorted(java.util.Map.Entry.<String, Long>comparingByValue().reversed())
        .limit(10)
        .toList();`,
            },
          ],
        },
        {
          heading: 'Optional is a return type',
          paragraphs: [
            '`Optional` communicates "there may be no value" in a signature. It is not a replacement for null fields, not a collection, and not meant for parameters.',
            'Chain instead of branching: `map` transforms when present, `flatMap` flattens nested optionals, `orElseThrow` fails with a meaningful exception, `orElseGet` computes a fallback lazily. Calling `get()` without `isPresent()` is the same null pointer with extra steps.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Users.java',
              code: `java.util.Optional<User> find(String email) {
    return repository.findByEmail(email);
}

String displayName = find("ada@example.com")
        .map(User::name)
        .filter(name -> !name.isBlank())
        .orElseThrow(() -> new IllegalStateException("user has no name"));

long count = find("x@example.com")
        .map(user -> user.orders().size())
        .orElse(0);`,
            },
          ],
        },
        {
          heading: 'Collectors worth memorising',
          paragraphs: [
            '`toMap` fails loudly on duplicate keys unless you pass a merge function. `groupingBy` with a downstream collector produces histograms, sums and nested maps. `joining` composes strings. `teeing` computes two aggregates in one pass.',
            'Parallel streams only help for large, CPU-bound, splittable work with no shared state. For I/O, use async tasks or virtual threads instead — parallel streams share the common pool and can starve it.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Collectors.java',
              code: `var index = orders.stream()
        .collect(java.util.stream.Collectors.toMap(Order::id, order -> order,
                (first, second) -> first));

var csv = orders.stream().map(Order::customer)
        .distinct().sorted()
        .collect(java.util.stream.Collectors.joining(", "));

record Stats(long min, long max) {}
var stats = orders.stream().mapToLong(order -> order.items().size())
        .boxed()
        .collect(java.util.stream.Collectors.teeing(
                java.util.stream.Collectors.minBy(Long::compareTo),
                java.util.stream.Collectors.maxBy(Long::compareTo),
                (min, max) -> new Stats(min.orElse(0L), max.orElse(0L))));`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'When does a stream pipeline actually execute?',
          options: [
            'When the stream is created',
            'When the first intermediate operation runs',
            'When a terminal operation is invoked',
            'Immediately, operation by operation',
          ],
          answer: 2,
          explanation:
            'Intermediate operations are lazy and only describe the work; the terminal operation pulls elements through.',
        },
        {
          question: 'Which Optional method should you prefer over `get()`?',
          options: ['orElseThrow with a meaningful exception', 'ofNullable', 'isPresent followed by get', 'toString'],
          answer: 0,
          explanation:
            '`orElseThrow` keeps the failure explicit and carries a useful message instead of a bare NoSuchElementException.',
        },
      ],
      takeaways: [
        'Streams are lazy; one terminal operation drives the pipeline.',
        'Use Optional as a return type, chain with map/flatMap/orElseThrow.',
        'Use loops for side effects and parallel streams only for large CPU-bound work.',
      ],
    },
    {
      id: 'concurrency',
      title: 'Concurrency and virtual threads',
      minutes: 32,
      level: 'Advanced',
      summary:
        'Every Spring request runs on a thread, so shared state is your problem. Executors, futures, immutability and Java 21 virtual threads.',
      objectives: [
        'Use ExecutorService and CompletableFuture for parallel I/O',
        'Protect shared state with immutability, atomics or locks',
        'Explain why virtual threads change the sizing conversation',
      ],
      sections: [
        {
          heading: 'Start with immutability',
          paragraphs: [
            'Concurrency bugs come from shared mutable state. Records, `final` fields and unmodifiable collections remove whole categories of them. A service with no fields is trivially thread-safe — Spring beans are singletons, so that matters.',
            'When you must share, use `ConcurrentHashMap`, `AtomicInteger`/`LongAdder`, or confine the data to one thread. `synchronized` and `ReentrantLock` work, but lock ordering bugs turn into deadlocks that only appear under load.',
            '`volatile` guarantees visibility of a single write, not atomicity of read-modify-write. `count++` on a volatile int is still a race.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Counters.java',
              code: `public class RequestMetrics {
    private final java.util.concurrent.atomic.LongAdder requests = new java.util.concurrent.atomic.LongAdder();
    private final java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.atomic.LongAdder> byPath
            = new java.util.concurrent.ConcurrentHashMap<>();

    public void record(String path) {
        requests.increment();
        byPath.computeIfAbsent(path, key -> new java.util.concurrent.atomic.LongAdder()).increment();
    }

    public long total() { return requests.sum(); }
}`,
            },
          ],
        },
        {
          heading: 'Executors and CompletableFuture',
          paragraphs: [
            'Do not create threads by hand. An `ExecutorService` reuses a pool, applies backpressure through its queue, and shuts down cleanly. `Executors.newVirtualThreadPerTaskExecutor()` gives you one virtual thread per task — cheap enough to block on I/O, which is exactly what JDBC and HTTP clients do.',
            '`CompletableFuture` composes asynchronous work: `thenApply` transforms, `thenCompose` chains another async call, `allOf` waits for many, `exceptionally` provides a fallback. Always pass your own executor; the default common pool is shared with parallel streams.',
            'Add timeouts. A future without a timeout is a leaked request when a dependency hangs.',
          ],
          code: [
            {
              lang: 'java',
              file: 'Dashboard.java',
              code: `record Profile(String name) {}
record Orders(int count) {}
record Dashboard(Profile profile, Orders orders) {}

Dashboard load(long userId, ProfileClient profiles, OrderClient orders)
        throws Exception {

    try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
        var profile = java.util.concurrent.CompletableFuture
                .supplyAsync(() -> profiles.load(userId), pool);
        var orderList = java.util.concurrent.CompletableFuture
                .supplyAsync(() -> orders.countFor(userId), pool);

        var combined = profile.thenCombine(orderList, Dashboard::new);
        return combined.get(2, java.util.concurrent.TimeUnit.SECONDS);
    } catch (java.util.concurrent.TimeoutException e) {
        throw new IllegalStateException("dashboard dependencies too slow", e);
    }
}`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Virtual threads are not magic',
            body: 'They make blocking cheap by unmounting from carrier threads, but database connections, connection pools and CPU cores are still finite. Limit concurrency at the resource, not at the thread count.',
          },
        },
        {
          heading: 'Deadlock, retries and shutdown',
          paragraphs: [
            'Deadlock needs two locks acquired in opposite orders. The fix is a global lock order, or better, one lock. Try `tryLock` with a timeout so a stuck thread fails fast instead of hanging forever.',
            'Retries belong around idempotent operations, with exponential backoff and jitter. Retrying inside a `synchronized` block multiplies contention. On shutdown, stop accepting work, wait for in-flight tasks, then close the pool.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Why is `count++` unsafe on a shared field even when it is `volatile`?',
          options: [
            'volatile is only for objects',
            'Increment is read-modify-write, so two threads can lose an update',
            'The JVM caches volatile writes forever',
            'It is safe, volatile makes it atomic',
          ],
          answer: 1,
          explanation:
            'Volatile guarantees visibility, not atomicity. Use AtomicLong, LongAdder or a lock for compound updates.',
        },
        {
          question: 'What problem do virtual threads primarily solve?',
          options: [
            'CPU-bound computation speed',
            'The cost of blocking platform threads for I/O-heavy workloads',
            'Memory leaks in the heap',
            'Database query optimisation',
          ],
          answer: 1,
          explanation:
            'Virtual threads let you write simple blocking code while the JVM multiplexes many of them onto few carrier threads.',
        },
      ],
      takeaways: [
        'Immutability first; then concurrent collections and atomics.',
        'Compose async I/O with CompletableFuture and always bound it with a timeout.',
        'Virtual threads make blocking cheap — bound the resource, not the thread pool.',
      ],
    },
  ],
};
