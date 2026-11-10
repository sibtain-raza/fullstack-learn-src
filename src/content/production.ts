import type { TrackSource as Track } from './types';

export const productionTrack: Track = {
  id: 'production',
  title: 'Production backend',
  kicker: 'Track 07',
  description:
    'Security, caching, messaging, observability and deployment. The systems that turn a working service into one you can operate.',
  accent: 'teal',
  requires: ['spring', 'data'],
  lessons: [
    {
      id: 'security-jwt',
      title: 'Authentication, JWT and Spring Security',
      minutes: 32,
      level: 'Advanced',
      summary:
        'Sessions versus tokens, validating a JWT properly, hashing passwords, and the filter chain that protects every endpoint.',
      objectives: [
        'Distinguish authentication, authorization and identity',
        'Validate JWTs safely and configure a resource server',
        'Apply least privilege and OWASP basics',
      ],
      sections: [
        {
          heading: 'Sessions or tokens',
          paragraphs: [
            'A session stores identity on the server and sends an opaque cookie. It is easy to revoke, needs shared storage when you scale, and requires CSRF protection because browsers attach cookies automatically.',
            'A JWT is signed claims sent by the client. It scales without a session store, but **cannot be un-signed**: revocation needs short lifetimes plus a refresh token, a deny-list, or a token version check. Put only non-sensitive claims in it — the payload is base64, not encrypted.',
            'Never store tokens in `localStorage` for a browser app if an httpOnly, Secure, SameSite cookie will do. XSS can read localStorage; it cannot read an httpOnly cookie.',
          ],
          code: [
            {
              lang: 'json',
              file: 'header.payload.signature (decoded)',
              code: `{
  "iss": "https://auth.example.com",
  "aud": "orders-api",
  "sub": "user_8f21",
  "scope": "orders:read orders:write",
  "iat": 1767225600,
  "exp": 1767229200
}`,
            },
          ],
        },
        {
          heading: 'Validate, then authorize',
          paragraphs: [
            'Validation checks the signature with the issuer\'s public key, then `iss`, `aud`, `exp` and `nbf`. Rejecting an unexpected algorithm matters: accepting `alg: none` in a naïve implementation is how token forgery happens. Spring Security\'s resource server does this correctly — configure a `JwtDecoder` from the issuer and do not hand-roll crypto.',
            'Authentication says who you are; authorization says what you may do. Enforce authorization server-side on every request. Hiding a button in the UI is not a security control.',
            'Scope checks handle coarse permissions (`orders:write`). Spring\'s default JWT converter turns each scope into an authority prefixed `SCOPE_`, so you check `SCOPE_orders:write`, not `orders:write`. Ownership checks handle the fine grained ones (`order.customerId == user.sub`). Missing the second is a classic IDOR vulnerability — incrementing an id in a URL should never reveal someone else\'s data.',
          ],
          code: [
            {
              lang: 'java',
              file: 'security/SecurityConfig.java',
              code: `@Configuration
@EnableMethodSecurity
class SecurityConfig {

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())              // stateless bearer-token API
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/catalog/**").permitAll()
                        .requestMatchers("/api/v1/admin/**").hasAuthority("SCOPE_admin")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth -> oauth.jwt(Customizer.withDefaults()))
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);   // or Argon2PasswordEncoder
    }
}`,
            },
            {
              lang: 'java',
              file: 'orders/OrderService.java',
              code: `@PreAuthorize("hasAuthority('SCOPE_orders:write')")
public OrderResponse place(PlaceOrder command, JwtAuthenticationToken auth) {
    String userId = auth.getToken().getSubject();
    return orders.createFor(userId, command);   // ownership comes from the token
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Passwords are hashes, never secrets you can read',
            body: 'Use BCrypt or Argon2 with a per-user salt. Never log passwords, never email them, never compare with `equals`. If you must support legacy MD5 hashes, rehash on next login.',
          },
        },
        {
          heading: 'The OWASP shortlist',
          paragraphs: [
            'Broken access control, injection, misconfiguration, vulnerable dependencies, identification failures, SSRF. Parameterised SQL stops injection; allow-list validation stops SSRF; dependency scanning (OWASP Dependency-Check, Dependabot) stops the rest from aging silently.',
            'Security headers are cheap: HSTS, `X-Content-Type-Options: nosniff`, a restrictive CSP for any HTML surface. CORS should list exact origins — `*` with credentials is a misconfiguration, not a convenience.',
            'Treat secrets as runtime inputs. Rotate them, scope them per environment, and never bake them into images or jars. A leaked secret in Git history is leaked forever; rotate it, do not just delete the commit.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What can a JWT not do without extra infrastructure?',
          options: ['Carry a subject claim', 'Be validated offline', 'Be revoked before expiry', 'Expire'],
          answer: 2,
          explanation:
            'Anyone holding a valid token can use it until it expires; revocation requires short TTLs plus a deny-list or version check.',
        },
        {
          question: 'A user changes `/orders/42` to `/orders/43` and sees another customer’s order. What is missing?',
          options: [
            'HTTPS',
            'An ownership check beyond authentication',
            'A longer JWT expiry',
            'CSRF protection',
          ],
          answer: 1,
          explanation:
            'Authentication alone is not authorization. Ownership must be verified against the authenticated subject.',
        },
      ],
      takeaways: [
        'Validate issuer, audience, expiry and signature; use the framework decoder.',
        'Authorize every request server-side, including ownership checks.',
        'Hash passwords with bcrypt/argon2 and keep secrets out of the artifact.',
      ],
    },
    {
      id: 'caching',
      title: 'Caching with Redis',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Cache-aside, TTLs, invalidation and stampedes. Caching is easy to add and hard to make correct — here is the discipline.',
      objectives: [
        'Apply cache-aside with sensible keys and TTLs',
        'Choose an invalidation strategy you can defend',
        'Protect the database from cache stampedes',
      ],
      sections: [
        {
          heading: 'Cache-aside, step by step',
          paragraphs: [
            'Read: check the cache; on a hit return it; on a miss load from the database, store with a TTL, return. Write: update the database, then **delete** the key rather than updating it — deletion avoids races between concurrent writers and leaves the next read to repopulate.',
            'Keys must encode every input that affects the value: `catalog:product:8842:v3`. Include a version so a schema change invalidates a whole class of entries. Use TTLs as a safety net even when you invalidate explicitly — every cache eventually drifts.',
            'Cache only what is expensive and read often. Caching a fast local query adds a network hop and a consistency problem for nothing.',
          ],
          code: [
            {
              lang: 'java',
              file: 'catalog/CatalogService.java',
              code: `@Service
class CatalogService {
    private static final Duration TTL = Duration.ofMinutes(10);
    private final StringRedisTemplate redis;
    private final ProductRepository products;
    private final ObjectMapper json;

    ProductView find(long id) throws Exception {
        String key = "catalog:product:" + id + ":v3";
        String cached = redis.opsForValue().get(key);
        if (cached != null) return json.readValue(cached, ProductView.class);

        var product = products.findById(id).orElseThrow(() -> new ProductNotFound(id));
        var view = ProductView.from(product);
        redis.opsForValue().set(key, json.writeValueAsString(view), TTL);
        return view;
    }

    void update(long id, UpdateProduct command) {
        products.update(id, command);
        redis.delete("catalog:product:" + id + ":v3");   // invalidate after commit
    }
}`,
            },
          ],
        },
        {
          heading: 'Stampedes, penetration and hot keys',
          paragraphs: [
            'When a popular key expires, hundreds of requests miss at once and hammer the database. Mitigate with a short lock (`SET key value NX PX 3000`) so one loader repopulates while others wait briefly, or with stale-while-revalidate: serve slightly old data while one worker refreshes.',
            'Cache penetration is repeated lookups for missing keys. Cache the miss (a short negative TTL) or use a bloom filter, otherwise every request reaches the database.',
            'Hot keys — a single product featured on the homepage — can saturate one Redis node. Add a local in-process cache with a very short TTL in front, or shard the key with a random suffix and merge.',
          ],
          callout: {
            tone: 'deep',
            title: 'Thundering herd vs stampede',
            body: 'Same disease, different names: many concurrent misses for one key. The fixes are a mutex around the load, jittered TTLs, or serving stale data while refreshing.',
          },
        },
        {
          heading: 'Invalidation is the hard part',
          paragraphs: [
            'Data with a single owner and simple keys is easy to invalidate. A feed assembled from ten sources is not. Options: short TTLs and accept staleness, version keys per entity, or publish invalidation events from the writer.',
            'In a multi-instance deployment, an in-process cache on each instance diverges. Either keep the shared Redis cache authoritative with short local TTLs, or broadcast invalidation over a pub/sub channel. Document the maximum staleness your product can tolerate — that number drives the design.',
          ],
          code: [
            {
              lang: 'redis',
              file: 'commands you will use',
              code: `SET catalog:product:8842:v3 '{"name":"..."}' EX 600
GET catalog:product:8842:v3
DEL catalog:product:8842:v3
SET lock:catalog:8842 1 NX PX 3000
INCR rate:user:8f21:2026-11-09
EXPIRE rate:user:8f21:2026-11-09 60`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'On a write, why delete the cache key instead of updating it?',
          options: [
            'Deletes are cheaper',
            'It avoids writing a value that a concurrent reader could overwrite with stale data',
            'Redis does not support updates',
            'It keeps the TTL longer',
          ],
          answer: 1,
          explanation:
            'Delete-then-repopulate lets the next read load the committed state, removing a class of races.',
        },
        {
          question: 'The safest default invalidation strategy for a new cache is…',
          options: [
            'Invalidate everything on every write',
            'A TTL, refined with targeted invalidation where correctness demands it',
            'No TTL, manual flushes',
            'Cache forever',
          ],
          answer: 1,
          explanation:
            'A TTL bounds staleness even when invalidation is missed; targeted deletes handle the cases that matter.',
        },
      ],
      takeaways: [
        'Cache-aside: read through, delete on write, always set a TTL.',
        'Guard against stampedes with locks or stale-while-revalidate.',
        'Write down the acceptable staleness before choosing an invalidation design.',
      ],
    },
    {
      id: 'messaging-kafka',
      title: 'Async messaging with Kafka',
      minutes: 30,
      level: 'Advanced',
      summary:
        'Topics, partitions, consumer groups and the outbox pattern. At-least-once delivery is a design constraint, not a footnote.',
      objectives: [
        'Explain partitions, offsets and consumer groups',
        'Design idempotent consumers and dead-letter handling',
        'Publish reliably with the transactional outbox',
      ],
      sections: [
        {
          heading: 'The log model',
          paragraphs: [
            'A Kafka topic is an append-only log split into partitions. Each record gets an offset; consumers commit their position. Ordering is guaranteed **within a partition**, not across a topic — choose the partition key by the entity whose events must stay ordered (for example `orderId`).',
            'A consumer group splits partitions across instances, so adding consumers scales throughput up to the partition count. Two different groups each get their own copy of the stream. That is the difference between a queue (one worker) and pub/sub (every subscriber).',
            'Retention is time or size based, not "delete on read". Replaying from an offset is a feature: rebuild a projection, recover from a bad deploy, or onboard a new consumer.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `spring:
  kafka:
    bootstrap-servers: localhost:9092
    producer:
      acks: all
      properties:
        enable.idempotence: true
        max.in.flight.requests.per.connection: 5
    consumer:
      group-id: billing
      auto-offset-reset: earliest
      enable-auto-commit: false
    listener:
      ack-mode: record   # commit the offset after each record's listener returns`,
            },
          ],
        },
        {
          heading: 'Consume idempotently',
          paragraphs: [
            'With at-least-once delivery, the same message can arrive twice: a consumer crashed after doing the work but before committing the offset, or a producer retried. Your handler must produce the same result on a replay.',
            'The standard approach: record the event id in a `processed_events` table inside the same transaction as the business change. If the id is already there, skip. Unique constraints turn duplicates into a no-op instead of a double charge.',
            'Poison messages must not block a partition forever. Retry a bounded number of times with backoff, then publish to a dead-letter topic with the failure reason, alert, and move on. Manual intervention beats a stalled consumer group.',
          ],
          code: [
            {
              lang: 'java',
              file: 'billing/PaymentEventListener.java',
              code: `@Component
class PaymentEventListener {
    private final ProcessedEvents processed;
    private final Ledger ledger;

    @KafkaListener(topics = "payments.captured", groupId = "billing")
    @Transactional
    public void on(PaymentCaptured event) {
        if (!processed.markIfNew(event.eventId())) {
            return;                       // duplicate: already applied
        }
        ledger.credit(event.accountId(), event.amountCents(), event.eventId());
    }
}

record PaymentCaptured(String eventId, String orderId, String accountId, long amountCents) {}`,
            },
            {
              lang: 'java',
              file: 'billing/DlqConfiguration.java',
              code: `@Bean
DefaultErrorHandler errorHandler(KafkaTemplate<String, Object> template) {
    var recoverer = new DeadLetterPublishingRecoverer(template,
            (record, ex) -> new TopicPartition("payments.captured.dlq", -1));
    var handler = new DefaultErrorHandler(recoverer, new FixedBackOff(1_000L, 3));
    handler.addNotRetryableExceptions(IllegalArgumentException.class);
    return handler;
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Exactly-once is a scope, not a promise',
            body: 'Kafka transactions can make consume-transform-produce atomic inside Kafka. The moment you write to an external database, you are back to at-least-once plus idempotency.',
          },
        },
        {
          heading: 'Publishing without lying',
          paragraphs: [
            'Saving to the database and then publishing to Kafka are two writes. If the app dies between them you either lose the event or announce something that never happened. The **outbox pattern** fixes this: insert the event into an `outbox` table in the same transaction as the business change, then a relay publishes pending rows and marks them sent.',
            'Debezium can tail the database log and publish outbox rows with no application relay. Either way, consumers remain idempotent because the relay guarantees at-least-once.',
            'Evolve schemas additively: add optional fields, never rename, keep old consumers working. A schema registry (Avro/Protobuf) enforces compatibility rules at publish time instead of at 2am.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'outbox.sql',
              code: `CREATE TABLE outbox (
    id           uuid PRIMARY KEY,
    aggregate_id text NOT NULL,
    type         text NOT NULL,
    payload      jsonb NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);

CREATE INDEX idx_outbox_unpublished ON outbox (created_at)
    WHERE published_at IS NULL;`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Ordering is guaranteed…',
          options: [
            'Across the whole topic',
            'Within a partition',
            'Between consumer groups',
            'Only for compacted topics',
          ],
          answer: 1,
          explanation:
            'Partitioning determines order; use a stable key for events that must be processed in sequence.',
        },
        {
          question: 'Why is the outbox pattern needed?',
          options: [
            'To compress messages',
            'To make the database write and event publication atomic',
            'To avoid consumer groups',
            'To increase partition count',
          ],
          answer: 1,
          explanation:
            'The event is stored in the same local transaction as the business change, and published later by a relay.',
        },
      ],
      takeaways: [
        'Partition by the entity whose order matters.',
        'Design every consumer to tolerate duplicates.',
        'Use an outbox and a DLQ instead of hoping nothing fails.',
      ],
    },
    {
      id: 'observability',
      title: 'Logs, metrics and traces',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'Structured logs with correlation ids, RED metrics, distributed traces and alerts that page a human only when it matters.',
      objectives: [
        'Emit structured logs that can be searched',
        'Instrument services with Micrometer and OpenTelemetry',
        'Define SLIs and alert on symptoms, not causes',
      ],
      sections: [
        {
          heading: 'Logs are events, not prose',
          paragraphs: [
            'Log JSON with a timestamp, level, message, service, environment, trace id and relevant ids. Then you can filter by `orderId` or `traceId` instead of grepping for a sentence someone reworded last week.',
            'Log at boundaries: request received (at debug), decision made, dependency failed, state changed. Never log passwords, tokens, card numbers or full personal data. A log aggregator is a copy of your database with weaker access control.',
            'Include a correlation id from the incoming request and propagate it to outbound calls. When a user reports "order 8842 failed", one query should show the whole story.',
          ],
          code: [
            {
              lang: 'java',
              file: 'logging usage',
              code: `log.info("order placed orderId={} customerId={} totalCents={}",
        order.publicId(), customer.id(), order.totalCents());

// In an exception path, log once with the stack trace, at the boundary
log.error("payment capture failed orderId={} attempt={}",
        order.publicId(), attempt, exception);`,
            },
            {
              lang: 'xml',
              file: 'logback-spring.xml (excerpt)',
              code: `<configuration>
  <appender name="JSON" class="ch.qos.logback.core.ConsoleAppender">
    <encoder class="net.logstash.logback.encoder.LogstashEncoder">
      <includeMdcKeyName>traceId</includeMdcKeyName>
      <includeMdcKeyName>requestId</includeMdcKeyName>
    </encoder>
  </appender>
  <root level="INFO"><appender-ref ref="JSON"/></root>
</configuration>`,
            },
          ],
        },
        {
          heading: 'Metrics that answer questions',
          paragraphs: [
            'The RED method for request-driven services: **Rate** (requests per second), **Errors** (failed requests), **Duration** (latency distribution). For resources, USE: utilization, saturation, errors. Use labels for route, status class and dependency — but keep cardinality low, never label by user id.',
            'Latency is a distribution: track p50, p95, p99, not the average. An average hides the 5% of requests that take ten seconds. Micrometer exposes these through `/actuator/prometheus`; Grafana visualises them.',
            'Business metrics matter too: orders per minute, payment failures, queue lag. They detect outages that CPU graphs miss.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderMetrics.java',
              code: `@Component
class OrderMetrics {
    private final Counter placed;
    private final Counter failed;
    private final Timer paymentLatency;

    OrderMetrics(MeterRegistry registry) {
        placed = Counter.builder("orders.placed").register(registry);
        failed = Counter.builder("orders.failed").register(registry);
        paymentLatency = Timer.builder("payment.latency")
                .publishPercentiles(0.5, 0.95, 0.99)
                .register(registry);
    }

    void record(boolean success, java.time.Duration latency) {
        (success ? placed : failed).increment();
        paymentLatency.record(latency);
    }
}`,
            },
          ],
        },
        {
          heading: 'Traces and alerting',
          paragraphs: [
            'A trace follows one request across services: a span per operation with timing and attributes. OpenTelemetry auto-instruments Spring MVC, JDBC, Kafka and HTTP clients; propagate the `traceparent` header and a slow request becomes a waterfall instead of a guessing game.',
            'Alert on symptoms users feel: error rate above a threshold for five minutes, p95 latency over budget, queue lag growing. Page only for things that need action now; send the rest to a dashboard or a ticket. Every page should have a runbook link.',
            'Define SLIs (success rate, latency) and an SLO (99.9% of requests under 300 ms). The error budget turns "should we ship" into a number instead of an argument.',
          ],
          callout: {
            tone: 'tip',
            title: 'Health checks are not monitoring',
            body: 'A 200 from /health says the process can answer. It does not say checkout works. Synthetic checks and real SLIs cover the gap.',
          },
        },
      ],
      quiz: [
        {
          question: 'Which three signals make up the RED method?',
          options: [
            'Rate, errors, duration',
            'RAM, entropy, disk',
            'Requests, retries, replicas',
            'Reads, writes, replicas',
          ],
          answer: 0,
          explanation:
            'RED describes request-driven services: throughput, failure rate and latency distribution.',
        },
        {
          question: 'Why alert on p95/p99 latency rather than the average?',
          options: [
            'Averages are harder to compute',
            'The average hides the slow tail where users experience pain',
            'p99 is always more accurate',
            'Grafana cannot graph averages',
          ],
          answer: 1,
          explanation:
            'A few very slow requests barely move the mean but dominate user-perceived performance.',
        },
      ],
      takeaways: [
        'Structured logs plus a trace id make incidents searchable.',
        'Track RED metrics and latency percentiles, not just CPU.',
        'Alert on user-facing symptoms with an SLO and a runbook.',
      ],
    },
    {
      id: 'docker-deploy',
      title: 'Containers and zero-downtime deploys',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'A small, secure Docker image; a CI/CD pipeline with real gates; blue-green and canary releases with a rollback that works.',
      objectives: [
        'Write a multi-stage Dockerfile for a Spring Boot jar',
        'Make the JVM respect container limits',
        'Ship with health-gated rolling deployments and rollback',
      ],
      sections: [
        {
          heading: 'A small image',
          paragraphs: [
            'Build in one stage with the JDK, run in another with a slim JRE. Copy only the jar and any runtime files. Run as a non-root user, set an explicit `ENTRYPOINT`, and add labels for the version and commit.',
            'Layer order matters for build caching: copy the dependency metadata first and resolve dependencies, then copy source. In practice, Spring Boot\'s layered jars or Buildpacks (`spring-boot:build-image`) do this well without hand-written Dockerfiles.',
            'The JVM reads container limits in modern versions, but be explicit: `-XX:MaxRAMPercentage=75` leaves room for metaspace, threads and off-heap buffers. A container killed by the OOM killer with default heap settings is a rite of passage you can skip.',
          ],
          code: [
            {
              lang: 'docker',
              file: 'Dockerfile',
              code: `FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN ./mvnw -B -q dependency:go-offline
COPY src ./src
RUN ./mvnw -B -q package -DskipTests

FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --uid 1001 app
COPY --from=build /app/target/*.jar app.jar
USER 1001
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=75","-XX:+ExitOnOutOfMemoryError","-jar","/app/app.jar"]`,
            },
            {
              lang: 'yaml',
              file: 'docker-compose.yml (local deps)',
              code: `services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: shop
      POSTGRES_USER: shop
      POSTGRES_PASSWORD: shop
    ports: ["5432:5432"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shop"]
      interval: 5s
      retries: 10
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]`,
            },
          ],
        },
        {
          heading: 'The pipeline and its gates',
          paragraphs: [
            'One pipeline per commit: compile, unit tests, static analysis, build image, integration tests, scan the image for vulnerabilities, push with an immutable tag (the git SHA), deploy to staging, run smoke tests, then promote the same image to production. Never rebuild for production — you would deploy an untested artifact.',
            'Configuration comes from the environment; the image is identical everywhere. Migrations run as a pre-deploy job with a lock, not from every replica at startup, or three pods will race the same migration.',
            'Canary or blue-green reduces blast radius: send 5% of traffic to the new version, watch error rate and latency, then increase. Automated rollback on SLO breach beats a human noticing at 3am.',
          ],
          code: [
            {
              lang: 'yaml',
              file: '.github/workflows/ci.yml',
              code: `name: ci
on: [push]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: '21', cache: maven }
      - run: ./mvnw -B verify
      - run: docker build -t registry.example.com/shop:$GITHUB_SHA .
      # next: scan the image, push the SHA tag, deploy to staging, run smoke tests`,
            },
          ],
        },
        {
          heading: 'Shutdown, probes and rollback',
          paragraphs: [
            'A rolling deploy terminates pods constantly. Readiness must fail before shutdown so the load balancer stops sending traffic; then the app drains in-flight requests within the grace period. Without this you get 502s on every deploy — a bug that only appears in production.',
            'Keep the last N images and make rollback a one-command operation that points at the previous tag. A rollback that requires rebuilding is not a rollback. Database migrations must be backward compatible so the old image still runs against the new schema.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'k8s deployment (excerpt)',
              code: `strategy:
  rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
containers:
  - name: app
    image: registry.example.com/shop:GIT_SHA
    readinessProbe:
      httpGet: { path: /actuator/health/readiness, port: 8080 }
      periodSeconds: 5
    livenessProbe:
      httpGet: { path: /actuator/health/liveness, port: 8080 }
      periodSeconds: 10
    resources:
      requests: { cpu: "500m", memory: "512Mi" }
      limits:   { memory: "768Mi" }
terminationGracePeriodSeconds: 40`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Liveness that checks the database',
            body: 'If liveness fails when a dependency is down, Kubernetes restarts every pod and turns a brief outage into a loop. Liveness checks the process; readiness checks dependencies.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why build the image once and promote the same tag?',
          options: [
            'It saves disk space',
            'It guarantees the artifact tested in staging is exactly what runs in production',
            'Docker requires it',
            'It makes rollback slower',
          ],
          answer: 1,
          explanation:
            'Rebuilding can pull different base layers or dependencies, so the deployed bytes would differ from the tested ones.',
        },
        {
          question: 'A liveness probe should fail when…',
          options: [
            'The database is slow',
            'The process is deadlocked or cannot serve at all',
            'A downstream API returns 500',
            'CPU is above 80%',
          ],
          answer: 1,
          explanation:
            'Liveness triggers a restart; dependency problems belong in readiness so you do not restart-loop healthy pods.',
        },
      ],
      takeaways: [
        'Multi-stage build, non-root user, memory-aware JVM flags.',
        'Build once, promote the same image through environments with gates.',
        'Drain traffic with readiness and graceful shutdown; make rollback trivial.',
      ],
    },
  ],
};

export const designTrack: Track = {
  id: 'design',
  title: 'System design',
  kicker: 'Track 09',
  description:
    'How systems behave at scale: load balancing, consistency, partitioning, idempotency and failure. The thinking behind the interview and the on-call page.',
  accent: 'amber',
  requires: ['production'],
  lessons: [
    {
      id: 'scaling-load-balancing',
      title: 'Scaling, load balancing and caching layers',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Stateless services, horizontal scaling, edge caching and back-of-envelope capacity math.',
      objectives: [
        'Design a stateless service that scales horizontally',
        'Choose a load-balancing strategy and health-check model',
        'Estimate capacity with simple arithmetic',
      ],
      sections: [
        {
          heading: 'Stateless first',
          paragraphs: [
            'A service scales horizontally when any instance can serve any request. That means no in-memory sessions, no local file uploads, no sticky assumptions. Push state to Redis, object storage or the database.',
            'Sticky sessions are a crutch: they break during rolling deploys and concentrate load on popular users. Fix the state instead, then add instances freely.',
            'Vertical scaling (a bigger machine) is simpler and often the right first move. Horizontal scaling adds coordination cost: cache coherence, distributed locks, clock skew and more moving parts.',
          ],
        },
        {
          heading: 'What sits in front',
          paragraphs: [
            'A load balancer distributes connections: round robin for homogeneous requests, least-connections for variable latency, consistent hashing when a cache needs affinity. Layer 4 balances TCP; layer 7 understands paths and headers and can route `/api` separately from static assets.',
            'Health checks remove unhealthy instances. Passive checks (observe real failures) react faster than active polling; combine both. Eject an instance after consecutive failures and re-admit it slowly to avoid flapping.',
            'A CDN caches static assets and, increasingly, API GETs at the edge. Cache-control headers decide freshness: `max-age` for immutable assets with hashed filenames, `s-maxage` for shared caches, `no-store` for anything private.',
          ],
          code: [
            {
              lang: 'text',
              file: 'request path',
              code: `client
  → CDN (static assets, cacheable GETs)
  → WAF / rate limiter
  → L7 load balancer
  → app instances (stateless, N+1 redundancy)
      → local cache (short TTL)
      → Redis (shared cache, sessions, rate limits)
      → PostgreSQL primary + read replicas
      → Kafka (async work, events)
  → object storage for files, served via signed URLs`,
            },
          ],
        },
        {
          heading: 'Capacity math',
          paragraphs: [
            'Estimate before you build. 10,000 daily active users × 20 requests = 200,000 requests/day ≈ 2.3 requests/second average. Peak is often 5–10× average, so plan for ~20 rps. A single modest instance can handle that; the database usually saturates first.',
            'Estimate storage: rows per day × bytes per row × retention. One million orders/day at 2 KB is 2 GB/day, 730 GB/year before indexes and replicas. That changes your backup and partitioning plan, not your server count.',
            'Measure, then multiply. Little\'s Law (concurrency = arrival rate × latency) tells you how many in-flight requests to expect: 200 rps × 0.2 s = 40 concurrent requests. If your pool is 20, requests are already queuing.',
          ],
          callout: {
            tone: 'deep',
            title: 'The database is usually the bottleneck',
            body: 'Adding app instances is cheap; adding database write capacity is not. Design read paths to scale (replicas, caches) and keep writes as small and as asynchronous as possible.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why do sticky sessions make deployments harder?',
          options: [
            'They use more CPU',
            'Instances hold user state, so draining or replacing one loses sessions',
            'They break HTTP/2',
            'They prevent caching',
          ],
          answer: 1,
          explanation:
            'Sticky routing pins a user to an instance; externalising state removes the pin and the problem.',
        },
        {
          question: 'Which is usually the first component to saturate under load?',
          options: ['The CDN', 'The load balancer', 'The database', 'The DNS server'],
          answer: 2,
          explanation:
            'App tiers scale horizontally easily; writes, locks and connections concentrate in the database.',
        },
      ],
      takeaways: [
        'Externalise state before adding instances.',
        'Use CDN and caches to remove load, not just to speed up reads.',
        'Do capacity arithmetic early; peak matters more than average.',
      ],
    },
    {
      id: 'consistency',
      title: 'Replication, consistency and the CAP trade-off',
      minutes: 28,
      level: 'Advanced',
      summary:
        'Why two replicas can disagree, what quorums actually guarantee, and how to design for eventual consistency without lying to users.',
      objectives: [
        'Explain synchronous versus asynchronous replication',
        'State what CAP and PACELC really claim',
        'Apply read-your-writes and saga patterns',
      ],
      sections: [
        {
          heading: 'Replication basics',
          paragraphs: [
            'A primary accepts writes and ships a log to replicas. Synchronous replication waits for at least one replica to acknowledge, so a failover cannot lose that write. Asynchronous replication is faster but a crash can lose the last few seconds of commits.',
            'Replicas lag. A read sent to a replica may return data older than a write the same user just made. If your UI writes then immediately reads, you will see a stale value and file a bug against the wrong service.',
            'Quorums formalise the trade: with N replicas, a write acknowledged by W nodes and a read contacting R nodes is strongly consistent when **R + W > N**. Tune per operation — fast reads with W=all, durable writes with W=majority.',
          ],
          code: [
            {
              lang: 'text',
              file: 'N=3, W=2, R=2',
              code: `write → replica A ✓, replica B ✓, replica C (async)
read  → any two of {A,B,C}; at least one has the newest value
=> R + W = 4 > 3, so the read sees the latest acknowledged write`,
            },
          ],
        },
        {
          heading: 'CAP, honestly',
          paragraphs: [
            'CAP says: during a network **partition**, a distributed system must choose between consistency and availability. It is not "pick two of three" at all times — when the network is healthy you usually get both.',
            'PACELC extends it: if there is a Partition, choose Availability or Consistency; **Else**, choose Latency or Consistency. Most systems are latency-sensitive and therefore accept bounded staleness during normal operation.',
            'Strong consistency is expensive: coordination, quorum writes, higher latency. Eventual consistency is not "wrong data" — it is a contract with a convergence guarantee. The design question is what the user sees while convergence happens.',
          ],
          callout: {
            tone: 'warn',
            title: 'Do not use CAP to win an argument',
            body: 'Saying "we chose AP" explains almost nothing. Name the operation, the staleness bound, and what the UI shows when the read is behind.',
          },
        },
        {
          heading: 'Patterns for users',
          paragraphs: [
            '**Read-your-writes**: after a write, route that user\'s reads to the primary for a short window, or return the written value from the write response and keep it client-side. **Monotonic reads**: pin a user to one replica per session so time never appears to go backwards.',
            'Across services, use a **saga**: a sequence of local transactions with compensations for failures (refund, release stock, cancel). It is not atomic; it is eventually correct with explicit undo. Pair it with the outbox pattern so steps cannot silently vanish.',
            'Idempotent consumers and unique constraints are the safety net. If the same event arrives twice, the second application must be a no-op, not a second charge.',
          ],
          code: [
            {
              lang: 'java',
              file: 'saga/OrderSaga.java',
              code: `// Each step is a local transaction; failures trigger compensations.
sealed interface Step permits ReserveStock, ChargeCard, ShipOrder {}

record SagaState(String orderId, java.util.List<String> completed) {}

void advance(SagaState state, Step step) {
    try {
        switch (step) {
            case ReserveStock s -> inventory.reserve(state.orderId(), s.sku());
            case ChargeCard c   -> payments.charge(state.orderId(), c.amountCents());
            case ShipOrder s    -> shipping.dispatch(state.orderId());
        }
        state.completed().add(step.getClass().getSimpleName());
    } catch (RuntimeException failure) {
        compensate(state);              // release stock, refund, cancel
        throw failure;
    }
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'For N=3 replicas, which R and W pair gives strong consistency?',
          options: ['R=1, W=1', 'R=1, W=2', 'R=2, W=2', 'R=3, W=0'],
          answer: 2,
          explanation:
            'R + W = 4 > 3 guarantees the read set and write set overlap, so at least one node has the latest write.',
        },
        {
          question: 'A user writes a record and immediately reads stale data. The likely cause is…',
          options: [
            'A missing index',
            'Reading from an asynchronous replica that has not caught up',
            'Too many app instances',
            'A CDN cache on a POST',
          ],
          answer: 1,
          explanation:
            'Read-your-writes needs primary reads after a write, sticky replicas, or client-side reconciliation.',
        },
      ],
      takeaways: [
        'Replication lag is a user-facing bug unless you design for it.',
        'Quorums trade latency for consistency; state the bound you need.',
        'Sagas plus idempotency handle cross-service workflows.',
      ],
    },
    {
      id: 'partitioning-idempotency',
      title: 'Partitioning, IDs and idempotency',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Sharding without hotspots, choosing keys that sort well, and making retried writes safe.',
      objectives: [
        'Pick a shard key that distributes load',
        'Compare auto-increment, UUIDv4 and UUIDv7 identifiers',
        'Implement idempotency keys for write endpoints',
      ],
      sections: [
        {
          heading: 'Choosing a shard key',
          paragraphs: [
            'A shard key decides which node owns a row. Good keys are high-cardinality, evenly distributed and used by most queries — if a query does not include the key, it must fan out to every shard and becomes the slowest path in the system.',
            '`customer_id` is natural for a multi-tenant SaaS: all of one customer\'s data lives together, queries stay single-shard, and large customers can even be isolated. `created_at` is excellent for time-series retention but concentrates all current writes on the newest shard — a hotspot.',
            'Celebrity or "whale" keys break distribution: one tenant with 100× the data is still pinned to one shard and overloads it. Detect and split them, or give them a dedicated shard.',
          ],
          code: [
            {
              lang: 'text',
              file: 'sharding decisions',
              code: `orders by customer_id      → single-shard reads for "my orders", even distribution
events by (tenant, day)    → time-range scans + retention drops, per-tenant balance
messages by conversation   → ordering within a conversation
metrics by (series, hour)  → write-heavy, older shards become read-only`,
            },
          ],
        },
        {
          heading: 'Identifiers',
          paragraphs: [
            'Auto-increment integers are compact and sort well but require coordination and leak volume (an attacker knows you have 12,000 users). Random UUIDv4 is coordination-free but index-hostile: random inserts scatter B-tree pages and hurt write amplification.',
            'UUIDv7 embeds a millisecond timestamp in the high bits, so ids sort roughly by creation time while remaining globally unique. That makes them friendly to B-tree indexes and to time-ordered pagination. Snowflake-style ids do the same with a machine id.',
            'Public ids can differ from internal ones: keep a numeric primary key inside, expose a random public id. It decouples the API from storage and prevents enumeration.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'keys.sql',
              code: `CREATE TABLE orders (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id  uuid NOT NULL DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_orders_public ON orders (public_id);
CREATE INDEX idx_orders_customer_time ON orders (customer_id, created_at DESC);`,
            },
          ],
        },
        {
          heading: 'Idempotency in practice',
          paragraphs: [
            'A client sends `Idempotency-Key: 9f3c…` with a POST. The server, in one transaction, tries to insert `(key, request_hash)` into an idempotency table with a unique constraint. If insert succeeds, process and store the response. If it conflicts, return the stored response — or 409 if the same key arrives with a different body.',
            'Expire keys after a window (24 hours is common). Scope them per customer so keys cannot collide across tenants. The same mechanism powers payment APIs: charging a card twice because a request timed out is unacceptable.',
            'Combine with unique business constraints as a second line of defence — `UNIQUE (order_id, event_type)` makes duplicate events harmless even when the transport redelivers.',
          ],
          callout: {
            tone: 'deep',
            title: 'Exactly-once delivery does not exist',
            body: 'Networks drop acknowledgements after the work is done. The achievable goal is at-least-once delivery plus idempotent effects, which produces exactly-once results.',
          },
        },
      ],
      quiz: [
        {
          question: 'A shard key based on `created_at` causes…',
          options: [
            'Read amplification',
            'A write hotspot on the newest shard',
            'Lost updates',
            'Duplicate primary keys',
          ],
          answer: 1,
          explanation:
            'All current writes land on one partition while older shards sit idle.',
        },
        {
          question: 'Why is UUIDv7 better than UUIDv4 for primary keys?',
          options: [
            'It is shorter',
            'Its time prefix keeps index inserts roughly ordered, reducing page splits',
            'It is encrypted',
            'It removes the need for a unique index',
          ],
          answer: 1,
          explanation:
            'Sequential-ish inserts append to the right of the B-tree instead of scattering writes.',
        },
      ],
      takeaways: [
        'Choose a shard key by query pattern and cardinality, not by convenience.',
        'Prefer time-sortable ids such as UUIDv7 for indexed writes.',
        'Unique idempotency keys make retries safe.',
      ],
    },
    {
      id: 'resilience',
      title: 'Timeouts, retries and rate limits',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Most outages start with one slow dependency. Bound every call, retry carefully, isolate failures and shed load on purpose.',
      objectives: [
        'Set timeout budgets across a request path',
        'Retry with backoff and jitter only when safe',
        'Apply circuit breakers, bulkheads and rate limits',
      ],
      sections: [
        {
          heading: 'Every call needs a deadline',
          paragraphs: [
            'A call without a timeout waits forever, and so does the thread, the connection and the request. A slow dependency becomes a full outage because the pool drains. Set connect and read timeouts on every client, then add an overall request deadline.',
            'Budget the deadline across hops: if the user waits 2 seconds, the API has 1.8, the database query 300 ms, the payment call 600 ms. Without a budget, each layer waits politely for the one below.',
            'Timeouts belong inside retries: one attempt can be slow, but three unbounded attempts is an infinite hang with extra steps.',
          ],
          code: [
            {
              lang: 'java',
              file: 'clients/HttpClients.java',
              code: `@Bean
RestClient payments(PaymentProperties props) {
    var factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout(java.time.Duration.ofMillis(300));
    factory.setReadTimeout(props.timeout());          // e.g. 600ms
    return RestClient.builder()
            .baseUrl(props.baseUrl().toString())
            .requestFactory(factory)
            .build();
}`,
            },
          ],
        },
        {
          heading: 'Retries that help and retries that hurt',
          paragraphs: [
            'Retry only transient failures (timeouts, 503, connection resets), only idempotent operations, and only a bounded number of times. Retrying a 400 or a declined card just multiplies load.',
            'Use exponential backoff with jitter. Without jitter, a thousand clients retry in lockstep and create a second, artificial spike exactly when the dependency is recovering.',
            'Retry budgets matter: if 80% of traffic is retries, you have built a self-inflicted DDoS. Cap retries as a fraction of total requests and let the rest fail fast.',
          ],
          code: [
            {
              lang: 'java',
              file: 'clients/RetryExample.java',
              code: `java.time.Duration backoff(int attempt) {
    long baseMs = 100L;
    long capped = Math.min(baseMs << attempt, 2_000L);
    long jitter = java.util.concurrent.ThreadLocalRandom.current().nextLong(capped / 2 + 1);
    return java.time.Duration.ofMillis(capped / 2 + jitter);
}

<T> T callWithRetry(java.util.concurrent.Callable<T> action, int maxAttempts) throws Exception {
    for (int attempt = 0; ; attempt++) {
        try {
            return action.call();
        } catch (java.io.IOException transientFailure) {
            if (attempt + 1 >= maxAttempts) throw transientFailure;
            Thread.sleep(backoff(attempt).toMillis());
        }
    }
}`,
            },
          ],
        },
        {
          heading: 'Isolate, then shed',
          paragraphs: [
            'A **circuit breaker** stops calling a failing dependency: closed (normal), open (fail fast for a cooldown), half-open (probe with a few requests). It protects your threads and gives the dependency room to recover. Resilience4j implements it with metrics and fallbacks.',
            'A **bulkhead** gives each dependency its own small thread or connection pool, so a slow payment provider cannot consume all capacity meant for catalog reads. **Load shedding** rejects excess requests early with 429/503 instead of queueing until everything times out.',
            'Rate limiting protects both sides: token bucket allows bursts up to a size while enforcing an average rate; sliding windows smooth traffic. In a multi-instance deployment the counter must live in Redis, with a Lua script for atomicity, or each instance enforces its own private limit.',
          ],
          code: [
            {
              lang: 'java',
              file: 'resilience/PaymentGateway.java',
              code: `@CircuitBreaker(name = "payments", fallbackMethod = "queueForLater")
@RateLimiter(name = "payments")
public Receipt charge(String orderId, long cents) {
    return client.post("/charges", new ChargeRequest(orderId, cents));
}

private Receipt queueForLater(String orderId, long cents, RuntimeException ex) {
    outbox.enqueue(new PaymentRetry(orderId, cents));   // degrade, don't lie
    return Receipt.pending(orderId);
}`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Graceful degradation is a product decision',
            body: 'When recommendations fail, show popular items. When payments fail, do not pretend the order succeeded. Decide per feature what "degraded" means — and show it honestly in the UI.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why add jitter to retry backoff?',
          options: [
            'To make logs unique',
            'To prevent synchronised retry spikes from all clients at once',
            'To increase the retry count',
            'Because TCP requires it',
          ],
          answer: 1,
          explanation:
            'Randomised delays spread retries over time, avoiding a thundering herd on a recovering dependency.',
        },
        {
          question: 'What does an open circuit breaker do?',
          options: [
            'Retries immediately',
            'Fails fast without calling the dependency',
            'Caches the response forever',
            'Restarts the service',
          ],
          answer: 1,
          explanation:
            'It short-circuits calls for a cooldown period, protecting your resources and letting the dependency recover.',
        },
      ],
      takeaways: [
        'Bound every call with a timeout and a per-request deadline budget.',
        'Retry only safe operations, with backoff, jitter and a cap.',
        'Isolate dependencies, break circuits, and shed load deliberately.',
      ],
    },
  ],
};
