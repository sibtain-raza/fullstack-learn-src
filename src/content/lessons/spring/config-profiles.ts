import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const configProfiles: LessonSource = {
  id: 'config-profiles',
  title: 'Configuration, profiles and startup',
  level: 'Intermediate',
  summary:
    'The same jar runs on your laptop, in CI and in production; only its configuration differs. This lesson covers where Spring reads settings from, which source wins, how to bind them to a typed and validated object, and how profiles switch behaviour between environments.',
  objectives: [
    'Predict which value wins when a property is set in several places',
    'Bind configuration to a validated `@ConfigurationProperties` record so bad config stops startup',
    'Use profiles for environment-specific values and beans, and keep secrets out of the repository',
  ],
  sections: [
    {
      heading: 'Configuration lives outside the code',
      paragraphs: [
        'Some values differ between environments: the database URL, the address of the payment service, whether emails are really sent, how large a page may be. If those are written in Java, every environment needs its own build, and the thing you tested is not the thing you deploy. The rule that avoids this is simple and has a name from the "twelve-factor app" guidelines: **build once, configure per environment**. One artifact, promoted unchanged from test to production, reads its settings from its surroundings when it starts.',
        'Spring Boot gathers settings as **properties**: named values such as `server.port` or `shop.max-items`. The usual home for defaults is `src/main/resources/application.properties` (or `application.yml`, which holds the same keys in nested form). Both formats are equivalent; pick one per project and stay with it. Spring\'s own behaviour is configured the same way, through several hundred documented properties.',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'application.yml',
          code: `server:
  port: 8080
  shutdown: graceful            # finish in-flight requests before stopping

shop:
  currency: EUR
  max-items: 20
  checkout-timeout: 30s         # Spring converts this to a java.time.Duration
  mail:
    from: orders@example.com
    enabled: false              # safe default: do not send real email`,
        },
      ],
    },
    {
      heading: 'Many sources, one winner',
      paragraphs: [
        'A property can be set in several places at once, and Spring resolves the conflict with a fixed order of precedence. You need the four layers you will actually use, from weakest to strongest: the `application.properties` packaged in the jar; a **profile-specific** file such as `application-prod.properties`; **environment variables**; and **command-line arguments**. A stronger source overrides a weaker one, key by key. Everything not overridden keeps its value from below.',
        'This ordering is what makes "build once" work. Sensible defaults ship inside the jar. Each environment overrides only what is different about it, from outside, without rebuilding.',
        'Environment variables cannot contain dots or dashes, so Spring applies **relaxed binding**: upper-case the property name, replace dots with underscores and remove dashes. `shop.max-items` is set by the variable `SHOP_MAXITEMS`, and `spring.datasource.url` by `SPRING_DATASOURCE_URL`. Container platforms configure applications almost entirely this way.',
      ],
      walkthrough: {
        title: 'Resolving `shop.max-items` in production',
        steps: [
          'The jar\'s `application.yml` says `shop.max-items: 20`. That is the baseline.',
          'The application is started with the `prod` profile active. `application-prod.yml` says `shop.max-items: 50`. A profile file outranks the base file, so the value is now 50.',
          'The platform sets the environment variable `SHOP_MAXITEMS=40` for this deployment. Environment variables outrank files, so the value is 40.',
          'Nobody passed `--shop.max-items=...` on the command line, which would outrank all of them.',
          'Spring binds **40** into your configuration object. `shop.currency`, which nobody overrode, is still `EUR` from the base file.',
          'When a value surprises you, do not guess: the Actuator `env` endpoint (in the production track) lists each property with the source that supplied it.',
        ],
      },
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `# Base file only
java -jar shop.jar

# Activate a profile: application-prod.yml is layered on top
SPRING_PROFILES_ACTIVE=prod java -jar shop.jar

# Environment variable beats both files
SPRING_PROFILES_ACTIVE=prod SHOP_MAXITEMS=40 java -jar shop.jar

# Command-line argument beats everything
java -jar shop.jar --shop.max-items=5`,
        },
      ],
    },
    {
      heading: 'Typed, validated configuration',
      paragraphs: [
        'There are two ways to get a property into your code. `@Value("${shop.max-items}")` injects one value into one field or parameter. It is quick, and it scatters configuration across the codebase as strings, with no single place that says what the application needs.',
        '**`@ConfigurationProperties`** is the better default. You declare a record whose components mirror a group of properties, annotate it with the common prefix, and Spring fills it in: `shop.max-items` goes to `maxItems`, `shop.checkout-timeout` to a `Duration`, and nested keys to a nested record. The record is then an ordinary bean you inject wherever the values are needed. It is typed, it is documented in one place, and an IDE can auto-complete the property names.',
        'Add `@Validated` and the constraint annotations from the previous lesson, and Spring checks the values **at startup**. A missing currency or a page size of zero stops the application before it accepts a single request, with a message naming the property. This is called **failing fast**, and it converts a class of production incidents ("checkout broke at midnight because a URL was blank") into a deployment that visibly refuses to start.',
        'One registration step is needed: add `@ConfigurationPropertiesScan` to the main class (or `@EnableConfigurationProperties(ShopProperties.class)` on a configuration class), so that Spring finds the record.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ShopProperties.java',
          code: `@ConfigurationProperties(prefix = "shop")
@Validated
public record ShopProperties(
        @NotBlank String currency,
        @Min(1) @Max(100) int maxItems,
        @NotNull Duration checkoutTimeout,
        @Valid @NotNull Mail mail) {

    public record Mail(@NotBlank String from, boolean enabled) {}
}

@SpringBootApplication
@ConfigurationPropertiesScan            // find @ConfigurationProperties classes
public class ShopApplication { /* main */ }

@Service
class CartService {
    private final ShopProperties shop;

    CartService(ShopProperties shop) { this.shop = shop; }     // injected like any bean

    void add(Cart cart, Item item) {
        if (cart.size() >= shop.maxItems()) throw new CartFullException(shop.maxItems());
        ...
    }
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'A missing property should stop the build pipeline, not the customer',
        body: 'Without validation, a mistyped or missing property becomes null or 0 and surfaces as a strange failure hours later. With `@Validated`, the same mistake is a startup error with the exact property name in the log. Prefer the error you see at deploy time.',
      },
    },
    {
      heading: 'Profiles',
      paragraphs: [
        'A **profile** is a named mode, such as `dev`, `test` or `prod`, switched on when the application starts with `spring.profiles.active` (or the environment variable `SPRING_PROFILES_ACTIVE`). Profiles do two things.',
        'They select **property files**. With `prod` active, `application-prod.properties` is loaded after the base file and overrides it. Keep these files small: they should contain only what differs in that environment. If a profile file repeats most of the base file, the two will drift apart.',
        'They select **beans**. `@Profile("prod")` on a component or `@Bean` method means the bean exists only when that profile is active, and `@Profile("!prod")` means every other time. This is how the application uses a fake payment gateway on a developer\'s machine and the real one in production, with the rest of the code depending only on the interface.',
        'Use profile-specific beans sparingly. Each one is a way for production to run code that no test ever executed. Where the difference is just a URL or a flag, a property is safer than a second implementation.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Gateways.java',
          code: `public interface PaymentGateway { String charge(long cents); }

@Component
@Profile("!prod")                       // everywhere except production
class FakeGateway implements PaymentGateway {
    public String charge(long cents) { return "FAKE-" + cents; }
}

@Component
@Profile("prod")                        // only in production
class LiveGateway implements PaymentGateway {
    public String charge(long cents) { /* call the real provider */ }
}`,
        },
      ],
    },
    {
      heading: 'Secrets, and a clean start and stop',
      paragraphs: [
        '**Secrets are configuration, but they never go in a file in the repository.** Database passwords, API keys and signing keys are supplied at run time as environment variables or mounted files, from the platform\'s secret store. The properties file may reference them with a placeholder, `spring.datasource.password=${DB_PASSWORD}`, which documents that the value is required without containing it. As the Git lesson said, a committed secret must be treated as leaked, because history keeps it.',
        'Be equally careful when logging configuration. Printing the whole configuration object at startup is a helpful habit that turns harmful the day someone adds a password field to it.',
        'Configuration also governs how the process **stops**. During a deployment the platform sends a termination signal to the old instance. By default the JVM would exit at once, cutting off requests in progress. `server.shutdown=graceful` tells the embedded server to stop accepting new requests, let active ones finish, and only then exit, within a limit set by `spring.lifecycle.timeout-per-shutdown-phase`. Together with health probes, covered in the production track, this is what makes a deployment invisible to users.',
        'Finally, learn the three lines Spring prints at startup that answer most configuration questions: which profiles are active ("The following 1 profile is active: prod"), the port the server bound to, and the time taken. If the first line says "No active profile set, falling back to 1 default profile", your profile setting did not arrive.',
      ],
    },
  ],
  takeaways: [
    'Build once; supply what differs per environment from outside the jar.',
    'Precedence, weakest to strongest: base file, profile file, environment variables, command line.',
    '`shop.max-items` is set from the environment as `SHOP_MAXITEMS` (relaxed binding).',
    'Bind groups of settings to a `@ConfigurationProperties` record and validate it so bad config fails at startup.',
    'Profiles choose property files and beans; keep profile-specific code to a minimum.',
    'Secrets come from the environment at run time, never from a committed file.',
  ],
  exercises: [
    {
      title: 'Which value wins?',
      prompt:
        'The application is started with the command below. Using the files shown, give the final value of each of the four properties and name the source that supplied it.',
      starter: {
        lang: 'text',
        file: 'setup.txt',
        code: `# application.properties (in the jar)
shop.currency=EUR
shop.max-items=20
shop.mail.enabled=false
server.port=8080

# application-prod.properties (in the jar)
shop.max-items=50
shop.mail.enabled=true

# Start command
SPRING_PROFILES_ACTIVE=prod SHOP_MAXITEMS=40 SERVER_PORT=9000 \\
    java -jar shop.jar --server.port=9090`,
      },
      hints: [
        'Order the four layers from weakest to strongest before looking at any single property.',
        'Translate each environment variable back into a property name.',
        'A property nobody overrides keeps its base value.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `shop.currency       EUR     base file (never overridden)
shop.max-items      40      environment variable SHOP_MAXITEMS beats the prod file's 50
shop.mail.enabled   true    profile file application-prod.properties beats the base file
server.port         9090    command-line argument beats the environment variable's 9000`,
        },
      ],
      explanation:
        'Each property is resolved independently, by taking the strongest source that defines it: command line, then environment, then profile file, then base file.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A shop application reads typed, validated settings, overrides them for the `prod` profile, picks the right payment gateway per profile, and refuses to start on bad configuration.',
    minutes: 40,
    steps: [
      'Run `./lab config-profiles`. Startup fails: read the Description. `ShopProperties` is not a bean. Turn it into a `@ConfigurationProperties(prefix = "shop")` record and register it from `ConfigApp`.',
      'The next failure: two gateways implement one interface, and nothing says when each applies. Fix it with `@Profile` so that `LiveGateway` exists only under `prod`.',
      'Fill in `web/src/main/resources/labs/config_profiles/application.properties` with the base values listed in the file\'s comment, and `application-prod.properties` with only the two overrides.',
      'Add validation so that a blank currency or a `max-items` below 1 stops startup. The test `badConfigurationStopsStartup` checks this.',
      'Read `aStrongerSourceOverridesTheFiles` to see precedence demonstrated: a property supplied by the test beats both files.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The app starts with `SPRING_PROFILES_ACTIVE=prod` and the environment variable `SHOP_MAXITEMS=40`. What is `shop.max-items`?',
      ['20', '50', '40', 'Startup fails'],
      2,
      'Environment variables outrank property files, including profile-specific ones. `SHOP_MAXITEMS` maps to `shop.max-items` through relaxed binding, so the value is 40.',
      `# application.properties
shop.max-items=20

# application-prod.properties
shop.max-items=50`,
    ),
    q(
      'Spot the bug',
      'In production, checkout fails hours after deployment with a NullPointerException on `currency`. What would have caught it at startup?',
      [
        'Marking the record as a `@Service`',
        'Using `@Value` for each property',
        'Adding `@Validated` and `@NotBlank`',
        'Moving the file to another folder',
      ],
      2,
      'Without validation a missing property is bound as null and fails later. With `@Validated` and a constraint, Spring rejects the configuration when the application starts and names the property.',
      `@ConfigurationProperties(prefix = "shop")
public record ShopProperties(String currency, int maxItems) {}`,
    ),
    q(
      'Predict the output',
      'No profile is active. What happens at startup?',
      [
        '`FakeGateway` is injected',
        '`LiveGateway` is injected',
        'Both are injected in turn',
        'Startup fails: two beans',
      ],
      0,
      '`@Profile("prod")` removes `LiveGateway` unless `prod` is active, and `@Profile("!prod")` keeps `FakeGateway` in every other case, so exactly one candidate exists.',
      `@Component @Profile("!prod")
class FakeGateway implements PaymentGateway { }

@Component @Profile("prod")
class LiveGateway implements PaymentGateway { }

@Service
class Checkout { Checkout(PaymentGateway gateway) { } }`,
    ),
    q(
      'Which is better',
      'Where should the production database password be defined?',
      [
        'In `application-prod.properties`',
        'In an environment variable at run time',
        'As a constant in a config class',
        'In the README for the operators',
      ],
      1,
      'Secrets are injected at run time from the platform\'s secret store, typically as environment variables. Anything committed to the repository, including a profile file, is in history for good.',
    ),
    q(
      undefined,
      'What does `server.shutdown=graceful` change?',
      [
        'The server restarts after a crash',
        'Startup waits for the database',
        'Errors return a friendlier page',
        'Active requests finish before exit',
      ],
      3,
      'On a termination signal the server stops accepting new requests and lets in-flight ones complete, within a timeout, before the process exits. That keeps deployments from cutting off users.',
    ),
  ],
  recall: [
    {
      prompt: 'List the four configuration sources you use most, from weakest to strongest, and how `shop.max-items` is written as an environment variable.',
      answer:
        'The base `application.properties` in the jar, the profile-specific file (`application-prod.properties`), environment variables, then command-line arguments. As an environment variable it is `SHOP_MAXITEMS`: upper case, dots to underscores, dashes removed.',
    },
    {
      prompt: 'Why prefer `@ConfigurationProperties` to `@Value`, and what does validation add?',
      answer:
        'It binds a whole group of properties to one typed record that is injected like any bean, so the application\'s settings are declared in one place with real types (`Duration`, nested records). With `@Validated` and constraints, invalid or missing values stop startup with the property name, instead of failing later at run time.',
    },
    {
      prompt: 'What two things does a Spring profile control, and what is the risk of profile-specific beans?',
      answer:
        'Which property files are layered on top of the base file (`application-<profile>.properties`), and which beans exist (`@Profile("prod")`, `@Profile("!prod")`). The risk: production then runs code that no other environment executes, so it is untested until it is live. Prefer a property when only a value differs.',
    },
  ],
};
