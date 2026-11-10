import type { TrackSource as Track } from './types';

export const dataTrack: Track = {
  id: 'data',
  title: 'Data & persistence',
  kicker: 'Track 04',
  description:
    'SQL, JPA, transactions and schema migrations. Most backend bugs and nearly all slow endpoints live here.',
  accent: 'blue',
  requires: ['java', 'spring'],
  lessons: [
    {
      id: 'sql-indexes',
      title: 'SQL, joins and indexes',
      minutes: 28,
      level: 'Beginner',
      summary:
        'Read query plans, choose indexes that match your predicates, and understand why an index is not free.',
      objectives: [
        'Write joins and aggregations without N+1 thinking',
        'Read a query plan and spot a sequential scan',
        'Design composite indexes in the right column order',
      ],
      sections: [
        {
          heading: 'The relational model in practice',
          paragraphs: [
            'Tables are sets of rows with a primary key. Foreign keys encode relationships and let the database enforce them — use them. `JOIN` combines rows by a predicate; `LEFT JOIN` keeps unmatched rows with nulls; `GROUP BY` collapses rows for aggregation.',
            'Write the query you need, then measure. `EXPLAIN ANALYZE` (Postgres) shows the plan, the estimated rows and the actual time. A plan that says `Seq Scan` on a large table is your first suspect; an estimate wildly different from the actual row count means stale statistics.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'orders.sql',
              code: `SELECT c.email,
       count(o.id)               AS order_count,
       coalesce(sum(o.total_cents), 0) AS lifetime_cents
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
                   AND o.created_at >= now() - interval '90 days'
WHERE c.marketing_opt_in = true
GROUP BY c.email
HAVING count(o.id) >= 2
ORDER BY lifetime_cents DESC
LIMIT 50;`,
            },
            {
              lang: 'sql',
              file: 'indexes.sql',
              code: `-- Matches: WHERE customer_id = ? AND created_at >= ? ORDER BY created_at DESC
CREATE INDEX idx_orders_customer_recent
    ON orders (customer_id, created_at DESC);

-- Partial index keeps only rows you actually query
CREATE INDEX idx_orders_open ON orders (created_at)
    WHERE status = 'OPEN';

EXPLAIN ANALYZE
SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;`,
            },
          ],
        },
        {
          heading: 'Index mechanics',
          paragraphs: [
            'A B-tree index stores sorted keys with pointers to rows. Equality and range predicates on the leading columns can use it; sorting on the indexed order can skip the sort step. A composite index on `(customer_id, created_at)` serves queries filtering by customer and ordering by date, but not a query that filters only by date.',
            'Every index costs write throughput and disk. An unused index is pure overhead — check usage statistics. For text search use a trigram or full-text index; for JSON fields consider a generated column with an index instead of a per-request scan.',
            'Selectivity decides usefulness: an index on a boolean column with two values rarely helps for a large table. Prefer indexes on columns you filter and join on, not on everything.',
          ],
          callout: {
            tone: 'deep',
            title: 'The covering index',
            body: 'If an index contains every column a query needs, the database answers from the index alone (`Index Only Scan`). It is the closest thing to a free lunch, but it duplicates data — measure before adding one.',
          },
        },
        {
          heading: 'Normalisation and when to break it',
          paragraphs: [
            'Normalise until updates have exactly one home: one fact, one place. Then denormalise deliberately for reads — a cached counter, a duplicated display name on an order — and accept that you now own keeping copies consistent.',
            'Transactions, not hope, protect multi-table writes. And when a report gets slow, a materialised view or a read replica is usually a better answer than reshaping your schema around one query.',
          ],
        },
      ],
      quiz: [
        {
          question: 'An index on `(customer_id, created_at)` best serves which query?',
          options: [
            'Filter by created_at only',
            'Filter by customer_id and order by created_at',
            'Sort the whole table by status',
            'Select all rows',
          ],
          answer: 1,
          explanation:
            'The leading column must match the equality predicate; the second column then supports range filtering and ordering.',
        },
        {
          question: '`EXPLAIN ANALYZE` differs from `EXPLAIN` by…',
          options: [
            'Formatting the SQL',
            'Executing the query and reporting actual times and rows',
            'Creating an index automatically',
            'Rolling back the transaction',
          ],
          answer: 1,
          explanation:
            'ANALYZE runs the statement (inside a transaction you can roll back) and shows real execution statistics.',
        },
      ],
      takeaways: [
        'Use EXPLAIN ANALYZE before guessing at an index.',
        'Composite index order is chosen by the queries, not by the table.',
        'Normalise for correctness, denormalise on purpose with a consistency plan.',
      ],
    },
    {
      id: 'jpa-n-plus-one',
      title: 'JDBC, JPA and the N+1 problem',
      minutes: 28,
      level: 'Intermediate',
      summary:
        'Hibernate is convenient until it runs 300 queries for one request. Learn fetch strategies, projections and when to drop to SQL.',
      objectives: [
        'Configure a connection pool and understand its limits',
        'Map entities and fetch relations intentionally',
        'Detect and fix N+1 queries with joins or projections',
      ],
      sections: [
        {
          heading: 'The pool is the real limit',
          paragraphs: [
            'Every request borrows a connection from HikariCP and returns it. A pool of 10 connections means at most 10 concurrent database operations, no matter how many request threads exist. Queuing is normal; exhaustion means the pool is too small for the latency, or a query holds a connection too long.',
            'Set `maximumPoolSize` deliberately and keep `connectionTimeout` short enough to fail fast. Opening a transaction and then calling a slow external API pins a connection while doing nothing — move the call outside the transaction.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `spring:
  datasource:
    hikari:
      maximum-pool-size: 20
      minimum-idle: 5
      connection-timeout: 2000
      max-lifetime: 1800000
  jpa:
    open-in-view: false
    properties:
      hibernate:
        jdbc.batch_size: 50
        order_inserts: true`,
            },
          ],
        },
        {
          heading: 'Entities, lazy relations and N+1',
          paragraphs: [
            '`@ManyToOne` defaults to EAGER, `@OneToMany` to LAZY. Accessing a lazy relation outside a session throws `LazyInitializationException`; leaving `open-in-view` on hides that by keeping the session open for the whole request — which quietly loads data during JSON serialisation. Turn it off and fetch what you need explicitly.',
            'N+1 looks like this: load 100 orders (1 query), then call `order.getCustomer().getName()` for each (100 queries). Ten endpoints like that and your database does the work of a thousand requests. Fix it with a fetch join, an `@EntityGraph`, or a DTO projection that selects exactly the columns.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderRepository.java',
              code: `public interface OrderRepository extends JpaRepository<Order, Long> {

    // Fetch join: one query, no N+1
    @Query("""
           select distinct o from Order o
           join fetch o.customer
           where o.createdAt >= :since
           """)
    java.util.List<Order> findRecentWithCustomer(@Param("since") java.time.Instant since);

    // Projection: only the columns the screen needs
    @Query("""
           select new com.example.orders.OrderSummary(o.publicId, o.totalCents, c.email)
           from Order o join o.customer c
           where o.status = :status
           """)
    java.util.List<OrderSummary> summaries(@Param("status") Status status);
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Pagination plus fetch join',
            body: 'A fetch join on a collection with pageable can force Hibernate to load every row in memory. Paginate ids first, then fetch the page in a second query, or use a projection.',
          },
        },
        {
          heading: 'When to write SQL',
          paragraphs: [
            'JPA is excellent for loading an aggregate by id and saving it. It is mediocre for reporting, bulk updates and complex joins. Use `JdbcClient` or jOOQ for those: explicit SQL, explicit mapping, no surprises.',
            'Bulk operations bypass the persistence context, so clear it or avoid mixing `@Modifying` queries with entities you are tracking. And never enable `ddl-auto: update` in production — schema changes belong to migrations.',
          ],
          code: [
            {
              lang: 'java',
              file: 'reports/RevenueReport.java',
              code: `@Repository
class RevenueReport {
    private final JdbcClient jdbc;

    RevenueReport(JdbcClient jdbc) { this.jdbc = jdbc; }

    java.util.List<RevenueRow> daily(java.time.LocalDate from) {
        return jdbc.sql("""
                SELECT date_trunc('day', created_at) AS day,
                       sum(total_cents) AS cents,
                       count(*)         AS orders
                FROM orders
                WHERE created_at >= :from
                GROUP BY 1
                ORDER BY 1
                """)
                .param("from", from)
                .query((rs, row) -> new RevenueRow(
                        rs.getTimestamp("day").toInstant(),
                        rs.getLong("cents"),
                        rs.getLong("orders")))
                .list();
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What is the N+1 problem?',
          options: [
            'One query returns N+1 rows by mistake',
            'One query to load a list plus one query per element to load a relation',
            'A database with N replicas and one primary',
            'A connection pool off-by-one bug',
          ],
          answer: 1,
          explanation:
            'Lazy relation access inside a loop issues one query per row, multiplying database work.',
        },
        {
          question: 'Why turn off `spring.jpa.open-in-view`?',
          options: [
            'It speeds up startup',
            'It hides lazy-loading problems and keeps the session open during serialisation',
            'It disables transactions',
            'It is required by Hibernate 7',
          ],
          answer: 1,
          explanation:
            'Disabling it surfaces missing fetches at the service layer instead of silently querying during JSON rendering.',
        },
      ],
      takeaways: [
        'The connection pool, not the thread count, caps database concurrency.',
        'Fetch joins and projections fix N+1; open-in-view only hides it.',
        'Use explicit SQL for reporting and bulk work.',
      ],
    },
    {
      id: 'transactions',
      title: 'Transactions and isolation',
      minutes: 24,
      level: 'Advanced',
      summary:
        'ACID, propagation, isolation anomalies and the proxy pitfalls that make @Transactional silently do nothing.',
      objectives: [
        'Choose propagation and isolation for a use case',
        'Explain dirty reads, non-repeatable reads and phantom reads',
        'Avoid self-invocation and rollback surprises',
      ],
      sections: [
        {
          heading: 'What a transaction guarantees',
          paragraphs: [
            '**Atomicity**: all writes or none. **Consistency**: constraints hold before and after. **Isolation**: concurrent transactions do not see each other\'s uncommitted work. **Durability**: committed means on disk, even after a crash.',
            '`@Transactional` starts a transaction through a proxy, binds a connection to the thread, and commits or rolls back when the outermost method returns. Rollback happens for unchecked exceptions by default — checked exceptions commit unless you add `rollbackFor`.',
            'Self-invocation bypasses the proxy: calling `this.internal()` from inside the same bean skips the annotation entirely. Move the method to another bean or inject the proxy.',
          ],
          code: [
            {
              lang: 'java',
              file: 'billing/CheckoutService.java',
              code: `@Service
public class CheckoutService {
    private final Orders orders;
    private final Ledger ledger;

    @Transactional(propagation = Propagation.REQUIRED, timeout = 5)
    public Receipt checkout(Cart cart) {
        var order = orders.save(Order.from(cart));
        ledger.debit(order.customerId(), order.totalCents());
        return new Receipt(order.publicId());
    }

    // New transaction: survives rollback of the caller (use sparingly)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordAudit(String message) { /* ... */ }

    @Transactional(readOnly = true)
    public Receipt find(String id) { return Receipt.from(orders.get(id)); }
}`,
            },
          ],
        },
        {
          heading: 'Isolation levels and their anomalies',
          paragraphs: [
            '`READ_COMMITTED` is the sane default in Postgres: you never see uncommitted data, but two reads of the same row can differ. `REPEATABLE_READ` snapshots the transaction, preventing non-repeatable reads; Postgres still allows serialization anomalies. `SERIALIZABLE` gives you a guarantee at the cost of retries.',
            'Phantoms — a re-run of a range query returning new rows — are handled differently per database. Do not memorise the table; know the anomaly you need to prevent, then choose the level and write a test that proves it.',
            'Optimistic locking with a `@Version` column catches lost updates without holding locks: the second writer gets an `OptimisticLockException` and can retry. Pessimistic locks (`SELECT ... FOR UPDATE`) are for short critical sections only.',
          ],
          code: [
            {
              lang: 'java',
              file: 'inventory/Stock.java',
              code: `@Entity
public class Stock {
    @Id private Long skuId;
    private int available;

    @Version private long version;   // optimistic locking

    public void reserve(int units) {
        if (units > available) throw new OutOfStockException(skuId, available, units);
        available -= units;
    }
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Never do I/O inside a transaction',
            body: 'Calling a payment provider while holding a row lock keeps the lock for the duration of an external call. Write a pending row, commit, call out, then update — or use the outbox pattern.',
          },
        },
        {
          heading: 'Distributed transactions are a different problem',
          paragraphs: [
            'Two databases or a database plus a message broker cannot share a local transaction. Do not reach for XA by default. Use the **outbox pattern**: write the business row and an event row in one local transaction, then a relay publishes the event.',
            'For workflows spanning services, use a saga with compensating actions, and make every step idempotent. The goal is not global atomicity; it is a system that converges and can be retried safely.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Why can `@Transactional` be ignored on a method called from within the same bean?',
          options: [
            'The annotation is only for public methods',
            'Self-invocation does not pass through the Spring proxy',
            'Transactions require a web request',
            'It only works on repositories',
          ],
          answer: 1,
          explanation:
            'The proxy adds the transaction when the call enters the bean from outside; internal calls go directly.',
        },
        {
          question: 'Optimistic locking is implemented by…',
          options: [
            'Locking the whole table',
            'A version column checked on update',
            'Disabling concurrent writes',
            'Using SERIALIZABLE isolation',
          ],
          answer: 1,
          explanation:
            'The update includes the version in its WHERE clause; zero updated rows means another writer won.',
        },
      ],
      takeaways: [
        'Default to READ_COMMITTED and REQUIRED; change them for a reason.',
        'Proxy-based transactions fail on self-invocation and roll back only on unchecked errors.',
        'Do not span external I/O in a transaction; use outbox and sagas across services.',
      ],
    },
    {
      id: 'migrations',
      title: 'Schema migrations that do not break production',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'Versioned SQL, expand-and-contract deployments, and why ddl-auto belongs in tests only.',
      objectives: [
        'Version the schema with Flyway or Liquibase',
        'Apply expand-and-contract for zero-downtime changes',
        'Plan index and backfill work on large tables',
      ],
      sections: [
        {
          heading: 'The database has a history',
          paragraphs: [
            'Flyway runs ordered SQL files (`V1__init.sql`, `V2__add_status.sql`) once each and records them in a schema history table. Liquibase does the same with changesets in XML, YAML or SQL. Both give you a reproducible schema from an empty database and a safe upgrade path for production.',
            'Migrations are code: review them, test them against a production-like copy, and never edit an applied file. A checksum mismatch will stop the next deploy, and editing history is how schemas silently diverge.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'db/migration/V3__add_order_status.sql',
              code: `ALTER TABLE orders
    ADD COLUMN status text NOT NULL DEFAULT 'PENDING';

ALTER TABLE orders
    ADD CONSTRAINT orders_status_check
    CHECK (status IN ('PENDING', 'PAID', 'SHIPPED', 'CANCELLED'));`,
            },
            {
              lang: 'sql',
              file: 'db/migration/V4__index_pending_orders.sql',
              code: `-- CONCURRENTLY cannot run inside a transaction, and Flyway wraps each
-- migration in one. Keep it alone in its own file and set
-- executeInTransaction=false for it (V4__index_pending_orders.sql.conf).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_pending
    ON orders (created_at)
    WHERE status = 'PENDING';`,
            },
          ],
        },
        {
          heading: 'Expand, then contract',
          paragraphs: [
            'Old and new application versions run at the same time during a rolling deploy, so one migration must be compatible with both. **Expand**: add the new nullable column or table, deploy code that writes both and reads the old one. **Migrate**: backfill in batches. **Switch**: deploy code that reads the new shape. **Contract**: remove the old column in a later release.',
            'Renaming directly breaks the old pods. Adding a NOT NULL column without a default breaks inserts from the old code. Take both steps across two deploys instead.',
            'Lock duration matters. `ALTER TABLE ... ADD COLUMN` with a constant default is fast in modern Postgres, but adding a constraint or a non-concurrent index can lock writes. Use `CREATE INDEX CONCURRENTLY` outside a transaction, and set a `lock_timeout` so a migration fails instead of stalling traffic.',
          ],
          callout: {
            tone: 'deep',
            title: 'Backfill in batches',
            body: 'Updating 50 million rows in one statement holds locks, bloats the WAL and can time out. Update 5,000 rows at a time, committed separately, with a progress query you can watch.',
          },
        },
        {
          heading: 'Rollbacks and testing',
          paragraphs: [
            'The safest rollback is a forward migration that undoes the change. Down-migrations that drop data are rarely useful in production because the data is already gone.',
            'Test migrations by running them from empty against a container (Testcontainers), then running your integration suite. Also run the previous release\'s schema with the new code to prove compatibility during a rolling deploy.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Why is a direct column rename risky during a rolling deploy?',
          options: [
            'It always loses data',
            'Old instances still query the old name, so they fail until replaced',
            'Postgres forbids renames',
            'It requires a restart of the database',
          ],
          answer: 1,
          explanation:
            'Both versions serve traffic simultaneously; expand-and-contract keeps each compatible with the shared schema.',
        },
        {
          question: '`ddl-auto: update` in production is discouraged because…',
          options: [
            'It is slower than SQL',
            'It makes unpredictable, unversioned changes and cannot handle data migrations or rollbacks',
            'It only works with MySQL',
            'It deletes tables on startup',
          ],
          answer: 1,
          explanation:
            'Automatic DDL has no ordering guarantee, no review, and no safe path for transformations. Use Flyway or Liquibase.',
        },
      ],
      takeaways: [
        'Version every schema change and never edit an applied migration.',
        'Deploy schema changes in expand-and-contract steps.',
        'Bound lock time, index concurrently, and backfill in batches.',
      ],
    },
  ],
};

export const testingTrack: Track = {
  id: 'testing',
  title: 'Testing',
  kicker: 'Track 06',
  description:
    'Tests are how you change code without fear. The pyramid, fakes over mocks, real databases in containers, and a CI loop that stays fast.',
  accent: 'rose',
  requires: ['java', 'spring'],
  lessons: [
    {
      id: 'unit-junit',
      title: 'JUnit 5, assertions and test doubles',
      minutes: 24,
      level: 'Beginner',
      summary:
        'Arrange–act–assert, parameterised tests, and Mockito used as a tool rather than a lifestyle.',
      objectives: [
        'Structure focused tests with JUnit 5 and AssertJ',
        'Use parameterised tests for input matrices',
        'Decide between a fake, a stub and a mock',
      ],
      sections: [
        {
          heading: 'One behaviour per test',
          paragraphs: [
            'A good test has a name that states the behaviour, an arrange section that builds only what matters, a single action, and assertions on the outcome. If the test needs a paragraph to explain it, the code under test is probably doing too much.',
            'JUnit 5 uses `@Test`, `@BeforeEach`, `@Nested` and `@DisplayName`. AssertJ (`assertThat`) gives readable failure messages and chainable assertions. Prefer asserting on observable results over internal calls.',
          ],
          code: [
            {
              lang: 'java',
              file: 'pricing/PriceCalculatorTest.java',
              code: `import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PriceCalculatorTest {
    private final PriceCalculator calculator = new PriceCalculator();

    @Test
    void applies_bulk_discount_from_ten_units() {
        var total = calculator.total(1_000, 10);
        assertThat(total).isEqualTo(9_000);
    }

    @Test
    void rejects_negative_quantity() {
        assertThatThrownBy(() -> calculator.total(1_000, -1))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("quantity");
    }

    @ParameterizedTest
    @CsvSource({"1,1000", "5,5000", "10,9000", "20,18000"})
    void totals_by_quantity(int quantity, long expected) {
        assertThat(calculator.total(1_000, quantity)).isEqualTo(expected);
    }
}`,
            },
          ],
        },
        {
          heading: 'Fakes, stubs and mocks',
          paragraphs: [
            'A **stub** returns canned answers. A **mock** is a stub that also records calls so you can verify interactions. A **fake** is a small working implementation, like an in-memory repository. Prefer fakes: they behave like the real thing and do not lock tests to implementation details.',
            'Mockito is useful at the boundary of slow or non-deterministic collaborators — a payment client, a clock, an email sender. Verifying every internal call makes refactoring painful, because the test now describes the implementation instead of the behaviour.',
            'Inject a `Clock` rather than calling `Instant.now()`, and a `Random` seed for reproducibility. Time-dependent tests that pass at noon and fail at midnight are a special kind of misery.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderServiceTest.java',
              code: `class OrderServiceTest {
    private final InMemoryOrderRepository repository = new InMemoryOrderRepository();
    private final PaymentClient payments = mock(PaymentClient.class);
    private final OrderService service = new OrderService(
            repository, payments, Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC));

    @Test
    void stores_order_and_reserves_payment() {
        var created = service.place(new PlaceOrder("ada", 2_500, java.util.List.of("A-1")));

        assertThat(repository.findById(created.id())).isPresent();
        verify(payments).reserve(created.id(), 2_500);
    }

    @Test
    void propagates_payment_failure() {
        doThrow(new PaymentDeclined("card declined"))
                .when(payments).reserve(any(), anyLong());

        assertThatThrownBy(() -> service.place(new PlaceOrder("ada", 2_500, java.util.List.of("A-1"))))
                .isInstanceOf(PaymentDeclined.class);
        // Rollback of the saved order is a @Transactional concern: a plain unit
        // test with a fake repository cannot prove it. Cover it in an integration test.
    }
}`,
            },
          ],
        },
        {
          heading: 'Edge cases worth naming',
          paragraphs: [
            'Test empty collections, single elements, maximum sizes, unicode, duplicate keys, null inputs at boundaries, and error paths. The happy path is the least interesting test you will write.',
            'Coverage is a signal, not a target. 100% line coverage with no assertions proves only that the code ran. Mutation testing (PIT) measures whether your assertions actually detect changes.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What is the difference between a stub and a mock?',
          options: [
            'A stub is faster',
            'A mock records interactions so you can verify them; a stub only returns canned values',
            'A stub is a real database',
            'They are identical',
          ],
          answer: 1,
          explanation:
            'Both are test doubles; the mock adds interaction verification, which couples tests to implementation more tightly.',
        },
        {
          question: 'Why inject a Clock instead of calling `Instant.now()`?',
          options: [
            'It is faster',
            'Tests become deterministic and can control time',
            'Clock is thread-safe and Instant is not',
            'Java requires it in Spring beans',
          ],
          answer: 1,
          explanation:
            'A fixed or fake clock removes flakiness from tests that depend on "now".',
        },
      ],
      takeaways: [
        'One behaviour, one clear assertion, one reason to fail.',
        'Prefer fakes to mocks; mock only slow or non-deterministic boundaries.',
        'Coverage is a signal — assertions and mutation testing show quality.',
      ],
    },
    {
      id: 'integration-testcontainers',
      title: 'Integration tests with Testcontainers',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'Run the real Postgres and Kafka in Docker from your test suite. No more "works with H2, fails in production".',
      objectives: [
        'Boot the Spring context against a real database',
        'Use Testcontainers with @ServiceConnection',
        'Keep integration tests isolated and reasonably fast',
      ],
      sections: [
        {
          heading: 'Why H2 lies',
          paragraphs: [
            'H2 emulates enough SQL to run simple queries and then diverges exactly where it matters: window functions, `RETURNING`, JSON operators, locking, constraint timing and case sensitivity. A green suite on H2 is not evidence that Postgres works.',
            'Testcontainers starts a real Docker container per test class (or one shared container), gives you a random port and credentials, and tears it down. The same image tag as production keeps behaviour aligned.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderRepositoryIT.java',
              code: `@SpringBootTest
@Testcontainers
class OrderRepositoryIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired OrderRepository repository;

    @Test
    void finds_orders_created_after_cutoff() {
        repository.save(Order.fixture(Instant.parse("2026-01-01T00:00:00Z")));

        var recent = repository.findRecentWithCustomer(Instant.parse("2025-12-01T00:00:00Z"));

        assertThat(recent).hasSize(1);
    }
}`,
            },
            {
              lang: 'xml',
              file: 'pom.xml (test scope)',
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
        },
        {
          heading: 'What to test at this level',
          paragraphs: [
            'Integration tests are for the seams: SQL that is not trivial, transaction and locking behaviour, JSON serialisation, security filters, and the wiring of the context itself. Not for every validation branch — that belongs in unit tests.',
            'Use `@WebMvcTest` for controller slices with a mocked service, `@DataJpaTest` for repository behaviour, and `@SpringBootTest` when you need the full wiring. Each slice is faster and narrows the failure surface.',
            'A single shared container started once for the JVM is much faster than one per class. Spring\'s `@ServiceConnection` removes the need to wire datasource properties by hand.',
          ],
          callout: {
            tone: 'tip',
            title: 'Name integration tests `*IT`',
            body: 'Surefire runs `*Test`, Failsafe runs `*IT`. Keeping them separate lets the fast unit suite run on every save while the container suite runs before merge.',
          },
        },
        {
          heading: 'Determinism and cleanup',
          paragraphs: [
            'Tests must not depend on order or leftover rows. Roll back with `@Transactional`, or truncate tables in `@BeforeEach`. Avoid `Thread.sleep`; use Awaitility for asynchronous assertions.',
            'Parallel test execution needs isolated schemas or unique keys. If tests share a container and mutate global state, they will flake exactly when the build is busy. Aim for a suite that fails only when the code is wrong.',
          ],
          code: [
            {
              lang: 'java',
              file: 'support/CleanDatabase.java',
              code: `@TestComponent
class CleanDatabase {
    private final JdbcTemplate jdbc;

    CleanDatabase(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    void reset() {
        jdbc.execute("TRUNCATE orders, customers RESTART IDENTITY CASCADE");
    }
}

// In an integration test class:
//   @Import(CleanDatabase.class)
//   @BeforeEach void clean(@Autowired CleanDatabase db) { db.reset(); }`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why are Testcontainers preferred over H2 for repository tests?',
          options: [
            'They start faster',
            'They run the same database engine as production, so SQL and locking semantics match',
            'They do not require Docker',
            'They mock the database',
          ],
          answer: 1,
          explanation:
            'Engine differences are a common source of "passes locally, fails in prod" bugs.',
        },
        {
          question: 'Which annotation replaces manual datasource properties for a container?',
          options: ['@Container', '@ServiceConnection', '@DataJpaTest', '@Transactional'],
          answer: 1,
          explanation:
            '`@ServiceConnection` registers the container as a Spring Boot service connection, wiring the datasource automatically.',
        },
      ],
      takeaways: [
        'Test the database you actually use.',
        'Use slices for speed, full context tests for wiring.',
        'Keep tests isolated and async assertions deterministic.',
      ],
    },
    {
      id: 'test-strategy',
      title: 'A test strategy that survives deadlines',
      minutes: 20,
      level: 'Intermediate',
      summary:
        'The pyramid, contract tests, load tests and the CI pipeline stages that catch different bugs at different costs.',
      objectives: [
        'Choose the cheapest test level that can catch a bug',
        'Add contract tests for service boundaries',
        'Design a CI pipeline with fast feedback',
      ],
      sections: [
        {
          heading: 'The pyramid, adjusted',
          paragraphs: [
            'Many fast unit tests, fewer integration tests, a handful of end-to-end tests. The point is not the exact ratio: it is that each layer catches what it is good at. Unit tests localise logic bugs; integration tests catch wiring and SQL; end-to-end tests prove a user journey.',
            'Too many end-to-end tests produce a slow, flaky suite that everyone reruns until it passes. Too few integration tests produce production incidents that no unit test could see.',
            'Test the risk, not the line count. Payment calculations, authorization rules, state machines and data migrations deserve more coverage than getters and configuration.',
          ],
        },
        {
          heading: 'Contract tests and load tests',
          paragraphs: [
            'When service A calls service B, a mock in A does not prove B still behaves. Consumer-driven contract tests (Pact) or a schema validation step catch breaking changes before deploy. At minimum, validate the provider response against a checked-in OpenAPI schema.',
            'Load tests (k6, Gatling) answer questions unit tests cannot: what is the p95 latency at 200 requests per second, where does the pool saturate, and does the circuit breaker open? Run them against a staging environment with production-like data volumes.',
          ],
          code: [
            {
              lang: 'javascript',
              file: 'load/orders.js (k6)',
              code: `import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 200 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const res = http.get('https://staging.example.com/api/v1/orders?page=0&size=20');
  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(1);
}`,
            },
          ],
        },
        {
          heading: 'The pipeline',
          paragraphs: [
            'Fast checks first: format, compile, unit tests, static analysis. Then integration tests with containers, then packaging, then a deploy to staging and smoke tests. Fail fast and keep the wall-clock time visible — a 40-minute pipeline is one people bypass.',
            'Make flaky tests visible and fix them immediately. Quarantine with a linked issue rather than silently retrying; retries hide real races and train the team to ignore red builds.',
          ],
          callout: {
            tone: 'deep',
            title: 'Test the migration too',
            body: 'Spin up the previous schema, run your migrations, then run the app tests. Most zero-downtime incidents happen in the gap between schema and code deploys.',
          },
        },
      ],
      quiz: [
        {
          question: 'What does a consumer-driven contract test protect?',
          options: [
            'The database schema',
            'The API expectations between a consumer and a provider',
            'The CSS layout',
            'JVM memory settings',
          ],
          answer: 1,
          explanation:
            'It turns the consumer’s expectations into assertions that fail the provider build before a breaking deploy.',
        },
        {
          question: 'Why avoid retrying flaky tests automatically?',
          options: [
            'Retries cost too much CPU',
            'They hide real races and erode trust in the build',
            'Retries change test results',
            'JUnit does not support retries',
          ],
          answer: 1,
          explanation:
            'A test that fails intermittently is reporting a real timing or isolation defect; retries silence the evidence.',
        },
      ],
      takeaways: [
        'Pick the cheapest test level that can catch the bug.',
        'Contract tests protect service boundaries; load tests answer capacity questions.',
        'Keep CI fast, visible, and intolerant of flakes.',
      ],
    },
  ],
};
