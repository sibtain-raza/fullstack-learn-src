import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const integrationTestcontainers: LessonSource = {
  id: 'integration-testcontainers',
  title: 'Integration tests against a real database',
  level: 'Intermediate',
  summary:
    'Unit tests and slices cannot tell you whether your SQL, migrations, constraints and transactions work. Integration tests can, if they use the real database engine. This lesson covers what to test at this level, how Testcontainers provides a throwaway PostgreSQL, and how to keep the tests isolated, fast and deterministic.',
  objectives: [
    'Explain why an in-memory stand-in database gives false confidence, and what Testcontainers replaces it with',
    'Choose what belongs in an integration test and what should stay in unit or slice tests',
    'Keep tests isolated and deterministic: clean state, no sleeps, no shared leftovers',
  ],
  sections: [
    {
      heading: 'What the faster tests cannot tell you',
      paragraphs: [
        'You now have two kinds of test. Unit tests check logic with fakes in place of the database. Slice tests check the HTTP layer with a mocked service. Both are fast and both are blind to a whole class of failure: everything that happens between your code and the real database. Is the SQL valid for PostgreSQL? Does the migration produce the schema the entities expect? Does the unique constraint actually reject the duplicate? Does the transaction roll back, does the optimistic lock fire, does `ORDER BY` give the order you assumed, does the JSON column round-trip?',
        'A fake repository answers "yes" to all of these, because it is a `HashMap` and has no SQL. A mocked repository answers whatever you told it to. So a green unit and slice suite says nothing about the layer where many real production bugs live. **Integration tests** fill the gap: they start the real application wiring against a real database and exercise the seams.',
        'The common shortcut is to run them against an **in-memory database such as H2**, which is quick to start and needs nothing installed. It is also a trap, and the labs in this path use it only because the course must run with nothing but a JDK. H2 emulates enough of SQL to run simple queries, and then diverges exactly where it matters: window functions, `RETURNING`, JSON operators, array types, locking behaviour, the timing of constraint checks, case sensitivity, and what the query planner does. A suite that is green on H2 is not evidence that PostgreSQL will behave the same way. If production runs PostgreSQL, test on PostgreSQL.',
      ],
    },
    {
      heading: 'Testcontainers: a real database per test run',
      paragraphs: [
        '**Testcontainers** is a Java library that starts Docker containers from inside your tests. You declare "I need a PostgreSQL 16", the library pulls the image if necessary, starts a container on a random free port, waits until the database accepts connections, and removes it when the test run ends. Nothing is installed on the developer\'s machine except Docker, and CI needs only a Docker daemon. Every developer and every pipeline run therefore tests against the same engine version as production, from a clean database.',
        'Spring Boot connects it to the application with almost no code. A field annotated `@ServiceConnection` on a container tells Boot to point the `DataSource` at that container, replacing the need to copy a generated JDBC URL into properties by hand. (Before that existed, the same effect needed a `@DynamicPropertySource` method that registered the URL, user and password with Spring after the container started, and you will still see that form.) Flyway then runs your real migrations against the empty database when the context starts, so the migration files are tested on every run, in the same way they will run in production.',
        'Starting a container takes seconds, so you share it: declare it `static` and annotate the class with `@Testcontainers`, and one container serves every test in the class. Better still, put it in a base class or use the singleton pattern so that every integration test class in the build shares one container and one cached Spring context. The expense is then paid once per build instead of once per test.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderRepositoryIT.java',
          code: `@SpringBootTest
@Testcontainers
class OrderRepositoryIT {

    @Container
    @ServiceConnection                                   // the DataSource now points at this container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired OrderRepository orders;

    @Test
    void theUniqueConstraintRejectsADuplicateReference() {
        orders.save(new Order("REF-1", 1_000));

        assertThatThrownBy(() -> orders.saveAndFlush(new Order("REF-1", 2_000)))
                .isInstanceOf(DataIntegrityViolationException.class);     // the real constraint fired
    }
}`,
        },
        {
          lang: 'xml',
          file: 'pom.xml',
          code: `<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-testcontainers</artifactId>
  <scope>test</scope>
</dependency>
<dependency>
  <groupId>org.testcontainers</groupId>
  <artifactId>postgresql</artifactId>
  <scope>test</scope>
</dependency>`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'In this path\'s labs',
        body: 'The labs run the same test shapes against H2 in PostgreSQL mode, because the course must work with only a JDK and Maven installed. Everything you learn here transfers: only the line that creates the database changes. When you have Docker, swap it for the container above and the tests run against the real engine.',
      },
    },
    {
      heading: 'What to test at this level',
      paragraphs: [
        'Integration tests are slower than the others and they fail in more confusing ways, so spend them where nothing cheaper can reach. They are for the **seams**: the places where your code meets another system. **Non-trivial SQL**: joins, aggregates, custom `@Query` methods, pagination, anything with ordering you rely on. **Constraints and migrations**: unique and foreign-key rules actually enforced, and the whole migration chain running on an empty database. **Transactions and concurrency**: a rollback really undoes both writes, an optimistic lock really rejects the stale update. **Serialisation** to and from JSON columns. And **context wiring**: one test that the whole application starts, which catches missing beans and bad configuration that no slice sees.',
        'They are not for every validation branch, every error message, or every business rule. Those belong in unit and slice tests, where a hundred cases cost a second. A useful discipline: when you are tempted to add an integration test, ask which seam it exercises. If the answer is "none, it is just logic", write the unit test instead.',
        'Name them differently (`*IT` is the Maven convention, run by the failsafe plugin during `verify`) so that `mvn test` stays quick for the edit-and-run loop, and CI runs both. This is the pipeline from the next lesson: fast tests on every change, the slower integration stage after.',
      ],
    },
    {
      heading: 'Isolation and determinism',
      paragraphs: [
        'The worst thing an integration test can be is **flaky**: passing and failing on the same code. Nearly all flakiness comes from three causes, and each has a standard cure.',
        '**Leftover state.** Test A inserts a row and test B, run later, sees it. Which tests run first is not something to rely on, so every test must start from a **known state** and not depend on any other. Two cures. Run each test in a transaction that is **rolled back** at the end (`@Transactional` on the test class), which is fast and leaves nothing behind. It does not work when the code under test starts its own transactions in other threads, or when the transaction behaviour is the thing being tested, and then you need the second cure: **truncate the tables** in a `@BeforeEach`, in an order that respects foreign keys (or with `TRUNCATE ... CASCADE`).',
        '**Time and waiting.** A test that does something asynchronous and then `Thread.sleep(500)` passes on your fast machine and fails on the loaded CI server. Never sleep. Use a library such as **Awaitility**, which polls a condition until it is true or a timeout expires: `await().atMost(5, SECONDS).untilAsserted(() -> assertThat(...))`. It is as fast as the system allows and as patient as it needs to be.',
        '**Shared or generated data.** Hard-coded ids and unique values collide when tests run in parallel or when an earlier failed run left rows. Generate unique values per test (a random suffix on the email), keep each test\'s data inside the test, and never share mutable fixtures between classes. If tests share one database, parallel execution needs separate schemas or unique keys, or it should be switched off.',
        'A final habit: when an integration test fails, you should be able to tell from the message which seam broke. Assert on the specific thing (`isInstanceOf(DataIntegrityViolationException.class)`, `hasSize(3)` with the contents shown), and give assertions a description with `as(...)`. A failure that says only "expected true" costs an hour.',
      ],
      walkthrough: {
        title: 'Why this test fails only on Fridays, and the fix',
        steps: [
          'Test A creates an order with the reference `REF-1`. Test B, in another class, also creates `REF-1`. Each passes alone.',
          'Run together on a clean database, the order of the two classes decides which passes. B runs second and hits the unique constraint: it fails. The build is green when the order happens to be the other way round.',
          'Someone "fixes" it by adding `Thread.sleep(1000)` somewhere unrelated and the order changes. The failure moves to another day, so it looks as if it were random.',
          'The real defect is that the tests share state and rely on order. Add `@BeforeEach void clean() { jdbc.execute("TRUNCATE orders RESTART IDENTITY CASCADE"); }`, so every test begins with an empty table.',
          'Replace hard-coded references with generated ones (`"REF-" + UUID.randomUUID()`), so even without cleanup two tests could not collide.',
          'Now each test passes alone, in any order, and in parallel. That independence is the property to protect: if a test needs another test to have run first, it is not a test, it is a script.',
        ],
      },
    },
  ],
  takeaways: [
    'Unit and slice tests cannot see SQL, constraints, migrations or transactions: integration tests can.',
    'An in-memory H2 diverges from PostgreSQL where it matters; test on the real engine in production.',
    'Testcontainers starts a throwaway real database per test run; `@ServiceConnection` wires it in.',
    'Spend integration tests on seams: non-trivial SQL, constraints, transactions, migrations and context wiring.',
    'Start every test from a known state (rollback or truncate) and never depend on test order.',
    'Never sleep: use Awaitility. Never share mutable fixtures between tests.',
  ],
  exercises: [
    {
      title: 'Why is this suite flaky?',
      prompt:
        'The suite below is green locally and fails now and then on the build server. Find **three** causes of flakiness and write the fix for each.',
      starter: {
        lang: 'java',
        file: 'FlakyIT.java',
        code: `@SpringBootTest
class FlakyIT {

    @Autowired OrderService service;
    @Autowired OrderRepository orders;

    @Test
    void createsAnOrder() {
        service.place("asha@example.com", "KEY-1", 2);

        assertThat(orders.findAll()).hasSize(1);
    }

    @Test
    void ordersByCustomer() {
        service.place("asha@example.com", "KEY-1", 2);
        service.place("ben@example.com", "MOU-2", 1);

        assertThat(orders.findByCustomer("asha@example.com")).hasSize(1);
    }

    @Test
    void sendsAReceiptEventually() throws Exception {
        service.place("asha@example.com", "KEY-1", 2);       // publishes an event handled on another thread
        Thread.sleep(200);

        assertThat(receiptsSent()).isEqualTo(1);
    }
}`,
      },
      hints: [
        'Each test inserts rows. What does the next test find when it starts?',
        'What does `Thread.sleep(200)` assume about a machine that is busy?',
        'The first test asserts `hasSize(1)`. Is that true if another test ran before it?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'FixedIT.java',
          code: `@SpringBootTest
class FixedIT {

    @Autowired OrderService service;
    @Autowired OrderRepository orders;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void cleanDatabase() {                                  // 1. every test starts from nothing
        jdbc.execute("TRUNCATE TABLE order_lines, orders RESTART IDENTITY CASCADE");
    }

    @Test
    void createsAnOrder() {
        service.place("asha@example.com", "KEY-1", 2);

        assertThat(orders.findAll()).hasSize(1);            // now true whatever ran before
    }

    @Test
    void ordersByCustomer() {
        String asha = "asha-" + UUID.randomUUID() + "@example.com";     // 2. no collisions on shared values
        service.place(asha, "KEY-1", 2);
        service.place("ben@example.com", "MOU-2", 1);

        assertThat(orders.findByCustomer(asha)).hasSize(1);
    }

    @Test
    void sendsAReceiptEventually() {
        service.place("asha@example.com", "KEY-1", 2);

        await().atMost(5, SECONDS)                          // 3. wait for the condition, not for a fixed time
                .untilAsserted(() -> assertThat(receiptsSent()).isEqualTo(1));
    }
}`,
        },
      ],
      explanation:
        'One: tests leave rows behind and depend on order. Two: fixed values collide when state is shared. Three: a fixed sleep is a guess about machine speed. Each fix removes a dependency on something the test does not control.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A JDBC repository is implemented against a real database engine and verified by an integration suite with clean state per test, covering constraints, ordering, an atomic claim and a rollback.',
    minutes: 50,
    steps: [
      'Run `./lab integration-testcontainers`. The test base class (`DatabaseTestBase`) is given: it boots the context against H2 in PostgreSQL mode, runs the migration in `db/`, and truncates the tables before every test. Read it, and the comment on how it would use a Testcontainers PostgreSQL when Docker is available.',
      'Implement `JobRepository` with `JdbcTemplate`: `insert` (returns the generated id), `findByStatus` (oldest first, with a limit), and `countByStatus`.',
      'The unique constraint on `reference` is in the migration: make sure `insert` lets the database exception propagate (do not catch and hide it), so the test can see a `DuplicateKeyException`.',
      '`claimNext` must hand each queued job to exactly one worker: one `UPDATE ... WHERE id = (SELECT ... LIMIT 1)` statement, then read back what you claimed. The test runs two claimers at once.',
      '`submitBatch` inserts several jobs in one transaction: if any insert fails, none must remain. Write it with `TransactionTemplate` and read the rollback test.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'You want to confirm that a unique constraint on `orders.reference` really rejects a duplicate. Which test can actually show that?',
      [
        'A unit test with a fake repository',
        'A slice test with a mocked service',
        'An integration test on a real database',
        'A code review of the migration file',
      ],
      2,
      'A fake or a mock has no constraints at all. Only a real database engine, with the migration applied, can reject the duplicate and let you assert the resulting exception.',
    ),
    q(
      'Spot the bug',
      'This test passes alone but fails when the whole class runs. What is the most likely cause?',
      [
        'The assertion is on the wrong type',
        'Another test left a row behind',
        'The container starts too slowly',
        '`@Test` methods must be static',
      ],
      1,
      'The test assumes the table is empty, but a test that ran earlier inserted a row. Start each test from a known state by rolling back or truncating, and never rely on order.',
      `@Test
void createsAnOrder() {
    service.place("asha@example.com", "KEY-1", 2);
    assertThat(orders.findAll()).hasSize(1);
}`,
    ),
    q(
      'Which is better',
      'An asynchronous handler updates a row after the test calls the service. How should the test wait for it?',
      [
        'Sleep for two seconds, then assert',
        'Poll with Awaitility until it holds',
        'Retry the whole test three times',
        'Remove the assertion for stability',
      ],
      1,
      'A fixed sleep is a guess: too short on a busy server, wasted time on a fast one. Awaitility polls until the condition is true or a timeout expires, so it is as fast and as patient as needed.',
    ),
    q(
      undefined,
      'Why is a suite that is green on H2 weak evidence for a PostgreSQL production system?',
      [
        'H2 cannot run SQL queries',
        'H2 differs where behaviour matters',
        'H2 always starts more slowly',
        'H2 lacks a JDBC driver for Java',
      ],
      1,
      'H2 emulates common SQL but diverges for window functions, JSON operators, locking, constraint timing and planner behaviour. A real engine of the same version removes that doubt.',
    ),
    q(
      undefined,
      'What does Testcontainers give a test run?',
      [
        'A mock of the database driver',
        'A copy of the production data',
        'A throwaway real service in Docker',
        'A faster in-memory database engine',
      ],
      2,
      'It starts a real container, such as PostgreSQL, on a free port for the test run and removes it afterwards, so every machine tests against the same engine version from a clean state.',
    ),
    q(
      'Spot the bug',
      'This test is `@Transactional`, so it rolls back, yet it cannot catch the bug it was written for: a duplicate should be rejected. Why?',
      [
        'Rollback tests cannot insert rows',
        'The insert is never sent to the database',
        'The constraint exists only in H2',
        'AssertJ cannot check exceptions',
      ],
      1,
      'Inside a transaction Hibernate defers writes until flush, and the transaction is rolled back before commit, so the INSERT that would violate the constraint may never run. Use `saveAndFlush` (or an explicit flush) so the database sees the statement.',
      `@Transactional
@Test
void duplicateReferenceIsRejected() {
    orders.save(new Order("REF-1"));
    assertThatThrownBy(() -> orders.save(new Order("REF-1")))
            .isInstanceOf(DataIntegrityViolationException.class);
}`,
    ),
  ],
  recall: [
    {
      prompt: 'Why do integration tests exist when unit and slice tests are faster, and what is wrong with testing against H2 for a PostgreSQL system?',
      answer:
        'Fakes and mocks cannot reveal problems in SQL, constraints, migrations, transactions or locking, which are where many production bugs live. H2 emulates only part of SQL and differs for window functions, JSON, locking behaviour, constraint timing and planning, so a green H2 suite is not evidence about PostgreSQL. Test on the real engine, using Testcontainers.',
    },
    {
      prompt: 'What belongs in an integration test, and what does not?',
      answer:
        'The seams: non-trivial SQL and ordering, constraints, migrations running from empty, transactions and concurrency behaviour, JSON column serialisation, and one test that the whole context starts. Not every validation branch, error message or business rule: those belong in unit and slice tests, where many cases are cheap.',
    },
    {
      prompt: 'Name three causes of flaky integration tests and the cure for each.',
      answer:
        'Leftover state and order dependence: start each test from a known state with a rollback or a truncate in `@BeforeEach`. Fixed sleeps for asynchronous work: wait for the condition with Awaitility. Shared or hard-coded data colliding across tests or parallel runs: generate unique values per test and never share mutable fixtures.',
    },
  ],
};
