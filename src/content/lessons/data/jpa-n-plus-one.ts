import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const jpaPersistenceContext: LessonSource = {
  id: 'jpa-n-plus-one',
  title: 'JPA, the persistence context and dirty checking',
  level: 'Intermediate',
  summary:
    'Hibernate does not run SQL when you call a setter or even `save`. It keeps a per-transaction workspace of loaded entities, notices what changed, and writes at commit. Understanding that workspace explains every "why was my change not saved?" and "why did it save something I did not ask for?".',
  objectives: [
    'Describe the persistence context and the four states an entity can be in',
    'Predict which SQL statements run, and when, for a transactional method',
    'Explain why changes outside a transaction are lost and what `save` does to a detached entity',
  ],
  sections: [
    {
      heading: 'From JDBC to repositories',
      paragraphs: [
        'Underneath everything, Java talks to a database through **JDBC**: you obtain a `Connection`, prepare a statement with `?` placeholders, bind values, execute, and copy each column of each row into objects. It is explicit and verbose, and it is still the right tool for reports and bulk operations, usually through Spring\'s `JdbcTemplate`, which removes the boilerplate. The placeholders matter for security: binding values as parameters, instead of concatenating them into the SQL text, is what prevents SQL injection.',
        '**Spring Data JPA** sits two layers above. You declare an interface, `interface OrderRepository extends JpaRepository<PurchaseOrder, Long>`, and Spring generates an implementation with `findById`, `findAll`, `save`, `delete` and more. Methods named by convention become queries: `findByEmail(String email)` or `findByStatusOrderByCreatedAtDesc(OrderStatus status)`. For anything else you write the query yourself with `@Query`, in **JPQL**, which looks like SQL but refers to entity classes and fields instead of tables and columns.',
        'It is tempting to treat a repository as a simple "load and store" box. It is not, because between your code and the database sits the piece this lesson is about. Calling `save` does not necessarily run an `INSERT`. Calling a setter can run an `UPDATE` you never wrote. To predict either, you need to know about the persistence context.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CustomerRepository.java',
          code: `public interface CustomerRepository extends JpaRepository<Customer, Long> {

    Optional<Customer> findByEmail(String email);                 // derived from the method name

    @Query("select c from Customer c where c.name like :prefix%") // JPQL: entities and fields
    List<Customer> findByNamePrefix(@Param("prefix") String prefix);
}`,
        },
      ],
    },
    {
      heading: 'The persistence context',
      paragraphs: [
        'When a transaction begins, Hibernate opens a **persistence context**: a workspace, private to that transaction, that holds every entity loaded or saved during it. It does three jobs, and each one produces behaviour that looks like magic until you know it is there.',
        '**It is an identity map.** Within one persistence context there is at most one Java object per database row. Ask for customer 7 twice and you get the same object back the second time, with no second query. This is called the **first-level cache**. It guarantees you never hold two conflicting copies of the same row in one transaction.',
        '**It tracks changes.** When an entity is loaded, Hibernate keeps a snapshot of its original values. At the end of the transaction it compares every managed entity with its snapshot and generates an `UPDATE` for each one that differs. This is **dirty checking**, and it is why you do not call `save` after changing a loaded entity: the change is detected and written automatically.',
        '**It delays writes.** Inserts, updates and deletes are queued and sent to the database in a batch at **flush** time, which normally happens just before the transaction commits (and before a query whose results the pending changes could affect). The delay lets Hibernate order statements sensibly and skip work that turns out to be unnecessary.',
        'The context is closed when the transaction ends. That last fact is the source of the most common beginner bug, so the next section follows one entity through its whole life.',
      ],
    },
    {
      heading: 'The life of an entity',
      paragraphs: [
        'An entity object is always in one of four states, and what Hibernate does with it depends entirely on which. **Transient**: created with `new`, unknown to Hibernate, no row. **Managed**: inside a persistence context; changes are tracked. **Detached**: it has a row, but the context it belonged to is closed; changes are **not** tracked. **Removed**: scheduled for deletion at the next flush.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CustomerService.java',
          code: `@Service
public class CustomerService {

    private final CustomerRepository customers;

    @Transactional
    public void rename(long id, String newName) {
        Customer customer = customers.findById(id).orElseThrow();   // managed
        customer.setName(newName);                                  // no save() needed
    }                                                               // commit: dirty check, UPDATE
}`,
        },
      ],
      walkthrough: {
        title: 'What happens inside `rename(7, "Asha K")`',
        steps: [
          'The call enters the `@Transactional` method. Spring begins a database transaction and Hibernate opens an empty persistence context.',
          '`findById(7)` runs `SELECT ... FROM customers WHERE id = 7`. Hibernate builds a `Customer` object, stores it in the context under id 7, and keeps a snapshot of its values (name = "Asha"). The entity is **managed**.',
          '`customer.setName("Asha K")` changes a field of a Java object. No SQL runs. Nothing about the database has changed yet.',
          'The method returns normally. Spring starts to commit, which triggers a **flush**.',
          'Hibernate compares each managed entity with its snapshot. Customer 7\'s name differs, so it sends `UPDATE customers SET name = ? WHERE id = 7`.',
          'The transaction commits and the persistence context is closed. Any reference your code still holds to that `Customer` is now **detached**: an ordinary object that Hibernate no longer watches.',
          'Now remove `@Transactional` and run it again. `findById` uses a short transaction of its own, which ends as soon as it returns, so the object is detached before `setName` is called. The setter changes the object, nothing is watching, no `UPDATE` is ever sent, and no error is raised. The rename is silently lost.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A lost update with no error means "no transaction"',
        body: 'If you load an entity, change it, and the database is unchanged with nothing in the log, the entity was detached when you changed it. Either the method (or its caller) is missing `@Transactional`, or the annotation is not taking effect, which the transactions lesson covers.',
      },
    },
    {
      heading: 'What `save` really does',
      paragraphs: [
        '`repository.save(entity)` has two different behaviours, chosen by whether the entity is new. For a **new** entity, one whose id is null, it calls `persist`: the object becomes managed and an `INSERT` is queued. For an entity that **already has an id**, it calls `merge`: Hibernate loads the current row into the persistence context (a `SELECT`, unless it is already there), copies your object\'s values onto that managed instance, and returns the managed instance. The object you passed in stays detached.',
        'Three practical rules follow. Inside a transaction, calling `save` on an entity you loaded in that same transaction is redundant: dirty checking will write the change anyway. `save` on a detached entity costs an extra `SELECT`, and it overwrites every column with your object\'s values, including fields you never meant to change if the object is stale. And always use the **return value** of `save` if you intend to keep working with the entity, because with `merge` that is the managed one.',
        'When you only need to point at another row, for example to set an order\'s customer, you do not need to load it at all. `repository.getReferenceById(id)` returns a lightweight placeholder holding just the id, with no query. Assigning it to an association is enough for Hibernate to write the foreign key. The row is only read if you touch a field other than the id.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Save.java',
          code: `// New entity: persist -> INSERT
Customer created = customers.save(new Customer("asha@example.com", "Asha"));

// Detached entity with an id: merge -> SELECT, then UPDATE at flush
detached.setName("Asha K");
Customer managed = customers.save(detached);       // keep using 'managed', not 'detached'

// Set a foreign key without loading the row: no SELECT
@Transactional
public void addBook(long authorId, String title) {
    Author author = authors.getReferenceById(authorId);   // placeholder, id only
    books.save(new Book(title, author));                   // one INSERT
}`,
        },
      ],
    },
    {
      heading: 'See the SQL',
      paragraphs: [
        'None of this needs to be taken on trust. Hibernate will print every statement it sends. Set `logging.level.org.hibernate.SQL=DEBUG` to log the SQL, and `logging.level.org.hibernate.orm.jdbc.bind=TRACE` to log the values bound to each `?`. Leave them on while you develop a data-access feature, and read what a single call to your service actually does. It is the single most educational habit in this track, and the next lesson depends on it.',
        'Two more behaviours are worth knowing before you meet them by accident. A JPQL **bulk update or delete** (`update Book b set b.price = ...`) goes straight to the database and bypasses the persistence context, so entities already loaded in the current transaction keep their old values. And Spring Boot, by default, enables **open session in view**, which keeps the persistence context open for the whole web request so that lazy associations can still be loaded while the response is being written. It hides the missing-transaction mistake in controllers and causes queries to run during JSON serialisation, which is very hard to notice. Set `spring.jpa.open-in-view=false`, as the labs do, and load what a response needs inside the service.',
        'The mental model to keep: **a transaction has a workspace; entities loaded into it are watched; changes are written when it commits; when it ends, everything in it becomes an ordinary unwatched object.**',
      ],
      code: [
        {
          lang: 'properties',
          file: 'application.properties (development only)',
          code: `logging.level.org.hibernate.SQL=DEBUG
logging.level.org.hibernate.orm.jdbc.bind=TRACE
spring.jpa.open-in-view=false`,
        },
      ],
    },
  ],
  takeaways: [
    'Each transaction has a persistence context: an identity map of loaded entities with change tracking.',
    'Changes to a managed entity are written automatically at commit; no `save` call is needed.',
    'When the transaction ends, entities become detached and changes to them are silently ignored.',
    'The same row is loaded once per transaction: the second lookup comes from the first-level cache.',
    '`save` inserts a new entity and merges (select, then update) one that already has an id.',
    'Log `org.hibernate.SQL` and read the statements your code produces.',
  ],
  exercises: [
    {
      title: 'Count the statements',
      prompt:
        'For each method, list the SQL statements Hibernate sends (SELECT, INSERT, UPDATE with the table) and say when they are sent. Assume the rows exist and nothing is cached before the call.',
      starter: {
        lang: 'java',
        file: 'LibraryService.java',
        code: `// A
@Transactional
public void a(long id) {
    Author first = authors.findById(id).orElseThrow();
    Author second = authors.findById(id).orElseThrow();
    second.setName("Changed");
}

// B   (no @Transactional)
public void b(long id) {
    Author author = authors.findById(id).orElseThrow();
    author.setName("Changed");
}

// C
@Transactional
public void c(long id) {
    Author author = authors.findById(id).orElseThrow();
    author.setName("Changed");
    author.setName(author.getName().replace("Changed", "Original name"));  // back to what it was
    authors.save(author);
}`,
      },
      hints: [
        'In A, what does the second `findById` find in the persistence context?',
        'In B, is the author managed when the setter runs?',
        'In C, dirty checking compares the final values with the snapshot. Assume the original name was "Original name".',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `A   1 SELECT authors (the second findById is served from the persistence context;
      first and second are the same object), then 1 UPDATE authors at commit.

B   1 SELECT authors. Nothing else: the author is detached when setName runs,
      so the change is never written, and no error occurs.

C   1 SELECT authors. No UPDATE: at commit the entity equals its snapshot, so it
      is not dirty. The save() call does nothing, because the entity is already managed.`,
        },
      ],
      explanation:
        'A shows the identity map, B the missing transaction, and C that dirty checking looks at the final state compared with the snapshot, not at how many setters were called.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'Four library operations persist exactly what they should, with the number of SQL statements the tests expect, by working with the persistence context instead of against it.',
    minutes: 40,
    steps: [
      'Run `./lab jpa-n-plus-one`. The entities and repositories are given; the problems are in `LibraryService`. The tests count the SQL statements each call sends.',
      '`renameAuthor` loads and renames, yet the database is unchanged. Decide why from this lesson\'s walkthrough before changing anything.',
      '`describeTwice` looks an author up twice and sends two SELECTs. Make it one, without removing either lookup.',
      '`addBook` runs a SELECT for the author only to set a foreign key. Make it a single INSERT.',
      '`applyEdit` receives a detached book that the caller has modified. Persist the change and return the managed instance.',
      'To watch the SQL yourself, add `logging.level.org.hibernate.SQL=DEBUG` to `data/src/main/resources/application.properties` while you work.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The method has no `@Transactional` and nothing else is open. What is the customer\'s name in the database afterwards?',
      [
        '"New name"',
        'The original name',
        'NULL',
        'An exception is thrown',
      ],
      1,
      '`findById` returns a detached entity once its own short transaction ends. The setter changes a plain object that Hibernate is not tracking, so no UPDATE is sent and no error is raised.',
      `public void rename(long id) {
    Customer customer = customers.findById(id).orElseThrow();
    customer.setName("New name");
}`,
    ),
    q(
      'Predict the output',
      'How many SELECT statements does this method send?',
      ['0', '1', '2', '3'],
      1,
      'Within one transaction the persistence context is an identity map. The second and third `findById(7)` find the entity already loaded and return the same object without a query.',
      `@Transactional(readOnly = true)
public String describe() {
    Author a = authors.findById(7L).orElseThrow();
    Author b = authors.findById(7L).orElseThrow();
    Author c = authors.findById(7L).orElseThrow();
    return a.getName() + b.getName() + c.getName();
}`,
    ),
    q(
      'Spot the bug',
      'This works, but a reviewer says one line does nothing. Which?',
      [
        'The `findById` call',
        'The `setName` call',
        'The `save` call',
        'The `@Transactional` annotation',
      ],
      2,
      'The entity is managed, so dirty checking writes the change at commit. Calling `save` on an already-managed entity is redundant.',
      `@Transactional
public void rename(long id, String name) {
    Customer customer = customers.findById(id).orElseThrow();
    customer.setName(name);
    customers.save(customer);
}`,
    ),
    q(
      'Which is better',
      'You are creating a `Book` and only need to set its author by id. Which call avoids an unnecessary query?',
      [
        '`authors.findById(id).orElseThrow()`',
        '`authors.getReferenceById(id)`',
        '`authors.findAll()` then filter',
        '`authors.existsById(id)`',
      ],
      1,
      '`getReferenceById` returns a placeholder holding just the id, without a SELECT. That is all Hibernate needs to write the foreign key.',
    ),
    q(
      undefined,
      'What does `repository.save(entity)` do when the entity already has an id and is detached?',
      [
        'It runs an INSERT immediately',
        'It throws because it is detached',
        'It only marks the entity as dirty',
        'It merges it into a managed copy',
      ],
      3,
      '`save` calls `merge`: Hibernate loads the current row, copies your values onto the managed instance, and returns that instance. The UPDATE is sent at flush.',
    ),
  ],
  recall: [
    {
      prompt: 'What is the persistence context, and what three things does it do?',
      answer:
        'A per-transaction workspace holding every entity loaded or saved in it. It is an identity map (one object per row, so repeat lookups need no query), it tracks changes by comparing entities with snapshots (dirty checking), and it delays writes until flush, normally just before commit.',
    },
    {
      prompt: 'Walk through what happens when a `@Transactional` method loads an entity and calls a setter, and what changes without the annotation.',
      answer:
        'A transaction and persistence context open. `findById` runs a SELECT and the entity becomes managed with a snapshot. The setter changes the object only. At commit, the flush compares it with the snapshot and sends an UPDATE; then the context closes and the entity is detached. Without the annotation the entity is already detached when the setter runs, so nothing is written and no error occurs.',
    },
    {
      prompt: 'Name the four entity states and what `save` does for a new entity versus a detached one.',
      answer:
        'Transient (new, no row), managed (tracked in a persistence context), detached (has a row, context closed, not tracked), removed (scheduled for deletion). `save` persists a new entity (queues an INSERT). For a detached entity it merges: loads the row, copies values to the managed instance, returns that instance, and the UPDATE runs at flush.',
    },
  ],
};
