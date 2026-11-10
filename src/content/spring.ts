import type { TrackSource as Track } from './types';

export const buildTrack: Track = {
  id: 'build',
  title: 'Build tools & project layout',
  kicker: 'Track 02',
  description:
    'Real Java projects are assembled, not typed file by file. Learn the build lifecycle and how to lay out a codebase that survives its second year.',
  accent: 'violet',
  requires: ['java'],
  lessons: [
    {
      id: 'maven-gradle',
      title: 'Maven, Gradle and dependency hygiene',
      minutes: 24,
      level: 'Beginner',
      summary:
        'Coordinates, scopes, BOMs, wrappers and locked versions: the mechanics behind every `mvn spring-boot:run` you will ever type.',
      objectives: [
        'Read a POM or build.gradle and know where a dependency comes from',
        'Explain scope and why test dependencies must not leak into production',
        'Use a BOM and the wrapper for reproducible builds',
      ],
      sections: [
        {
          heading: 'Coordinates and the dependency graph',
          paragraphs: [
            'A dependency is identified by `groupId:artifactId:version`. Transitive dependencies arrive automatically, which is convenient and occasionally disastrous: two libraries can pull different versions of the same thing. `mvn dependency:tree` and `gradle dependencies` show the resolved graph — learn to read them before debugging a `NoSuchMethodError`.',
            'Scopes control visibility. `compile` is on the classpath everywhere, `runtime` only at runtime (JDBC drivers), `test` only for tests, `provided` supplied by the container. A test library leaking into the packaged jar bloats it and can expose vulnerable code.',
            'A **BOM** (bill of materials) imports a curated set of versions, which is why Spring Boot starters work without versions. The Spring Boot parent or the `spring-boot-dependencies` platform aligns Jackson, Hibernate, Tomcat and friends.',
          ],
          code: [
            {
              lang: 'xml',
              file: 'pom.xml',
              code: `<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>3.4.1</version>
    <relativePath/>
  </parent>

  <groupId>com.example</groupId>
  <artifactId>orders</artifactId>
  <version>0.0.1-SNAPSHOT</version>

  <properties>
    <java.version>21</java.version>
  </properties>

  <dependencies>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
    </dependency>
    <dependency>
      <groupId>org.postgresql</groupId>
      <artifactId>postgresql</artifactId>
      <scope>runtime</scope>
    </dependency>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-test</artifactId>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>`,
            },
            {
              lang: 'kotlin',
              file: 'build.gradle.kts',
              code: `plugins {
    java
    id("org.springframework.boot") version "3.4.1"
    id("io.spring.dependency-management") version "1.1.7"
}

java { toolchain { languageVersion = JavaLanguageVersion.of(21) } }

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    runtimeOnly("org.postgresql:postgresql")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.testcontainers:postgresql")
}

tasks.test { useJUnitPlatform() }`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Always commit the wrapper',
            body: '`mvnw` and `gradlew` pin the build tool version, so a new machine, a colleague and CI all build the same way. Run `./mvnw verify` rather than relying on a globally installed Maven.',
          },
        },
        {
          heading: 'The lifecycle and reproducible builds',
          paragraphs: [
            'Maven phases run in order: `validate`, `compile`, `test`, `package`, `verify`, `install`. `package` produces the jar; `verify` runs integration tests; `install` copies to your local repository. Gradle tasks form a graph and skip work that is up to date.',
            'Reproducible builds mean the same inputs produce a byte-identical artifact: pin plugin versions, commit lockfiles where used, avoid timestamps in the jar, and build with a fixed JDK toolchain. That makes supply-chain checks and rollbacks trustworthy.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'CI commands',
              code: `./mvnw -B verify                 # compile, unit + integration tests, package
./mvnw -B dependency:tree        # inspect transitive versions
./mvnw -B versions:display-dependency-updates

./gradlew build --no-daemon
./gradlew dependencyInsight --dependency jackson-databind --configuration runtimeClasspath`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Where does Spring Boot get the versions of Jackson and Hibernate?',
          options: [
            'From the JDK',
            'From the imported BOM / starter parent dependency management',
            'They must be written in every dependency',
            'From the application.yml',
          ],
          answer: 1,
          explanation:
            'The Spring Boot BOM curates compatible versions, so starters need no explicit version.',
        },
        {
          question: 'A test-scoped dependency is…',
          options: [
            'Packaged into the production jar',
            'Available on the test classpath only',
            'Downloaded only in CI',
            'Provided by the application server',
          ],
          answer: 1,
          explanation:
            'Test scope keeps libraries such as JUnit and Mockito out of the shipped artifact.',
        },
      ],
      takeaways: [
        'Inspect the dependency tree before debugging linkage errors.',
        'Let a BOM manage versions; declare only what you actually use.',
        'Commit the wrapper and build with a pinned JDK toolchain.',
      ],
    },
    {
      id: 'project-structure',
      title: 'Layering a backend that stays readable',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'Controllers, services, repositories and DTOs — plus the packaging and configuration habits that keep a growing service from turning into mud.',
      objectives: [
        'Separate web, domain and persistence responsibilities',
        'Choose package-by-feature over package-by-layer for larger services',
        'Externalise configuration and document how to run the service',
      ],
      sections: [
        {
          heading: 'Three jobs, three places',
          paragraphs: [
            'The **controller** translates HTTP: paths, status codes, request bodies, validation errors. The **service** owns use cases and transactions. The **repository** talks to the database. When these blur, transactions end up in controllers and HTTP types leak into your domain.',
            'DTOs at the edges protect you from accidentally exposing entities. An entity with a lazy relation serialised straight to JSON is how you get a 40 MB response and a stack trace about a closed session.',
            'Package by feature once a service passes a handful of endpoints: `orders/`, `billing/`, `catalog/`, each with its own controller, service, repository and DTOs. Related changes then touch one folder instead of five.',
          ],
          code: [
            {
              lang: 'text',
              file: 'src/main/java/com/example/shop',
              code: `shop/
  ShopApplication.java
  orders/
    OrderController.java      // HTTP only
    OrderService.java         // use cases + @Transactional
    OrderRepository.java      // persistence
    Order.java                // JPA entity
    OrderResponse.java        // record DTO
  billing/
    InvoiceController.java
    InvoiceService.java
    ...
  common/
    ApiExceptionHandler.java
    Money.java`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Ports and adapters',
            body: 'Hexagonal architecture goes one step further: the domain defines interfaces (ports) and infrastructure implements adapters. It pays off when you have multiple inputs (HTTP, Kafka, CLI) or several stores, not for a 3-endpoint CRUD app.',
          },
        },
        {
          heading: 'Entities are not API models',
          paragraphs: [
            'An entity is shaped by the database: relations, ids, version columns. An API model is shaped by callers: stable field names, no internal ids, no lazy proxies. Mapping between them is boring code that prevents a whole class of production incidents.',
            'Use records for responses and requests. Map manually in a small static factory method — 10 lines beat a reflection-based mapper that fails at runtime on a renamed field.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderResponse.java',
              code: `public record OrderResponse(String id, String customer, long totalCents,
                            String status, java.time.Instant createdAt) {

    public static OrderResponse from(Order order) {
        return new OrderResponse(
                order.publicId(),
                order.customerName(),
                order.totalCents(),
                order.status().name(),
                order.createdAt());
    }
}`,
            },
          ],
        },
        {
          heading: 'Configuration and a README that works',
          paragraphs: [
            'Configuration belongs in the environment, not in code. Keep defaults in `application.yml`, override with environment variables or profile-specific files, and never commit secrets. A value like a database URL differs per environment; a value like a page size usually does not.',
            'Write the README for someone who has never seen the repo: prerequisites, one command to start dependencies, one command to run the app, how to run tests, and the URL of the health endpoint. Future you is that person.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'src/main/resources/application.yml',
              code: `spring:
  application:
    name: orders
  datasource:
    url: jdbc:postgresql://localhost:5432/orders
    username: orders
    password: orders
  jpa:
    open-in-view: false
    hibernate:
      ddl-auto: validate
server:
  port: 8080
  shutdown: graceful

management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,prometheus
  endpoint:
    health:
      probes:
        enabled: true`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why should entities not be returned directly from controllers?',
          options: [
            'They are always immutable',
            'Lazy relations and internal fields leak into the response, and DB shape becomes your public API',
            'Spring cannot serialise them',
            'It makes the build slower',
          ],
          answer: 1,
          explanation:
            'DTOs decouple the wire format from persistence, avoiding lazy-loading errors and accidental data exposure.',
        },
        {
          question: 'Package-by-feature groups code by…',
          options: ['technical layer', 'business capability', 'file type', 'deployment target'],
          answer: 1,
          explanation:
            'Each feature folder holds its own web, service and persistence code, so a change stays local.',
        },
      ],
      takeaways: [
        'Keep HTTP concerns in controllers, use cases in services, SQL in repositories.',
        'Map entities to DTOs; never ship a JPA entity as JSON.',
        'Configure through the environment and document how to run the app in one page.',
      ],
    },
  ],
};

export const springTrack: Track = {
  id: 'spring',
  title: 'Spring Boot',
  kicker: 'Track 03',
  description:
    'The default Java backend framework. Dependency injection, REST APIs, validation and configuration — taught through the parts you will actually debug.',
  accent: 'lime',
  requires: ['java', 'build'],
  lessons: [
    {
      id: 'di-ioc',
      title: 'Inversion of control and dependency injection',
      minutes: 22,
      level: 'Beginner',
      summary:
        'The container builds your object graph. Understand scopes, constructor injection and the bean lifecycle, and Spring stops feeling like magic.',
      objectives: [
        'Explain what the application context manages',
        'Wire beans with constructor injection and @Bean methods',
        'Recognise the design smell behind circular dependencies',
      ],
      sections: [
        {
          heading: 'The container is a map of beans',
          paragraphs: [
            'At startup Spring scans your packages, creates one instance of each annotated class (`@Component`, `@Service`, `@Repository`, `@Controller`), and injects their constructor arguments. The result is an object graph you never had to assemble by hand.',
            'Constructor injection is the default choice: dependencies are `final`, the class cannot be created in an invalid state, and a unit test can pass mocks with `new OrderService(repo)`. Field injection with `@Autowired` hides dependencies and makes tests need a container.',
            '`@Bean` methods in a `@Configuration` class are for third-party types you cannot annotate — a `Clock`, an HTTP client, a `RestClient` with timeouts.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderService.java',
              code: `@Service
public class OrderService {
    private final OrderRepository orders;
    private final PaymentClient payments;
    private final Clock clock;

    public OrderService(OrderRepository orders, PaymentClient payments, Clock clock) {
        this.orders = orders;
        this.payments = payments;
        this.clock = clock;
    }

    @Transactional
    public OrderResponse place(PlaceOrder command) {
        var order = Order.create(command, clock.instant());
        orders.save(order);
        payments.reserve(order.publicId(), order.totalCents());
        return OrderResponse.from(order);
    }
}

@Configuration
class ClockConfig {
    @Bean
    Clock clock() { return Clock.systemUTC(); }   // override in tests
}`,
            },
          ],
        },
        {
          heading: 'Scopes and lifecycle',
          paragraphs: [
            'Beans are singletons by default: one instance shared by every request. That is efficient and means **fields must not hold request state**. Keep state in local variables, method parameters or the database.',
            '`prototype` creates a new instance per injection. `request` and `session` scopes exist for web apps but are rarely worth the proxy complexity. `@PostConstruct` runs after injection; `@PreDestroy` and `DisposableBean` run on shutdown — useful for flushing buffers and closing clients.',
            'A circular dependency (`A` needs `B`, `B` needs `A`) usually means the two classes are one responsibility split in the wrong place. `@Lazy` makes it compile but keeps the design problem; extract a third collaborator or move the shared logic instead.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ConditionalBeans.java',
              code: `@Configuration
@Profile("!test")
class MailConfig {
    @Bean
    MailSender mailSender(MailProperties props) {
        return new SmtpMailSender(props.host(), props.port());
    }
}

@Component
@ConditionalOnProperty(name = "features.recommendations", havingValue = "true")
class RecommendationWarmup implements ApplicationRunner {
    @Override public void run(ApplicationArguments args) {
        // preload caches after the context is ready
    }
}`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Why constructor injection wins in tests',
            body: 'A class with constructor dependencies is a plain Java object. You can instantiate it with fakes in a millisecond — no Spring context, no reflection, no waiting for a database.',
          },
        },
        {
          heading: 'Auto-configuration, briefly',
          paragraphs: [
            'Spring Boot starters ship auto-configuration classes guarded by conditions. If `DataSource` is on the classpath and no bean of that type exists, Boot creates one from `spring.datasource.*`. That is why adding a starter "just works" and why an unexpected bean can appear from a transitive dependency.',
            'Run with `--debug` (or set `debug: true`) to print the condition evaluation report: it lists every auto-configuration and why it did or did not apply. It is the fastest way to answer "why is this bean here?".',
          ],
        },
      ],
      quiz: [
        {
          question: 'Why is constructor injection preferred over field injection?',
          options: [
            'It is faster at runtime',
            'Dependencies are explicit, final, and easy to replace in unit tests',
            'Field injection is deprecated',
            'It allows circular dependencies',
          ],
          answer: 1,
          explanation:
            'Constructor injection makes the object graph visible and keeps the class testable without a Spring context.',
        },
        {
          question: 'Spring beans are singleton-scoped by default, so you must…',
          options: [
            'Never store request data in fields',
            'Use synchronized on every method',
            'Make every field static',
            'Create a new context per request',
          ],
          answer: 0,
          explanation:
            'One instance serves all requests concurrently. Request-scoped state belongs in local variables or parameters.',
        },
      ],
      takeaways: [
        'The context is an object graph; constructor injection documents it.',
        'Singletons must be stateless — no per-request fields.',
        'Use the condition report to explain unexpected beans.',
      ],
    },
    {
      id: 'rest-api',
      title: 'REST APIs with Spring MVC',
      minutes: 26,
      level: 'Beginner',
      summary:
        'Controllers, status codes, pagination, idempotent writes and versioning: the shape of an API other teams can depend on.',
      objectives: [
        'Design resource-oriented endpoints with correct status codes',
        'Bind and validate request data safely',
        'Paginate collections and keep write operations idempotent',
      ],
      sections: [
        {
          heading: 'Resources, verbs and status codes',
          paragraphs: [
            'Model nouns, not actions: `GET /orders/{id}`, `POST /orders`, `PATCH /orders/{id}`. `GET` must be safe and cacheable, `PUT` and `DELETE` idempotent, `POST` creates and is not. Returning 200 for everything forces every client to parse the body to know whether it worked.',
            '201 with a `Location` header after creation, 204 for a successful delete, 400 for malformed input, 401 unauthenticated, 403 authenticated but not allowed, 404 missing, 409 conflict, 422 semantic validation, 429 rate limited, 500 unexpected. Learn these; API reviews are mostly about them.',
            'Return the created resource, not just an id. It saves a round trip and gives the client the canonical server view.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderController.java',
              code: `@RestController
@RequestMapping("/api/v1/orders")
class OrderController {
    private final OrderService service;

    OrderController(OrderService service) { this.service = service; }

    @GetMapping("/{id}")
    OrderResponse byId(@PathVariable String id) {
        return service.find(id);
    }

    @GetMapping
    PageResponse<OrderResponse> list(@RequestParam(defaultValue = "0") int page,
                                     @RequestParam(defaultValue = "20") int size) {
        return service.list(PageRequest.of(page, Math.min(size, 100)));
    }

    @PostMapping
    ResponseEntity<OrderResponse> create(@Valid @RequestBody PlaceOrderRequest request,
                                         UriComponentsBuilder uris) {
        var created = service.place(request.toCommand());
        var location = uris.path("/api/v1/orders/{id}").buildAndExpand(created.id()).toUri();
        return ResponseEntity.created(location).body(created);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@PathVariable String id) {
        service.cancel(id);
    }
}`,
            },
          ],
        },
        {
          heading: 'Binding, pagination and idempotency',
          paragraphs: [
            '`@RequestBody` deserialises JSON; `@PathVariable` and `@RequestParam` come from the URL. Annotate the body with `@Valid` and the constraints inside the record run before your method executes. Reject unknown fields in JSON to catch client typos instead of silently ignoring them.',
            'Never expose an unbounded list endpoint. Take `page` and `size`, cap the size, and return `totalElements`, `totalPages` and the current page — clients need to know there is more. Keyset pagination (`WHERE created_at < ?`) scales better than large offsets.',
            'For retried writes, accept an `Idempotency-Key` header and store the response against it. Mobile networks retry; without a key you create duplicate orders. This is the same idea as consumer deduplication in messaging.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/PlaceOrderRequest.java',
              code: `public record PlaceOrderRequest(
        @NotBlank @Size(max = 120) String customer,
        @NotEmpty @Size(max = 50) java.util.List<@Valid LineItem> items,
        @NotNull @Positive Long totalCents) {

    public PlaceOrder toCommand() {
        return new PlaceOrder(customer, totalCents,
                items.stream().map(LineItem::sku).toList());
    }
}

public record LineItem(@NotBlank String sku, @Positive int quantity) {}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Never trust the client for money',
            body: 'A total sent by the client is a hint. Recalculate prices from your own catalog and reject the request if it disagrees. Trusting client totals is a classic e-commerce exploit.',
          },
        },
        {
          heading: 'Versioning and compatibility',
          paragraphs: [
            'Put the version in the path (`/api/v1`) or in a media type. Whatever you choose, the rule is the same: additive changes are safe, removals and type changes are breaking.',
            'Adding an optional field is compatible. Renaming a field, tightening validation, or changing a status code is not. Deprecate with headers and a migration window; do not surprise clients on a Friday deploy.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Which status code belongs on a successful create when returning the new resource?',
          options: ['200 OK', '201 Created with Location', '204 No Content', '302 Found'],
          answer: 1,
          explanation:
            '201 signals creation and Location points at the new resource URI.',
        },
        {
          question: 'Why cap the page size of a list endpoint?',
          options: [
            'To make JSON prettier',
            'To protect the database and the client from unbounded queries',
            'Because Spring requires it',
            'To avoid CORS errors',
          ],
          answer: 1,
          explanation:
            'Unbounded queries consume memory and time proportional to the table, and a single request can exhaust the service.',
        },
      ],
      takeaways: [
        'Model nouns, use HTTP verbs and the correct status codes.',
        'Validate input at the boundary and recalculate server-owned values.',
        'Paginate collections, cap page size, and make retried writes idempotent.',
      ],
    },
    {
      id: 'validation-errors',
      title: 'Validation and error contracts',
      minutes: 20,
      level: 'Intermediate',
      summary:
        'One exception handler, one RFC 9457 error body, no stack traces in responses. Make failures as designed as your happy path.',
      objectives: [
        'Apply Bean Validation at the API boundary',
        'Map domain exceptions to status codes in a single advice',
        'Return machine-readable errors with a correlation id',
      ],
      sections: [
        {
          heading: 'Constraints close to the data',
          paragraphs: [
            'Bean Validation annotations (`@NotNull`, `@Size`, `@Email`, `@Positive`, `@Pattern`) declare rules next to the fields they protect. Spring runs them for `@Valid` request bodies and for `@Validated` method parameters.',
            'For rules spanning several fields, write a custom `ConstraintValidator` or validate in the service. Database constraints (unique, not null, check) are the last line of defence — use both, because application validation can be bypassed by another writer.',
          ],
          code: [
            {
              lang: 'java',
              file: 'common/ApiExceptionHandler.java',
              code: `@RestControllerAdvice
class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalidBody(MethodArgumentNotValidException ex) {
        var problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "request validation failed");
        problem.setTitle("Invalid request");
        problem.setProperty("errors", ex.getBindingResult().getFieldErrors().stream()
                .map(error -> java.util.Map.of(
                        "field", error.getField(),
                        "message", String.valueOf(error.getDefaultMessage())))
                .toList());
        return problem;
    }

    @ExceptionHandler(OrderNotFoundException.class)
    ProblemDetail notFound(OrderNotFoundException ex) {
        var problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        problem.setTitle("Order not found");
        problem.setProperty("orderId", ex.orderId());
        return problem;
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception ex) {
        log.error("unhandled error", ex);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "An unexpected error occurred. Reference: " + currentTraceId());
    }
}`,
            },
          ],
        },
        {
          heading: 'Problem Details is the standard',
          paragraphs: [
            'RFC 9457 (`application/problem+json`) defines `type`, `title`, `status`, `detail` and `instance`, plus extension fields. The `ProblemDetail` type implements it, so you get a standard shape without inventing one.',
            'Add a `traceId` from the logging context to 5xx responses. Support can then find the exact log line, and clients can quote the id in a bug report. Never return exception class names or stack traces — they leak internals and help attackers.',
          ],
          code: [
            {
              lang: 'json',
              file: '409 response',
              code: `{
  "type": "https://api.example.com/problems/insufficient-stock",
  "title": "Insufficient stock",
  "status": 409,
  "detail": "SKU A-118 has 2 units left, 5 requested",
  "instance": "/api/v1/orders",
  "traceId": "4f9c1a7e2b3d",
  "sku": "A-118"
}`,
            },
          ],
        },
        {
          heading: 'Fail before the database does',
          paragraphs: [
            'Validate format early, but keep business rules in the domain: "an order cannot be cancelled after shipping" is not a field constraint. Throw a domain exception and let the advice map it.',
            'Translate unique-constraint violations into 409, not 500. A duplicate email is an expected outcome, not a server bug. That single mapping removes a lot of noise from your error dashboards.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What is the advantage of RFC 9457 Problem Details?',
          options: [
            'It compresses JSON',
            'A standard, machine-readable error shape that clients and tooling understand',
            'It replaces HTTP status codes',
            'It hides errors from clients',
          ],
          answer: 1,
          explanation:
            'A shared error schema keeps clients simple and makes cross-service error handling consistent.',
        },
        {
          question: 'A duplicate unique key on insert should map to…',
          options: ['500 Internal Server Error', '409 Conflict', '302 Redirect', '204 No Content'],
          answer: 1,
          explanation:
            'The request conflicts with existing state; 409 communicates that without pretending the server broke.',
        },
      ],
      takeaways: [
        'Validate at the boundary with Bean Validation, and enforce invariants in the domain.',
        'Return Problem Details with field errors and a trace id.',
        'Map expected database conflicts to 4xx, not 500.',
      ],
    },
    {
      id: 'config-profiles',
      title: 'Configuration, profiles and startup',
      minutes: 20,
      level: 'Intermediate',
      summary:
        'Typed configuration properties, environment precedence, secrets, graceful shutdown and health probes — the operational surface of a Spring app.',
      objectives: [
        'Bind configuration to a typed record with @ConfigurationProperties',
        'Order configuration sources and keep secrets out of the repo',
        'Enable graceful shutdown and health probes',
      ],
      sections: [
        {
          heading: 'Typed configuration, not scattered strings',
          paragraphs: [
            '`@Value("${...}")` sprinkled across classes is hard to find and impossible to validate. A `@ConfigurationProperties` record groups a prefix, gives you types (`Duration`, `URI`, enums), and fails at startup if a required value is missing.',
            'Relaxed binding means `payment.timeout` can come from `PAYMENT_TIMEOUT` as an environment variable — the convention containers expect. Add `@Validated` and constraints to catch a zero timeout before the first request.',
          ],
          code: [
            {
              lang: 'java',
              file: 'payments/PaymentProperties.java',
              code: `@ConfigurationProperties(prefix = "payment")
@Validated
public record PaymentProperties(
        @NotNull URI baseUrl,
        @NotNull java.time.Duration timeout,
        @NotBlank String apiKey,
        @Min(1) @Max(10) int maxRetries) {
}

@SpringBootApplication
@ConfigurationPropertiesScan
public class ShopApplication {
    public static void main(String[] args) {
        SpringApplication.run(ShopApplication.class, args);
    }
}`,
            },
            {
              lang: 'yaml',
              file: 'application-prod.yml',
              code: `payment:
  base-url: https://payments.internal
  timeout: 2s
  max-retries: 3
  api-key: \${PAYMENT_API_KEY}

server:
  shutdown: graceful

spring:
  lifecycle:
    timeout-per-shutdown-phase: 20s`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Secrets do not belong in YAML',
            body: 'Inject secrets as environment variables from your platform secret store. Committing them — even in a private repo — puts them in history and in every developer clone.',
          },
        },
        {
          heading: 'Precedence and profiles',
          paragraphs: [
            'Command-line arguments beat environment variables, which beat profile-specific files, which beat `application.yml`. Knowing that order explains most "why is it still using localhost" moments.',
            'Profiles are for genuinely different wiring — `local`, `test`, `prod` — not for feature flags. If two profiles differ by one property, use a property. Avoid `spring.profiles.active` in code; let the environment choose.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'running it',
              code: `# Local: docker compose up -d postgres redis
./mvnw spring-boot:run -Dspring-boot.run.profiles=local

# Production-style: all config from the environment
java -jar app.jar --spring.profiles.active=prod

# Check that the app reports itself ready
curl -s localhost:8080/actuator/health/readiness | jq`,
            },
          ],
        },
        {
          heading: 'Startup, readiness and shutdown',
          paragraphs: [
            'A Spring app is not ready the moment the port opens: Flyway migrations run, caches warm, connection pools fill. Enable readiness and liveness probes so the orchestrator sends traffic only when the app is actually ready, and restarts it only when it is truly stuck.',
            'Graceful shutdown stops accepting new requests, lets in-flight ones finish, then closes the context. Set `server.shutdown=graceful` and give the platform a slightly longer termination grace period than the shutdown timeout.',
            'Use `ApplicationRunner` or `ApplicationReadyEvent` for warmup. Do not do heavy work in bean constructors: a failure there takes down startup with a confusing stack trace.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Which source wins when both an environment variable and application.yml define a property?',
          options: ['application.yml', 'The environment variable', 'Whichever loads first', 'Spring throws a conflict error'],
          answer: 1,
          explanation:
            'Environment variables rank above packaged config files, which is what makes container deployment work.',
        },
        {
          question: 'What does a readiness probe guarantee?',
          options: [
            'The process is alive',
            'The app can serve traffic (migrations done, dependencies reachable)',
            'The JVM has enough heap',
            'The CPU is idle',
          ],
          answer: 1,
          explanation:
            'Readiness gates traffic; liveness triggers restarts when the process is unhealthy.',
        },
      ],
      takeaways: [
        'Bind config to validated records; use env vars for secrets and environments.',
        'Know the precedence order, and keep profiles for real wiring differences.',
        'Gate traffic with readiness and drain requests with graceful shutdown.',
      ],
    },
  ],
};
