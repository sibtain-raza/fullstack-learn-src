import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const unitJunit: LessonSource = {
  id: 'unit-junit',
  title: 'JUnit 5, assertions and test doubles',
  level: 'Beginner',
  summary:
    'How to write unit tests that fail for a reason you can read, and how to know whether they are any good. Arrange-act-assert, boundary values, parameterised tests, and the difference between a fake, a stub and a mock. The lab judges your tests by running them against deliberately broken code.',
  objectives: [
    'Structure a focused test with arrange, act and assert, and name it for the behaviour',
    'Choose boundary values and use parameterised tests for input matrices',
    'Decide between a fake, a stub and a mock, and explain why fakes usually age better',
  ],
  sections: [
    {
      heading: 'What a unit test is for',
      paragraphs: [
        'A test is a small program that runs your code and checks the result, so that you find out something broke from a red line in a build and not from a customer. Three properties make the difference between tests that help and tests that people learn to ignore: they run **fast** (a few milliseconds, so you run them constantly), they are **deterministic** (the same result every time, with no clock, network or random numbers leaking in), and they **fail for a reason you can read**, so that the name and the message say what behaviour is broken.',
        'A **unit test** exercises one small piece of logic in isolation: a pure function, or a class whose collaborators are replaced by simple stand-ins. It needs no Spring context, no database and no web server. That is why the first lessons of this path insisted on constructor injection and on passing a `Clock` in: code built that way can be tested by simply writing `new`.',
        'Testing earns its keep in two moments. When you write the code, a test tells you whether it does what you meant. Months later, when someone changes it, the test tells them what they have broken before anyone else does. The second use is the one you are really building for, and it is why a test must describe **behaviour**, not implementation: a test that breaks whenever you refactor, though nothing observable changed, teaches people to delete tests.',
      ],
    },
    {
      heading: 'Arrange, act, assert',
      paragraphs: [
        'Every readable test has three parts, in this order. **Arrange**: build only the objects and data this test needs. **Act**: perform the one operation under test, usually a single method call. **Assert**: check the outcome. When a test has two acts, or assertions about unrelated things, it is really two tests, and a failure will not tell you which behaviour broke.',
        'JUnit 5 marks a method with `@Test`. Name it as a sentence about behaviour, `freeShippingStartsAtFiftyEuros`, not `testShipping1`, and a failing build report reads like a bug description. For assertions use **AssertJ**: `assertThat(actual).isEqualTo(expected)` reads left to right, and its failure messages show both values clearly. For an expected exception, `assertThatThrownBy(() -> ...).isInstanceOf(...).hasMessageContaining(...)` checks the type and the message together.',
        'A failing test should point at the cause. Prefer asserting on a **specific value** to asserting that something "is not null" or "works". And make the data tell the story: `new Item("keyboard", 4_999)` shows more than `new Item("a", 1)`, and a reader can see why the expected total is 4,999 without opening another file.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ShippingTest.java',
          code: `class ShippingTest {

    private final Shipping shipping = new Shipping();            // arrange: nothing but what is needed

    @Test
    void standardShippingIsFreeFromFiftyEuros() {
        long cost = shipping.costCents(5_000, 800, false);       // act: one call

        assertThat(cost).isZero();                               // assert: one behaviour
    }

    @Test
    void justUnderFiftyEurosPaysTheNormalRate() {
        assertThat(shipping.costCents(4_999, 800, false)).isEqualTo(499);
    }

    @Test
    void aZeroWeightParcelIsRejected() {
        assertThatThrownBy(() -> shipping.costCents(1_000, 0, false))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("weight");
    }
}`,
        },
      ],
    },
    {
      heading: 'Boundaries and parameterised tests',
      paragraphs: [
        'Where do bugs live? Overwhelmingly at **boundaries**: the point where a rule changes. If shipping is free from 5,000 cents, the interesting inputs are 4,999 and 5,000, not 100 and 90,000. Programmers write `>` when they mean `>=`, `<` when they mean `<=`, and the mistake changes behaviour at exactly one value. A test suite that checks only comfortable values in the middle of each range passes every one of those bugs.',
        'A habit that finds them: for every comparison in the code, write a test **on** the boundary and one **just beyond** it, on each side. Add the other classic edges: zero, one, empty collection, the maximum, `null` where the API allows it, a negative number, and a duplicate key.',
        'Checking the same rule at many inputs gives you many near-identical tests. A **parameterised test** writes the test once and feeds it a table of inputs and expected results, with each row reported separately. `@ParameterizedTest` with `@CsvSource` is the usual form. The table also documents the rule at a glance, which is better than any comment.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ShippingBoundariesTest.java',
          code: `@ParameterizedTest(name = "{0} g -> {1} cents")
@CsvSource({
    "1,    499",      // lightest
    "1000, 499",      // top of the first band: INCLUDED
    "1001, 899",      // first gram of the second band
    "5000, 899",      // top of the second band: INCLUDED
    "5001, 1999"      // first gram of the heavy band
})
void standardRateByWeight(int grams, long expectedCents) {
    assertThat(shipping.costCents(1_000, grams, false)).isEqualTo(expectedCents);
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Coverage is a signal, not a target',
        body: 'A line is "covered" when a test runs it, whether or not any assertion would notice if it were wrong. A suite can reach 100% coverage and still miss every boundary bug. What matters is whether the tests would fail if the code were broken, and the lab asks you to prove exactly that.',
      },
    },
    {
      heading: 'Does the suite catch bugs? Mutation thinking',
      paragraphs: [
        'There is a direct way to measure the quality of a test suite: **break the code on purpose and see whether a test fails.** Change `>=` to `>`, delete a line, return a different constant. Each such change is called a **mutant**. If the tests still pass, the mutant has **survived**, which proves the suite cannot tell the correct code from broken code at that spot. Tools such as PIT automate this for Java. You can do it by hand on any function: read each line and ask "which test would fail if this were wrong?".',
        'The practice is useful even without a tool. When you finish a test suite, go back through the code under test with a red pen. For each condition, constant and branch, name the test that would catch a one-character change. Where there is no such test, you have found a missing test, and it will almost always be a boundary.',
        'This lab uses the idea in reverse. You are given a shipping calculator and must write the tests. The grader then runs your tests against seven broken versions of the calculator, each with one plausible mistake, and your suite is judged by how many of them it catches. A suite is finished when every mutant is killed, not when the lines are covered.',
      ],
      walkthrough: {
        title: 'Catching an off-by-one mutant',
        steps: [
          'The correct code reads `if (weightGrams <= 1000) return 499;`. A mutant changes it to `if (weightGrams < 1000) return 499;`.',
          'Your suite has a test for 500 g (499 cents) and one for 3,000 g (899 cents). Run against the mutant, both still pass: 500 is below 1000 and 3,000 is far above it. The mutant **survives**.',
          'Look at the changed condition. It behaves differently at exactly one input: 1,000 g, which the correct code prices at 499 and the mutant at 899.',
          'Add a test for 1,000 g expecting 499. Against the correct code it passes. Against the mutant it fails, with "expected 499 but was 899": the mutant is **killed**.',
          'Add 1,001 g expecting 899 as well. Now a mutant that changes the other side of the boundary (`<=` to `>=`, say) is also killed.',
          'The pair of values either side of each boundary is not a coincidence of this example. It is the general technique, and it is what the tests in the lab need.',
        ],
      },
    },
    {
      heading: 'Fakes, stubs and mocks',
      paragraphs: [
        'Real collaborators (a database, a payment gateway, the clock) make tests slow, flaky or impossible, so tests substitute **test doubles**. The vocabulary matters because the choice changes how fragile your tests are.',
        'A **stub** returns canned answers: `when(prices.priceOf("A-1")).thenReturn(499L)`. It exists only to feed the code under test some input. A **mock** is a stub that also **records calls**, so the test can verify an interaction: `verify(mailer).send(email)`. A **fake** is a small, working implementation: an `InMemoryOrderRepository` backed by a `HashMap`, or a `Clock` you move by hand. It behaves like the real thing in the ways your code cares about.',
        'Prefer fakes where you can. A test that asserts on the **result** or the **state** afterwards ("the order is saved with status PAID") keeps passing when you restructure the internals. A test that mocks every collaborator and verifies each call ("`save` was called once, then `send` was called with this exact argument") is a description of the current implementation: it breaks on every refactor, passes while the real behaviour is wrong, and teaches nothing about whether the system works. Use a mock for the one thing that is genuinely an interaction, such as "the email was sent", and nothing more.',
        '**Mockito** is the standard library for stubs and mocks. In a unit test you create them directly with `mock(...)`, or with `@Mock` and the Mockito extension. Two cautions. Never mock a type you do not own in a way that encodes your guess about how it behaves (wrap it in an interface of your own and fake that). And never mock the class you are testing, or simple value objects such as records: just create them.',
      ],
      code: [
        {
          lang: 'java',
          file: 'DoublesTest.java',
          code: `// A fake: a real, simple implementation. The test checks the OUTCOME.
var orders = new InMemoryOrderRepository();
var service = new CheckoutService(orders, fixedPrices, fixedClock);

service.checkout(cart);

assertThat(orders.findAll()).singleElement()
        .satisfies(order -> assertThat(order.status()).isEqualTo(Status.PAID));

// A mock, used for the one real interaction: an email must be sent.
var mailer = mock(Mailer.class);
new CheckoutService(orders, fixedPrices, fixedClock, mailer).checkout(cart);
verify(mailer).send(eq("asha@example.com"), any());

// A stub, feeding a fixed answer
when(prices.priceOf("A-1")).thenReturn(Optional.of(499L));`,
        },
      ],
    },
  ],
  takeaways: [
    'A good test is fast, deterministic, and fails with a name and message that say what broke.',
    'Arrange only what is needed, act once, assert on a specific outcome; name tests as behaviour.',
    'Bugs cluster at boundaries: test on the boundary and just beyond it, on each side.',
    'Parameterised tests turn a table of inputs into many readable cases.',
    'Judge a suite by whether it fails when the code is broken (mutants), not by line coverage.',
    'Prefer fakes and outcome assertions; use mocks only for genuine interactions.',
  ],
  exercises: [
    {
      title: 'Which tests are missing?',
      prompt:
        'This function has one test, which passes. List **five** additional test cases (inputs and expected result) that would catch a one-character change to the code, and for each say which mutation it would catch.',
      starter: {
        lang: 'java',
        file: 'Membership.java',
        code: `/** Years of membership -> discount percent. Negative years are a programming error. */
static int discountPercent(int years) {
    if (years < 0) throw new IllegalArgumentException("years must not be negative");
    if (years >= 10) return 20;
    if (years >= 3)  return 10;
    return 0;
}

@Test
void tenYearMembersGetTwentyPercent() {
    assertThat(discountPercent(15)).isEqualTo(20);
}`,
      },
      hints: [
        'There are two boundaries in the code. Each needs a value on it and a value just before it.',
        'What happens at 0, the other edge of the valid range, and at -1?',
        'Think of `>=` changed to `>`: which single input distinguishes them?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `discountPercent(10)  = 20   catches ">= 10" mutated to "> 10"
discountPercent(9)   = 10   catches ">= 10" mutated to ">= 9", and checks the lower band
discountPercent(3)   = 10   catches ">= 3" mutated to "> 3"
discountPercent(2)   = 0    catches ">= 3" mutated to ">= 2"
discountPercent(0)   = 0    the lowest valid input (catches "< 0" mutated to "<= 0", which would reject 0)
discountPercent(-1)  throws IllegalArgumentException   catches the guard being removed or changed to "< -1"`,
        },
      ],
      explanation:
        'The single existing test (15 years) sits comfortably inside one band and would pass if every boundary were wrong. Every added case is either on a boundary or just beyond it.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'You write a test suite for a shipping calculator; the grader runs it against the correct code (must pass) and against seven broken versions (each must be caught by at least one of your tests).',
    minutes: 45,
    steps: [
      'Run `./lab unit-junit`. Read `Shipping.java` and the rules in its comment. Your work goes in `core/src/test/java/labs/unit_junit/ShippingTest.java`, which starts with a single failing placeholder.',
      'Get the tests from the code under test with `ShippingUnderTest.get()`. Do not call `new` on an implementation: the grader swaps the implementation behind that method.',
      'Write at least eight tests. Use `@ParameterizedTest` with `@CsvSource` for the weight bands, and `assertThatThrownBy` for the invalid weight. Boundaries first.',
      'Run `./lab unit-junit` repeatedly. `MutationCheckTest` reports which mutants survived, by name, such as `HEAVY_BAND_PRICE`. Read the name, work out which input would distinguish that mutant, and add a test.',
      'When every mutant is killed the lab passes. Then look at how few tests that took, and how many inputs were boundaries.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The tests below all pass. Which mutation of the code would they NOT detect?',
      [
        '`>= 10` changed to `> 10`',
        '`return 20` changed to `return 21`',
        '`>= 10` changed to `>= 11`',
        '`return 0` changed to `return 1`',
      ],
      2,
      'The suite tests 15 and 5 years. Changing the threshold to 11 behaves identically for both inputs, so the mutant survives. A test at exactly 10 would kill it.',
      `static int discount(int years) {
    if (years >= 10) return 20;
    return 0;
}
// tests: discount(15) == 20,  discount(5) == 0`,
    ),
    q(
      'Which is better',
      'A test asserts that `repository.save` was called exactly once with a specific argument, then that `mailer.send` was called, in that order. The code is later refactored with no change in behaviour. What probably happens?',
      [
        'The test still passes unchanged',
        'The test fails despite correct code',
        'The test finds a real bug now',
        'The test runs more quickly',
      ],
      1,
      'A test that verifies the sequence of internal calls describes the implementation. It breaks when the internals change even though nothing observable did. Prefer asserting on the outcome with a fake.',
    ),
    q(
      'Spot the bug',
      'What is the main weakness of this test?',
      [
        'It does not use a parameterised test',
        'It asserts nothing specific about the result',
        'It names the class under test',
        'It calls the method only once',
      ],
      1,
      '`isNotNull()` passes for almost any result, including a wrong total. Assert on the exact expected value so that a wrong answer fails with a message showing both numbers.',
      `@Test
void checkoutWorks() {
    Receipt receipt = service.checkout(cart);
    assertThat(receipt).isNotNull();
}`,
    ),
    q(
      undefined,
      'Which input pair best tests the rule "orders of 5,000 cents or more ship free"?',
      [
        '100 and 90,000',
        '4,999 and 5,000',
        '0 and 10,000',
        '5,000 and 6,000',
      ],
      1,
      'The rule changes at exactly 5,000. Testing the value just below and the value on the boundary distinguishes `>=` from `>` and from a shifted threshold; values far from the boundary pass every such bug.',
    ),
    q(
      undefined,
      'What is the difference between a stub and a mock?',
      [
        'A mock returns canned answers; a stub does not',
        'A stub feeds inputs; a mock also verifies calls',
        'A stub needs Spring; a mock does not',
        'There is no difference in practice',
      ],
      1,
      'A stub only returns canned data so the code under test has input. A mock also records the calls it received so a test can verify an interaction. A fake is a small working implementation.',
    ),
  ],
  recall: [
    {
      prompt: 'What makes a unit test useful, and what are the three parts of a well-structured one?',
      answer:
        'It is fast, deterministic, and fails for a reason you can read, describing behaviour rather than implementation. Structure: arrange only what is needed, act with one operation, assert on a specific outcome; name it as a sentence about the behaviour.',
    },
    {
      prompt: 'Why test boundaries, and what does "killing a mutant" mean?',
      answer:
        'Bugs concentrate where a rule changes (`>` versus `>=`, off-by-one), and values in the middle of a range pass those bugs; test on the boundary and just beyond it on each side. A mutant is the code deliberately broken in one small way; a suite kills it if at least one test fails. A surviving mutant shows a missing test.',
    },
    {
      prompt: 'Define fake, stub and mock, and say which you prefer and why.',
      answer:
        'A stub returns canned answers. A mock is a stub that records calls so a test can verify interactions. A fake is a small working implementation such as an in-memory repository. Prefer fakes and assertions on outcomes: they survive refactoring, whereas verifying every internal call ties tests to the current implementation.',
    },
  ],
};
