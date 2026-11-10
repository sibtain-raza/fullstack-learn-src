import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const typesControlFlow: LessonSource = {
  id: 'types-control-flow',
  title: 'Types, strings and control flow',
  level: 'Beginner',
  summary:
    'You know the syntax. This lesson is about the places where Java\'s types behave differently from what the syntax suggests: `==` on objects, integer arithmetic, money, and null. Each is a bug that compiles.',
  objectives: [
    'Predict the result of `==` versus `equals` for strings and boxed numbers',
    'Avoid silent integer overflow, integer division and floating-point money',
    'Handle absent values deliberately instead of meeting `NullPointerException` at run time',
  ],
  sections: [
    {
      heading: 'Two kinds of value',
      paragraphs: [
        'Java has exactly two kinds of type, and almost every trap in this lesson follows from the difference. **Primitives** (`int`, `long`, `double`, `boolean`, `char` and three smaller ones) hold the value itself. A variable of type `int` *is* the number. **References** hold the location of an object on the heap. A variable of type `String`, `List` or `Order` is an arrow pointing at an object, or `null`, which is an arrow pointing at nothing.',
        'Assignment copies whatever the variable holds. For a primitive that copies the number, so the two variables are independent. For a reference it copies the arrow, so both variables point at the **same object**, and a change made through one is visible through the other. Method calls work the same way: Java always passes a copy of the variable, which for an object means a copy of the arrow.',
        'Each primitive has an object twin, called a **wrapper**: `Integer` for `int`, `Long` for `long`, and so on. They exist because collections can only hold objects, so `List<int>` is not allowed but `List<Integer>` is. Java converts between the two automatically (**autoboxing**), which is convenient and hides two problems: a wrapper can be `null`, and comparing wrappers is not the same as comparing numbers.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Values.java',
          code: `int a = 5;
int b = a;            // copies the number
b++;                  // a is still 5

List<String> x = new ArrayList<>();
List<String> y = x;   // copies the arrow: one list, two names
y.add("hello");
x.size();             // 1

Integer count = null;
int n = count;        // compiles. NullPointerException at run time (unboxing null)`,
        },
      ],
    },
    {
      heading: '`==` compares arrows, `equals` compares content',
      paragraphs: [
        'For primitives, `==` compares values, as you would expect. For references, `==` asks a different question: "are these two arrows pointing at the very same object?" It does not look inside the objects at all. To ask "do these two objects hold the same content?" you call `equals`.',
        'This is the single most common bug written by people coming from JavaScript, because the wrong version often works. String literals in your source code are stored once and shared, so two variables assigned the literal `"PAID"` really do point at the same object and `==` returns true. A string that arrives at run time, from a request body, a database row or `new String(...)`, is a different object with the same characters. Your test, written with literals, passes. Production, fed by a JSON parser, takes the other branch.',
      ],
      walkthrough: {
        title: 'Why `status == "PAID"` passes the test and fails in production',
        steps: [
          'The compiler sees the literal `"PAID"` in your code and stores a single `String` object for it in a shared pool.',
          'In the test you write `String status = "PAID";`. That is the same literal, so `status` points at the pooled object.',
          '`status == "PAID"` compares two arrows to the same object. It is `true`. The test is green.',
          'In production the status arrives in a request. The JSON parser builds a **new** `String` object containing the characters P, A, I, D.',
          '`status == "PAID"` now compares an arrow to the new object with an arrow to the pooled one. Different objects: `false`. The order is treated as unpaid.',
          '`status.equals("PAID")` compares the characters and is `true` in both cases. Writing it as `"PAID".equals(status)` is also safe when `status` is null.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'The same trap exists for Integer and Long',
        body: '`Integer` objects for values from -128 to 127 are cached and shared, so `==` on two small boxed numbers happens to be true. For 128 and above it is false. Code that compares ids with `==` therefore works in tests with ids 1, 2, 3 and breaks in production at id 128. Compare wrappers with `equals`, or unbox them to primitives first.',
      },
    },
    {
      heading: 'Arithmetic that goes wrong quietly',
      paragraphs: [
        'JavaScript has one number type. Java has several, each with fixed size, and the compiler will not stop you from using the wrong one. Three behaviours cause real incidents.',
        '**Overflow.** An `int` is 32 bits and holds up to 2,147,483,647. Add one more and it wraps around to a large negative number, with no exception. Two billion sounds like a lot until you store money in cents, time in milliseconds or a row count for a busy table. Use `long` for those. When overflow would be a bug, `Math.addExact` and `Math.multiplyExact` throw instead of wrapping.',
        '**Integer division.** Dividing two integers gives an integer, discarding the remainder: `7 / 2` is `3`, and `1 / 2` is `0`. So `int percent = done / total * 100` is `0` for every unfinished case. Multiply first (`done * 100 / total`), or convert one side to `double` if you want a fraction.',
        '**Floating point is not decimal.** `double` stores binary fractions, and most decimal fractions cannot be represented exactly. `0.1 + 0.2` is `0.30000000000000004`. For measurements that is fine. For money it is not: totals drift by a cent, and two amounts that should be equal are not. Represent money either as a whole number of the smallest unit in a `long` (cents), or as `BigDecimal` constructed from a string. Never `new BigDecimal(0.1)`, which faithfully captures the inexact binary value.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Arithmetic.java',
          code: `int big = Integer.MAX_VALUE;
big + 1;                               // -2147483648, silently

long millisPerYear = 365 * 24 * 60 * 60 * 1000;    // WRONG: int maths overflows first
long correct       = 365L * 24 * 60 * 60 * 1000;   // the L makes it long maths

3 / 4 * 100;                           // 0   (3 / 4 is 0)
3 * 100 / 4;                           // 75

0.1 + 0.2 == 0.3;                      // false
new BigDecimal("0.10").add(new BigDecimal("0.20"));          // 0.30 exactly
new BigDecimal("19.99").multiply(BigDecimal.valueOf(3))
        .setScale(2, RoundingMode.HALF_UP);                  // 59.97`,
        },
      ],
    },
    {
      heading: 'Strings are immutable',
      paragraphs: [
        'A `String` can never change after it is created. Every method that looks like it modifies one (`trim`, `toUpperCase`, `replace`, `concat`) returns a **new** string and leaves the original untouched. Forgetting to use the return value is a classic silent bug: `name.trim();` on its own line does nothing at all.',
        'Immutability is a feature. A string can be shared between threads, used as a map key and passed to any method without the worry that someone will alter it. The cost shows up only in loops: building a long string with `+=` creates a new object on each pass. Use `StringBuilder` there, or `String.join` and streams.',
        'Two more string facts earn their place. `isBlank()` is true for empty or whitespace-only text and is usually what you want when validating input, where `isEmpty()` would accept a single space. And comparing case-insensitively is `equalsIgnoreCase`, not lower-casing both sides yourself.',
      ],
    },
    {
      heading: 'Control flow and null',
      paragraphs: [
        'Most control flow is what you already know. Two forms are worth adopting. The modern **switch expression** uses arrows, returns a value, has no fall-through, and for an `enum` the compiler makes you cover every case, so adding a new enum constant turns every incomplete switch into a compile error. That is a guarantee no `if`/`else if` chain gives you. And `var` lets the compiler infer a local variable\'s type from its initialiser; the variable is still statically typed, so use it where the type is obvious from the right-hand side.',
        '`null` is the last trap. Any reference may be null, the compiler does not track it, and calling a method on it throws `NullPointerException`. You cannot remove null from Java, but you can keep it at the edges. Validate inputs where they enter (`Objects.requireNonNull(order, "order")` fails immediately with a clear message, instead of three calls later). Return empty collections, never null ones. Return `Optional<T>` from a method that might find nothing, which forces the caller to decide what "nothing" means. Put the constant first in comparisons: `"PAID".equals(status)`.',
        'Since Java 14 the exception message tells you exactly what was null: "Cannot invoke String.trim() because the return value of Customer.name() is null". Read the whole message before reaching for the debugger.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Shipping.java',
          code: `enum Tier { STANDARD, EXPRESS, SAME_DAY }

static long shippingCents(Tier tier) {
    return switch (tier) {          // no default: the compiler checks every Tier is handled
        case STANDARD -> 499;
        case EXPRESS  -> 999;
        case SAME_DAY -> 1999;
    };
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Primitives hold values; references hold arrows to objects, and assignment copies the arrow.',
    '`==` on objects compares identity. Use `equals` for strings and boxed numbers.',
    '`int` overflows silently and integer division truncates: use `long`, and multiply before dividing.',
    'Never use `double` for money: use cents in a `long`, or `BigDecimal` built from a string.',
    'String methods return new strings; ignoring the result does nothing.',
    'Keep null at the edges: validate inputs, return empty collections or `Optional`.',
  ],
  exercises: [
    {
      title: 'Predict five results',
      prompt:
        'Without running it, write down what each numbered line evaluates to (or throws). Then explain each in one sentence. Two of them are the kind of bug that passes a unit test.',
      starter: {
        lang: 'java',
        file: 'Predict.java',
        code: `String a = "paid";
String b = new String("paid");
Integer x = 127, y = 127;
Integer p = 1000, q = 1000;
String name = "  Asha ";
name.trim();

/* 1 */ a == b
/* 2 */ x == y
/* 3 */ p == q
/* 4 */ name.length()
/* 5 */ 5 / 2 * 2.0`,
      },
      hints: [
        'For 1 to 3, ask whether the two variables point at the same object.',
        'For 4, what did `name.trim()` change?',
        'For 5, evaluate left to right and note the type of each intermediate result.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `1  false   b is a new object; == compares arrows, not characters
2  true    Integers from -128 to 127 are cached, so both point at one object
3  false   1000 is outside the cache: two different Integer objects
4  7       trim() returned a new string that was thrown away; name is unchanged
5  4.0     5 / 2 is integer division = 2, then 2 * 2.0 = 4.0`,
        },
      ],
      explanation:
        'Lines 2 and 3 are the dangerous pair: the same code gives different answers depending on the size of the number. Tests use small ids, production does not.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A checkout calculator gives exact, correct totals after you fix five bugs that all compile: string identity, boxed comparison, overflow, integer division and floating-point money.',
    minutes: 30,
    steps: [
      'Run `./lab types-control-flow`. Five tests fail, one per bug. Each test name states the rule that is broken.',
      'Open `Checkout.java`. Do not rewrite it: find and fix one bug per failing test, and rerun after each.',
      '`isPaid` and `sameCustomer` are the two comparison bugs. Read each test input to see why the current code returns false.',
      '`totalCents` overflows for large orders, `percentComplete` always returns 0 or 100, and `priceWithTax` drifts by fractions of a cent.',
      'For `priceWithTax`, use `BigDecimal` and round to two places with `RoundingMode.HALF_UP`.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this print?',
      ['true true', 'true false', 'false true', 'false false'],
      2,
      '`a == b` is false: `new String` creates a separate object. `a.equals(b)` is true: the characters match. `==` compares identity, `equals` compares content.',
      `String a = "paid";
String b = new String("paid");
System.out.println((a == b) + " " + a.equals(b));`,
    ),
    q(
      'Spot the bug',
      'This progress calculation returns 0 for every order that is not fully shipped. Why?',
      [
        'The result should be a `long`',
        'The division happens before the multiply',
        'The parameters must be boxed `Integer` values',
        '`shipped` may be negative here',
      ],
      1,
      '`shipped / total` is integer division and is 0 whenever shipped is less than total. Multiply first: `shipped * 100 / total`.',
      `int percent(int shipped, int total) {
    return shipped / total * 100;
}`,
    ),
    q(
      undefined,
      'A price is stored in a `double`. Which problem should you expect?',
      [
        'Totals that are off by tiny fractions',
        'Values wrapping around to negative',
        'Null pointer errors when unboxing',
        'Prices limited to whole numbers',
      ],
      0,
      '`double` cannot represent most decimal fractions exactly, so sums drift (0.1 + 0.2 is not 0.3). Use cents in a `long` or `BigDecimal`.',
    ),
    q(
      'Predict the output',
      'What is the value of `total`?',
      ['2147483648', '-2147483648', '2147483647', 'An exception is thrown'],
      1,
      'Adding 1 to the largest `int` wraps around to the smallest, with no error. Use `long`, or `Math.addExact` if overflow should throw.',
      `int total = Integer.MAX_VALUE;
total = total + 1;`,
    ),
    q(
      'Which is better',
      '`status` comes from a request and may be null. Which check is correct and cannot throw?',
      [
        '`status == "PAID"`',
        '`status.equals("PAID")`',
        '`"PAID".equals(status)`',
        '`status.compareTo("PAID") == 0`',
      ],
      2,
      'Calling `equals` on the constant compares content and simply returns false for null. `==` compares identity, and the other two throw `NullPointerException` when `status` is null.',
    ),
  ],
  recall: [
    {
      prompt: 'Why can `status == "PAID"` pass a unit test and fail in production?',
      answer:
        '`==` on objects compares identity. String literals are pooled, so in a test both sides are the same object. A string built at run time (from JSON or a database) is a different object with the same characters, so `==` is false. `equals` compares the characters.',
    },
    {
      prompt: 'Name three arithmetic behaviours in Java that produce wrong results without any error, and the fix for each.',
      answer:
        'Integer overflow wraps silently: use `long` or `Math.addExact`. Integer division drops the remainder: multiply before dividing or use a double. `double` cannot hold decimal fractions exactly: use cents in a `long` or `BigDecimal` created from a string.',
    },
    {
      prompt: 'List four habits that keep `NullPointerException` out of your code.',
      answer:
        'Validate inputs where they enter (`Objects.requireNonNull`). Return empty collections, never null. Return `Optional` when a result may be absent. Call `equals` on the constant (`"PAID".equals(status)`). Also beware unboxing a null wrapper.',
    },
  ],
};
