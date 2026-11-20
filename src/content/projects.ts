import { aiProjects } from './aiProjects';
import { frontendProjects } from './frontendProjects';
import { marketProjects } from './marketProjects';
import type { CodeSample, PathId } from './types';

export interface ProjectStep {
  title: string;
  /** Inline markup allowed: **bold**, `code`, [label](href). */
  body: string;
  /** Lesson ids worth reading before or during this step. */
  lessons: string[];
  /** "Done when" checklist, shown as plain bullets. */
  doneWhen: string[];
  sample?: CodeSample;
  /** Optional group label. Consecutive steps with the same phase are shown under one heading. */
  phase?: string;
}

export interface Project {
  id: string;
  path: PathId;
  title: string;
  kicker: string;
  summary: string;
  /** Rough hours for a learner who has read the linked lessons. */
  hours: number;
  /** Track id this project follows on the roadmap: build it before starting the next track. */
  afterTrack: string;
  /** Project id to finish first, if it builds on one. */
  after?: string;
  outcomes: string[];
  steps: ProjectStep[];
}

const backendProjects: Omit<Project, 'path'>[] = [
  {
    id: 'task-api',
    afterTrack: 'spring',
    kicker: 'Project 1',
    title: 'Task tracker API',
    summary:
      'Your first real Spring Boot service: create, list, update and delete tasks with validation and a consistent error format. Everything in memory first, so you focus on the web layer.',
    hours: 5,
    outcomes: [
      'Run a Spring Boot app and call it with curl',
      'Design REST endpoints with correct status codes',
      'Validate input and return one error shape',
      'Cover the web layer with MockMvc tests',
    ],
    steps: [
      {
        title: 'Generate and run the app',
        body: 'Create the project at start.spring.io with **Spring Web** and **Validation**, Java 17 or newer, Maven or Gradle. Add a `GET /health` endpoint that returns `{"status":"ok"}` and run it.',
        lessons: ['first-spring-app', 'jvm-toolchain', 'maven-gradle'],
        doneWhen: [
          '`./mvnw spring-boot:run` starts without errors',
          '`curl -i localhost:8080/health` shows `200` and the JSON body',
        ],
      },
      {
        title: 'Model a task and store it in memory',
        body: 'Add a `Task` record (`id`, `title`, `done`, `createdAt` as an `Instant`) and a `TaskService` backed by a `ConcurrentHashMap`. Inject the service into the controller through its constructor.',
        lessons: ['oop-interfaces', 'di-ioc', 'java-time', 'collections-generics'],
        doneWhen: [
          'The controller has no logic, it only calls the service',
          'The service is a singleton and has no per-user fields',
        ],
        sample: {
          lang: 'java',
          file: 'Task.java',
          code: `public record Task(long id, String title, boolean done, Instant createdAt) {}`,
        },
      },
      {
        title: 'Build the CRUD endpoints',
        body: 'Implement `POST /tasks` (returns **201** and a `Location` header), `GET /tasks/{id}` (**404** if missing), `GET /tasks?page=0&size=20` (cap `size` at 100), `PUT /tasks/{id}` and `DELETE /tasks/{id}` (**204**).',
        lessons: ['rest-api', 'http-web'],
        doneWhen: [
          'Every status code above is returned for the right case',
          'The list endpoint never returns more than 100 items',
        ],
      },
      {
        title: 'Validate input and unify errors',
        body: 'Reject a blank or 200+ character title with `@NotBlank` and `@Size`. Add a `@RestControllerAdvice` that turns validation failures, a missing task and unexpected errors into one Problem Details JSON shape.',
        lessons: ['validation-errors', 'exceptions-resources'],
        doneWhen: [
          'A bad request returns `400` with the failing field name',
          'No stack trace ever reaches the client',
        ],
      },
      {
        title: 'Test the web layer',
        body: 'Write `@WebMvcTest` tests for create, get-missing (404) and invalid title (400). Mock the service so the tests run without the rest of the app.',
        lessons: ['mockmvc-slices', 'unit-junit'],
        doneWhen: [
          'At least five tests, all passing with `./mvnw test`',
          'A test fails if you change the 404 to a 200',
        ],
      },
    ],
  },
  {
    id: 'shortener-data',
    afterTrack: 'data',
    after: 'task-api',
    kicker: 'Project 2',
    title: 'URL shortener: real data',
    summary:
      'Turn the tracker into a URL shortener backed by PostgreSQL. You will design the schema, map entities, version it with migrations and test against a real database.',
    hours: 7,
    outcomes: [
      'Design a schema with the right indexes',
      'Map entities with JPA and avoid N+1',
      'Evolve the schema safely with migrations',
      'Test repositories with Testcontainers',
    ],
    steps: [
      {
        title: 'Design the schema',
        body: 'Sketch a `links` table: `id`, `code` (unique), `target_url`, `created_at`, `expires_at`, `click_count`. Decide which columns need an index, and write down the queries the app will run most.',
        lessons: ['sql-indexes', 'nosql-databases'],
        doneWhen: [
          '`code` has a unique index',
          'You can explain why with one sentence per index',
        ],
      },
      {
        title: 'Add PostgreSQL and migrations',
        body: 'Run PostgreSQL in Docker, add Flyway, and create `V1__create_links.sql`. Set `spring.jpa.hibernate.ddl-auto=validate` so the app refuses to start if the schema and entities disagree.',
        lessons: ['migrations', 'docker-deploy'],
        doneWhen: [
          'A fresh database is created entirely by migrations',
          'You never edit `V1` after it has run',
        ],
        sample: {
          lang: 'sql',
          file: 'V1__create_links.sql',
          code: `CREATE TABLE links (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(12)  NOT NULL UNIQUE,
  target_url  TEXT         NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ,
  click_count BIGINT       NOT NULL DEFAULT 0
);`,
        },
      },
      {
        title: 'Map the entity and generate short codes',
        body: 'Create a `Link` entity and a Spring Data repository. Generate the code from the row id encoded in **base62** so two instances can never produce the same code.',
        lessons: ['entity-mapping', 'jpa-n-plus-one', 'design-url-shortener'],
        doneWhen: [
          '`POST /links` returns a code such as `1Cz`',
          'Creating 1,000 links produces 1,000 distinct codes',
        ],
      },
      {
        title: 'Serve the redirect',
        body: 'Implement `GET /{code}` returning a **302** (so you can count clicks) to the target. Return **404** for unknown codes and **410** for expired ones. Increment `click_count` with a single `UPDATE`, not read-modify-write.',
        lessons: ['transactions', 'rest-api'],
        doneWhen: [
          'Two concurrent clicks always add 2 to the counter',
          'Expired and unknown codes return different statuses',
        ],
      },
      {
        title: 'Test against a real database',
        body: 'Add Testcontainers with PostgreSQL. Write repository tests for the unique code constraint and the atomic counter, and one integration test for the full redirect.',
        lessons: ['integration-testcontainers', 'test-strategy'],
        doneWhen: [
          'Tests start their own PostgreSQL and need nothing installed',
          'A duplicate code fails the test with a constraint error',
        ],
      },
    ],
  },
  {
    id: 'shortener-production',
    afterTrack: 'production',
    after: 'shortener-data',
    kicker: 'Project 3',
    title: 'URL shortener: production-ready',
    summary:
      'Make the shortener safe and fast: authentication, caching, rate limits, and the logs and metrics you need to run it.',
    hours: 8,
    outcomes: [
      'Protect endpoints with JWT and enforce ownership',
      'Cache hot reads with Redis and invalidate correctly',
      'Rate limit abusive clients',
      'See what the service is doing with logs and metrics',
    ],
    steps: [
      {
        title: 'Add authentication and ownership',
        body: 'Add Spring Security with JWT. Only logged-in users can create links, and only the owner can delete or see stats for a link. Check ownership on the server for every request.',
        lessons: ['security-jwt', 'auth-methods', 'web-security'],
        doneWhen: [
          'A request without a token gets `401`',
          'Changing the id to another user\'s link gets `403` or `404`',
        ],
      },
      {
        title: 'Cache the redirect path',
        body: 'Redirects are read far more than written. Cache code → URL in Redis with the cache-aside pattern, a TTL with jitter, and delete the key when a link changes or expires.',
        lessons: ['caching', 'cache-patterns', 'design-url-shortener'],
        doneWhen: [
          'The second redirect for a code does not touch PostgreSQL',
          'Deleting a link makes its code stop working immediately',
        ],
      },
      {
        title: 'Rate limit creation',
        body: 'Limit `POST /links` per user with a token bucket (for example 20 per minute). Return **429** with a `Retry-After` header when the bucket is empty.',
        lessons: ['resilience', 'building-for-scale'],
        doneWhen: [
          'The 21st request in a minute gets `429`',
          'The limit is shared across instances, not stored in a field',
        ],
      },
      {
        title: 'Record clicks without slowing the redirect',
        body: 'Publish a click event to a queue (Kafka or RabbitMQ) and update analytics in a consumer. The redirect should not wait on analytics, and the consumer must be idempotent.',
        lessons: ['messaging-kafka', 'message-brokers', 'async-communication'],
        doneWhen: [
          'Redirect latency does not change when the consumer is stopped',
          'Replaying the same event does not double-count',
        ],
      },
      {
        title: 'Make it observable',
        body: 'Emit structured JSON logs with a request id, expose request count, error rate and latency metrics, and add `/actuator/health` liveness and readiness probes.',
        lessons: ['observability', 'config-profiles'],
        doneWhen: [
          'You can find every log line for one request by its id',
          'A dashboard or query shows p95 redirect latency',
        ],
      },
    ],
  },
  {
    id: 'ship-it',
    afterTrack: 'architecture',
    after: 'shortener-production',
    kicker: 'Project 4',
    title: 'Ship it',
    summary:
      'Package the shortener, build a pipeline that tests every change, and deploy it so a change goes live without downtime.',
    hours: 6,
    outcomes: [
      'Build a small, secure container image',
      'Run tests and a build on every push',
      'Deploy with health checks and rollback',
      'Plan for the traffic you expect',
    ],
    steps: [
      {
        title: 'Containerise the app',
        body: 'Write a multi-stage `Dockerfile`: build in a JDK image and run in a slim JRE image as a non-root user. Order layers so a code change does not re-download dependencies.',
        lessons: ['docker-deploy', 'jvm-memory-gc'],
        doneWhen: [
          'The final image runs as a non-root user',
          'A one-line code change rebuilds in seconds, not minutes',
        ],
        sample: {
          lang: 'dockerfile',
          file: 'Dockerfile',
          code: `FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY pom.xml mvnw ./
COPY .mvn .mvn
RUN ./mvnw -q dependency:go-offline
COPY src src
RUN ./mvnw -q package -DskipTests

FROM eclipse-temurin:21-jre
RUN useradd -r app
USER app
COPY --from=build /app/target/*.jar /app.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
ENTRYPOINT ["java", "-jar", "/app.jar"]`,
        },
      },
      {
        title: 'Add a CI pipeline',
        body: 'Create a GitHub Actions workflow that runs the tests and builds the image on every push and pull request. Use read-only permissions and keep secrets in the repository secret store.',
        lessons: ['ci-cd-pipelines', 'terminal-git'],
        doneWhen: [
          'A failing test turns the pipeline red',
          'No credential appears in the workflow file',
        ],
      },
      {
        title: 'Deploy with health checks',
        body: 'Deploy the image to a platform of your choice (Kubernetes, Fly.io, Render, Cloud Run). Configure liveness and readiness probes and pass the database URL and JWT secret as environment variables.',
        lessons: ['kubernetes-basics', 'config-profiles', 'docker-deploy'],
        doneWhen: [
          'A new version replaces the old one with no failed requests',
          'Stopping the database turns readiness red but does not restart the app',
        ],
      },
      {
        title: 'Load test and write down the limits',
        body: 'Run a load test (k6, Gatling or `hey`) against the redirect endpoint. Find where latency climbs, then write a short note on the bottleneck and what you would change first.',
        lessons: ['test-strategy', 'sd-fundamentals', 'design-scale-aws'],
        doneWhen: [
          'You have a requests-per-second number and a p95 latency',
          'The note names one concrete next improvement',
        ],
      },
    ],
  },
  {
    id: 'aws-orders',
    afterTrack: 'aws',
    kicker: 'Project 5',
    title: 'Capstone: an order service on AWS',
    summary:
      'One service that uses the whole AWS track together: Cognito for login, DynamoDB for orders, S3 for invoices, SNS and SQS for events, Redis for rate limiting, CloudWatch for metrics. It runs entirely against the Floci emulator on your machine.',
    hours: 14,
    outcomes: [
      'Combine six AWS services in one Spring Boot application',
      'Protect an API with Cognito tokens and group-based roles',
      'Process events reliably with retries, a dead-letter queue and idempotent handlers',
      'Publish metrics, set an alarm and write the least-privilege policy the service would need',
    ],
    steps: [
      {
        title: 'Create the project and its AWS clients',
        body: 'Generate a Spring Boot app (Web, Validation, Security, OAuth2 Resource Server) with Java 17 and add the AWS SDK v2 BOM. Define one `@Configuration` class that creates each client as a bean with the endpoint read from a property, so the same code points at Floci locally (`http://localhost:4566`) and at real AWS with no override. Add a startup check that fails with a clear message when the emulator is not running.',
        lessons: ['aws-s3', 'config-profiles', 'aws-secrets-config'],
        doneWhen: [
          'No endpoint, region or credential is hard-coded outside configuration',
          'The app refuses to start, with a readable error, when the emulator is down',
        ],
        sample: {
          lang: 'java',
          file: 'AwsConfig.java',
          code: `@Configuration
class AwsConfig {
    @Bean
    DynamoDbClient dynamo(@Value("\${aws.endpoint:}") String endpoint) {
        var builder = DynamoDbClient.builder().region(Region.EU_WEST_1);
        if (!endpoint.isBlank()) builder.endpointOverride(URI.create(endpoint));   // local emulator only
        return builder.build();                         // on AWS: credentials come from the task role
    }
}`,
        },
      },
      {
        title: 'Sign-up, login and a protected API',
        body: 'Create a Cognito user pool and app client at startup (or with a script). Add `POST /auth/register`, `/auth/confirm` and `/auth/login` that call Cognito, and configure the resource server so every `/orders/**` route needs a valid **access** token from your pool. Map the `admin` group to `ROLE_ADMIN`.',
        lessons: ['aws-cognito-auth', 'aws-cognito-spring', 'security-jwt'],
        doneWhen: [
          'A request without a token gets 401 and an ID token is rejected',
          'A wrong password and an unknown user produce the same response',
          'Only a member of the admin group can call `GET /admin/orders`',
        ],
      },
      {
        title: 'Orders in DynamoDB',
        body: 'Design one table for orders: partition key the customer id (the token\'s `sub`), sort key the order id, so "my orders, newest first" is a single query. Implement create, get and list. Creating takes an `Idempotency-Key` header and uses a conditional write so a retried request does not create a second order. Status changes use optimistic locking with a version attribute.',
        lessons: ['aws-dynamodb', 'partitioning-idempotency', 'rest-api'],
        doneWhen: [
          'A customer can never read another customer\'s order (the key comes from the token, not the URL)',
          'Sending the same create request twice returns the same order',
          'Two concurrent status updates: one succeeds, one gets 409',
        ],
      },
      {
        title: 'Invoices in S3',
        body: 'When an order is created, write a small invoice document to S3 under `invoices/{customerId}/{orderId}.txt`. Add `GET /orders/{id}/invoice` that returns a **presigned URL** valid for five minutes instead of streaming the file through your service.',
        lessons: ['aws-s3'],
        doneWhen: [
          'The bucket is private; the presigned URL works with plain `curl` and stops working after it expires',
          'The URL is only issued to the owner of the order',
        ],
      },
      {
        title: 'Events with SNS, SQS and a dead-letter queue',
        body: 'Publish an `OrderCreated` event to an SNS topic. Subscribe two SQS queues: one for a "confirmation email" worker and one for a "loyalty points" worker, each with its own dead-letter queue. Write the workers as `@Scheduled` polling loops with long polling. Make them idempotent, delete a message only after it is processed, and move a message that keeps failing to the DLQ.',
        lessons: ['aws-sns-fanout', 'aws-sqs-dlq', 'spring-background-jobs', 'async-communication'],
        doneWhen: [
          'One order produces exactly one email record and one points record, even if the message is delivered twice',
          'A message that always fails ends in the DLQ after three receives and does not block the others',
          'Stopping a worker for a minute loses nothing: its queue drains when it restarts',
        ],
      },
      {
        title: 'Rate limiting with Redis',
        body: 'Add a filter that limits each user to 30 order creations per minute, using an ElastiCache (Valkey) cluster in the emulator and an atomic Lua script. Return `429` with a `Retry-After` header when the limit is hit.',
        lessons: ['aws-elasticache-redis', 'caching'],
        doneWhen: [
          'The 31st request in a minute gets 429 and the header says when to retry',
          'The limit holds when two instances of the app run at the same time',
        ],
      },
      {
        title: 'Metrics, an alarm and a dashboard',
        body: 'Publish `OrdersCreated`, `OrderLatency` and `WorkerFailures` to CloudWatch in batches. Create an alarm on the DLQ depth being above zero. Build a Grafana dashboard with the request rate, p95 latency and DLQ depth, created through the Grafana API so it is reproducible.',
        lessons: ['aws-cloudwatch', 'aws-grafana', 'observability'],
        doneWhen: [
          'Creating orders moves the graphs within a minute',
          'Poisoning one message puts the DLQ alarm into the ALARM state',
        ],
      },
      {
        title: 'Harden the edges and write the policy',
        body: 'Give every AWS client and the Redis connection explicit timeouts, and make the SNS publish retry with backoff. Then write the IAM policy the service\'s task role would need on real AWS: only the actions it calls, only on its table, bucket prefix, topic and queues. Check it with the policy simulator, including three things it must not be able to do.',
        lessons: ['spring-http-clients', 'aws-iam', 'resilience'],
        doneWhen: [
          'No call to a dependency can block a request thread for more than a few seconds',
          'The policy contains no `*` action and no `*` resource',
          'The simulator denies deleting the table, reading another bucket and receiving from a queue the service only sends to',
        ],
      },
      {
        title: 'Add one serverless piece',
        body: 'Move the invoice writer out of the service into a Lambda function triggered by the `OrderCreated` queue (or invoked directly by the service if you prefer). Keep the handler small and idempotent, and deploy it from a script.',
        lessons: ['aws-lambda-api-gateway', 'architecture-patterns'],
        doneWhen: [
          'Creating an order still produces an invoice in S3, now written by the function',
          'You can explain what a cold start costs here and why it does not matter for this job',
        ],
      },
    ],
  },
];

export const projects: Project[] = [
  ...backendProjects.map((project) => ({ ...project, path: 'backend' as const })),
  ...frontendProjects.map((project) => ({ ...project, path: 'frontend' as const })),
  ...aiProjects.map((project) => ({ ...project, path: 'ai' as const })),
  ...marketProjects.map((project) => ({ ...project, path: 'market' as const })),
];

export const pathProjects = (path: PathId) => projects.filter((project) => project.path === path);

export function findProject(id: string): Project | undefined {
  return projects.find((project) => project.id === id);
}
