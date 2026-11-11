import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const architecturePatterns: LessonSource = {
  id: 'architecture-patterns',
  title: 'Monolith, microservices, serverless and twelve-factor',
  level: 'Advanced',
  summary:
    'The main ways to split a system, what each one costs you, how services find each other when instances come and go, and the twelve-factor habits that make any of them operable. The aim is to choose the simplest structure that fits, and to know what you give up when you choose another.',
  objectives: [
    'Compare a monolith, a modular monolith, microservices and serverless by what they cost and what they buy',
    'Explain service discovery and client-side load balancing, and what a service mesh adds',
    'Apply the twelve-factor rules to a Spring Boot service, especially configuration from the environment',
  ],
  sections: [
    {
      heading: 'Structure is a trade-off, not a goal',
      paragraphs: [
        'Every lesson so far has built a single application: one codebase, one deployable jar, one database. That is a **monolith**, and the word has acquired a bad reputation it does not deserve. A monolith is simple to develop (one project to open, one debugger), simple to test (call a method, not a network), simple to deploy (one thing), and cheap to run. Calls between modules are ordinary method calls that take nanoseconds and cannot fail halfway. One database transaction can span any operation. For a small team and a product still finding its shape, nothing beats it.',
        'Its costs appear with size. Everyone shares **one release cadence**: a one-line fix waits for the next full deploy, and a risky change from one team can block everyone. One part of the system cannot be **scaled alone**: if report generation is heavy, you must run more copies of the whole application. A bug (a memory leak, a runaway loop) in one module takes **everything** down. And as the code grows, the boundaries between modules erode into a tangle, where changing billing breaks shipping.',
        'The architectures in this lesson are different responses to those costs. None is better in general. Each trades some problems for others, and the skill is knowing what you are buying and what you are paying. The most common mistake is to adopt the complicated structure first, because it is fashionable, before the problems it solves have appeared.',
      ],
    },
    {
      heading: 'From monolith to microservices, and the tax in between',
      paragraphs: [
        'A **modular monolith** is the step most teams should take first. It is still one deployable unit, but the code inside is divided into modules with **strict boundaries**: each module owns its data, exposes a small public interface, and is not allowed to reach into the others. The layering lesson\'s dependency rules, applied between business areas as well as between layers. It captures most of the organisational benefit (teams own modules, changes stay local) with none of the operational cost, and it leaves the door open: a module with a clean boundary can later be lifted out into its own service.',
        '**Microservices** split the system into many small services, each independently deployable, owning its own database, and communicating over the network (HTTP, gRPC, messages). What this buys is real: teams release independently and on their own schedule, each service scales on its own, a failure can be contained, and different services can use different technology. The price is a large **tax** that grows with every service.',
        'Calls that were method calls become **network calls**: slower, and able to fail, time out, or arrive twice, so every call needs the timeouts, retries and idempotency you met in the resilience material. A transaction can no longer span services, so a business operation across three of them becomes a **saga** with compensating actions, and data that was a single join is now assembled across services. Debugging needs distributed tracing, because one request spans many processes. You now operate dozens of deployments, each with its own pipeline, monitoring and on-call story. And poor boundaries are worse than in a monolith: if services must be changed and deployed together, you have built a **distributed monolith**, with all of the costs and none of the benefits.',
        '**Serverless** (functions as a service, such as AWS Lambda) takes the idea further: you deploy a function and the platform runs it on demand, scaling from zero to thousands of instances and charging per execution. It suits spiky, event-driven or low-volume work, and removes server management. It brings its own limits: a cold start the first time a function runs (painful for the JVM), restricted execution time, no local state, vendor lock-in, and harder local development and testing. **SOA** (service-oriented architecture) is the older, heavier form of the service idea, built around a central enterprise bus and shared schemas; you will meet it in large organisations, and microservices can be seen as a reaction to its weight.',
        'A practical rule: **start with a modular monolith, and split out a service only when a specific pain justifies the tax**: a part that needs to scale very differently, a team that is blocked by shared releases, a component with a different failure or compliance profile. Split along **business boundaries** (orders, billing, catalogue), where the data and the change naturally separate, never along technical layers.',
      ],
      code: [
        {
          lang: 'text',
          file: 'what changes when you split',
          code: `                       Monolith / modular monolith       Microservices
a call between parts   method call, nanoseconds          network call: latency, timeout, retry, duplicates
a business operation   one database transaction          a saga with compensations
shared data            a join                            assembled across services (or duplicated)
a release              one pipeline, one deploy          dozens, with versioned contracts between them
a bug in module X      can take everything down          contained to X (if designed for it)
debugging              one stack trace, one log          distributed tracing across processes
people                 one team can hold it in its head  needs team ownership per service`,
        },
      ],
    },
    {
      heading: 'Discovery, meshes and balancing between services',
      paragraphs: [
        'With a handful of fixed servers you write their addresses into configuration. With services that are scaled up and down, replaced during deploys and rescheduled onto new machines, the address of "the orders service" changes constantly. **Service discovery** answers "where is it right now?". There are two parts: a **registry** that knows which instances are alive, and a way for callers to use it.',
        'Instances **register** themselves when they start and send a regular **heartbeat**. If the heartbeats stop (the instance crashed or lost the network), the registry removes the instance after a timeout, so callers stop being sent to something dead. Callers ask the registry for the list of healthy instances. In Kubernetes this is built in: a Service has a stable DNS name (`orders.shop.svc.cluster.local`) and the platform keeps its endpoints up to date. Outside it, a registry such as Consul or Eureka does the job.',
        'Once the caller has a list of instances it must choose one. In **server-side** balancing a load balancer in the middle chooses; in **client-side** balancing the calling service holds the list and picks an instance itself (round robin, least loaded, or at random), avoiding an extra hop. A **service mesh** (Istio, Linkerd) moves these concerns, along with retries, timeouts, circuit breaking, mutual TLS between services and traffic metrics, out of the application code into **sidecar proxies** that sit next to each service. It gives uniform behaviour across languages and teams for a price in complexity and overhead; many systems do well without one.',
      ],
      walkthrough: {
        title: 'An instance dies and callers stop using it',
        steps: [
          'Three instances of the orders service run on addresses A, B and C. Each registered when it started, and each sends a heartbeat to the registry every 10 seconds. The registry\'s timeout is 30 seconds.',
          'The checkout service wants to call orders. It asks the registry for healthy instances and receives A, B and C, then rotates between them: A, B, C, A, B, C.',
          'Instance B crashes. It stops sending heartbeats. For up to 30 seconds the registry still lists B, so some calls are sent to a dead instance and fail. This window is why callers also need **timeouts and retries**, and a retry that goes to a different instance succeeds.',
          'After 30 seconds without a heartbeat the registry **expires** B and drops it from the list. Callers that refresh the list now see only A and C.',
          'The orchestrator starts a replacement instance, D. It registers itself and begins heartbeating. Callers pick it up on their next refresh, and traffic spreads over A, C and D.',
          'No configuration file was edited by a person at any point. Discovery turned a changing set of machines into a stable name.',
        ],
      },
    },
    {
      heading: 'Twelve-factor: habits that make any of it operable',
      paragraphs: [
        'Whatever the structure, a service is easy to run, scale and replace if it follows a few habits, collected as the **twelve-factor app**. You have met most already; here they are as one list. **One codebase** in version control, many deploys. **Dependencies declared explicitly** (the pom, not whatever happens to be installed). **Configuration in the environment**, not in the code or a file baked into the artifact: the same build runs in every environment and each one supplies its own settings. **Backing services as attached resources**: the database and the cache are reached through a URL from configuration, so swapping one is a configuration change. **Strictly separate build, release and run**, and build the artifact once.',
        '**Stateless processes**: nothing that must survive is kept in a process\'s memory or local disk; state lives in a database, cache or object store, so any instance can serve any request and any instance can be killed. **Port binding**: the service is self-contained and exposes itself on a port (as Spring Boot does). **Concurrency** by running more processes, not bigger ones. **Disposability**: instances start fast and shut down gracefully, so they can be replaced at will. **Dev and prod as similar as possible**, using the same kind of database and the same container. **Logs as event streams**: write to standard output and let the platform collect them, as the observability lesson recommended. **Admin tasks as one-off processes**: run migrations and scripts from the same codebase and release.',
        'The factor that causes the most trouble is **configuration**. The rule is not "use properties files". It is that configuration which varies between deploys (database URL, API keys, feature flags, timeouts) must be **read from the environment at start-up**, with a clear **failure** when something required is missing, listing **everything** that is missing at once instead of one at a time as each fails in turn. Required values have no default (a default database password is a vulnerability), optional ones have a safe default, and the values are parsed into the right types at the edge, so that a mistyped number stops the service at start-up and not at 3 a.m. on first use.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Config.java',
          code: `// Read once at start-up, fail fast, and say everything that is wrong in one go.
record Config(String databaseUrl, int port, Duration paymentTimeout, boolean newCheckout) {

    static Config from(Map<String, String> env) {
        List<String> problems = new ArrayList<>();
        String url = required(env, "DATABASE_URL", problems);                 // no default: a required setting
        int port = intOr(env, "PORT", 8080, problems);                        // optional, with a safe default
        Duration timeout = Duration.ofMillis(intOr(env, "PAYMENT_TIMEOUT_MS", 2_000, problems));
        boolean flag = Boolean.parseBoolean(env.getOrDefault("FEATURE_NEW_CHECKOUT", "false"));
        if (!problems.isEmpty()) {
            throw new IllegalStateException("invalid configuration: " + String.join("; ", problems));
        }
        return new Config(url, port, timeout, flag);
    }
}`,
        },
      ],
    },
  ],
  takeaways: [
    'A monolith is simple and cheap; its limits are shared releases, shared scaling and shared failure.',
    'A modular monolith with strict boundaries gets most of the benefit of services without the operational cost.',
    'Microservices buy independent release and scaling and charge a tax: network failures, sagas, tracing, many deployments.',
    'Split along business boundaries, and only when a specific pain justifies the tax; avoid the distributed monolith.',
    'Service discovery = a registry of healthy instances (heartbeats, expiry) plus client- or server-side balancing.',
    'Twelve-factor: config from the environment with fail-fast validation, stateless processes, disposability, logs to stdout.',
  ],
  exercises: [
    {
      title: 'Choose the structure',
      prompt:
        'For each situation, recommend **monolith**, **modular monolith**, **microservices** or **serverless**, and give one reason and one cost you accept.\n\n(a) A three-person startup building its first product. (b) A 60-person company whose checkout team is blocked weekly by the catalogue team\'s releases. (c) A nightly job that converts uploaded videos, idle most of the day and busy for an hour. (d) An application with five business areas and 12 developers, with no scaling problem. (e) A team that split into 30 services last year and now deploys them all together every Friday: what is this, and what do they do?',
      hints: [
        'Which of these have a specific pain that a split would remove?',
        'Which workload is spiky and event-driven?',
        'For (e), do the services deploy independently?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Monolith.          Fastest to build and change; the cost is that it will need structure as it grows.
(b) Microservices (split out the catalogue, or checkout). A real pain (blocked releases) justifies the tax:
                       you accept network calls, sagas and more operations.
(c) Serverless.        Spiky and event-driven: pay per run, scale from zero; accept cold starts, time limits, lock-in.
(d) Modular monolith.  Clean module boundaries and team ownership with one deployment; accept discipline to
                       keep boundaries and one shared release.
(e) A distributed monolith: services that cannot be deployed independently have all the costs of
                       microservices and none of the benefits. Redraw the boundaries along business lines so
                       each can change and deploy alone, or merge the tightly coupled ones back together.`,
        },
      ],
      explanation:
        'Choose the simplest structure that removes a pain you actually have, and be explicit about the tax. Splitting without independence is the worst outcome of all.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A service registry with heartbeats, expiry and client-side round-robin balancing, and a twelve-factor configuration loader that fails fast and reports every problem at once.',
    minutes: 50,
    steps: [
      'Run `./lab architecture-patterns`. Start with `ServiceRegistry`: `register(service, address)` and `heartbeat(service, address)` record the time from the injected clock; an instance whose last heartbeat is `TIMEOUT` old or older is expired.',
      '`healthyInstances(service)` returns the live addresses in registration order, without expired ones. A heartbeat from an unknown instance registers it; `deregister` removes it at once.',
      '`ClientSideBalancer.next(service)` rotates through the currently healthy instances, calling the registry each time (so a dead instance drops out and a new one joins), and throws `NoInstanceException` when there are none.',
      '`EnvConfig.load(Map env)` follows the example in this lesson: a required `DATABASE_URL`, optional `PORT` (default 8080, must be 1 to 65535), `PAYMENT_TIMEOUT_MS` (default 2000, positive) and `FEATURE_NEW_CHECKOUT` (default false). Collect **every** problem and throw one `ConfigException` listing them, sorted.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A 10-person team has no scaling problem but wants clear ownership of five business areas. What is the best first structure?',
      [
        'Thirty fine-grained microservices',
        'A modular monolith',
        'A serverless function per class',
        'One shared database, no modules',
      ],
      1,
      'A modular monolith gives each area its own module and boundary, so teams can own them, without the operational cost of a network between them. Any module can be extracted later if a real pain appears.',
    ),
    q(
      'Predict the output',
      'The registry timeout is 30 s and instance B stopped heartbeating 20 s ago. Is B still in the list of healthy instances?',
      [
        'Yes, it has not expired yet',
        'No, it is removed at once',
        'No, the registry never lists it',
        'Only if it is the last instance',
      ],
      0,
      'An instance is dropped only after its last heartbeat is 30 seconds old or more. During the window it is still listed, which is why callers also need timeouts and retries.',
    ),
    q(
      'Spot the bug',
      'The service starts successfully with a missing `DATABASE_URL` and fails on the first user request. What is wrong with this loader?',
      [
        'It reads the port too early',
        'It supplies a default for a required value',
        'It parses numbers with Integer',
        'It logs the value of the variable',
      ],
      1,
      'A required setting must have no default and must make start-up fail with a clear message. A default URL hides the problem until a request needs the database, in production.',
      `String url = env.getOrDefault("DATABASE_URL", "jdbc:h2:mem:test");`,
    ),
    q(
      undefined,
      'Which sign shows a team built a distributed monolith?',
      [
        'Services have separate databases',
        'Services need deploying together',
        'Services communicate over HTTP',
        'Services are written in Java',
      ],
      1,
      'If services cannot be released independently, the team pays the network, consistency and operational costs of microservices without getting independent deployment, which is the main benefit.',
    ),
    q(
      undefined,
      'Which twelve-factor rule lets any instance be killed at any moment without losing user data?',
      [
        'Keep a single codebase',
        'Stateless processes',
        'Declare dependencies explicitly',
        'Treat logs as event streams',
      ],
      1,
      'If nothing that must survive lives in a process\'s memory or local disk, instances are interchangeable and disposable. State belongs in a database, cache or object store.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare a monolith, a modular monolith, microservices and serverless: what each buys and what it costs.',
      answer:
        'Monolith: simple, in-process calls, one transaction; costs are shared releases, scaling and failure. Modular monolith: one deployable with strict module boundaries, ownership without network cost, easy to split later. Microservices: independent release and scaling and failure isolation; cost is network calls and their failures, sagas instead of transactions, tracing, many deployments. Serverless: scale from zero and pay per run; cost is cold starts, limits, no local state and lock-in.',
    },
    {
      prompt: 'Explain service discovery: registration, heartbeats, expiry, and client-side balancing.',
      answer:
        'Instances register with a registry on start and send periodic heartbeats; an instance silent for longer than the timeout is expired and removed. Callers fetch the healthy list and choose an instance themselves (round robin, least loaded) so a dead instance stops receiving traffic and a new one joins without any configuration change. A mesh moves retries, mutual TLS and balancing into sidecar proxies.',
    },
    {
      prompt: 'How should configuration be handled according to twelve-factor, and why fail fast?',
      answer:
        'Anything that varies between deploys comes from the environment at start-up, parsed and validated into typed values, with no default for required secrets and safe defaults for optional settings. The service reports every invalid or missing value at once and refuses to start, so mistakes surface at deploy time and not on the first request.',
    },
  ],
};
