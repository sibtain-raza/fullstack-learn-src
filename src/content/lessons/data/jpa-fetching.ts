import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const jpaFetching: LessonSource = {
  id: 'jpa-fetching',
  title: 'Fetching: the N+1 problem and how to fix it',
  level: 'Intermediate',
  summary:
    'Lazy loading is convenient until a loop turns one query into five hundred. This lesson shows exactly how the N+1 problem arises, how to see it in the SQL log, and the four tools for fetching what a use case needs: join fetch, entity graphs, batch fetching and DTO projections.',
  objectives: [
    'Explain how lazy loading works and predict the queries a loop over entities will send',
    'Fix N+1 with a fetch join, an entity graph or batch fetching, and choose between them',
    'Use DTO projections for read-only views, and resolve `LazyInitializationException` correctly',
  ],
  sections: [
    {
      heading: 'How lazy loading works',
      paragraphs: [
        'The mapping lesson told you to make associations lazy. This lesson is about the bill for that advice, and how to pay it deliberately.',
        'When Hibernate loads an order whose `customer` is lazy, it does not load the customer. It puts a **proxy** in the field: a generated subclass of `Customer` that knows only the id. The first time your code calls a method on it other than `getId()`, the proxy runs `SELECT ... FROM customers WHERE id = ?`, fills itself in, and answers. A lazy collection works the same way: `order.getLines()` returns a wrapper that runs its query the first time you iterate it or ask its size.',
        'So a lazy association is a query waiting to happen, triggered by an innocent-looking getter. For one order that is exactly what you want: you pay only for what you touch. The trouble starts when the same getter is called inside a loop.',
      ],
    },
    {
      heading: 'N+1, statement by statement',
      paragraphs: [
        'Here is a method that produces a line of text per order. It is short, readable, and correct. It is also the most common performance bug in applications that use an ORM.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderReports.java',
          code: `@Transactional(readOnly = true)
public List<String> summaries() {
    List<String> result = new ArrayList<>();
    for (PurchaseOrder order : orders.findAll()) {                    // 1 query
        result.add(order.getId() + ": " + order.getCustomer().getName()   // +1 per order
                + ", " + order.getLines().size() + " lines");              // +1 per order
    }
    return result;
}`,
        },
        {
          lang: 'sql',
          file: 'the SQL log, for 3 orders',
          code: `select o.id, o.customer_id, o.status from orders o                  -- the "1"
select c.id, c.name from customers c where c.id = ?                 -- order 1's customer
select l.id, l.sku from order_lines l where l.order_id = ?          -- order 1's lines
select c.id, c.name from customers c where c.id = ?                 -- order 2's customer
select l.id, l.sku from order_lines l where l.order_id = ?          -- order 2's lines
select c.id, c.name from customers c where c.id = ?                 -- order 3's customer
select l.id, l.sku from order_lines l where l.order_id = ?          -- order 3's lines`,
        },
      ],
      walkthrough: {
        title: 'Why 3 orders cost 7 queries, and 500 orders cost 1,001',
        steps: [
          '`orders.findAll()` sends one query and returns three orders. Each has a customer proxy and an uninitialised lines collection.',
          'First loop pass: `order.getCustomer().getName()` touches the proxy. One query loads that customer.',
          'Same pass: `order.getLines().size()` touches the collection. One query loads that order\'s lines.',
          'Second and third passes do the same: two queries each. Total: 1 + 3 + 3 = **7**.',
          'With N orders the total is 1 + N + N. For a page of 500 orders that is 1,001 round trips to the database, each perhaps a millisecond over the network: a second of latency for what should be one or two queries.',
          'If two orders share a customer, the second lookup is served from the persistence context, so the count is a little lower. That is luck, not a fix.',
          'Nothing fails. The method returns the right answer, tests with three rows pass instantly, and the problem appears only with production volumes. That is why it must be looked for.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Make the count a test',
        body: 'Turn on Hibernate statistics in a test (`hibernate.generate_statistics=true`), call the method, and assert on `getPrepareStatementCount()`. A test that says "listing 10 orders takes at most 2 statements" fails the moment someone adds a getter that triggers N+1. This lesson\'s lab is built that way.',
      },
    },
    {
      heading: 'Fix 1: fetch what you need in the query',
      paragraphs: [
        'The cure is to tell Hibernate, for this use case, to load the associations as part of the original query. There are two ways to say it, and they produce the same SQL.',
        'A **fetch join** in JPQL: `join fetch o.customer` means "join to the customer **and** use the result to initialise the association". A plain `join` without `fetch` only filters; it loads nothing extra. Use `left join fetch` for a collection so that orders with no lines are still returned.',
        'An **entity graph** says the same thing declaratively on a repository method: `@EntityGraph(attributePaths = {"customer", "lines"})`. It is convenient on derived query methods, where there is no JPQL to add `join fetch` to.',
        'Both keep the association lazy by default and eager for this one query, which is the right way round. Changing the mapping to `FetchType.EAGER` to "fix" N+1 is the wrong cure: it makes every query everywhere load the association, including the ones that do not need it, and for collections it does not even remove the extra queries.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderRepository.java',
          code: `public interface OrderRepository extends JpaRepository<PurchaseOrder, Long> {

    @Query("""
            select distinct o from PurchaseOrder o
            join fetch o.customer
            left join fetch o.lines
            """)
    List<PurchaseOrder> findAllWithCustomerAndLines();          // 1 query

    @EntityGraph(attributePaths = {"customer", "lines"})
    Optional<PurchaseOrder> findWithDetailsById(Long id);       // 1 query, no JPQL needed
}`,
        },
      ],
    },
    {
      heading: 'The limits of fetch joins',
      paragraphs: [
        'A fetch join to a collection multiplies rows: an order with five lines comes back from the database as five rows, each repeating the order\'s columns. Hibernate collapses them into one object, but two consequences follow.',
        '**Pagination breaks.** `LIMIT 20` applies to rows, not to orders, so the database cannot return "the first 20 orders" when each order spans several rows. Hibernate notices, loads **every** matching row into memory and paginates there, logging a warning that begins `HHH90003004`. On a large table that is an outage. For a paged list, fetch-join only the to-one associations (customer), which do not multiply rows, and load the collections another way.',
        '**Two collections multiply each other.** Fetch-joining `lines` and `payments` together returns lines × payments rows per order. Hibernate refuses outright when both are `List`s (`MultipleBagFetchException`), and with `Set`s it works but the result set can be enormous.',
        'The tool for these cases is **batch fetching**. Set `spring.jpa.properties.hibernate.default_batch_fetch_size=50` (or `@BatchSize` on one association). Associations stay lazy, but when the first one is touched, Hibernate loads it for up to 50 of the entities in the persistence context at once, with `WHERE order_id IN (?, ?, ...)`. N+1 becomes 1 + N/50, with no change to your queries and no effect on pagination. It is a sensible global default, with fetch joins added where a use case needs a single query.',
      ],
      code: [
        {
          lang: 'java',
          file: 'a paged list done safely',
          code: `// 1 query for the page of orders with their customers (to-one: no row multiplication)
@Query(value = "select o from PurchaseOrder o join fetch o.customer",
       countQuery = "select count(o) from PurchaseOrder o")
Page<PurchaseOrder> findPage(Pageable pageable);

// + 1 query for the lines of all 20 orders on the page, thanks to
// spring.jpa.properties.hibernate.default_batch_fetch_size=50`,
        },
      ],
    },
    {
      heading: 'Fix 2: do not load entities at all',
      paragraphs: [
        'Entities are for changing data: they are tracked, snapshotted and flushed. A screen or a report that only reads does not need any of that. A **DTO projection** selects exactly the columns the view needs, straight into a record, with one query and no persistence-context overhead. In JPQL you call the record\'s constructor in the `select` clause, using its fully qualified name.',
        'Projections are also how aggregates should be computed. Summing order lines by loading every order and line into Java and adding them up moves the whole table across the network to produce a few numbers. `SUM` and `GROUP BY` in the query let the database do it, using its indexes, and return only the result.',
        'A reasonable rule: **load entities when you intend to modify them; use projections when you intend to show them.**',
      ],
      code: [
        {
          lang: 'java',
          file: 'Projections.java',
          code: `public record CustomerRevenue(String customer, long totalCents) {}

@Query("""
        select new com.shop.orders.CustomerRevenue(c.name, sum(l.quantity * l.unitPriceCents))
        from OrderLine l join l.order o join o.customer c
        group by c.name
        order by c.name
        """)
List<CustomerRevenue> revenueByCustomer();        // one query, no entities, no lazy loading`,
        },
      ],
    },
    {
      heading: 'LazyInitializationException',
      paragraphs: [
        'The other face of lazy loading is this exception: "could not initialize proxy - no Session". It means code touched a lazy association **after the persistence context was closed**, typically a controller or a JSON serialiser calling a getter on an entity that a service returned. The proxy wants to run its query and has no transaction to run it in.',
        'Two "fixes" make the exception disappear and the design worse. Marking the association `EAGER` loads it everywhere, for ever. Turning on open-session-in-view keeps the context open through the whole web request, so the query does run, during response serialisation, unseen, as N+1.',
        'The correct fixes are the two from this lesson. Decide in the service what the caller needs. Either fetch it in the query (fetch join or entity graph) while the transaction is open, or, better for an API, map to a DTO inside the transactional method and return that. A service that returns DTOs cannot leak a lazy proxy, and the exception becomes impossible instead of merely unlikely.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderService.java',
          code: `public record OrderView(long id, String customer, List<String> skus) {}

@Transactional(readOnly = true)
public OrderView view(long id) {
    PurchaseOrder order = orders.findWithDetailsById(id)            // fetched in one query
            .orElseThrow(() -> new OrderNotFoundException(id));
    return new OrderView(order.getId(), order.getCustomer().getName(),      // mapped while the
            order.getLines().stream().map(OrderLine::getSku).toList());     // context is open
}`,
        },
      ],
    },
  ],
  takeaways: [
    'A lazy association is a proxy that runs its query on first use.',
    'Touching lazy associations in a loop sends one query per element: 1 + N.',
    'Fix it per use case with `join fetch` or `@EntityGraph`, never by switching the mapping to EAGER.',
    'A collection fetch join breaks pagination; use batch fetching for collections on paged lists.',
    'For read-only views and aggregates, select into a DTO record and let the database do the work.',
    '`LazyInitializationException` means the context is closed: fetch or map to a DTO inside the transaction.',
  ],
  exercises: [
    {
      title: 'Count, then fix',
      prompt:
        'There are 40 posts by 8 distinct authors, and every post has comments. (a) How many SQL statements does this method send, in the worst case and in the best case? (b) Rewrite the repository call so that it sends one. (c) The list is later changed to return only page 1 of 20 posts. Why is your answer to (b) now a problem, and what would you do instead?',
      starter: {
        lang: 'java',
        file: 'FeedService.java',
        code: `@Transactional(readOnly = true)
public List<String> feed() {
    return posts.findAll().stream()
            .map(post -> post.getAuthor().getName() + ": " + post.getTitle()
                    + " (" + post.getComments().size() + " comments)")
            .toList();
}`,
      },
      hints: [
        'Authors are shared between posts. What does the persistence context do with a customer it has already loaded?',
        'Which two associations does the lambda touch?',
        'What does LIMIT apply to when a collection is join-fetched?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'answers',
          code: `// (a) 1 for the posts + 40 for comments (one per post) + authors.
//     Authors: 8 queries (each distinct author is loaded once, then served from the
//     persistence context). Total 49. Without that sharing it would be 81.

// (b)
@Query("select distinct p from Post p join fetch p.author left join fetch p.comments")
List<Post> findAllForFeed();

// (c) The comments fetch join multiplies rows, so the database cannot apply LIMIT 20 to posts.
//     Hibernate loads ALL posts and comments and paginates in memory (warning HHH90003004).
//     Instead: fetch-join only the author (to-one) in the paged query, and load comment
//     counts either with batch fetching or, better, with a projection:
//       select new FeedItem(p.title, a.name, count(c)) from Post p join p.author a
//       left join p.comments c group by p.id, p.title, a.name`,
        },
      ],
      explanation:
        'The feed only shows a count of comments, so loading the comments at all is waste. A projection with `count` answers the question in one query and paginates correctly.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'Three read operations go from dozens of queries (or an exception) to a single query each, verified by counting SQL statements.',
    minutes: 45,
    steps: [
      'Run `./lab jpa-fetching`. The entities are given. `OrderReports` contains three methods; the tests seed 10 orders and count the statements each call sends.',
      '`summaries()` is the loop from this lesson: 21 statements for 10 orders. Add a query method to `OrderRepository` that fetches what the loop needs, and use it. Target: 1 statement.',
      '`view(id)` throws `LazyInitializationException`. Do not make anything eager. Load the order with its customer and lines in one query and map to `OrderView` inside a transaction.',
      '`revenueByCustomer()` loads everything and adds it up in Java. Replace it with one JPQL query that selects into `CustomerRevenue` using `sum` and `group by`.',
      'Add `logging.level.org.hibernate.SQL=DEBUG` to the data module\'s `application.properties` and watch the log shrink as you go.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'There are 20 orders, each for a different customer, and `customer` is a lazy `@ManyToOne`. How many SQL statements run?',
      ['1', '2', '20', '21'],
      3,
      'One query loads the 20 orders. Each `getCustomer().getName()` then initialises a different proxy with its own query: 1 + 20 = 21.',
      `@Transactional(readOnly = true)
public List<String> names() {
    return orders.findAll().stream()
            .map(order -> order.getCustomer().getName())
            .toList();
}`,
    ),
    q(
      'Spot the bug',
      'This query was written to avoid N+1 on the customer, but the SQL log still shows one customer query per order. Why?',
      [
        'A plain `join` does not fetch',
        '`select o` must be `select *`',
        'The alias `c` is never used',
        'JPQL cannot join associations',
      ],
      0,
      '`join` only joins for filtering. To initialise the association from the same query it must be `join fetch o.customer`.',
      `@Query("select o from PurchaseOrder o join o.customer c")
List<PurchaseOrder> findAllWithCustomer();`,
    ),
    q(
      'Which is better',
      'A controller gets `LazyInitializationException` when serialising an order\'s lines. What is the right fix?',
      [
        'Mark the collection `FetchType.EAGER`',
        'Enable open-session-in-view',
        'Return a DTO built in the service',
        'Catch the exception and return `[]`',
      ],
      2,
      'Fetch the lines and map to a DTO inside the transactional service method. EAGER loads the lines for every query for ever, and open-session-in-view hides queries in the serialisation phase.',
    ),
    q(
      undefined,
      'Why is `left join fetch o.lines` dangerous on a query that is also paginated?',
      [
        'It returns orders without any lines',
        'Hibernate paginates in memory instead',
        'The database rejects the LIMIT clause',
        'It disables the first-level cache',
      ],
      1,
      'The join produces one row per line, so the database cannot limit by order. Hibernate fetches all rows and applies the page in memory, which can load the whole table.',
    ),
    q(
      'Which is better',
      'A dashboard needs total revenue per customer across two million order lines. Which approach is right?',
      [
        'Load all lines and sum in a stream',
        'A fetch join over orders and lines',
        'Batch fetching with a size of 1000',
        'A `sum` with `group by` projection',
      ],
      3,
      'An aggregate query lets the database compute the totals and return a handful of rows. Loading entities to add them up in Java moves the whole table across the network.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the N+1 problem: what triggers each query and how many run for N parent rows touching two lazy associations.',
      answer:
        'One query loads N parents, each holding lazy proxies. Touching a lazy association in a loop makes each proxy run its own query. With two associations touched per parent that is 1 + N + N statements (fewer only when several parents share the same associated row, which the persistence context serves once).',
    },
    {
      prompt: 'Name four ways to avoid N+1 and when each fits.',
      answer:
        '`join fetch` in JPQL and `@EntityGraph` on a repository method: one query for a specific use case, best for to-one associations and unpaged collections. Batch fetching (`default_batch_fetch_size`): keeps laziness, loads in groups with `IN`, safe with pagination and several collections. DTO projection: select only the needed columns or aggregates into a record, best for read-only views.',
    },
    {
      prompt: 'What does `LazyInitializationException` mean, and which fixes are wrong?',
      answer:
        'A lazy association was touched after the persistence context closed, so the proxy cannot run its query. Wrong fixes: making the association EAGER (loads it everywhere) and open-session-in-view (hides the queries during response writing). Right fixes: fetch it in the query, or map to a DTO, inside the transactional service method.',
    },
  ],
};
