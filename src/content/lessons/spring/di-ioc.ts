import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const diIoc: LessonSource = {
  id: 'di-ioc',
  title: 'Inversion of control and dependency injection',
  level: 'Beginner',
  summary:
    'Spring creates your objects and hands each one what it needs. Once you can picture how the container finds classes, builds them in order and resolves each constructor parameter, the framework stops being magic and its error messages start making sense.',
  objectives: [
    'Describe what the Spring container does at startup, step by step',
    'Wire beans with constructor injection, and declare beans for classes you do not own',
    'Resolve "no bean" and "more than one bean" failures with `@Primary` and `@Qualifier`',
  ],
  sections: [
    {
      heading: 'The problem being solved',
      paragraphs: [
        'In the layering lesson, `OrderService` needed an `OrderRepository` and a `PriceList`, and the test simply created them and passed them in. Someone has to do that in the real application too: create the repository, create the price list, create the service with both, create the controller with the service. For three classes this is four lines in `main`. For three hundred classes it is a large, fragile file that must be edited every time a constructor changes.',
        'The alternative most people try first is to let each class build what it needs: `private final OrderRepository repository = new JdbcOrderRepository();`. That removes the wiring file and destroys the seam. The service is now welded to one implementation, cannot be tested without a database, and has to know how to construct its collaborators, including *their* collaborators.',
        '**Dependency injection** keeps the good half of each approach. Classes declare what they need as constructor parameters and never construct collaborators themselves. A separate piece of software, the **container**, reads those declarations and does the wiring. This is the **inversion of control** the first Spring lesson mentioned: you do not call the framework to assemble your objects; the framework assembles them and calls you.',
      ],
    },
    {
      heading: 'What the container does at startup',
      paragraphs: [
        'An object that Spring creates and manages is called a **bean**. The container, called the **application context**, is essentially a registry of beans plus the logic to build them. Everything it does happens in a predictable order when the application starts, and nearly every Spring startup error is a failure at one of these steps.',
      ],
      code: [
        {
          lang: 'java',
          file: 'three beans',
          code: `@Repository
class JdbcOrderRepository implements OrderRepository { /* ... */ }

@Service
class OrderService {
    private final OrderRepository repository;

    OrderService(OrderRepository repository) {      // "I need an OrderRepository"
        this.repository = repository;
    }
}

@RestController
class OrderController {
    private final OrderService orders;

    OrderController(OrderService orders) {          // "I need an OrderService"
        this.orders = orders;
    }
}`,
        },
      ],
      walkthrough: {
        title: 'Startup, for the three classes above',
        steps: [
          '**Scan.** Starting from the package of the `@SpringBootApplication` class, Spring looks at every class for a stereotype annotation: `@Component`, `@Service`, `@Repository`, `@RestController`, `@Configuration`. It finds three and records a **bean definition** for each. No objects exist yet.',
          '**Plan.** For each definition it reads the constructor. `OrderController` needs an `OrderService`; `OrderService` needs an `OrderRepository`; `JdbcOrderRepository` needs nothing it has not got. That gives a dependency graph.',
          '**Create the leaves first.** It calls `new JdbcOrderRepository(...)` and stores the object in the registry under the type `JdbcOrderRepository` and every interface it implements, including `OrderRepository`.',
          '**Resolve by type.** To build `OrderService` it needs a bean of type `OrderRepository`. It finds exactly one candidate, passes it to the constructor, and stores the new `OrderService`.',
          '**Continue up the graph.** It builds `OrderController` with that same `OrderService` object.',
          '**Ready.** Every bean now exists exactly once. These are the singletons from the very first lesson, which is why their fields are shared by every request.',
          'If any step fails (no candidate, two candidates, a cycle), the application **refuses to start** and prints a report. That is a feature: wiring mistakes surface in seconds at startup, not at 3 a.m. on the first request that needs the bean.',
        ],
      },
    },
    {
      heading: 'Three ways to inject, and why to use one',
      paragraphs: [
        'Spring can deliver a dependency through the constructor, through a setter method, or by writing straight into a private field marked `@Autowired`. Field injection is the shortest to type and is all over older tutorials. Use **constructor injection**, always, for four reasons.',
        'The dependencies can be `final`, so the object is immutable after construction and safe to share between threads. The object can never exist half-built: if it was created, it has everything it needs. The class is a plain Java class, so a test can call `new OrderService(fakeRepository)` in a millisecond without starting Spring. And a constructor with eight parameters is an honest, visible warning that the class does too much, where eight annotated fields hide the same problem.',
        'With a single constructor you do not even need an annotation on it; Spring uses it automatically. Field injection gives up all four benefits: fields cannot be final, a test must use reflection or start the container to set them, and nothing in the class\'s public shape says what it requires.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Injection.java',
          code: `// Avoid: field injection
@Service
class ReportService {
    @Autowired private OrderRepository orders;     // not final, invisible, needs Spring to test
}

// Prefer: constructor injection
@Service
class ReportService {
    private final OrderRepository orders;

    ReportService(OrderRepository orders) {        // no annotation needed with one constructor
        this.orders = orders;
    }
}

// In a unit test: no container at all
var service = new ReportService(new InMemoryOrderRepository());`,
        },
      ],
    },
    {
      heading: 'Beans for classes you did not write',
      paragraphs: [
        'Stereotype annotations only work on your own classes. You cannot put `@Component` on `java.time.Clock` or on an HTTP client from a library. For those, you write a **configuration class**: a class marked `@Configuration` whose methods are marked `@Bean`. Spring calls each method once at startup and registers whatever it returns as a bean, named after the method. Parameters of a `@Bean` method are injected like constructor parameters.',
        'This is also the right tool when construction needs logic: choosing between implementations based on a property, or setting timeouts on a client. Keep such classes small and grouped by purpose.',
        'A note on naming. `@Component` is the general stereotype. `@Service`, `@Repository` and `@RestController` are the same thing with a more specific name that tells the reader the role. `@Repository` additionally translates database exceptions, and `@RestController` adds request handling. Choose by role, not at random.',
      ],
      code: [
        {
          lang: 'java',
          file: 'AppConfig.java',
          code: `@Configuration
class AppConfig {

    @Bean
    Clock clock() {                        // now any bean can ask for a Clock
        return Clock.systemUTC();
    }

    @Bean
    RestClient paymentsClient(RestClient.Builder builder) {   // parameters are injected
        return builder.baseUrl("https://payments.example.com").build();
    }
}`,
        },
      ],
    },
    {
      heading: 'When there is no bean, or more than one',
      paragraphs: [
        'Resolution by type has two failure modes, and you will meet both in your first week.',
        '**No candidate.** "Parameter 0 of constructor in OrderService required a bean of type OrderRepository that could not be found." The class exists, but Spring does not know about it. Check the usual causes in order: the implementation has no stereotype annotation; it is in a package outside the component scan; or it is a library class that needs a `@Bean` method.',
        '**More than one candidate.** "...required a single bean, but 2 were found." Two classes implement the interface and Spring will not guess. You have two tools. `@Primary` on one implementation makes it the default wherever the type is requested. `@Qualifier("name")` on a constructor parameter asks for a specific bean by name, where a bean\'s default name is its class name with a lower-case first letter (`reducedTax` for `ReducedTax`). They combine well: mark the common case `@Primary`, and qualify the one place that needs the other. You can also inject `List<TaxPolicy>` to receive every implementation, which is how plug-in style designs work.',
        'A third failure is a **circular dependency**: A\'s constructor needs B and B\'s constructor needs A, so neither can be built first. Spring reports the cycle and stops. Do not work around it with setter or lazy injection. A cycle means two classes are really one responsibility split badly, or that both need a third class that should be extracted.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Qualifiers.java',
          code: `interface TaxPolicy { long taxOn(long cents); }

@Component @Primary                 // the default choice
class StandardTax implements TaxPolicy { /* 20% */ }

@Component                          // bean name: "reducedTax"
class ReducedTax implements TaxPolicy { /* 5% */ }

@Service
class PriceService {
    PriceService(TaxPolicy tax) { }                              // gets StandardTax
}

@Service
class BookPriceService {
    BookPriceService(@Qualifier("reducedTax") TaxPolicy tax) { } // asks by name
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Read the Description and Action',
        body: 'When startup fails, scroll to the block headed `APPLICATION FAILED TO START`. Its **Description** says which constructor parameter of which class could not be satisfied, and its **Action** suggests the fix. The troubleshooting lesson at the end of this track drills this until it is automatic.',
      },
    },
  ],
  takeaways: [
    'The container scans for annotated classes, plans the graph, and builds each bean once, leaves first.',
    'Dependencies are resolved by type; exactly one candidate is required.',
    'Use constructor injection: final fields, no half-built objects, testable with plain `new`.',
    'Use `@Configuration` and `@Bean` for classes you cannot annotate.',
    '"Could not be found" means Spring does not know the class; "2 were found" needs `@Primary` or `@Qualifier`.',
    'A circular dependency is a design problem: extract or merge, do not work around it.',
  ],
  exercises: [
    {
      title: 'Predict the startup result',
      prompt:
        'For each situation, say whether the application starts. If it does not, write the gist of the error and the smallest fix.\n\n(a) `InvoiceService` has the constructor `InvoiceService(PdfRenderer renderer)`. `PdfRenderer` is an interface with one implementation, `ItextPdfRenderer`, which has no annotation. (b) `Notifier` is an interface. `EmailNotifier` and `SmsNotifier` are both annotated `@Component`. `AlertService(Notifier notifier)` is a `@Service`. (c) Same as (b), but the constructor is `AlertService(List<Notifier> notifiers)`. (d) `CartService(PriceService prices)` and `PriceService(CartService carts)`, both `@Service`. (e) `ReportService(Clock clock)` is a `@Service` and nothing else mentions `Clock`.',
      hints: [
        'For each constructor parameter, count the candidate beans of that type: zero, one or several.',
        'A `List` of an interface type is a request for all of them.',
        'Can either class in (d) be created first?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Fails: "required a bean of type PdfRenderer that could not be found".
    Fix: annotate ItextPdfRenderer with @Component.
(b) Fails: "required a single bean, but 2 were found: emailNotifier, smsNotifier".
    Fix: @Primary on one, or @Qualifier("smsNotifier") on the parameter.
(c) Starts. The list receives both notifiers.
(d) Fails: circular dependency cartService -> priceService -> cartService.
    Fix: move what both need into a third class, or merge the two.
(e) Fails: no bean of type Clock. It is a JDK class, so it needs a @Bean method:
    @Bean Clock clock() { return Clock.systemUTC(); }`,
        },
      ],
      explanation:
        'Each answer follows from one rule: every constructor parameter must resolve to exactly one bean, and the graph must have an order in which beans can be built.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A small pricing application starts and is wired correctly: missing beans declared, an ambiguous dependency resolved, and a `Clock` provided through a configuration class.',
    minutes: 35,
    steps: [
      'Run `./lab di-ioc`. The application fails to start. In the output, find `APPLICATION FAILED TO START` and read its Description and Action before opening any file.',
      'Fix that one problem and run again. A different failure appears; each run reveals the next. `Storefront` and `DiApp` are complete and must not be changed.',
      'After two fixes the application starts, but two tests fail: ordinary products are taxed at 5%. Nothing crashed. Work out which `TaxPolicy` Spring injected into `PriceService`, and why it had no other choice.',
      'Making `StandardTax` a bean produces a new startup failure: two candidates. Resolve it so that `PriceService` gets the standard rate and `BookPriceService` the reduced one.',
      'The fixes use, in some order: stereotype annotations, a `@Bean` method in `ClockConfig`, `@Primary` and `@Qualifier`.',
      'Note the last test: it builds `PriceService` with `new` and a lambda, with no Spring at all. Constructor injection is what makes that possible.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The application fails to start with "required a bean of type PaymentGateway that could not be found". What is missing?',
      [
        'A `@Qualifier` on the parameter',
        'An `@Autowired` on the constructor',
        'A stereotype on `StripeGateway`',
        'A `@Primary` on the interface',
      ],
      2,
      'Spring only registers classes it finds with a stereotype annotation (or a `@Bean` method). `StripeGateway` has none, so no bean of that type exists.',
      `interface PaymentGateway { void charge(long cents); }

class StripeGateway implements PaymentGateway {
    public void charge(long cents) { /* ... */ }
}

@Service
class CheckoutService {
    CheckoutService(PaymentGateway gateway) { }
}`,
    ),
    q(
      'Predict the output',
      'Both classes are `@Component`s implementing `Notifier`. What happens at startup?',
      [
        'Spring injects the first one found',
        'Spring injects both, in turn',
        'Startup fails: two candidates',
        'Startup fails: no candidates',
      ],
      2,
      'There are two beans of the requested type and nothing says which to use, so the context refuses to start. Add `@Primary` to one or `@Qualifier` to the parameter.',
      `@Component class EmailNotifier implements Notifier { }
@Component class SmsNotifier implements Notifier { }

@Service
class AlertService {
    AlertService(Notifier notifier) { }
}`,
    ),
    q(
      'Which is better',
      'Which is the strongest reason to prefer constructor injection over `@Autowired` fields?',
      [
        'It makes the application start faster',
        'The class can be built in a test with `new`',
        'It allows more than one implementation',
        'Fields cannot hold interface types',
      ],
      1,
      'A class with constructor dependencies is plain Java: a unit test passes fakes directly, with no container. It also allows `final` fields and makes the dependencies visible.',
    ),
    q(
      undefined,
      'How do you make `java.time.Clock` available for injection?',
      [
        'Annotate your service with `@Clock`',
        'Add `@Component` to the Clock class',
        'Spring registers one automatically',
        'Write a `@Bean` method returning one',
      ],
      3,
      'You cannot annotate a JDK class, so you declare a `@Bean` method inside a `@Configuration` class. Its return value is registered as a bean.',
    ),
    q(
      undefined,
      'By default, how many instances of a `@Service` class does the container create?',
      [
        'One per incoming HTTP request',
        'One for the whole application',
        'One per class that injects it',
        'One per thread in the pool',
      ],
      1,
      'Beans are singletons by default: one instance, shared by every class that depends on it and every request thread. That is why they must not hold per-request state.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe what the Spring container does between `SpringApplication.run` and the application being ready.',
      answer:
        'It scans from the main class\'s package for stereotype-annotated classes and `@Bean` methods and records bean definitions. It reads each constructor to build a dependency graph, then creates beans leaves first, resolving each parameter by type to exactly one bean and passing it in. Each bean is created once (a singleton). Any unresolved, ambiguous or circular dependency stops startup with a report.',
    },
    {
      prompt: 'Give four reasons to use constructor injection.',
      answer:
        'Dependencies can be `final`, so the bean is immutable. The object can never exist without its dependencies. The class can be created with `new` and fakes in a unit test, without Spring. A long constructor makes an overgrown class visible.',
    },
    {
      prompt: 'What do "could not be found" and "required a single bean, but 2 were found" mean, and how is each fixed?',
      answer:
        'Not found: no bean of that type is registered. Add a stereotype annotation, move the class under the scanned package, or declare a `@Bean` method. Two found: several implementations exist. Mark one `@Primary`, or name the wanted one with `@Qualifier` on the parameter (or inject a `List` to get them all).',
    },
  ],
};
