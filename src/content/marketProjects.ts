import type { Project, ProjectStep } from './projects';

const P0 = 'Phase 0 · Kickoff';
const P1 = 'Phase 1 · Identity';
const P2 = 'Phase 2 · Catalog';
const P3 = 'Phase 3 · Search and cache';
const P4 = 'Phase 4 · Cart and orders';
const P5 = 'Phase 5 · Payments';
const P6 = 'Phase 6 · Events and async work';
const P7 = 'Phase 7 · Realtime and files';
const P8 = 'Phase 8 · Scale and resilience';
const P9 = 'Phase 9 · Splitting into services';
const P10 = 'Phase 10 · Observability';
const P11 = 'Phase 11 · Ship it';

const steps: ProjectStep[] = [
  {
    phase: P0,
    title: 'Write the requirements and the domain model',
    body: 'Create your own repository and write `REQUIREMENTS.md`: **12 functional requirements** and **5 non-functional ones with numbers**, an entity list with an invariant each, the order status table of allowed moves, and the module list (identity, catalog, inventory, orders, payments, notifications) with the data each one owns. Add the "not building" list.',
    lessons: ['mk-requirements-domain', 'mk-go-layout-modules'],
    doneWhen: [
      'Every requirement can be settled by a test or a number',
      'The order status moves are a table with a passing table-driven test, including illegal moves',
      'No module is allowed to read another module\'s tables, and you wrote that rule down',
    ],
  },
  {
    phase: P0,
    title: 'A server that starts, logs and stops cleanly',
    body: 'Build the skeleton: a Go module with `cmd/market` and `internal/`, a chi router with request id, access log and panic recovery, config read from the environment that fails fast, the four `http.Server` timeouts, graceful shutdown on SIGTERM, and a CI workflow that runs `make check`. Tag this as `phase-0` in your own repository.',
    lessons: ['mk-http-server-chi', 'mk-config-shutdown-ci'],
    doneWhen: [
      '`curl localhost:8080/healthz` returns 200 with an `X-Request-ID` header and one JSON log line appears',
      'Ctrl-C finishes an in-flight request, logs "shutting down" and exits 0',
      '`MARKET_ENV=staging` exits with code 1 and a clear message',
      'CI is green on a pushed commit',
    ],
  },
  {
    phase: P0,
    title: 'Name the domain, trace a request and use git properly',
    body: 'Write a glossary and split the domain into bounded contexts; build a shipping context with an aggregate, a pricing strategy and a repository port with two adapters. Measure where the time of one request goes (DNS, connect, TLS, server) and drive real git to merge, conflict, bisect and revert.',
    lessons: ['mk-ddd-patterns', 'mk-internet-dns-http', 'mk-git-workflow'],
    doneWhen: [
      'A shipment cannot skip a status, and the in-memory and Postgres repositories pass the same contract test',
      'A traced first request shows lookup, connect and handshake; a second reuses the connection',
      'git bisect finds a planted bad commit among 32 in about five steps',
    ],
  },
  {
    phase: P1,
    title: 'Register, log in, and hold a token',
    body: 'Add `internal/identity`: argon2id password hashing with parameters stored in the hash, an HS256 token signer with an injectable clock, a store interface with an in-memory implementation, and `POST /auth/register` and `POST /auth/login` with one identical error for unknown email and wrong password.',
    lessons: ['mk-password-hashing', 'mk-sessions-vs-jwt'],
    doneWhen: [
      'Passwords are never stored or logged, and two users with the same password get different hashes',
      'Tokens reject a tampered payload, a foreign key, `alg: none` and an expired time',
      'Sign-up cannot create an admin, and unknown email and wrong password are indistinguishable',
    ],
  },
  {
    phase: P1,
    title: 'Protect routes by role and add provider sign-in',
    body: 'Write `Authenticate` and `RequireRole` middleware and mount them on chi groups so the route table shows the policy. Add `/me` and an admin-only route. Then add OIDC sign-in with state and PKCE, tested against an `httptest` provider.',
    lessons: ['mk-auth-middleware-rbac', 'mk-oauth-oidc'],
    doneWhen: [
      'Missing, tampered and expired tokens give 401; a buyer on an admin route gives 403',
      'The OIDC tests cover the happy path, wrong state, missing cookies, a bad code, a swapped verifier and an unverified email',
      'Public routes are listed explicitly and everything else is inside the authenticated group',
    ],
  },
  {
    phase: P2,
    title: 'Move to PostgreSQL with migrations and constraints',
    body: 'Start PostgreSQL with Docker Compose. Write `001_users.sql` and `002_products.sql` with NOT NULL, UNIQUE, CHECK and FOREIGN KEY constraints, embed them, and apply them with goose on start. Add `dbtest.Pool` for tests and a Postgres-backed identity store.',
    lessons: ['mk-schema-migrations', 'mk-pgx-queries'],
    doneWhen: [
      'Starting the server twice applies the migrations once; `goose_db_version` shows the versions',
      'A test that inserts negative stock directly is refused by the database',
      'Registering the same email at the same moment from two goroutines creates exactly one user',
    ],
  },
  {
    phase: P2,
    title: 'The product API: validation, ownership, pagination and a contract',
    body: 'Build the product endpoints with strict decoding and a field-level 422 body, ownership enforced in the SQL, a keyset-paginated list with an opaque cursor, and an embedded `openapi.yaml` with a contract test against the router. Save before-and-after `EXPLAIN ANALYZE` output in `PLANS.md`.',
    lessons: ['mk-rest-validation-openapi', 'mk-pagination-query-plans'],
    doneWhen: [
      'A second seller gets 404 when changing or deleting the first seller\'s product',
      'Walking 25 products in pages of 10 returns each exactly once, and no statement contains OFFSET',
      'Adding a route without documenting it fails the contract test',
      '`PLANS.md` shows the plan and timing with and without each index',
    ],
  },
  {
    phase: P2,
    title: 'Tables that cannot lie, and a GraphQL view of the catalog',
    body: 'Reproduce the update, delete and insert anomalies on a wide table and fix them with keys; prove atomicity and isolation with real transactions. Expose products and sellers over GraphQL with a per-request loader, page-size, depth and cost limits, and compare the payload with a SOAP call.',
    lessons: ['mk-normalization-acid', 'mk-graphql-soap'],
    doneWhen: [
      'A foreign key refuses an orphan and one UPDATE changes the city of a seller everywhere',
      'Thirty products from three sellers cost one seller query, and a deeply nested or oversized query is refused',
    ],
  },
  {
    phase: P3,
    title: 'Search that ranks, and a record of every change',
    body: 'Add a generated weighted `tsvector` column with a GIN index and `GET /products/search` using `websearch_to_tsquery`. Then add the transactional `outbox` table: every create, update, price change and delete writes its outbox row in the same transaction, and a `RelayOnce` with `FOR UPDATE SKIP LOCKED` feeds a fake search index with versioned, idempotent writes.',
    lessons: ['mk-search-index', 'mk-search-sync'],
    doneWhen: [
      'A name match outranks a description match, "run" finds "Running shoes", and hostile punctuation returns no error',
      'Two relays process 200 changes and every product is indexed exactly once; a failed row stays pending',
      'A rolled-back write leaves no outbox row behind',
      '`PLANS.md` shows the match and the ranked query timings, and says which part dominates',
    ],
  },
  {
    phase: P3,
    title: 'A cache that survives load and outages',
    body: 'Put Redis in front of product reads as a decorator: cache-aside with jittered TTLs, invalidation after the commit, negative caching and fail-open reads, then add `singleflight` so a cold hot key causes one database read. Measure with and without the cache, and with Redis stopped.',
    lessons: ['mk-redis-cache-aside', 'mk-cache-stampede'],
    doneWhen: [
      'Five reads cost one database load; a missing id is loaded once; a price change is visible on the next read',
      '100 concurrent cold reads cause exactly one database read',
      'A dead Redis address still serves reads and the error counter rises',
      '`CACHING.md` holds the latency numbers and an honest paragraph on whether the database survives without the cache',
    ],
  },
  {
    phase: P3,
    title: 'Reviews as documents, and the CAP trade-off',
    body: 'Store reviews and free-form attributes in MongoDB with a unique index, a schema validator and an aggregation pipeline. Model three replicas and a partition to show CP refusing the minority side and AP selling the last item twice, then decide which marketplace data is which.',
    lessons: ['mk-nosql-cap'],
    doneWhen: [
      'A second review by the same user is refused and a stars value of 7 is refused even when the app is bypassed',
      'In the model, AP sells the last item twice and CP sells it once',
    ],
  },
  {
    phase: P4,
    title: 'A cart, and orders that keep their price',
    body: 'Add `cart_items`, `orders` and `order_items` with the constraints from the lesson. A cart shows current prices; an order line **snapshots** the name and unit price and has no foreign key to `products`. Add the `Move` table and a compare-and-swap `Transition`, and a `Cancel` that restores stock in one transaction.',
    lessons: ['mk-cart-model'],
    doneWhen: [
      'After an order, changing or deleting the product leaves the order\'s lines and total unchanged',
      '20 callers racing to mark one order paid produce exactly one winner',
      'Cancelling twice concurrently restores stock exactly once, and a paid order cannot be cancelled',
    ],
  },
  {
    phase: P4,
    title: 'Checkout that never oversells',
    body: 'Write the naive checkout in a test file and run 50 buyers against 10 units to see it oversell. Then write the real `Checkout` in one transaction with `FOR UPDATE OF p ... ORDER BY p.id`, an all-or-nothing rollback, and an outbox row. Add the lost-update test under READ COMMITTED and REPEATABLE READ, and an optimistic `version` check on product edits.',
    lessons: ['mk-transactions-oversell', 'mk-locking-isolation'],
    doneWhen: [
      'The naive version places more orders than units, and the real version places exactly as many orders as there are units',
      'A checkout that fails on its second product leaves stock, the cart and the orders table untouched',
      '20 buyers with carts in opposite order checkout together with no deadlock errors',
      'You can say which of lock, atomic update, compare-and-swap or retry fits each of five cases',
    ],
  },
  {
    phase: P4,
    title: 'Safe retries with idempotency keys',
    body: 'Make `POST /checkout` require an `Idempotency-Key`. Claim it with an atomic `INSERT ... ON CONFLICT`, fingerprint the request, store the exact response bytes in a `bytea` column, replay it on a repeat, return 422 for a reused key and 409 for one still running, and release the claim on a 5xx. Add a purge job for old keys.',
    lessons: ['mk-idempotent-checkout'],
    doneWhen: [
      'A retry with the same key returns byte-identical output with `Idempotent-Replayed: true` and takes stock once',
      '10 simultaneous requests with one key create exactly one order',
      'The same key with a different body is refused with 422',
      'Switching the response column to `jsonb` makes the replay test fail, and you can explain why',
    ],
  },
  {
    phase: P5,
    title: 'Money, and a provider that can answer late',
    body: 'Write the `money` package (integer cents, overflow guards, largest-remainder `Allocate`, `Percent` in basis points, a `Commission` split) and a `PSP` client with an idempotency key, a hard timeout and three outcomes. Build a provider stub that deduplicates by key, can decline, and can answer after your timeout.',
    lessons: ['mk-money-psp'],
    doneWhen: [
      'A property test shows `Allocate` and `Commission` always add up to the total for thousands of inputs',
      'A timed-out charge returns `ErrUnknown`, not a decline, and `Lookup` shows the charge actually succeeded',
      'Repeating a charge with the same key leaves exactly one charge at the provider',
    ],
  },
  {
    phase: P5,
    title: 'Signed webhooks',
    body: 'Add `POST /webhooks/psp` outside the login group. Verify an HMAC-SHA256 over the raw body with a timestamp window in constant time, record handled event ids, guard every state change with `WHERE status = \'processing\'`, and accept two secrets during rotation.',
    lessons: ['mk-webhooks-signatures'],
    doneWhen: [
      'Tampered, wrong-secret, hour-old, future-dated and malformed requests are all refused with 400',
      'The same event delivered three times produces one paid order and one event',
      'Twenty concurrent settlements of one payment produce exactly one paid event',
    ],
  },
  {
    phase: P5,
    title: 'The payment saga and the outbox',
    body: 'Write `Pay` as a saga: commit a `payments` row (`UNIQUE (order_id)`) first, call the provider with the payment id as key and no lock held, settle payment and order in one guarded transaction, and compensate a decline by cancelling and restoring stock. Add a reconciler that uses the database clock, a `needs_refund` path, and `Refund`. Publish `order paid` through an ordered, single-publisher outbox relay with an idempotent consumer.',
    lessons: ['mk-order-saga', 'mk-outbox'],
    doneWhen: [
      'A lost response leaves the order pending with stock reserved, and the reconciler settles it without a second charge',
      'A decline cancels the order and gives the stock back; a charge that arrives after a cancel ends in needs_refund',
      'Four relays over 100 events publish each once and in order, and a failing event stops the batch',
      'A consumer that receives an event 23 times (some at once) notifies exactly once',
    ],
  },
  {
    phase: P6,
    title: 'Publish order events to Kafka',
    body: 'Start Redpanda with Docker Compose. Write `events.Publisher` (the outbox `Publisher` on Kafka) with `acks=all`, idempotent production, and the record key `order:<id>`. Run `RunRelay` from `main` behind `MARKET_KAFKA_BROKERS`. Prove per-key ordering across partitions, and that stopping the broker leaves outbox rows pending until it returns.',
    lessons: ['mk-kafka-basics'],
    doneWhen: [
      'Four keys of 20 events each over three partitions arrive in strict per-key order',
      'With the broker stopped, outbox rows stay pending and the relay keeps order when it recovers',
      'You can explain why unkeyed, spread records arrived out of order (18 of 30 in our run)',
    ],
  },
  {
    phase: P6,
    title: 'Consume safely, park the poison, and compare with a queue',
    body: 'Write `Consume` with auto-commit off, `BlockRebalanceOnPoll`, a per-batch `CommitRecords` and a deferred `AllowRebalance`. Add `Processor` with bounded retries, jittered backoff, a permanent-error classifier and a dead-letter topic with `error`, `attempts` and `origin` headers. Make the notification handler idempotent. Then build the same job on SQS with a dead-letter queue and a heartbeat worker, and write `DECISIONS.md`.',
    lessons: ['mk-consumers-groups', 'mk-retries-dlq', 'mk-queues-sqs'],
    doneWhen: [
      'After a simulated crash a new group member receives exactly the uncommitted records',
      'Two consumers share four partitions and handle 100 events exactly once each',
      'A poison event and a malformed record reach the DLQ while the valid events around them are handled',
      'A message is hidden, redelivered, and dead-lettered after two receives; a heartbeat stops a long job being delivered twice',
    ],
  },
  {
    phase: P6,
    title: 'A second broker and an event-sourced order',
    body: 'Run RabbitMQ with a topic exchange, confirms, competing consumers, dead letters and a delayed retry. Store the order lifecycle as events with an optimistic version check, project a read model with a transactional checkpoint, and prove a rebuild gives identical rows.',
    lessons: ['mk-rabbitmq-amqp', 'mk-event-sourcing-cqrs'],
    doneWhen: [
      'Three workers split 60 messages and each is handled once; a poison message lands in the dead-letter queue after one attempt',
      'Two writers racing on one order version leave exactly one winner, and rebuilding the read model is identical',
    ],
  },
  {
    phase: P7,
    title: 'Live order tracking over server-sent events',
    body: 'Add `GET /orders/{id}/events`: ownership check, `text/event-stream`, flush after every event, a lifted write deadline for this route only, a keep-alive comment, and resume with `Last-Event-ID` from the outbox (subscribe first, then replay). Back it with an in-process `Hub` that never blocks its publisher and drops subscribers whose buffer is full. Cap streams per user and give every stream a maximum age.',
    lessons: ['mk-sse-websocket'],
    doneWhen: [
      'A stream outlives a 300 ms server WriteTimeout and receives events, flushed immediately',
      'Reconnecting with `Last-Event-ID: 1` replays only the later events and sends none twice',
      'One subscriber that never reads cannot delay the publisher or the other subscribers',
      'The fourth stream for a user gets 429, and streams end by themselves at their maximum age with no leaked subscriptions',
    ],
  },
  {
    phase: P7,
    title: 'Product images and background jobs',
    body: 'Add `POST /products/{id}/images` returning a presigned PUT URL for a server-chosen key, and `POST /uploads/{id}/complete` that verifies the object with `HeadObject` and its first bytes, deletes and rejects a mismatch, and marks the image ready. Add a cleanup job for stale uploads. Then build the `jobs` table and worker (SKIP LOCKED, lease, bounded pool, backoff, dead jobs, graceful shutdown) and enqueue an `image.thumbnail` job from the completion in the same transaction.',
    lessons: ['mk-presigned-uploads', 'mk-background-jobs'],
    doneWhen: [
      'An upload larger than declared and HTML declared as a PNG are both deleted and rejected, never `ready`',
      'Another seller cannot start or complete uploads for your product',
      '200 jobs over four workers each run exactly once; a dead worker\'s job runs after its lease expires',
      'Cancelling the context while a job runs makes `Run` wait for it and record the result',
    ],
  },
  {
    phase: P8,
    title: 'Rate limits, timeouts and a breaker around the provider',
    body: 'Write a token bucket with an injectable clock, a per-key `Limiter` that forgets idle keys, and a `RateLimit` middleware returning 429 with `Retry-After`; limit login per address and per account. Add a Redis Lua token bucket that stays exact under concurrency and fails open. Then write `Retry`, `Breaker` (closed, open, half-open, single probe, plus a failure-rate rule) and `Bulkhead`, and protect the payment client so a dead provider fails fast with `ErrUnavailable` and recovers by itself.',
    lessons: ['mk-rate-limiting', 'mk-timeouts-breakers'],
    doneWhen: [
      'The sixth login attempt from one address gets 429 with Retry-After while another address is unaffected, and twelve addresses cannot exceed ten attempts at one account',
      '100 concurrent requests from two limiter instances against one Redis key allow exactly the burst',
      'With the provider down, the fourth payment fails in under 50 ms and no request reaches the stub; after the cooldown a probe closes the breaker',
      'You can say why a decline must not count as a breaker failure and how ErrUnavailable differs from ErrUnknown',
    ],
  },
  {
    phase: P8,
    title: 'An nginx edge with safe retries and a strict login limit',
    body: 'Put nginx in front of two instances: TLS 1.3, least-connections with keep-alive, retries only for safe failures, a general rate limit and a much stricter one for /login. Run it in containers and measure the split, the failover and the 429s.',
    lessons: ['mk-nginx-reverse-proxy'],
    doneWhen: [
      'Forty requests split evenly, and 30 of 30 succeed with one backend stopped',
      'Ten quick login POSTs are mostly refused with 429, and a test fails if a retry or limit rule is removed',
    ],
  },
  {
    phase: P8,
    title: 'Concurrency, scaling the database and measuring it',
    body: 'Build the concurrent seller dashboard with `errgroup` and a generic bounded `par.Map` and prove them under `-race`, including a captured race report and a leak you fix. Write the read router (read-your-writes, lag aware) and the consistent-hash ring, recording the key spread and the share of keys moved against modulo hashing. Then write the load generator (closed and open loop), run cached versus uncached reads and a cheap versus an expensive search, take a CPU profile under load, and write it all up in `LOADTESTS.md`.',
    lessons: ['mk-concurrency-goroutines', 'mk-replicas-sharding', 'mk-load-testing-pprof'],
    doneWhen: [
      'Four 100 ms lookups take about 100 ms, one failure cancels the others, and no goroutines leak',
      'Adding a fifth node moves about a fifth of the keys on the ring, all to the new node, while modulo moves about four fifths',
      '`LOADTESTS.md` has throughput and p50, p95 and p99 for the cache on and off and for two searches, with commands and hardware',
      'A CPU profile under the ranked search load shows whether the process or the database is the bottleneck, and you wrote down how you know',
    ],
  },
  {
    phase: P9,
    title: 'Extract payments behind gRPC',
    body: 'Define `payments.proto` (UNSPECIFIED-first enum, outcomes in the response) and generate the Go code. Serve it with a `Server` that keeps declined, pending and paid as response outcomes and uses status codes only for real failures, with interceptors for the request id and panics, the health service and a retry policy for `UNAVAILABLE`. Give the monolith a `Client` with the same interface the handlers already use. Add `buf lint` and `buf breaking`.',
    lessons: ['mk-grpc-protobuf'],
    doneWhen: [
      'Over an in-memory connection: outcomes map correctly, the caller\'s deadline reaches the server, the request id arrives in metadata, a panic is contained and health flips to NOT_SERVING',
      'UNAVAILABLE is retried three times and NOT_FOUND once; an unknown field from a newer client is ignored',
      '`buf breaking` reports a deleted field and a changed type, and passes for an added field',
    ],
  },
  {
    phase: P9,
    title: 'A gateway, contracts, and private data per seller',
    body: 'Build the gateway: path routing, edge authentication that deletes and re-sets the identity headers (and signs them), a rate limit before authentication, request ids, per-route timeouts, health-aware round robin with failover for GET only, active probes, and a resolver that keeps the last good list. Write `contracts/web.json` and verify it against the real router with provider state. Then put `seller_ledger` and `seller_payouts` under row-level security with an application role that cannot bypass it.',
    lessons: ['mk-gateway-discovery', 'mk-contract-tests', 'mk-multitenancy'],
    doneWhen: [
      'A forged X-User-Role never reaches a service, on protected or public routes, and a POST is never replayed on another instance',
      'Renaming a response field, changing its type or changing a status code fails the contract test with a message naming it; adding a field passes',
      'Each seller sees only their own ledger and payouts with no WHERE clause; an unset tenant sees nothing; a session-level setting leaks on a one-connection pool and a transaction-local one does not',
      'A test asserts the application role is neither a superuser nor able to bypass row-level security',
    ],
  },
  {
    phase: P9,
    title: 'Service identity with mTLS',
    body: 'Issue short-lived certificates with a service identity from a CA, require and verify them on the server, authorise callers per endpoint with 401 and 403, and rotate a certificate without a restart. Decide when a service mesh would replace this.',
    lessons: ['mk-mtls-service-mesh'],
    doneWhen: [
      'A caller with no certificate, a forged CA or an expired certificate cannot finish the handshake',
      'A known service calling an endpoint it was not granted gets 403',
    ],
  },
  {
    phase: P10,
    title: 'Logs and metrics you can trust',
    body: 'Write a structured logger with a `ContextHandler` (request id, trace id, span id) and key-based redaction, and log with the request context. Add Prometheus metrics (a counter, a latency histogram with a 0.3 s bucket and an in-flight gauge) labelled by route pattern and status class, plus gauges for outbox lag and breaker state. Serve `/metrics` only on the admin address and paste a real access-log line and metrics into `OBSERVABILITY.md`.',
    lessons: ['mk-logs-metrics'],
    doneWhen: [
      'A logged password and Authorization header never appear in the output, while request_id and trace_id do',
      '1,000 product ids and 50 junk paths produce exactly 2 request series',
      '`/metrics` shows the bucket line, the in-flight gauge, outbox_lag_seconds and circuit_breaker_open',
    ],
  },
  {
    phase: P10,
    title: 'Traces, SLOs and alerts that page for the right things',
    body: 'Add OpenTelemetry: server spans that continue the caller\'s trace, spans named by route, a pgx tracer for query spans, and trace context stored with each outbox event and carried in Kafka headers. Prove with a two-service test that one request is one trace. Then write the `slo` package (budget, burn rate, two-window rules), `deploy/alerts.yml` with fast, medium and latency alerts, a test that every metric in the rules is really exported, and a runbook for the fast-burn page.',
    lessons: ['mk-tracing-otel', 'mk-slos-alerts'],
    doneWhen: [
      'A gateway-to-orders request produces four spans in one trace: server, client, server, query',
      'A consumer span has the trace id of the request that wrote the event and the writer span as its parent',
      '99.9% over 30 days comes out as 43m12s; a 2-minute outage pages, a 20-second blip does not, an ended incident does not, and a 0.15% leak is a ticket only',
      'Renaming a metric in the service fails the alert-rule test',
    ],
  },
  {
    phase: P11,
    title: 'A locked-down image and a manifest that cannot lose capacity',
    body: 'Write a two-stage Dockerfile (pinned bases, static binary, non-root, distroless) and run it read-only with all capabilities dropped; pin a patched toolchain until `govulncheck` is clean. Add `/readyz`, then write the Kubernetes manifest (three probes, `maxUnavailable: 0`, preStop, requests and a memory limit, PDB, HPA, default-deny network policy) with tests that read it and fail when a rule is removed.',
    lessons: ['mk-container-images', 'mk-kubernetes-rollout'],
    doneWhen: [
      'The image is far smaller than the builder, answers health and readiness read-only, and exits 0 on SIGTERM',
      'With the database frozen, /healthz stays 200 and /readyz returns 503',
      'Breaking maxUnavailable, the probe paths, the security context or the PDB each fails a named test',
    ],
  },
  {
    phase: P11,
    title: 'A serverless thumbnailer',
    body: 'Write the function that makes a thumbnail when a photo is uploaded, over a store interface: it ignores its own output, survives duplicate and encoded events, and reports partial failures. Cross-compile the arm64 bootstrap and write down what only a deployed test can prove.',
    lessons: ['mk-serverless-lambda'],
    doneWhen: [
      'Its own thumbnails never trigger it again, and a duplicate event does the work once',
      'An oversized upload is refused without being downloaded',
    ],
  },
  {
    phase: P11,
    title: 'A pipeline, infrastructure and releases you can undo',
    body: 'Write the CI workflow (service containers, govulncheck on push and nightly, buf breaking, commit-tagged images, OIDC deploy with rollout status and undo, job timeouts) and the Terraform for an immutable registry, a hardened uploads bucket and a pinned deploy role, each with a test that reads the file. Add a flag store with a stable percentage rollout and a canary controller that aborts itself.',
    lessons: ['mk-cicd-pipeline', 'mk-terraform-aws', 'mk-feature-flags-release'],
    doneWhen: [
      'Putting latest in the workflow, removing a job timeout, making a tag mutable or opening the bucket each fails a named test',
      'A 10% rollout reaches about 10% of 20,000 users, raising it only adds people, and a bad canary turns the flag off for everyone',
    ],
  },
  {
    phase: P11,
    title: 'Hardened, drilled and traceable',
    body: 'Add security headers and exact-match CORS, and an outbound client that refuses internal addresses at dial time. Then run a game day on the container: kill the cache and freeze the database, fix what it finds, write the runbook and postmortem, and tie every requirement to a test that a test checks.',
    lessons: ['mk-security-hardening', 'mk-incident-drill-review'],
    doneWhen: [
      'A look-alike origin gets no CORS headers and a request to 169.254.169.254 never reaches the socket',
      'With Redis dead, throughput stays near the baseline with zero errors',
      'Renaming a test named in the traceability table fails the build',
    ],
  },
];

/**
 * The one capstone of the Marketplace path. It is built phase by phase alongside the lessons,
 * in a repository of your own. A reference implementation with a tag per phase is in jvm-path-market.
 */
export const marketProjects: Omit<Project, 'path'>[] = [
  {
    id: 'market-platform',
    afterTrack: 'mk-kickoff',
    kicker: 'The project',
    title: 'Build the marketplace backend in Go',
    summary:
      'A multi-seller marketplace grown from one small server into a tested, observable system with search, orders that never oversell, payments, events, realtime tracking, split services and a zero-downtime release. Every phase leaves a working, tagged milestone, and every step lists the lessons to read first and a "done when" check.',
    hours: 60,
    outcomes: [
      'Design a backend from requirements, with invariants, module boundaries and a measurable non-functional target for each concern',
      'Build and test each capability against real PostgreSQL, Redis and Kafka rather than mocks',
      'Prove behaviour with tests, query plans, load tests and traces instead of intuition',
      'Operate what you built: configure it, observe it, deploy it and recover it',
    ],
    steps,
  },
];
