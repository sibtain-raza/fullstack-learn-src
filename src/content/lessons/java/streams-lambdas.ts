import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const streamsLambdas: LessonSource = {
  id: 'streams-lambdas',
  title: 'Streams, Optional and functional style',
  level: 'Intermediate',
  summary:
    'Java streams look like array methods and behave differently: they are lazy, single-use, and finished by a collector. This lesson covers how a pipeline really executes, the collectors that do the grouping work, and how to use Optional without making things worse.',
  objectives: [
    'Explain how a stream pipeline executes, element by element, and why nothing happens without a terminal operation',
    'Group, count and sum with collectors, and handle duplicate keys in `toMap`',
    'Use `Optional` for absent results without calling `get()`',
  ],
  sections: [
    {
      heading: 'Lambdas are implementations of one-method interfaces',
      paragraphs: [
        'In JavaScript a function is a value. In Java, a lambda is shorthand for an object that implements an interface with exactly one abstract method, called a **functional interface**. The lambda\'s parameter list and body become that one method. This matters because the type of a lambda is always some interface, and four of them appear everywhere.',
        '`Function<T, R>` takes a T and returns an R; it is what `map` wants. `Predicate<T>` takes a T and returns a boolean; it is what `filter` wants. `Consumer<T>` takes a T and returns nothing; it is what `forEach` wants. `Supplier<T>` takes nothing and returns a T; it is how you pass "compute this later, if needed". When a signature says `Function<? super T, ? extends R>`, read it as "a function from T to R" and move on; the wildcards only make it accept more lambdas.',
        'A **method reference** is a shorter lambda that does nothing but call one existing method. `Order::total` means `order -> order.total()`. `String::isBlank` means `s -> s.isBlank()`. `Integer::sum` means `(a, b) -> Integer.sum(a, b)`. Use them when they read more clearly, not as a rule.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Lambdas.java',
          code: `Predicate<Order> isPaid = order -> order.status() == Status.PAID;
Function<Order, Long> total = Order::totalCents;          // method reference
Supplier<List<Order>> fallback = () -> List.of();
Comparator<Order> byTotalDesc = Comparator.comparingLong(Order::totalCents).reversed();

// A lambda can use local variables only if they are never reassigned ("effectively final"):
long threshold = 10_000;
Predicate<Order> isLarge = order -> order.totalCents() > threshold;`,
        },
      ],
    },
    {
      heading: 'A pipeline is lazy',
      paragraphs: [
        'A stream pipeline has three parts: a **source** (`orders.stream()`), any number of **intermediate operations** (`filter`, `map`, `sorted`, `distinct`, `limit`), and one **terminal operation** (`toList`, `collect`, `count`, `findFirst`, `forEach`). JavaScript\'s `array.filter(...).map(...)` runs each step completely and builds an intermediate array every time. A Java stream does not.',
        'Intermediate operations do no work when you call them. They only describe the pipeline. The terminal operation starts it, and then elements are **pulled through one at a time**: the first element goes through every stage before the second element is looked at. Without a terminal operation nothing executes at all, which is a real bug people write: a `stream().map(this::send)` line with no terminal operation sends nothing.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Lazy.java',
          code: `List<String> names = List.of("al", "bea", "carl", "dee", "eve");

Optional<String> first = names.stream()
        .filter(name -> { System.out.println("filter " + name); return name.length() > 2; })
        .map(name -> { System.out.println("map " + name); return name.toUpperCase(); })
        .findFirst();`,
        },
      ],
      walkthrough: {
        title: 'What that pipeline prints, and why it stops early',
        steps: [
          '`stream()`, `filter(...)` and `map(...)` are called. Nothing is printed. A description of the pipeline now exists and no element has been touched.',
          '`findFirst()` is the terminal operation. It asks the pipeline for one element.',
          'The first element, "al", is pulled into `filter`. It prints `filter al`. Length 2 is not greater than 2, so it is dropped. `map` never sees it.',
          'The second element, "bea", is pulled into `filter`. It prints `filter bea` and passes.',
          '"bea" continues straight into `map`, which prints `map bea` and produces "BEA".',
          '`findFirst` has its element and stops the pipeline. "carl", "dee" and "eve" are never examined. Total output: three lines.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A stream can be used once',
        body: 'A stream is a one-shot pipeline, not a collection. Calling a second terminal operation on the same stream throws `IllegalStateException: stream has already been operated upon or closed`. If you need the data twice, keep the list and call `.stream()` again.',
      },
    },
    {
      heading: 'Collectors do the real work',
      paragraphs: [
        'Filtering and mapping are the easy half. Most backend uses of streams end by reshaping data: totals per customer, items per category, a lookup map by id. That is what `collect` and the `Collectors` class are for, and three of them cover most needs.',
        '`Collectors.groupingBy(keyFunction)` produces a `Map` from each key to the list of elements with that key. Give it a second argument, a **downstream collector**, to say what to do with each group instead of listing it: `counting()` for how many, `summingLong(...)` for a total, `mapping(...)` to transform the elements first. To control the map type, pass a map factory in the middle: `groupingBy(Order::customer, TreeMap::new, summingLong(Order::totalCents))` gives totals per customer with customers in sorted order.',
        '`Collectors.toMap(keyFunction, valueFunction)` builds a lookup map. It has a trap: if two elements produce the same key, it throws `IllegalStateException: Duplicate key`. That is deliberate, since silently dropping one would hide a data problem. When duplicates are expected, pass a third argument, a merge function that combines the two values, such as `Long::sum`.',
        '`Collectors.partitioningBy(predicate)` splits elements into exactly two groups, keyed `true` and `false`, and always includes both keys even when one group is empty.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Reports.java',
          code: `// Revenue per customer, customers in alphabetical order
Map<String, Long> revenue = orders.stream()
        .filter(order -> order.status() == Status.PAID)
        .collect(Collectors.groupingBy(Order::customer, TreeMap::new,
                 Collectors.summingLong(Order::totalCents)));

// Lookup by id: fails loudly if two orders share an id
Map<String, Order> byId = orders.stream()
        .collect(Collectors.toMap(Order::id, order -> order));

// Units sold per product across all order lines (flatMap: one order -> many lines)
Map<String, Integer> units = orders.stream()
        .flatMap(order -> order.lines().stream())
        .collect(Collectors.toMap(Line::sku, Line::quantity, Integer::sum));

// Top three orders by value
List<Order> top = orders.stream()
        .sorted(Comparator.comparingLong(Order::totalCents).reversed())
        .limit(3)
        .toList();`,
        },
      ],
    },
    {
      heading: 'Optional: an answer that might not exist',
      paragraphs: [
        'Some stream results may be absent: `findFirst` on an empty stream, `max` of nothing. Java returns these as `Optional<T>`, a small container that holds either one value or nothing. The point of the type is to make the caller deal with "nothing" at compile time, where returning `null` leaves it to be discovered as a `NullPointerException`.',
        'You never need `optional.get()`. It throws when the value is absent, which reintroduces the problem `Optional` was meant to solve. Say what should happen in the empty case: `orElse(defaultValue)` for a ready value, `orElseGet(() -> compute())` when the default is expensive, `orElseThrow(() -> new OrderNotFoundException(id))` when absence is an error, `ifPresent(value -> ...)` when there is simply nothing to do. To transform the value while keeping the possibility of absence, use `map`, exactly as on a stream: `findCustomer(id).map(Customer::email)` is an `Optional<String>`.',
        'Use `Optional` as a **return type** for "might not find one". Do not use it for fields, method parameters or collections. A list that might have nothing in it is an empty list, and an optional parameter is better written as two methods.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Optionals.java',
          code: `Optional<Order> largest = orders.stream().max(Comparator.comparingLong(Order::totalCents));

long largestTotal = largest.map(Order::totalCents).orElse(0L);

Order order = repository.findById(id)
        .orElseThrow(() -> new OrderNotFoundException(id));

// Chained: customer -> address (may be absent) -> country
String country = findCustomer(id)
        .flatMap(Customer::address)        // address() itself returns Optional<Address>
        .map(Address::country)
        .orElse("unknown");`,
        },
      ],
    },
    {
      heading: 'When a stream is the wrong tool',
      paragraphs: [
        'Streams are for transforming data into other data. They go wrong when used for anything else, and four cases are worth recognising.',
        '**Side effects inside a pipeline.** A lambda in `map` or `filter` that adds to an outside list, increments a counter or writes to a database makes the pipeline\'s result depend on execution order and on laziness. Collect the result, then act on it in an ordinary loop. `forEach` at the end is the one place a side effect belongs.',
        '**Checked exceptions.** The functional interfaces declare no exceptions, so a lambda cannot throw `IOException`. If each step does I/O that can fail, a plain `for` loop with normal `try`/`catch` is clearer than wrapping everything in unchecked exceptions.',
        '**Logic that needs early exit or several running values.** If you find yourself fighting the API to break out, or to track two totals at once, write the loop. Six lines of `for` that anyone can read beat a clever `reduce`.',
        '**`parallelStream()` on a server.** It splits the work across a shared pool of threads that every parallel stream in the JVM uses. In a web application, where many requests already run concurrently, it rarely helps and can starve unrelated requests when the lambda blocks on I/O. Leave it alone unless you have measured a CPU-bound batch job.',
      ],
    },
  ],
  takeaways: [
    'A lambda implements a one-method interface: Function, Predicate, Consumer or Supplier.',
    'Intermediate operations are lazy; elements are pulled through one at a time once a terminal operation runs.',
    'A stream can be consumed only once.',
    '`groupingBy` with a downstream collector does grouping, counting and summing; `toMap` throws on duplicate keys unless you give a merge function.',
    'Never call `Optional.get()`: use `orElse`, `orElseThrow`, `map` or `ifPresent`.',
    'Keep side effects out of pipelines, and prefer a loop when the logic fights the API.',
  ],
  exercises: [
    {
      title: 'Loop to pipeline',
      prompt:
        'Rewrite this method as a single stream pipeline that returns the same map. Then answer: which collection type does your version return for the map, and does that change the order a caller sees?',
      starter: {
        lang: 'java',
        file: 'Report.java',
        code: `// Number of PAID orders per customer, for orders of at least 1000 cents.
Map<String, Long> paidOrderCounts(List<Order> orders) {
    Map<String, Long> counts = new TreeMap<>();
    for (Order order : orders) {
        if (order.status() != Status.PAID) continue;
        if (order.totalCents() < 1000) continue;
        Long current = counts.get(order.customer());
        counts.put(order.customer(), current == null ? 1 : current + 1);
    }
    return counts;
}`,
      },
      hints: [
        'Two `if ... continue` lines become one or two `filter` calls.',
        '"How many per key" is `groupingBy` with a downstream collector.',
        'The loop uses a `TreeMap`. Which overload of `groupingBy` lets you choose the map type?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Report.java',
          code: `Map<String, Long> paidOrderCounts(List<Order> orders) {
    return orders.stream()
            .filter(order -> order.status() == Status.PAID)
            .filter(order -> order.totalCents() >= 1000)
            .collect(Collectors.groupingBy(
                    Order::customer,
                    TreeMap::new,                 // keep the sorted order the loop had
                    Collectors.counting()));
}`,
        },
      ],
      explanation:
        'The two-argument `groupingBy(Order::customer, counting())` returns a `HashMap`, which would change iteration order compared with the loop\'s `TreeMap`. Passing `TreeMap::new` keeps the behaviour identical.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Eight sales-report questions are answered with stream pipelines and Optional, with no explicit loops and no call to `Optional.get()`.',
    minutes: 40,
    steps: [
      'Run `./lab streams-lambdas`. The data model (`Order`, `Line`, `Status`) is given; you implement `SalesReports`.',
      'Start with `paidRevenueCents` and `skusSold`: a filter, a map or flatMap, and a terminal operation.',
      '`revenueByCustomer` and `unitsBySku` need collectors. The tests check iteration order, so choose the map type deliberately.',
      '`ordersById` must fail on a duplicate id; `topCustomers` sorts map entries.',
      '`largestOrder` and `countryOfLargestOrder` return or consume an `Optional`. The second chains through a customer who may have no country.',
      'The last test checks your source does not call `.get()` on an Optional or use a `for` loop.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'How many lines does this print?',
      ['0', '2', '3', '5'],
      0,
      'There is no terminal operation, so the pipeline never runs. `filter` and `map` only describe work; nothing is pulled through.',
      `List.of("al", "bea", "carl", "dee", "eve").stream()
        .filter(name -> name.length() > 2)
        .map(name -> { System.out.println(name); return name.toUpperCase(); });`,
    ),
    q(
      'Predict the output',
      'What happens on the last line?',
      [
        'It prints 3',
        'It prints 0',
        'It prints the three names again',
        'It throws IllegalStateException',
      ],
      3,
      'A stream can be consumed once. The first terminal operation (`forEach`) used it up, so calling `count()` on the same stream throws.',
      `Stream<String> names = Stream.of("al", "bea", "carl");
names.forEach(System.out::println);
System.out.println(names.count());`,
    ),
    q(
      'Spot the bug',
      'Two orders in the list have the same customer. What does this line do?',
      [
        'Keeps the first order silently',
        'Throws for the duplicate key',
        'Keeps the last order silently',
        'Returns a map of both orders',
      ],
      1,
      'Two-argument `toMap` throws `IllegalStateException: Duplicate key` when keys collide. Add a merge function, or use `groupingBy` if you want all orders per customer.',
      `Map<String, Order> byCustomer = orders.stream()
        .collect(Collectors.toMap(Order::customer, order -> order));`,
    ),
    q(
      'Which is better',
      '`repository.findById(id)` returns `Optional<Order>`, and a missing order should become a 404. Which call is right?',
      [
        '`findById(id).get()`',
        '`findById(id).orElse(null)`',
        '`findById(id).orElseThrow(() -> new OrderNotFoundException(id))`',
        '`findById(id).isPresent() ? findById(id).get() : null`',
      ],
      2,
      '`orElseThrow` states what absence means with a specific exception. `get()` throws a generic error, and returning null pushes the problem to the caller as a later NullPointerException.',
    ),
    q(
      undefined,
      'Why is `parallelStream()` usually a poor choice inside a web request handler?',
      [
        'It shares one thread pool across the JVM',
        'It always runs slower than a loop',
        'It cannot be used with collectors',
        'It turns checked exceptions unchecked',
      ],
      0,
      'Parallel streams use the common pool shared by the whole JVM. In a server already handling many requests concurrently it adds contention, and a blocking lambda can starve other requests.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain how a stream pipeline with `filter`, `map` and `findFirst` executes over five elements where the second one is the first to pass the filter.',
      answer:
        'Nothing runs until `findFirst`. Then elements are pulled one at a time: the first is filtered out; the second passes the filter, goes through `map`, and reaches `findFirst`, which stops the pipeline. The remaining three elements are never examined.',
    },
    {
      prompt: 'How do you compute a total per key with streams, and what does `toMap` do on duplicate keys?',
      answer:
        '`collect(groupingBy(keyFn, summingLong(valueFn)))`, optionally with a map factory such as `TreeMap::new` in the middle for ordering. `toMap(keyFn, valueFn)` throws `IllegalStateException` on a duplicate key unless you pass a third argument, a merge function such as `Long::sum`.',
    },
    {
      prompt: 'What are the rules for using `Optional` well?',
      answer:
        'Use it as a return type for a result that may be absent. Never call `get()`: use `orElse`, `orElseGet`, `orElseThrow`, `ifPresent`, and `map`/`flatMap` to transform. Do not use it for fields, parameters or collections: an empty list is already "nothing".',
    },
  ],
};
