import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const connectionPools: LessonSource = {
  id: 'connection-pools',
  title: 'Connection pools: HikariCP, exhaustion and sizing',
  level: 'Intermediate',
  summary:
    'Why database connections are pooled, the HikariCP settings that matter, the ways a pool runs dry (leaks, slow queries, remote calls inside transactions, nested borrowing) and how to size pools across instances.',
  objectives: [
    'Explain what a connection pool does and what closing a pooled connection means',
    'Configure HikariCP maximum size and connection timeout and read its metrics',
    'Diagnose pool exhaustion: leaks, long transactions and connections held during remote calls',
    'Size pools from the database limit and the number of instances',
  ],
  sections: [
    {
      heading: 'Why connections are pooled',
      paragraphs: [
        'Opening a database connection is expensive. The client opens a TCP connection, usually negotiates TLS, authenticates, and the database sets up a session; PostgreSQL starts a whole **process** per connection, costing several megabytes of memory. That takes from a few to tens of milliseconds, often longer than the query you wanted to run. Doing it for every request would waste most of the time and put a heavy load on the database.',
        'A **connection pool** keeps a set of connections open and lends them out. Your code asks the pool for a connection, uses it, and gives it back; the next request reuses it. Spring Boot uses **HikariCP** by default, and every `DataSource` you inject is a pool. Two details follow. First, calling `close()` on a pooled connection does **not** close it: it **returns it to the pool**. Second, the pool is **small and fixed**: HikariCP\'s default is **10** connections. That is a deliberate limit, and it makes a connection a scarce resource that every request thread competes for.',
        'With Spring you rarely see the borrowing. `@Transactional` borrows a connection when the transaction begins and returns it when the method ends; `JdbcTemplate` and repositories borrow for one statement when there is no transaction. That convenience hides the question this lesson is about: **how long is each connection held, and by how many threads at once?**',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderDao.java',
          code: `int countByStatus(String status) {
    try (Connection connection = dataSource.getConnection();              // borrow (waits if none is free)
         PreparedStatement query = connection.prepareStatement(
                 "SELECT COUNT(*) FROM orders WHERE status = ?")) {
        query.setString(1, status);
        try (ResultSet rows = query.executeQuery()) {
            rows.next();
            return rows.getInt(1);
        }
    }                                                                      // close() = give it back, always
}`,
        },
      ],
    },
    {
      heading: 'The settings that matter',
      paragraphs: [
        '`spring.datasource.hikari.maximum-pool-size` is the most connections the pool will open (default 10). `connection-timeout` is how long `getConnection()` waits for a free one before throwing (default **30 seconds**). `max-lifetime` retires connections after a while (default 30 minutes) so they are replaced before a firewall or the database closes them; set it a little shorter than any such limit. `minimum-idle` defaults to the maximum, which gives a fixed-size pool, the recommended setup. `leak-detection-threshold` logs a stack trace when a connection has been out of the pool longer than the threshold, which points straight at the code that kept it.',
        'When all connections are out, the next caller **waits**. If one comes back in time, the caller never notices. If not, after the connection timeout it gets `SQLTransientConnectionException: HikariPool-1 - Connection is not available, request timed out after 30000ms`. Learn to recognise that line: it does **not** mean the database is down. It means your own application is holding all its connections. With the default 30 seconds the damage is done before the exception: request threads queue behind the pool, latency climbs to 30 seconds, and then everything fails at once. Many teams lower the timeout to a few seconds so the service fails fast instead.',
        'HikariCP publishes metrics through Micrometer: `hikaricp.connections.active` (borrowed), `idle`, `pending` (threads waiting), and timers for how long callers waited and how long connections were used. **Pending above zero for more than a moment is the alarm.** Usage time tells you why: a pool is exhausted when connections are held too long or needed by too many threads at once.',
      ],
    },
    {
      heading: 'How pools run dry',
      paragraphs: [
        '**Leaks.** Code borrows a connection and on some path never returns it, typically an exception between `getConnection()` and `close()` in hand-written JDBC. Each leak removes one connection for good; after ten the service is dead until restarted. `try`-with-resources makes this impossible, and Spring\'s templates and repositories do it for you.',
        '**Slow queries and long transactions.** A query that takes 5 seconds holds its connection for 5 seconds. Ten of them at once and the pool is empty, even though nothing is leaked. An index, a smaller result, or pagination fixes the cause; a statement timeout limits the damage.',
        '**Remote calls inside a transaction.** This is the classic. A `@Transactional` method reads an order, calls the payment provider over HTTP (2 seconds) and updates the order. The connection is held for the whole method, so it sits idle for 2 seconds while the thread waits for another service. If that provider slows down, every connection ends up parked behind it, and the database looks idle while the service is dead. Do the remote call **outside** the transaction: read and commit, call, then write in a second short transaction. Spring\'s **open-in-view** default has the same effect in a milder form: it keeps a connection for the entire web request, including rendering; set `spring.jpa.open-in-view=false`.',
        '**Nested borrowing.** A thread holding one connection asks for a second, for example through `@Transactional(propagation = REQUIRES_NEW)` or a second `getConnection()` in JDBC code. With pool size N, when N threads each hold one and each wait for a second, nobody can proceed: a **pool deadlock** that ends only when the timeouts fire. Keep one unit of work on one connection.',
      ],
      walkthrough: {
        title: 'A pool of 10 behind a 2-second payment call',
        steps: [
          'The checkout method is `@Transactional` and calls the payment provider inside it. Normally the provider answers in 100 ms, so each request holds a connection for about 120 ms.',
          'At 20 requests per second that is 20 × 0.12 = **2.4 connections** in use on average. The pool of 10 has plenty of room.',
          'The provider degrades: answers now take 2 seconds. Each request holds its connection for 2.02 seconds. Demand becomes 20 × 2.02 = **40 connections**. The pool has 10.',
          'Within a second all 10 are borrowed. `hikaricp.connections.pending` climbs; requests wait in `getConnection()`. Endpoints that have nothing to do with payments (the product page) wait behind them too, because they share the pool.',
          'After the connection timeout the waiting requests fail with "Connection is not available". The database dashboard shows low CPU and ten idle sessions: it is not the problem.',
          'The fix: move the payment call out of the transaction. Each request then holds a connection for about 20 ms in two short transactions, demand is 20 × 0.02 = **0.4 connections**, and a slow provider no longer touches the pool.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A bigger pool is rarely the fix',
        body: 'Raising maximum-pool-size hides the symptom for a while and pushes the load onto the database. First find out why connections are held so long: the usage-time metric and the leak detection stack traces tell you.',
      },
    },
    {
      heading: 'Sizing: smaller than you think',
      paragraphs: [
        'It is tempting to think more connections mean more throughput. They do not. A database can only run as many queries at once as it has CPU cores and disk capacity; beyond that, extra connections make queries take turns, with added switching and lock contention. HikariCP\'s own guidance starts from `connections = (cores × 2) + effective spindles`: for a 4-core database server, about 10. A small pool with a short queue in front of it gives **better** throughput and latency than a large pool.',
        'The second limit is the database\'s total. PostgreSQL\'s `max_connections` defaults to **100**, and every instance of every service shares it. The arithmetic is simple and often forgotten: `instances × pool size ≤ max_connections − reserved`. Six instances with pools of 20 need 120, and the deploy that scales from five to six instances starts failing with "too many clients". Count rolling deploys too: for a moment old and new instances exist together. Leave some connections reserved for migrations, admins and monitoring.',
        'When you need many more clients than connections (hundreds of instances, or serverless functions that each open their own), put a **proxy pooler** in between: **PgBouncer** or **RDS Proxy** accepts thousands of client connections and multiplexes them onto a few real ones. And match the pool to the request threads: 200 Tomcat threads over a pool of 10 work well when every request holds a connection for a few milliseconds, and fail when requests hold them for seconds, which brings you back to the previous section.',
      ],
    },
  ],
  takeaways: [
    'Opening a connection is expensive, so a pool keeps a small fixed set open; close() on a pooled connection returns it.',
    'HikariCP defaults: 10 connections and a 30 second wait; "Connection is not available" means your application holds them all.',
    'Watch pending threads and connection usage time; turn on leak detection to find the code that keeps connections.',
    'Pools run dry through leaks, slow queries, remote calls inside transactions (and open-in-view) and nested borrowing.',
    'Do not hold a connection while waiting for another service: read, commit, call, then write.',
    'Size from the database: instances × pool size must fit inside max_connections, and a small pool usually beats a large one.',
  ],
  exercises: [
    {
      title: 'Diagnose the outage',
      prompt:
        'At 14:05 an API starts timing out. Metrics show: `hikaricp.connections.active` = 10 of 10, `pending` = 180, database CPU 6%, no slow queries in the database log, and the p99 latency of calls to an address-validation service rose from 80 ms to 9 seconds at 14:04. The affected endpoint is annotated `@Transactional`. Explain what is happening, why the database looks healthy, the immediate mitigation and the proper fix. Then compute the pool size per instance if the database allows 200 connections, 20 are reserved, and you run 12 instances. Run the lab to see each failure in code.',
      hints: [
        'What is each of the ten connections doing right now?',
        'Which part of the method needs a connection, and which does not?',
        'Divide what is left of the database limit by the instances, rounding down.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Cause:      the endpoint calls address validation inside its transaction. Each request now holds a connection
            for 9 s while waiting on HTTP, so all 10 are borrowed and 180 threads wait in getConnection().
Database:   the ten sessions are idle in transaction, doing no work: low CPU, no slow queries.
Mitigate:   set a short read timeout (about 1 s) on the validation client so connections are freed quickly,
            or switch the validation off or to a fallback until it recovers.
Fix:        move the validation call before the transaction starts (or between two short transactions) so no
            connection is held during the remote call; lower Hikari's connection-timeout to fail fast.
Pool size:  (200 - 20) / 12 = 15 per instance.`,
        },
      ],
      explanation:
        'Full pool, many pending threads and an idle database together mean connections are held without being used. The slow dependency shows who they are waiting for.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A HikariCP pool you configure and inspect, JDBC code that returns its connection on every path, a two-statement transaction on one connection, a remote call made with no connection held, and the per-instance pool limit.',
    minutes: 40,
    steps: [
      'Run `./lab connection-pools`. Implement `Pools.create` and `Pools.snapshot`; one test borrows every connection and watches a third caller wait and then fail with `SQLTransientConnectionException`.',
      'Implement `OrderDao.countByStatus`, `totalOf` and `updateTotal` with `try`-with-resources. With a pool of 2, a leak on the failure path shows up as a timeout a few calls later.',
      'Implement `markPaid` as one transaction on **one** connection: the test uses a pool of size 1, where borrowing a second connection would hang, and checks the rollback when the audit insert fails.',
      'Implement `Repricer.reprice` so that no connection is held during the slow price lookup: six slow lookups run at once against a pool of 1.',
      'Finish with `Pools.perInstanceLimit`: the database limit minus the reserved connections, shared between the instances.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'After a few hours this service fails every request with "Connection is not available". A restart fixes it for a while. What is wrong?',
      [
        'The query has no `ORDER BY` clause',
        'The connection leaks when no row is found',
        'The pool size of 10 is too small',
        '`PreparedStatement` cannot be reused',
      ],
      1,
      'When the order does not exist the method throws before `connection.close()`, so that connection never returns to the pool. Each miss leaks one until none are left. Use try-with-resources.',
      `int totalOf(long id) throws SQLException {
    Connection connection = dataSource.getConnection();
    PreparedStatement query = connection.prepareStatement("SELECT total FROM orders WHERE id = ?");
    query.setLong(1, id);
    ResultSet rows = query.executeQuery();
    if (!rows.next()) throw new NoSuchElementException("no order " + id);
    int total = rows.getInt(1);
    connection.close();
    return total;
}`,
    ),
    q(
      'Spot the bug',
      'The pool has 10 connections. When the price service slows to 3 seconds, every endpoint of this application times out. Why?',
      [
        'The read query is missing an index',
        'A connection is held during the HTTP call',
        '`save` opens a second transaction',
        'The pool closes idle connections too early',
      ],
      1,
      'The transaction spans the remote call, so each request keeps a connection idle for 3 seconds. A few requests per second borrow all ten and everything else waits. Call the price service outside the transaction.',
      `@Transactional
public void reprice(long orderId) {
    Order order = orders.findById(orderId).orElseThrow();
    int price = priceClient.currentPrice(order.sku());      // HTTP call, normally 50 ms
    order.setTotal(price * order.quantity());
    orders.save(order);
}`,
    ),
    q(
      'Predict the output',
      'What does calling `close()` on a connection obtained from a HikariCP `DataSource` do?',
      [
        'It closes the TCP connection to the database',
        'It returns the connection to the pool',
        'It commits and then closes the session',
        'It marks the connection as leaked',
      ],
      1,
      'The pool hands out a wrapper. Closing the wrapper gives the real connection back to the pool for the next caller; the TCP connection stays open.',
    ),
    q(
      undefined,
      'PostgreSQL allows 100 connections and 10 are reserved for admins. Nine instances of a service share the rest. What is the largest safe pool size per instance?',
      [
        '9 connections',
        '10 connections',
        '11 connections',
        '100 connections',
      ],
      1,
      'There are 90 connections to share, and 90 divided by 9 instances is 10 each. A larger pool works until all instances are busy at once, and then the database refuses new connections.',
    ),
    q(
      undefined,
      'A pool is at 10 of 10 active with 150 threads pending, while the database shows 5% CPU. What does that combination suggest?',
      [
        'The database server is overloaded',
        'Connections are held but not being used',
        'The pool has too many idle connections',
        'The network to the database is down',
      ],
      1,
      'A busy database would show high CPU or slow queries. An idle database with a full pool means the application holds connections while doing something else, such as waiting for a remote call.',
    ),
  ],
  recall: [
    {
      prompt: 'What does a connection pool do, and what are the HikariCP defaults worth knowing?',
      answer:
        'It keeps a small fixed set of database connections open and lends them out, because opening one is expensive; close() on a pooled connection returns it. HikariCP defaults: maximum-pool-size 10, connection-timeout 30 seconds (then "Connection is not available"), max-lifetime 30 minutes. Watch active, idle and pending, and use leak-detection-threshold to find code that keeps connections.',
    },
    {
      prompt: 'List the ways a pool gets exhausted and the fix for each.',
      answer:
        'Leaks: a path that never returns the connection; use try-with-resources or Spring templates. Slow queries and long transactions: index, paginate, statement timeout. Remote calls inside a transaction or open-in-view: do the call outside the transaction and turn open-in-view off. Nested borrowing (a second connection while holding one, REQUIRES_NEW): keep a unit of work on one connection, or it can deadlock the pool.',
    },
    {
      prompt: 'How do you size connection pools?',
      answer:
        'Keep them small: a database runs about as many queries at once as it has cores (Hikari suggests cores × 2 + spindles), and more connections add contention. Across the fleet, instances × pool size must fit in max_connections minus reserved connections, including overlap during deploys. For very many clients put PgBouncer or RDS Proxy in front.',
    },
  ],
};
