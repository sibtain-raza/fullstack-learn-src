import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const springTroubleshooting: LessonSource = {
  id: 'spring-troubleshooting',
  title: 'When Spring will not start',
  level: 'Intermediate',
  summary:
    'A Spring application checks its whole wiring at startup and refuses to run if anything is wrong. This lesson teaches you to read those failures: the failure-analysis block, the nested "Caused by" chain, and the six causes behind almost every broken start.',
  objectives: [
    'Read a Spring startup failure and identify the bean, the dependency and the root cause',
    'Recognise and fix the common causes: missing bean, ambiguous bean, cycle, bad property, duplicate mapping, port in use',
    'Use logging levels and the startup log to investigate instead of guessing',
  ],
  sections: [
    {
      heading: 'Failing at startup is the good outcome',
      paragraphs: [
        'By now you have seen it several times in the labs: you run the application, a wall of text appears, and nothing listens on port 8080. It feels like the framework is being difficult. It is doing you a favour. Spring builds every bean and resolves every dependency before it accepts a request, so a wiring mistake is reported within seconds, on your machine, with the names of the classes involved. The alternative would be an application that starts happily and throws on the first request that happens to need the broken part, possibly days later.',
        'The skill is to read the report instead of scrolling past it. Spring startup failures look long because they are nested: bean A could not be created because bean B could not be created because a property was missing. That is the "Caused by" chain from the debugging lesson, and the same rule applies. **The last cause is the real one.**',
        'There are two reports to look at, in this order. First, the **failure analysis**: for well-known problems Spring Boot prints a block headed `APPLICATION FAILED TO START` with a plain-language **Description** and a suggested **Action**. When that block is present it is usually all you need. Second, when there is no such block, the **exception chain**: go to the last `Caused by` and read its message.',
      ],
      code: [
        {
          lang: 'text',
          file: 'startup log',
          code: `***************************
APPLICATION FAILED TO START
***************************

Description:

Parameter 0 of constructor in shop.OrderService required a bean of type
'shop.PaymentGateway' that could not be found.

Action:

Consider defining a bean of type 'shop.PaymentGateway' in your configuration.`,
        },
      ],
    },
    {
      heading: 'Reading a nested bean-creation error',
      paragraphs: [
        'When there is no analysis block, you get the raw exception. Spring\'s messages follow a fixed pattern that you can parse mechanically once you have seen it. Each level says "Error creating bean with name X", then how X was being built, then what went wrong, which is often another bean failing in the same way.',
      ],
      code: [
        {
          lang: 'text',
          file: 'raw exception (one long line, wrapped here)',
          code: `org.springframework.beans.factory.UnsatisfiedDependencyException:
  Error creating bean with name 'orderController':
    Unsatisfied dependency expressed through constructor parameter 0:
  Error creating bean with name 'orderService':
    Unsatisfied dependency expressed through constructor parameter 1:
  Error creating bean with name 'paymentClient':
    Injection of autowired dependencies failed
Caused by: java.lang.IllegalArgumentException:
  Could not resolve placeholder 'payments.url' in value "\${payments.url}"`,
        },
      ],
      walkthrough: {
        title: 'Parsing that message',
        steps: [
          'Ignore the first exception class. `UnsatisfiedDependencyException` only says "something this bean needs could not be provided".',
          'Read the bean names as a chain: `orderController` needs `orderService`, which needs `paymentClient`. Spring was building the controller and had to stop three levels down.',
          'The innermost bean, `paymentClient`, is where the trouble is. The outer two are innocent bystanders.',
          'Now the last `Caused by`: "Could not resolve placeholder \'payments.url\'". A `@Value("${payments.url}")` in `paymentClient` refers to a property that no source defines.',
          'The fix is in configuration, not in any of the three classes: define `payments.url`, or give the placeholder a default (`${payments.url:http://localhost:9000}`), or better, move it into a validated `@ConfigurationProperties` record.',
          'Rerun. If another failure appears, it was hidden behind this one. Startup stops at the first problem, so fix them one at a time.',
        ],
      },
    },
    {
      heading: 'Six causes behind most failed starts',
      paragraphs: [
        '**1. No bean of the required type.** "required a bean of type X that could not be found." The class is not annotated, is outside the scanned packages, is excluded by an inactive `@Profile`, or is a library type that needs a `@Bean` method. Ask: where did I expect this bean to come from?',
        '**2. More than one bean of the required type.** "required a single bean, but 2 were found", followed by their names. Two implementations of an interface are both active. Use `@Primary`, `@Qualifier`, or `@Profile` if they belong to different environments.',
        '**3. A circular dependency.** Spring draws the cycle for you as a small diagram with arrows. A needs B and B needs A through their constructors, so neither can be built first. Do not reach for `@Lazy` or setter injection. Extract the shared logic into a third bean that both depend on, or merge the two.',
        '**4. A configuration problem.** "Could not resolve placeholder", or "Failed to bind properties under \'shop.max-items\' to int" with the offending value and the file it came from, or a validation failure listing the property and the violated constraint. The message names the exact key. Check spelling, the active profile, and whether the value is the right type.',
        '**5. Ambiguous request mapping.** "Ambiguous mapping. Cannot map \'b\' method ... to {GET [/status]}: There is already \'a\' bean method ... mapped." Two controller methods claim the same method and path. One of them is a copy-paste leftover or has the wrong path.',
        '**6. The port is taken.** "Web server failed to start. Port 8080 was already in use." Nothing is wrong with your code. An earlier run is still alive, or another program has the port. Stop it, or change `server.port`.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a circular dependency, as Spring prints it',
          code: `The dependencies of some of the beans in the application context form a cycle:

   orderController
┌─────┐
|  orderService defined in file [.../OrderService.class]
↑     ↓
|  invoiceService defined in file [.../InvoiceService.class]
└─────┘

Action:

Relying upon circular references is discouraged and they are prohibited by default.`,
        },
      ],
    },
    {
      heading: 'Failures that are not at startup',
      paragraphs: [
        'Some wiring problems let the application start and show up on the first request. Three are common enough to recognise by their symptom.',
        '**Every endpoint returns 404.** The application started, so beans exist, but your controllers are not among them. This is the component-scan problem from the first Spring lesson: the controller\'s package is not under the main class\'s package. Raise the log level for request mapping (below) and look at which mappings were registered.',
        '**A request fails with 500 and "No serializer found for class..."** Jackson was given an object it cannot turn into JSON: a class with no public getters or record components. Return a record.',
        '**A request fails with 415 or 400 for a body that looks right.** The `Content-Type` header is missing or wrong (415), or the JSON does not match the target type: a string where a number belongs, or a date in an unexpected format (400). The log line `Resolved [HttpMessageNotReadableException: ...]` gives the field and position.',
        'In all three, the application log has the answer. Spring logs a `Resolved [...]` line for every exception it converts into an error response, naming the exception. Look there before you look at your code.',
      ],
    },
    {
      heading: 'Turning the logs up',
      paragraphs: [
        'Spring logs a great deal about its own decisions, but at levels that are hidden by default. A logger has a name, usually the package and class it belongs to, and a level: `ERROR`, `WARN`, `INFO`, `DEBUG`, `TRACE`, from quietest to most verbose. You raise the level for one package through a property, without touching code, and it applies to everything beneath that package.',
        'Three settings are worth memorising. `logging.level.org.springframework.web=DEBUG` shows each request being mapped to a handler, and how arguments and return values are converted, which settles most "why is this 404 or 400?" questions. `--debug` on the command line prints the **condition evaluation report**: for every auto-configuration, whether it was applied and why not. That answers "why was no DataSource created?" or "why is security active?". And `logging.level.<your.package>=DEBUG` turns on your own debug statements.',
        'Use these for the length of an investigation and then remove them. DEBUG logging in production is expensive and can write sensitive data, such as request bodies, to places it should not be.',
        'And keep the method from the debugging lesson, because it applies unchanged: reproduce the failure, read the whole message, state one hypothesis, check it by looking, and fix the cause. With Spring, the "looking" is nearly always reading the Description, the last `Caused by`, or a DEBUG log line. Very rarely does a startup failure need a debugger.',
      ],
      code: [
        {
          lang: 'properties',
          file: 'application.properties (while investigating)',
          code: `# Which handler did each request reach, and how were the arguments bound?
logging.level.org.springframework.web=DEBUG

# Your own code's debug statements
logging.level.com.example.shop=DEBUG

# From the command line instead:
#   java -jar shop.jar --debug                 (auto-configuration report)
#   java -jar shop.jar --logging.level.org.springframework.web=DEBUG`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Fix one failure, then rerun',
        body: 'Startup stops at the first problem it meets, so a second and third may be queued behind it. Do not try to fix several things you are guessing at. Fix the one that is reported, rerun, and read the next report. Each cycle takes a few seconds.',
      },
    },
  ],
  takeaways: [
    'Spring validates all wiring at startup: a failure there is cheaper than one in production.',
    'Read the `APPLICATION FAILED TO START` Description and Action first; otherwise the last `Caused by`.',
    'In a nested bean error, the innermost bean named is where the problem is.',
    'Most failed starts are: missing bean, ambiguous bean, cycle, bad property, duplicate mapping, port in use.',
    'A started app with 404 everywhere means the controllers were not scanned.',
    'Raise `logging.level` for one package to see Spring\'s decisions; fix one failure per run.',
  ],
  exercises: [
    {
      title: 'Diagnose five reports',
      prompt:
        'For each excerpt, name the cause in a few words and the first thing you would change. Work only from the text; you do not have the code.',
      starter: {
        lang: 'text',
        file: 'reports.txt',
        code: `(a) Parameter 1 of constructor in shop.ReportService required a single bean,
    but 2 were found:
        - csvExporter: defined in file [.../CsvExporter.class]
        - pdfExporter: defined in file [.../PdfExporter.class]

(b) Failed to bind properties under 'shop.checkout-timeout' to java.time.Duration:
        Property: shop.checkout-timeout
        Value: "thirty seconds"
        Origin: class path resource [application.properties] - 4:23

(c) Web server failed to start. Port 8080 was already in use.

(d) Ambiguous mapping. Cannot map 'statusController' method
    shop.StatusController#health() to {GET [/status]}: There is already
    'statusController' bean method shop.StatusController#status() mapped.

(e) The application starts normally. GET /orders returns 404, and so does
    every other endpoint. The main class is shop.app.ShopApplication and the
    controllers are in shop.web.`,
      },
      hints: [
        'Each report names the class, property or path involved. Underline it.',
        'For (b), the report even gives the file and line.',
        'For (e), think about where component scanning starts.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Ambiguous bean: two Exporter implementations. Add @Qualifier("pdfExporter")
    to the parameter, or @Primary to the default one.
(b) Bad property value: "thirty seconds" is not a Duration. Line 4 of
    application.properties should read shop.checkout-timeout=30s.
(c) Port in use: an earlier run (or another program) holds 8080.
    Find it with lsof -i :8080 and stop it, or set server.port.
(d) Duplicate mapping: health() and status() both map GET /status.
    Give one of them a different path.
(e) Controllers not scanned: shop.web is not under shop.app. Move the main
    class to the root package shop, or move the controllers under shop.app.`,
        },
      ],
      explanation:
        'In every case the report already contains the names needed to act. The work is reading it literally: which bean, which parameter, which property, which path.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A deliberately broken application is brought up by reading and fixing five startup failures, one per run.',
    minutes: 40,
    steps: [
      'Run `./lab spring-troubleshooting`. Do not open the source yet. Read the failure analysis, write down the cause in your own words, then open only the class it names.',
      'Fix that one thing and run again. A new failure appears. Repeat. There are five, and they are five of the six causes from this lesson.',
      'Rules: do not delete a class, do not add `@Lazy`, and keep `ReportController`\'s two endpoints (`GET /status` and `GET /health`).',
      'For the cycle, look at what `InvoiceService` and `OrderService` each actually need from the other. A small third class, `Totals`, is already there to help.',
      'When the application starts, the endpoint tests run. The last one checks that the greeting uses its configured prefix.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Which class should you open first?',
      [
        '`OrderController`',
        '`OrderService`',
        '`PaymentClient`',
        '`UnsatisfiedDependencyException`',
      ],
      2,
      'The bean names form a chain from outermost to innermost. The innermost bean, `paymentClient`, is where creation actually failed, and the final cause says a placeholder it uses is undefined.',
      `Error creating bean with name 'orderController': Unsatisfied dependency ...
  Error creating bean with name 'orderService': Unsatisfied dependency ...
    Error creating bean with name 'paymentClient': Injection of autowired dependencies failed
Caused by: IllegalArgumentException: Could not resolve placeholder 'payments.url'`,
    ),
    q(
      'Predict the output',
      'Both classes are `@Service`s. What happens when the application starts?',
      [
        'It fails, reporting a dependency cycle',
        'It starts; A is built before B',
        'It starts; both fields are null',
        'It fails with a StackOverflowError',
      ],
      0,
      'Each constructor needs the other bean, so neither can be created first. Spring Boot detects the cycle and stops with a diagram of it. Extract what both need into a third bean.',
      `@Service class A { A(B b) { } }
@Service class B { B(A a) { } }`,
    ),
    q(
      undefined,
      'An application starts without errors, but every endpoint returns 404. What is the most likely cause?',
      [
        'A missing `@Primary` annotation',
        'The port is already in use',
        'A circular bean dependency',
        'Controllers outside the scan',
      ],
      3,
      'A clean start with no routes means the controller classes were never registered, typically because their package is not under the main class\'s package.',
    ),
    q(
      'Which is better',
      'Startup fails with one error. You suspect there are two more problems in other classes. What should you do?',
      [
        'Fix the reported one, then rerun',
        'Fix all three before running again',
        'Add `@Lazy` to the failing bean',
        'Catch the exception in `main`',
      ],
      0,
      'Startup stops at the first failure, and the next report will be exact where your suspicion is a guess. One fix per run keeps cause and effect clear.',
    ),
    q(
      undefined,
      'Which setting shows how each request is mapped to a controller method?',
      [
        '`server.error.include-stacktrace=always`',
        '`logging.level.org.springframework.web=DEBUG`',
        '`spring.main.banner-mode=off`',
        '`spring.profiles.active=debug`',
      ],
      1,
      'Raising the log level for Spring\'s web package prints the handler chosen for each request and how arguments and results were converted.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe how you read a Spring startup failure, with and without the failure-analysis block.',
      answer:
        'With the block: read the Description (which constructor parameter of which class, or which property or mapping) and the Action. Without it: follow the "Error creating bean with name" chain to the innermost bean, then read the last `Caused by` for the root cause. Fix that one problem and rerun.',
    },
    {
      prompt: 'List the six common causes of a failed Spring Boot start and the key phrase of each message.',
      answer:
        'Missing bean ("could not be found"); ambiguous bean ("required a single bean, but 2 were found"); circular dependency ("form a cycle"); configuration ("Could not resolve placeholder", "Failed to bind properties"); duplicate mapping ("Ambiguous mapping"); port taken ("Port 8080 was already in use").',
    },
    {
      prompt: 'How should a circular dependency between two services be fixed, and what should you avoid?',
      answer:
        'Find what each service needs from the other and extract it into a third bean that both depend on, or merge the two if they are really one responsibility. Avoid hiding the cycle with `@Lazy`, setter injection or by enabling circular references.',
    },
  ],
};
