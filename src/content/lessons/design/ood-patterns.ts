import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oodPatterns: LessonSource = {
  id: 'ood-patterns',
  title: 'Design patterns in Java: Strategy, Factory, Builder, Observer, Decorator, State and Adapter',
  level: 'Intermediate',
  summary:
    'The seven patterns that come up most in backend code and low-level design interviews, each tied to the problem it solves, a short Java implementation, the modern Java form (lambdas, records, sealed types), and the situations where it is the wrong tool.',
  objectives: [
    'Name the problem each of seven patterns solves, not just its class diagram',
    'Implement Strategy, Factory, Builder, Observer, Decorator, State and Adapter in Java',
    'Recognise where Spring and the JDK already use each pattern',
    'Decide when a pattern is overkill and a lambda or a plain class will do',
  ],
  sections: [
    {
      heading: 'Patterns are named solutions, not goals',
      paragraphs: [
        'A **design pattern** is a named, reusable solution to a problem that keeps showing up. The name is the valuable part: saying "wrap it in a Decorator" in a code review conveys a design in four words. The catalogue most people mean is the 23 patterns from the 1994 *Design Patterns* book (the "Gang of Four"), written when Java did not have lambdas, records, enums with behaviour or sealed interfaces. Several patterns that needed a class hierarchy then are now a one-line lambda, so modern Java use of patterns is lighter.',
        'The right habit is to **start from the problem, not the pattern.** If you cannot say what change a pattern makes cheaper, do not use it. The seven below cover most of what you will meet in Spring code and in interview questions, grouped by the problem: choosing behaviour (Strategy, State), creating objects (Factory, Builder), reacting to events (Observer), and wrapping other objects (Decorator, Adapter). Each also shows up in the frameworks you already use, which is the quickest way to remember them.',
      ],
    },
    {
      heading: 'Strategy and State: swap behaviour',
      paragraphs: [
        '**Strategy** puts a family of interchangeable algorithms behind one interface, so the caller picks one at run time instead of branching on a type. It is the Open/Closed fix from the SOLID lesson: a discount rule, a retry back-off, a sort order, a rate-limiting algorithm. In Java, when the interface has a single method, a **lambda** is the strategy, and `Comparator` is the standard example: `list.sort(Comparator.comparing(User::age))` passes a strategy. Spring uses the pattern constantly: `PasswordEncoder` has `BCryptPasswordEncoder` and `Argon2PasswordEncoder` implementations, and you choose by configuration.',
        '**State** looks similar but solves a different problem: an object whose behaviour depends on its **current state**, where the object changes its own state over time. An order is `NEW`, then `PAID`, then `SHIPPED`, and the legal actions differ in each (you cannot ship an unpaid order). Instead of one class full of `if (status == ...)` checks, each state is its own object (or enum constant) that knows which transitions it allows. With Java enums or sealed types the compiler can check that every state is handled. The difference to remember: a **Strategy** is chosen from outside and usually does not change; a **State** is managed from inside, and transitions by itself.',
      ],
      code: [
        {
          lang: 'java',
          file: 'StrategyAndState.java',
          code: `// Strategy: the algorithm is a parameter. A lambda is enough for one method.
interface RetryPolicy { Duration delay(int attempt); }

class Retrier {
  private final RetryPolicy policy;
  Retrier(RetryPolicy policy) { this.policy = policy; }
  /* uses policy.delay(n) between attempts */
}
RetryPolicy fixed = attempt -> Duration.ofSeconds(1);
RetryPolicy exponential = attempt -> Duration.ofMillis(100L << attempt);   // 100ms, 200ms, 400ms...
var retrier = new Retrier(exponential);

// State: legal transitions live in the state itself
enum OrderState {
  NEW      { OrderState pay()    { return PAID; }
             OrderState ship()   { throw new IllegalStateException("Pay first"); } },
  PAID     { OrderState pay()    { throw new IllegalStateException("Already paid"); }
             OrderState ship()   { return SHIPPED; } },
  SHIPPED  { OrderState pay()    { throw new IllegalStateException("Already paid"); }
             OrderState ship()   { throw new IllegalStateException("Already shipped"); } };

  abstract OrderState pay();
  abstract OrderState ship();
}`,
        },
      ],
    },
    {
      heading: 'Factory and Builder: create objects well',
      paragraphs: [
        'A **Factory** hides which concrete class is created. The caller asks for "a payment gateway for CARD" or "a parser for this file extension" and gets an object that implements the right interface, without a `new` of a specific class or a chain of `if` statements scattered through the code. The simplest form is a **static factory method** such as `List.of(...)`, `Optional.of(...)` or `LocalDate.of(...)`, which Effective Java recommends over constructors because it has a name, can return a cached instance, and can return a subtype. A richer form is a factory class or a map from key to constructor. Spring\'s `BeanFactory` and `@Bean` methods are factories, and so is the map-of-gateways in the SOLID lesson.',
        'A **Builder** solves a different problem: constructing an object with many optional parameters. A constructor with eight arguments, five of them optional, is unreadable at the call site (`new Pizza(12, true, false, null, 2, ...)`) and tempts you to write telescoping constructors. A builder lets the caller name each value and calls `build()` last, where all validation happens so that no half-built object escapes. You see it in `HttpRequest.newBuilder()`, `StringBuilder`, `Stream.Builder` and Lombok\'s `@Builder`. For small immutable data, a **record** with a compact constructor is often enough, and you only need a builder when parameters are many and optional.',
        'Both patterns exist to keep **construction** out of the code that uses the object. Their failure mode is over-use: a `UserFactoryFactory`, or a builder for a class with two fields. When there is one implementation and one way to build it, `new` is fine.',
      ],
      code: [
        {
          lang: 'java',
          file: 'FactoryAndBuilder.java',
          code: `// Factory: callers never name a concrete class
interface Parser { List<Row> parse(InputStream in); }

final class Parsers {
  private static final Map<String, Supplier<Parser>> BY_EXTENSION = Map.of(
      "csv",  CsvParser::new,
      "json", JsonParser::new);

  static Parser forFile(String filename) {
    String ext = filename.substring(filename.lastIndexOf('.') + 1).toLowerCase();
    Supplier<Parser> supplier = BY_EXTENSION.get(ext);
    if (supplier == null) throw new IllegalArgumentException("No parser for ." + ext);
    return supplier.get();
  }
}

// Builder: many optional parameters, validated once in build()
public final class SearchQuery {
  private final String text; private final int page; private final int size; private final String sort;
  private SearchQuery(Builder b) { this.text = b.text; this.page = b.page; this.size = b.size; this.sort = b.sort; }

  public static Builder builder(String text) { return new Builder(text); }

  public static final class Builder {
    private final String text; private int page = 0; private int size = 20; private String sort = "relevance";
    private Builder(String text) { this.text = Objects.requireNonNull(text); }
    public Builder page(int page) { this.page = page; return this; }
    public Builder size(int size) { this.size = size; return this; }
    public Builder sort(String sort) { this.sort = sort; return this; }
    public SearchQuery build() {
      if (size < 1 || size > 100) throw new IllegalStateException("size must be 1..100");   // invalid objects never escape
      return new SearchQuery(this);
    }
  }
}
// var q = SearchQuery.builder("laptop").size(50).sort("price").build();`,
        },
      ],
    },
    {
      heading: 'Observer, Decorator and Adapter: connect and wrap',
      paragraphs: [
        '**Observer** lets one object notify many others when something happens, without knowing who they are. The subject keeps a list of listeners and calls each when an event occurs. It decouples the code that does the work (placing an order) from the reactions (send an email, update statistics, publish to Kafka). Java and Spring are full of it: `PropertyChangeListener`, Swing listeners, and Spring\'s `ApplicationEventPublisher` with `@EventListener`. The same idea at system scale is publish-subscribe through a message broker. Its risks are real: listeners run in the caller\'s thread by default (a slow or failing listener slows or breaks the publisher), ordering is rarely guaranteed, and **forgotten listeners leak memory**, so always provide a way to unsubscribe.',
        '**Decorator** adds behaviour to an object by wrapping it in another object that implements the same interface, so wrappers can be stacked. A `BufferedInputStream` wraps a `FileInputStream`, and `new GZIPInputStream(new BufferedInputStream(new FileInputStream(f)))` stacks three. In backend code the common uses are cross-cutting concerns around a collaborator: a `CachingProductRepository` that wraps a `JdbcProductRepository`, a retrying or logging client, or a metrics wrapper. Because the wrapper has the same interface, callers do not change, and you can combine them in any order. (Spring AOP proxies achieve a similar effect without writing the wrappers by hand.)',
        '**Adapter** converts one interface into another that a client expects, so that incompatible code can work together. It is the pattern to use at the boundary with a third-party library or a legacy system: your code defines the `PaymentGateway` it wants, and a `StripeAdapter` implements it by translating calls to the Stripe SDK. Keeping the translation in one class means a vendor change touches one file, which is the "ports and adapters" idea from the layering lesson. `Arrays.asList` (array to List) and `InputStreamReader` (bytes to characters) are standard-library adapters.',
        'Decorator and Adapter are easy to confuse because both wrap an object. The difference is the interface: a **Decorator** keeps the **same** interface and adds behaviour, while an **Adapter** **changes** the interface to a different one. A **Proxy** also wraps with the same interface, but controls **access** (lazy loading, security, remote calls) instead of adding features, which is what a JPA lazy-loading proxy does.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ObserverDecoratorAdapter.java',
          code: `// Observer, the Spring way: the publisher knows nothing about the reactions
record OrderPlaced(long orderId, String email) {}

@Service class Orders {
  private final ApplicationEventPublisher events;
  Orders(ApplicationEventPublisher events) { this.events = events; }
  @Transactional void place(Order o) { /* save */ events.publishEvent(new OrderPlaced(o.id(), o.email())); }
}
@Component class ReceiptEmail {
  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)   // only after the data is safe
  void on(OrderPlaced e) { /* send email */ }
}

// Decorator: same interface, added behaviour, stackable
interface ProductRepository { Optional<Product> find(long id); }

class CachingProductRepository implements ProductRepository {
  private final ProductRepository inner;
  private final Map<Long, Product> cache = new ConcurrentHashMap<>();
  CachingProductRepository(ProductRepository inner) { this.inner = inner; }
  public Optional<Product> find(long id) {
    Product hit = cache.get(id);
    if (hit != null) return Optional.of(hit);
    Optional<Product> loaded = inner.find(id);
    loaded.ifPresent(p -> cache.put(id, p));
    return loaded;
  }
}
// ProductRepository repo = new CachingProductRepository(new JdbcProductRepository(ds));

// Adapter: the vendor's interface becomes the one our code wants
interface PaymentGateway { void charge(String customerId, long cents); }

class StripeAdapter implements PaymentGateway {
  private final StripeClient stripe;
  StripeAdapter(StripeClient stripe) { this.stripe = stripe; }
  public void charge(String customerId, long cents) {
    stripe.charges().create(Map.of("customer", customerId, "amount", cents, "currency", "usd"));  // translation lives here only
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Choosing a pattern for a new requirement',
        steps: [
          'The requirement: "Orders can be paid by card, PayPal or bank transfer. The list will grow. Failed payments are retried. Orders move through NEW, PAID and SHIPPED. Marketing wants an email after each paid order."',
          '**Many payment providers behind one call** is a family of interchangeable behaviours chosen by the caller: **Strategy** (the `PaymentGateway` interface) plus a **Factory** (a map from payment type to gateway).',
          '**Each provider has its own SDK** with a different shape, so an **Adapter** per provider translates the SDK into `PaymentGateway`. The rest of the system never imports a vendor class.',
          '**Retries around any gateway** is added behaviour with the same interface, so wrap each gateway in a `RetryingGateway` **Decorator**. Callers still see a `PaymentGateway`.',
          '**Legal actions depend on the order status**, and the object changes its own status: a **State** (an enum with transitions) replaces `if (status == ...)` checks, so you cannot ship an unpaid order.',
          '**An email after each paid order** is a reaction the order code should not know about: publish an `OrderPlaced` event and let a **Observer** (`@TransactionalEventListener` after commit) send the email. Adding analytics later adds a listener, not an edit.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Check the JDK and Spring before writing a pattern',
        body: 'Strategy is a lambda or a `Comparator`, Factory is `List.of` or a `@Bean` method, Builder is `HttpRequest.newBuilder()` or a record, Observer is `ApplicationEventPublisher`, and a Decorator is often a Spring proxy or an interceptor. Writing your own is only worthwhile when the platform version does not fit.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The reference is *Design Patterns* by Gamma, Helm, Johnson and Vlissides, and the friendliest introduction is [Refactoring.Guru\'s pattern catalogue](https://refactoring.guru/design-patterns), which has Java examples and the problem for each pattern. *Effective Java* by Joshua Bloch covers static factories, builders and enums as state in its first chapters, and the [Spring documentation on events](https://docs.spring.io/spring-framework/reference/core/beans/context-introduction.html#context-functionality-events) shows the Observer pattern in a framework.',
      ],
    },
  ],
  takeaways: [
    'Start from the problem: a pattern is worth using only if you can say which change it makes cheaper.',
    'Strategy swaps algorithms from outside; State changes behaviour as an object moves between its own states.',
    'Factory hides which class is created; Builder constructs objects with many optional parameters and validates once.',
    'Observer decouples a publisher from its reactions: run listeners after commit and avoid leaks.',
    'Decorator keeps the interface and adds behaviour; Adapter changes the interface; Proxy controls access.',
    'In modern Java many patterns shrink: lambdas, records, enums and sealed types replace whole hierarchies.',
  ],
  recall: [
    {
      prompt: 'What is the difference between Strategy and State?',
      answer: 'Strategy is chosen from outside and swaps an algorithm, usually without changing. State is managed from inside: the object moves between states itself, and its behaviour depends on the current one.',
    },
    {
      prompt: 'When is a Builder better than a constructor?',
      answer: 'When there are many parameters, especially optional ones: named setters read clearly at the call site, and `build()` validates once so a half-built object never escapes. For small immutable data, a record is usually enough.',
    },
    {
      prompt: 'How do Decorator and Adapter differ?',
      answer: 'A Decorator wraps an object with the same interface and adds behaviour (caching, logging, retries). An Adapter wraps an object to present a different interface the client expects (translating a vendor SDK).',
    },
    {
      prompt: 'Name two risks of the Observer pattern.',
      answer: 'Listeners run in the publisher\'s thread by default, so a slow or failing one affects it; and listeners that are never unsubscribed leak memory. Ordering is also usually not guaranteed.',
    },
    {
      prompt: 'Name a place where the JDK or Spring uses Strategy, Factory and Observer.',
      answer: 'Strategy: `Comparator` or `PasswordEncoder`. Factory: `List.of`, `Optional.of` or a `@Bean` method. Observer: `ApplicationEventPublisher` with `@EventListener`.',
    },
  ],
  exercises: [
    {
      title: 'Pick and implement the patterns',
      prompt:
        'A checkout needs: (1) three shipping-cost rules (flat, weight-based, free over a threshold) chosen per order; (2) a `ShippingClient` that wraps a vendor SDK with a different method shape; (3) automatic retry of the client, up to three attempts; (4) a notification to several listeners when an order ships. Name the pattern for each requirement, then write the interfaces and the wiring in Java. Explain why you did not use a pattern for at least one part.',
      hints: [
        'Interchangeable algorithms chosen per order are a Strategy; a lambda may be enough.',
        'A vendor SDK with a different shape is an Adapter; retrying with the same interface is a Decorator around it.',
        'Several independent reactions to an event are an Observer.',
        'Not everything needs a pattern: a single, stable formula can stay a plain method.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Shipping.java',
          code: `// (1) Strategy: a lambda is enough for one method
interface ShippingRule { Money cost(Order order); }
ShippingRule flat      = o -> Money.of(5);
ShippingRule byWeight  = o -> Money.of(2 * o.weightKg());
ShippingRule freeOver  = o -> o.total().isAtLeast(Money.of(50)) ? Money.ZERO : Money.of(5);

// (2) Adapter: our interface on top of the vendor SDK
interface ShippingClient { TrackingId ship(Order order); }
class AcmeShippingAdapter implements ShippingClient {
  private final AcmeSdk sdk;
  AcmeShippingAdapter(AcmeSdk sdk) { this.sdk = sdk; }
  public TrackingId ship(Order o) { return new TrackingId(sdk.createShipment(o.address().lines(), o.weightKg())); }
}

// (3) Decorator: same interface, retries added
class RetryingShippingClient implements ShippingClient {
  private final ShippingClient inner; private final int attempts;
  RetryingShippingClient(ShippingClient inner, int attempts) { this.inner = inner; this.attempts = attempts; }
  public TrackingId ship(Order o) {
    RuntimeException last = null;
    for (int i = 0; i < attempts; i++) {
      try { return inner.ship(o); } catch (RuntimeException e) { last = e; }
    }
    throw last;
  }
}

// (4) Observer: Spring events, listeners added without editing the publisher
record OrderShipped(long orderId, TrackingId tracking) {}
@Component class ShippedEmail { @EventListener void on(OrderShipped e) { /* email */ } }
@Component class ShippedAnalytics { @EventListener void on(OrderShipped e) { /* count */ } }

// Wiring
ShippingClient client = new RetryingShippingClient(new AcmeShippingAdapter(sdk), 3);`,
        },
      ],
      explanation:
        'Strategy handles the interchangeable rules, Adapter isolates the vendor, Decorator adds retries without changing the interface, and Observer lets new listeners be added freely. A plain method is fine for a single stable formula, and the retry loop is not made generic until a second client needs it.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small checkout module that uses Strategy, Adapter, Decorator and Observer, with a unit test for each and no pattern that has only a single use.',
    minutes: 50,
    steps: [
      'In a scratch project, write the shipping rules as lambdas, and a test that checks the three costs for an order.',
      'Write the `AcmeShippingAdapter` against a fake SDK class, then the `RetryingShippingClient`, and a test where the first two calls fail and the third succeeds.',
      'Add `OrderShipped` events with two Spring listeners (or a hand-written listener list in a plain Java version) and a test that both are called. Make one listener throw and observe what happens to the publisher.',
      'Review your code and remove one abstraction that has no second use. Write one sentence on what change it would have absorbed.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'You need to add retries and logging to an existing `PaymentGateway` without changing its callers. Which pattern fits best?',
      [
        'Decorator: wrappers that implement the same interface',
        'Adapter: a new interface for the callers to learn',
        'Builder: a fluent construction of the gateway object',
        'Singleton: one shared instance used everywhere',
      ],
      0,
      'A Decorator keeps the interface and adds behaviour by wrapping, so callers do not change and the wrappers can be stacked. An Adapter changes the interface, which is the opposite.',
    ),
    q(
      'Spot the bug',
      'The order class below keeps growing `if` checks every time a new status is added. Which pattern is the best fix?',
      [
        'State: an enum or class per status owns its legal transitions',
        'Builder: construct the order with every field set in advance',
        'Factory: create the right order class from the status string',
        'Observer: notify listeners about each status check performed',
      ],
      0,
      'Behaviour that depends on the object\'s own current status is the State pattern. Each state knows which transitions are legal, so the compiler and the types enforce them.',
      `void ship() {\n  if (status == NEW) throw new IllegalStateException();\n  else if (status == PAID) status = SHIPPED;\n  else if (status == SHIPPED) throw new IllegalStateException();\n}`,
    ),
    q(
      undefined,
      'Which statement correctly separates Adapter from Decorator?',
      [
        'An Adapter changes the interface; a Decorator keeps it and adds behaviour',
        'An Adapter adds behaviour; a Decorator changes the interface it wraps',
        'Both always change the interface, but a Decorator also caches results',
        'Neither wraps an object; both create new objects from a configuration',
      ],
      0,
      'Both wrap an object, but a Decorator keeps the same interface and adds behaviour, while an Adapter translates one interface into the one the client expects.',
    ),
    q(
      'Predict the output',
      'What does the list contain after `publish` runs, if the first listener throws and the dispatcher calls listeners one after another in the caller\'s thread?',
      [
        '["first"]: the exception stops the remaining listeners and reaches the publisher',
        '["first", "second"]: the dispatcher always continues past a failing listener',
        '[]: no listener runs because an exception was thrown during dispatch',
        '["second"]: the failing listener is skipped and the other one still runs',
      ],
      0,
      'A plain synchronous observer runs listeners in the caller\'s thread. An exception in the first propagates up, so later listeners never run and the publisher sees the failure. Isolate listeners with try/catch or an asynchronous event bus.',
      `List<String> seen = new ArrayList<>();\nlisteners.add(e -> { seen.add("first"); throw new RuntimeException(); });\nlisteners.add(e -> seen.add("second"));\nfor (var l : listeners) l.accept(event);`,
    ),
    q(
      undefined,
      'A constructor takes nine parameters, six of them optional, and callers pass `null` for most of them. Which pattern helps most?',
      [
        'Builder: named steps and one validating build() call',
        'Strategy: choose each parameter from a family of values',
        'Observer: let each parameter notify the object when set',
        'Adapter: convert the nine parameters to a single interface',
      ],
      0,
      'A Builder gives each optional value a name at the call site and validates everything in `build()` so an invalid half-built object cannot escape.',
    ),
    q(
      'Which is better',
      'A service has one payment provider and no plan to add another. Which design is best today?',
      [
        'One plain class; extract an interface when a second provider arrives',
        'A Strategy interface, a Factory and a Registry for future providers',
        'A Decorator chain with logging, retrying and metrics wrappers already in place',
        'An Abstract Factory that produces families of gateways and notifiers',
      ],
      0,
      'Patterns pay off when there is a second case. Building the machinery for a hypothetical future adds indirection and nothing else, and extracting an interface later is cheap.',
    ),
  ],
};
