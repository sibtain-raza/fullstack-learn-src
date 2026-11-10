import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const collectionsGenerics: LessonSource = {
  id: 'collections-generics',
  title: 'Collections and generics',
  level: 'Beginner',
  summary:
    'Pick a collection by the question you will ask it. How `HashMap` finds a key, which collections keep an order, why removing inside a loop explodes, and enough generics to read any library signature.',
  objectives: [
    'Choose between List, Set, Map and Deque, and between their hash, linked and tree variants',
    'Explain how a HashMap lookup works and what each operation costs',
    'Write and read generic methods, including bounded types and wildcards',
  ],
  sections: [
    {
      heading: 'Choose by the question you ask',
      paragraphs: [
        'JavaScript gives you arrays and objects and you make them do everything. Java has a dozen collection types, and the choice is not style: each one makes a different operation fast. The way to choose is to ask what question the code will put to the collection most often.',
        '"Give me the items in order, or the one at position i" is a **List**. Use `ArrayList` unless you have measured a reason not to; it is a resizable array, fast to read by index and to append to. "Is this item present?" is a **Set**: no duplicates, and a membership test that does not get slower as the set grows. "What value belongs to this key?" is a **Map**. "Give me the next one to process" is a **Deque** (`ArrayDeque`), which adds and removes efficiently at both ends and serves as both a queue and a stack.',
        'The cost difference is large enough to matter on a server. `list.contains(x)` walks the list, so checking 10,000 ids against a list of 10,000 is up to 100 million comparisons. The same check against a `HashSet` is 10,000 lookups. Nothing in the code looks wrong; it is simply the wrong type for the question.',
      ],
      code: [
        {
          lang: 'text',
          file: 'choosing.txt',
          code: `Type            Keeps order?            contains / get by key     Typical use
ArrayList       insertion, by index     slow: scans every item    most lists
ArrayDeque      insertion, both ends    slow: scans every item    queues, stacks
HashSet         no order at all         fast, any size            "have I seen this?"
LinkedHashSet   insertion order         fast, any size            de-duplicate, keep order
TreeSet         sorted                  fairly fast (log n)       sorted unique values
HashMap         no order at all         fast, any size            lookups by key
LinkedHashMap   insertion order         fast, any size            predictable output, LRU caches
TreeMap         sorted by key           fairly fast (log n)       ranges, "nearest key"`,
        },
      ],
    },
    {
      heading: 'How a HashMap finds a key',
      paragraphs: [
        '`HashMap` is the collection you will use most, and its speed is not magic. Inside it is an array of **buckets**. To store or find an entry, it computes a number from the key and uses that number to pick a bucket directly, without looking at the others. This is why the previous lesson insisted on `hashCode` and `equals` agreeing: the map trusts them completely.',
      ],
      walkthrough: {
        title: '`stock.get(new Sku("A-1"))`, step by step',
        steps: [
          'The map calls `key.hashCode()`. Say it returns 2,063,089.',
          'It reduces that number to a bucket index. With 16 buckets, the index is the hash modulo 16: bucket 1.',
          'It goes straight to bucket 1. The other 15 buckets are never examined. That jump is what makes a lookup independent of the map\'s size.',
          'Bucket 1 may hold several entries whose keys happened to land there (a **collision**). The map compares each one to your key with `equals`.',
          'The entry whose key is equal is returned. If none is equal, the result is `null`.',
          'When the map gets about three-quarters full, it doubles the array and redistributes the entries, so buckets stay short.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A HashMap has no order',
        body: 'Iterating a `HashMap` returns entries in bucket order, which depends on the hash codes and the array size. It can look stable in tests and change when the map grows or the JVM version changes. If output order matters (an API response, a report, a test assertion), use `LinkedHashMap` for insertion order or `TreeMap` for sorted keys.',
      },
    },
    {
      heading: 'Mutability, views and copies',
      paragraphs: [
        'Collections are objects on the heap, so handing one to another method hands over the arrow, not a copy. Whoever receives your list can add to it, and you will see the change. On a server, where one object can be reached by several requests, a collection that "someone else" can modify is a standing invitation to bugs. There are three levels of protection, and they are easy to confuse.',
        '`List.of(a, b)` and `Map.of(k, v)` create **immutable** collections: any attempt to modify one throws `UnsupportedOperationException`. They also reject null elements. `List.copyOf(other)` makes an immutable **copy**: later changes to `other` do not affect it. `Collections.unmodifiableList(other)` makes a read-only **view**: you cannot modify through the view, but if someone changes `other`, the view shows the change. For data you intend to keep, you want a copy, not a view.',
        'One more distinction that trips people up: `Arrays.asList(...)` and `stream.toList()` are not `ArrayList`s. The first is fixed-size, the second is immutable. If you need to add elements later, create a real one: `new ArrayList<>(source)`.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Copies.java',
          code: `List<String> source = new ArrayList<>(List.of("a", "b"));

List<String> view = Collections.unmodifiableList(source);   // read-only window
List<String> copy = List.copyOf(source);                    // independent snapshot

source.add("c");

view.size();    // 3  <- the view follows the source
copy.size();    // 2  <- the copy does not
copy.add("x");  // UnsupportedOperationException`,
        },
      ],
    },
    {
      heading: 'Removing while iterating',
      paragraphs: [
        'Sooner or later you will write a loop that removes items from the list it is looping over, and Java will throw `ConcurrentModificationException`. The name is misleading: no threads are involved. A for-each loop uses a hidden **iterator**, and the iterator notices that the list was changed behind its back and refuses to continue, because its position no longer means anything.',
        'It is worse when it does not throw. Removing the second-to-last element happens to end the loop early without an exception, silently skipping the last element. So the buggy code can pass a test, depending on which element matches.',
        'The fixes are all one-liners. `list.removeIf(item -> item.discontinued())` is the clearest. Building a new list with a stream and `filter` avoids mutation altogether, which is usually the better design. If you must loop by hand, use an explicit `Iterator` and call `iterator.remove()`. The same rule applies to maps: use `map.entrySet().removeIf(...)` or `map.values().removeIf(...)`.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Remove.java',
          code: `// Throws ConcurrentModificationException (or silently skips an element)
for (Product product : products) {
    if (product.discontinued()) products.remove(product);
}

// Correct, in place
products.removeIf(Product::discontinued);

// Correct, without changing the original
List<Product> active = products.stream().filter(p -> !p.discontinued()).toList();`,
        },
      ],
    },
    {
      heading: 'Generics: types with a blank to fill in',
      paragraphs: [
        'The `<String>` in `List<String>` is a **type argument**. `List` was written once with a blank, `List<E>`, and you fill the blank where you use it. The compiler then checks every use: you cannot add an `Integer` to a `List<String>`, and what you take out is already a `String`, with no cast. Generics exist to move errors from run time to compile time.',
        'You can write your own. A generic **method** declares its type parameters before the return type. `static <T> Optional<T> firstOf(List<T> items)` reads as: "for any type T, give me a list of T and I will return an optional T". The compiler works out T from the argument.',
        'Two refinements appear in every library signature. A **bound** restricts the blank: `<T extends Comparable<T>>` means "any T that can be compared with itself", which lets the method body call `compareTo`. A **wildcard** `?` says "some type I do not need to name". `List<? extends Number>` is a list of some kind of number that you can read `Number`s from. `Comparator<? super T>` is a comparator that can handle T or anything more general. The memory aid is **PECS**: producer `extends`, consumer `super`. If the parameter only gives you values, use `extends`; if it only takes values from you, use `super`.',
        'One surprise remains. `List<Integer>` is **not** a subtype of `List<Number>`, even though `Integer` is a subtype of `Number`. If it were, a method could add a `Double` to your list of integers. A method that only reads should therefore accept `List<? extends Number>`, which takes both.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Generic.java',
          code: `// A generic record: a page of anything.
public record Page<T>(List<T> items, int number, int totalPages) {}

// A generic method: K is whatever the key function returns.
static <T, K> Map<K, List<T>> groupBy(Collection<T> items, Function<? super T, ? extends K> keyOf) {
    Map<K, List<T>> groups = new LinkedHashMap<>();
    for (T item : items) {
        groups.computeIfAbsent(keyOf.apply(item), key -> new ArrayList<>()).add(item);
    }
    return groups;
}

Map<String, List<Product>> byCategory = groupBy(products, Product::category);`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'computeIfAbsent replaces the null check',
        body: '`map.computeIfAbsent(key, k -> new ArrayList<>()).add(value)` creates the list the first time a key is seen and reuses it afterwards. For counting, `map.merge(key, 1, Integer::sum)` does the same job for numbers. Both are clearer than `if (!map.containsKey(key))`.',
      },
    },
  ],
  takeaways: [
    'List for order and position, Set for membership, Map for lookup by key, Deque for "next".',
    'A HashMap jumps to a bucket from `hashCode` and confirms with `equals`; it has no order.',
    'Use LinkedHashMap or TreeMap when iteration order matters.',
    '`List.copyOf` is a snapshot; `unmodifiableList` is a view that follows the original.',
    'Never remove from a collection inside a for-each over it: use `removeIf` or build a new one.',
    'Generics move type errors to compile time; producer `extends`, consumer `super`.',
  ],
  exercises: [
    {
      title: 'Pick the collection',
      prompt:
        'For each requirement, name the collection type you would use and why. Be specific: `HashMap`, `LinkedHashMap`, `TreeMap`, `HashSet`, `LinkedHashSet`, `ArrayList` or `ArrayDeque`.\n\n(a) Reject a request whose idempotency key has been seen before, among millions of keys. (b) Return the tags of an article without duplicates, in the order the author typed them. (c) Hold pending emails, sending the oldest first. (d) Look up a user\'s permissions by user id. (e) Show total sales per month, with months in calendar order. (f) Build a JSON object whose fields must appear in the order they were added.',
      hints: [
        'Membership test at scale: which family does not slow down as it grows?',
        'Two of these need a guaranteed order; one needs sorted order, one insertion order.',
        'Oldest first means removing from the opposite end to where you add.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) HashSet         membership test that stays fast at any size
(b) LinkedHashSet   no duplicates, and insertion order is kept
(c) ArrayDeque      add at the tail, take from the head (a queue)
(d) HashMap         lookup by key; order is irrelevant
(e) TreeMap         keys kept sorted, so months come out in order
(f) LinkedHashMap   lookup by key plus insertion order when iterating`,
        },
      ],
      explanation:
        'Three questions settle it: do I look things up by key, do I need uniqueness, and which order (none, insertion, sorted) must iteration follow?',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A product catalog answers eight questions correctly by using the right collection for each, including two generic methods you write yourself.',
    minutes: 40,
    steps: [
      'Run `./lab collections-generics`. Work through `Catalog.java` from top to bottom; each method names the behaviour the tests check.',
      '`removeDiscontinued` contains the classic remove-inside-a-loop bug. Run its test first and read the exception before fixing it.',
      'For `uniqueTags`, `countByCategory` and `groupByCategory`, the tests check iteration order, so the choice between hash, linked and tree variants matters.',
      '`topByPrice` must not change the list it is given.',
      'Then `RecentlyViewed`: a bounded, most-recent-first list without duplicates.',
      'Finish with the two generic methods in `Generic.java`. The signatures are given; read them aloud before writing the bodies.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What happens when this runs?',
      [
        'It prints [a, c]',
        'It prints [a, b, c]',
        'It throws ConcurrentModificationException',
        'It throws ArrayIndexOutOfBoundsException',
      ],
      2,
      'The for-each loop\'s iterator detects that the list was changed during iteration and fails on its next step. Use `removeIf` instead.',
      `List<String> items = new ArrayList<>(List.of("a", "b", "c"));
for (String item : items) {
    if (item.equals("a")) items.remove(item);
}
System.out.println(items);`,
    ),
    q(
      'Predict the output',
      'What does this print?',
      ['2 2', '3 2', '2 3', '3 3'],
      1,
      'The unmodifiable **view** follows its source, so it now has 3 elements. `List.copyOf` took a snapshot before the change and still has 2.',
      `List<String> source = new ArrayList<>(List.of("a", "b"));
List<String> view = Collections.unmodifiableList(source);
List<String> copy = List.copyOf(source);
source.add("c");
System.out.println(view.size() + " " + copy.size());`,
    ),
    q(
      'Which is better',
      'An endpoint must return totals per country with the countries in alphabetical order. Which map should hold them?',
      ['HashMap', 'LinkedHashMap', 'TreeMap', 'IdentityHashMap'],
      2,
      '`TreeMap` keeps its keys sorted, so iterating gives alphabetical order. `HashMap` has no order, and `LinkedHashMap` gives insertion order, which is only alphabetical by accident.',
    ),
    q(
      undefined,
      'Why does a `HashMap` lookup stay fast as the map grows?',
      [
        'It keeps its keys sorted for binary search',
        'It jumps to one bucket chosen by the hash',
        'It remembers the most recent lookups',
        'It compares the key with every entry',
      ],
      1,
      'The hash code selects a bucket directly, so only the few entries in that bucket are compared with `equals`, however many entries the map holds.',
    ),
    q(
      'Spot the bug',
      'This method should total any list of numbers. Why does the call not compile?',
      [
        '`double` cannot hold integer values',
        'A `List<Integer>` is not a `List<Number>`',
        '`List.of` returns an unmodifiable list',
        'Generic methods cannot be `static`',
      ],
      1,
      'Generic types do not follow their arguments\' subtyping. Declare the parameter as `List<? extends Number>` so it accepts a list of any kind of number.',
      `static double sum(List<Number> values) { /* ... */ }

sum(List.of(1, 2, 3));   // List<Integer>`,
    ),
  ],
  recall: [
    {
      prompt: 'Explain how `HashMap.get(key)` finds an entry, and why iteration order is not guaranteed.',
      answer:
        'It calls `hashCode()` on the key, reduces it to a bucket index, and goes straight to that bucket. Entries there are compared with `equals` and the matching one is returned. Iteration walks the buckets, whose layout depends on hash codes and the array size, so the order is arbitrary and can change when the map resizes.',
    },
    {
      prompt: 'What is the difference between `List.copyOf(x)` and `Collections.unmodifiableList(x)`?',
      answer:
        '`copyOf` creates an independent immutable snapshot: later changes to `x` do not show. `unmodifiableList` creates a read-only view over `x`: you cannot change it through the view, but changes made to `x` are visible through it.',
    },
    {
      prompt: 'Why does removing from a list inside a for-each loop fail, and what are two correct alternatives?',
      answer:
        'The loop uses an iterator that detects the list changed underneath it and throws `ConcurrentModificationException` (or, in one case, silently skips an element). Use `list.removeIf(predicate)`, or build a new list with a stream and `filter`. An explicit `Iterator` with `iterator.remove()` also works.',
    },
  ],
};
