import type { TrackSource as Track } from './types';

export const architectureTrack: Track = {
  id: 'architecture',
  title: 'Architecture & resilience',
  kicker: 'Track 08',
  description:
    'How to divide a system into deployable pieces, and how to keep it useful when parts of it fail or traffic spikes.',
  accent: 'violet',
  requires: ['production'],
  lessons: [
    {
      id: 'architecture-patterns',
      title: 'Monolith, microservices, SOA, serverless and twelve-factor',
      minutes: 26,
      level: 'Advanced',
      summary:
        'The main ways to split a system, what each costs you, how services find each other, and the twelve-factor habits that make any of them operable.',
      objectives: [
        'Compare monolith, modular monolith, SOA, microservices and serverless',
        'Explain service discovery and what a service mesh adds',
        'Apply the twelve-factor rules to a Spring Boot service',
      ],
      sections: [
        {
          heading: 'Monolith to microservices, and the tax in between',
          paragraphs: [
            'A **monolith** is one deployable unit. It is simple to develop, test, deploy and debug, calls between modules are in-process, and one transaction can span everything. Its limits appear with scale: one release cadence for everyone, one failure domain, and a codebase where boundaries erode.',
            '**Microservices** split the system into independently deployable services, each owning its data. You gain independent releases, scaling and technology choices, and teams that can work without coordinating every change. You pay the **distributed-systems tax**: network calls fail and are slow, data is spread so transactions become sagas, you need service discovery, tracing, versioned contracts and a platform to run it all.',
            '**SOA** (service-oriented architecture) is the older, coarser-grained cousin: larger services often connected through a central enterprise service bus. **Serverless** runs functions on demand and scales to zero: no servers to manage and pay-per-use, with cold starts, execution limits and some lock-in to the provider.',
            'A sensible path is a **modular monolith** first: one deployable, strict internal module boundaries. Extract a service only when a boundary is stable and you have a concrete reason: a different scaling profile, a team that needs independence, or a different failure tolerance.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ModuleBoundariesTest.java',
              code: `@AnalyzeClasses(packages = "com.example.shop")
class ModuleBoundariesTest {

    // Keeps a modular monolith honest: orders may only use billing\'s public API.
    @ArchTest
    static final ArchRule orders_do_not_reach_into_billing =
            noClasses().that().resideInAPackage("..orders..")
                    .should().dependOnClassesThat().resideInAPackage("..billing.internal..");
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'A distributed monolith is the worst of both',
            body: 'Services that must be deployed together, share a database, or call each other synchronously in long chains give you network failures without independence.',
          },
        },
        {
          heading: 'Discovery, meshes and twelve-factor',
          paragraphs: [
            '**Service discovery** answers "where is the orders service right now?" when instances come and go. With Kubernetes the answer is built in: a Service gets a stable DNS name such as `orders.shop.svc.cluster.local`. Elsewhere, a registry (Consul, etcd, ZooKeeper) holds instances; clients look up and balance themselves (client-side) or call a load balancer that does (server-side).',
            'A **service mesh** (Istio, Linkerd) puts a sidecar proxy beside every service to provide mutual TLS, retries, timeouts, traffic shifting and metrics without code changes. It is powerful and costs complexity and resources, so adopt it when you have many services and a platform team, not before.',
            'The **twelve-factor app** is a checklist for services that deploy and scale cleanly: one codebase; explicit dependencies; **config in the environment**; backing services as attached resources; separate build, release and run; **stateless processes**; export services by port binding; scale out via processes; fast startup and graceful shutdown (disposability); dev/prod parity; logs as event streams to stdout; admin tasks as one-off processes. Most of this course\'s Spring Boot advice is these factors in practice.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `# Twelve-factor in a few lines
server:
  port: \${PORT:8080}                       # III/VII: config and port binding from the environment
  shutdown: graceful                       # IX: disposability
spring:
  datasource:
    url: \${DATABASE_URL}                   # IV: the database is an attached resource
logging:
  structured:
    format:
      console: logstash                    # XI: logs as events on stdout (Spring Boot 3.4+)`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why is a modular monolith often the best starting point?',
          options: [
            'It scales infinitely',
            'It keeps one deployable and simple operations while enforcing module boundaries, so you can extract services later when there is a concrete reason',
            'It forbids databases',
            'It requires a service mesh',
          ],
          answer: 1,
          explanation:
            'Distribution adds failure modes and operational cost. Good boundaries first make a later split cheap and informed.',
        },
        {
          question: 'Which twelve-factor rule says where configuration should live?',
          options: [
            'In the source code',
            'In the environment, separate from the code',
            'In the Docker image layers',
            'In a shared database table only',
          ],
          answer: 1,
          explanation:
            'Config that varies between deploys belongs in environment variables so the same artifact runs everywhere.',
        },
      ],
      takeaways: [
        'Start with a modular monolith; extract services for concrete reasons and accept the distributed tax.',
        'Discovery is DNS on Kubernetes or a registry elsewhere; a mesh is for many services and a platform team.',
        'Twelve-factor: environment config, stateless processes, logs to stdout, graceful shutdown.',
      ],
      exercises: [
        {
          title: 'Should this be a service?',
          prompt:
            'For each proposal, say **extract** or **keep in the monolith**, with the deciding reason: (a) image resizing that needs GPUs and spikes at night, (b) the "customer address" module that changes weekly and is used by three other modules, (c) a payments module owned by a separate compliance-bound team, (d) a brand-new feature whose boundaries nobody agrees on yet.',
          hints: [
            'Different scaling or hardware needs are strong reasons.',
            'An unstable boundary becomes expensive to change across a network.',
            'Team and compliance boundaries are valid reasons too.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) Extract - different hardware and scaling profile
(b) Keep    - a chatty, frequently changing boundary is cheap in-process, painful over a network
(c) Extract - independent team and compliance scope justify an independent deployable
(d) Keep    - build it as a module until the boundary stops moving`,
            },
          ],
          explanation:
            'Each "extract" has a concrete operational reason. "It feels cleaner" is not one.',
        },
      ],
    },

    {
      id: 'building-for-scale',
      title: 'Building for scale: load shifting, throttling and graceful degradation',
      minutes: 24,
      level: 'Advanced',
      summary:
        'Moving work in time, limiting clients, and deciding in advance what the product does when a dependency is down: practical patterns that keep a system usable under stress.',
      objectives: [
        'Shift work off the request path with queue-based load levelling',
        'Throttle clients fairly and communicate limits with 429 and Retry-After',
        'Classify features as essential or optional and define their degraded behaviour',
      ],
      sections: [
        {
          heading: 'Load shifting and throttling',
          paragraphs: [
            '**Load shifting** moves work to a quieter time or a slower lane so a peak does not overwhelm you. The request is accepted quickly, queued, and processed at a steady rate: report generation, bulk imports and emails do not need to finish inside the HTTP request. This is **queue-based load levelling**: the queue absorbs the spike and workers drain it at the speed the database can sustain.',
            '**Throttling** limits how much any one client can take, protecting everyone else. Apply limits per API key, user or IP, answer excess requests with **429 Too Many Requests** and a `Retry-After` header, and publish the limits so clients can behave. Combine it with back pressure inside the system so overload is refused early, not discovered when the database falls over.',
            'Both are cheaper than adding capacity for a peak that lasts minutes. They also make failure predictable: a 429 or a "your report is queued" message is a clean outcome, while a timeout is not.',
          ],
          code: [
            {
              lang: 'java',
              file: 'reports/ReportController.java',
              code: `@PostMapping("/api/v1/reports")
ResponseEntity<Void> request(@RequestBody ReportRequest request) {
    String id = reports.enqueue(request);                       // returns immediately
    return ResponseEntity.accepted()                           // 202: accepted, not finished
            .location(URI.create("/api/v1/reports/" + id))
            .build();
}

@GetMapping("/api/v1/reports/{id}")
ResponseEntity<ReportStatus> status(@PathVariable String id) {
    return ResponseEntity.ok(reports.status(id));              // QUEUED, RUNNING, DONE (+ download link)
}`,
            },
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `resilience4j:
  ratelimiter:
    instances:
      public-api:
        limitForPeriod: 50          # 50 calls ...
        limitRefreshPeriod: 1s      # ... per second
        timeoutDuration: 0          # do not wait: reject immediately (respond 429)
  circuitbreaker:
    instances:
      recommendations:
        slidingWindowSize: 20
        failureRateThreshold: 50
        waitDurationInOpenState: 15s`,
            },
          ],
        },
        {
          heading: 'Graceful degradation and failure modes',
          paragraphs: [
            '**Graceful degradation** means a failure in a non-essential part costs a feature, not the whole page. Decide it per feature, ahead of time. The product page can render without reviews and recommendations; it cannot render without a price. Serve stale cached data, a default list, or hide the section, and tell the user honestly when something is unavailable.',
            'Do a **failure-mode analysis** for each dependency: what happens if it is slow, if it returns errors, if it is down for an hour? Write the answer next to the dependency. Then test it: kill the dependency in staging and watch what the system does. Controlled experiments like this (chaos testing) find the "that was supposed to be optional" bug before customers do.',
            'Pair degradation with a **circuit breaker** so a failing dependency is skipped quickly instead of tying up threads, and with feature flags so you can switch an expensive feature off during an incident without a deploy.',
          ],
          code: [
            {
              lang: 'java',
              file: 'catalog/ProductPageService.java',
              code: `ProductPage load(long productId) {
    var product = catalog.find(productId);                       // essential: fail the request if missing
    var price   = pricing.priceFor(productId);                   // essential

    var reviews = safely(() -> reviewClient.top(productId), List.of());          // optional
    var related = safely(() -> recommendations.forProduct(productId), popular);  // optional, degrades to popular items

    return new ProductPage(product, price, reviews, related);
}

private <T> T safely(Supplier<T> call, T fallback) {
    try {
        return call.get();
    } catch (RuntimeException e) {
        log.warn("optional dependency failed, degrading", e);
        return fallback;
    }
}`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Degrade visibly in your metrics',
            body: 'A silent fallback hides a real outage. Count every degraded response so a dashboard and an alert show that a dependency has been failing for hours.',
          },
        },
      ],
      quiz: [
        {
          question: 'What problem does queue-based load levelling solve?',
          options: [
            'It makes each request faster',
            'It absorbs traffic spikes in a queue so workers can process steadily at a rate the backend can sustain',
            'It removes the need for a database',
            'It encrypts messages',
          ],
          answer: 1,
          explanation:
            'The peak is smoothed out by buffering work, so downstream resources see a steady load instead of the spike.',
        },
        {
          question: 'How should a throttled API respond to a client that exceeded its limit?',
          options: [
            '500 Internal Server Error',
            '429 Too Many Requests, ideally with a Retry-After header',
            '200 with an empty body',
            'Close the connection silently',
          ],
          answer: 1,
          explanation:
            '429 tells the client the failure is its rate, and Retry-After tells it when to try again, enabling well-behaved retries.',
        },
      ],
      takeaways: [
        'Shift slow work to queues and answer 202; protect capacity with throttling and 429.',
        'Decide per feature what degraded means, and test failure by breaking dependencies on purpose.',
        'Count degraded responses so fallbacks do not hide outages.',
      ],
      exercises: [
        {
          title: 'Degrade the product page',
          prompt:
            'A product page calls **pricing**, **inventory**, **reviews**, **recommendations** and **seller ratings**. For each, say whether it is **essential** or **optional** and what the page shows if that dependency is down.',
          hints: [
            'Ask: can the user still buy the product without it?',
            'Showing a possibly stale value is sometimes better than showing nothing.',
            'Be honest in the UI when you hide something.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `pricing          essential - without a price you cannot sell: show an error page, do not guess
inventory        essential-ish - show the product with "availability unknown" and re-check at checkout
reviews          optional - hide the section or show cached reviews
recommendations  optional - fall back to popular items for the category
seller ratings   optional - show the cached rating or omit the badge`,
            },
          ],
          explanation:
            'The classification is the real deliverable. Once it is written down, the code is just a try/catch with the right fallback and a counter.',
        },
      ],
    },
  ],
};
