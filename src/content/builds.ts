import type { BuildTask } from './types';

/**
 * Hands-on tasks for the marketplace lessons, kept apart from the lesson text so they are easy to read and
 * edit in one place. A lesson with no entry here falls back to its lab (see lib/build.ts).
 * Each task is short: what to build, a handful of steps you can tick, and one sentence on how you know it works.
 */
export const buildTasks: Record<string, BuildTask> = {
  'mk-requirements-domain': {
    brief: 'Write down what your marketplace must do before any code exists, then prove one rule of it with a test. The rule is the order lifecycle: which status can move to which.',
    steps: [
      'Create an empty Git repository and add `REQUIREMENTS.md` with 12 functional and 5 measurable non-functional requirements and a "not building" list.',
      'List each entity (user, product, order, payment...) with how it is identified and the rule that must always hold for it.',
      'Draw the order lifecycle as a table of allowed moves, including an extra `Disputed` status.',
      'Create `internal/order` with a `Move` function and a table-driven test of legal and illegal moves, then run `go test ./...` until it passes.',
      'Write the module list (identity, catalog, inventory, orders, payments, notifications) with one sentence on the data each owns.',
    ],
    check: '`go test ./...` is green and every requirement is a sentence a test or a number can settle.',
  },
  'mk-ddd-patterns': {
    brief: 'Model shipping as its own small area of the marketplace, with an object that can only change through checked methods. Then store it two ways and prove both behave the same.',
    steps: [
      'Write a glossary of ten marketplace terms and note any word that means something different in two areas.',
      'Write an `Address` value and a `Shipment` whose status moves only through methods that refuse illegal changes.',
      'Add shipping price rules (rate strategies) and a zone surcharge wrapped around them, with table tests.',
      'Define a `Repository` interface, then write an in-memory version and a Postgres version.',
      'Write one shared test and run it against both versions.',
    ],
    check: 'Both repositories pass the same test and an illegal shipment change leaves the object untouched.',
  },
  'mk-go-layout-modules': {
    brief: 'Set up the real project skeleton: a Go module, a main program, and folders per module. You will also cause an import cycle on purpose and then fix it.',
    steps: [
      'Run `go mod init market` and add `cmd/market/main.go` that prints "hello".',
      'Create the empty `internal/` module folders and a Makefile with `fmt`, `vet`, `test` and `check`.',
      'Make `orders` and `payments` import each other, read the compiler error, then break the cycle with a small `Charger` interface.',
      'Write a test for `Checkout` using a fake charger and run it with `-race`.',
    ],
    check: '`make check` passes and the project builds with no import cycle.',
  },
  'mk-internet-dns-http': {
    brief: 'Measure where the time goes in one HTTPS request: name lookup, connecting, the TLS handshake and waiting for the server.',
    steps: [
      'Write a `Trace` function using `httptrace` that records each phase.',
      'Start a local TLS test server with a 20 ms delay and trace two requests to it.',
      'Assert the first request pays for connecting and the second reuses the connection.',
      'Turn keep-alives off and assert that every request now pays again.',
      'Run `curl` with timing output against a real site and note which phase is slowest from where you are.',
    ],
    check: 'Your tests show a first request is slower than a second, and TLS 1.3 with HTTP/2 was negotiated.',
  },
  'mk-http-server-chi': {
    brief: 'Build the HTTP front of the marketplace: a router with request ids, a log line per request, and protection against a handler crashing the server.',
    steps: [
      'Create `internal/httpapi` with `NewRouter`, a `WriteJSON` helper and three middlewares: request id, access log and panic recovery.',
      'Add a `/healthz` route.',
      'Write `httptest` tests for the request id, an incoming id being kept, and a panic becoming a 500.',
      'Run the server and read the JSON log line from `curl -si localhost:8080/healthz`.',
      'Add a timeout middleware and prove it with a test.',
    ],
    check: 'All tests pass with `-race` and `curl` shows an `X-Request-Id` header.',
  },
  'mk-git-workflow': {
    brief: 'Practise the Git moves you will need on a team by scripting them in tests against a throwaway repository.',
    steps: [
      'Write a helper that creates a temporary repo and runs git commands, failing the test on error.',
      'Test a clean merge and a same-line conflict, then `merge --abort` and check the tree is clean.',
      'Make 32 commits where one breaks a price script, and use `git bisect run` to find it in a few steps.',
      'Test that `git revert` keeps history, and that a pre-commit hook blocks a committed secret file.',
      'Turn on branch protection and a secret scanner on your real repository.',
    ],
    check: 'Bisect names the planted bad commit and the hook refuses the secret.',
  },
  'mk-config-shutdown-ci': {
    brief: 'Make the server safe to deploy: it reads checked settings, stops cleanly on Ctrl-C after finishing the request it is serving, and a CI job runs your checks on every push.',
    steps: [
      'Create `internal/config` with `Load` and `FromEnv` and table-driven tests for defaults and bad values.',
      'Write `main.go` with the four server timeouts and a signal-aware context.',
      'Run it, call `/healthz`, press Ctrl-C and read the "shutting down" and "stopped" log lines.',
      'Start it with a bad `MARKET_ENV` value and confirm it exits with code 1.',
      'Add `.github/workflows/ci.yml`, push, and confirm `make check` runs.',
    ],
    check: 'Ctrl-C finishes in-flight requests before exiting and CI shows a green check.',
  },
  'mk-password-hashing': {
    brief: 'Add sign-up and login that store passwords safely and never reveal whether an email exists.',
    steps: [
      'In `internal/identity`, write `Hash` and `Verify` using argon2id, and test that one password hashes differently twice.',
      'Add a user `Store` interface with an in-memory version, then `Register` and `Login`.',
      'Make unknown email and wrong password return the same error, using a dummy hash so timing matches.',
      'Expose `POST /auth/register` and `POST /auth/login` and test statuses 201, 409, 401, 422 and 400.',
      'Benchmark `Hash` and decide whether it takes roughly 20 to 100 ms on your machine.',
    ],
    check: 'Tests pass and no stored value is a plain password.',
  },
  'mk-sessions-vs-jwt': {
    brief: 'Write a small signed-token maker and checker by hand, so you see exactly what a token proves and what it does not.',
    steps: [
      'Write `Signer` with `Issue` and `Verify` using only the standard library and a clock you can control in tests.',
      'Test a round trip, an expired token, a changed payload, a token from another key, and a header with `alg: none`.',
      'Decode a real token payload with `base64 -d` and see that the role is readable, not secret.',
      'Add support for a previous key so keys can be rotated, and reject secrets shorter than 32 bytes.',
    ],
    check: 'Every forged or expired token is rejected and only a fresh, correctly signed one passes.',
  },
  'mk-auth-middleware-rbac': {
    brief: 'Protect routes by who the caller is and what role they hold, and make sure a seller can only touch their own products.',
    steps: [
      'Write `Authenticate` and `RequireRole` and mount them in chi groups so health, register and login stay public.',
      'Test a missing, tampered and expired token and confirm each gives 401.',
      'Add the seller product update with the owner check inside the store query.',
      'Test with two sellers: the second one trying to edit the first one\'s product gets 404.',
      'Add a short comment listing each route as public, signed-in or role-restricted.',
    ],
    check: 'Tests show 200, 401, 403 and 404 in the right places.',
  },
  'mk-oauth-oidc': {
    brief: 'Let a buyer sign in with an outside provider, and test the whole flow against a fake provider you run yourself.',
    steps: [
      'Add `golang.org/x/oauth2` and create `Start` and `Callback` handlers on `/auth/oidc/start` and `/auth/oidc/callback`.',
      'Write a fake provider with `/token` and `/userinfo` using `httptest`.',
      'Test the happy path (the user is created once), a wrong state, missing cookies, a bad code and an unverified email.',
      'Register a real app with a provider, run the flow in a browser on `localhost`, and note the redirect URL and scopes.',
    ],
    check: 'Only the happy path signs a user in; the four bad cases are all refused.',
  },
  'mk-normalization-acid': {
    brief: 'See with real SQL why a badly shaped table lies, and how splitting it plus transactions keep the data honest.',
    steps: [
      'Create one wide table and run an update, a delete and an insert that each produce a wrong result (the three anomalies).',
      'Create the normalized tables and repeat the operations; check the update happens once and an orphan row is refused with error 23503.',
      'Write a query that compares each stored order total to the sum of its lines and show it finds a drifted order.',
      'Test atomicity (a failed transfer rolls back fully) and isolation (an uncommitted change is invisible to another connection).',
    ],
    check: 'Each anomaly shows up on the wide table and is gone in the normalized one.',
  },
  'mk-schema-migrations': {
    brief: 'Make the database enforce its own rules and create itself on start, so bad data is rejected even if the code is wrong.',
    steps: [
      'Start Postgres with `docker compose up -d postgres`, set `MARKET_DB_URL` and confirm `psql` connects.',
      'Write `001_users.sql` and `002_products.sql` with constraints and run them on startup with goose.',
      'Write a test that inserts negative stock directly and expects the database to refuse it.',
      'Add a `sku` column in a new migration, start the app twice, and look at `goose_db_version`.',
    ],
    check: 'The database rejects negative stock and each migration is recorded once.',
  },
  'mk-pgx-queries': {
    brief: 'Write the catalog store with pgx, putting the "only the owner may change it" rule inside the SQL itself.',
    steps: [
      'Create the connection pool, ping it, and write a shared column list and scan helper.',
      'Implement `Create`, `Get`, `Update` and `Delete`, adding the owner to the `WHERE` clause and mapping "no rows" to `ErrNotFound`.',
      'Add a keyset-paginated list and use only parameters, never string-built SQL.',
      'Test that a second seller cannot change the first seller\'s product, and that bad rows are refused by the database.',
    ],
    check: 'The two-seller test passes and every query uses placeholders.',
  },
  'mk-rest-validation-openapi': {
    brief: 'Expose product endpoints with correct status codes and errors, and describe them in an OpenAPI file that a test keeps honest.',
    steps: [
      'Implement list, get, and seller-only create, update and delete, with one decode helper that caps size and rejects unknown fields.',
      'Write `Validate()` that returns one message per bad field and test the 422 body.',
      'Serve a hand-written `/openapi.yaml`.',
      'Write a contract test that fails when a route and the spec disagree.',
    ],
    check: 'Removing a route or a spec entry makes the contract test fail.',
  },
  'mk-graphql-soap': {
    brief: 'Add a GraphQL endpoint beside REST and fix the "one query per row" slowdown with a batching loader.',
    steps: [
      'Define the schema for products and sellers and write a naive seller lookup.',
      'Write a test that counts 30 seller lookups for 30 products.',
      'Replace it with a per-request loader so those 30 become one query.',
      'Add limits on arguments and query depth and test that too-deep queries are refused.',
      'Write a small SOAP service and compare its payload size with the JSON one.',
    ],
    check: 'Twelve products cause exactly one seller query in the Postgres test.',
  },
  'mk-pagination-query-plans': {
    brief: 'Paginate the product list with a cursor, then prove with EXPLAIN that the index is doing the work.',
    steps: [
      'Implement `List` using a `(created_at, id)` cursor and add the matching index in a migration.',
      'Expose `?limit=` and `?after=` and return 400 for bad values.',
      'Test walking 25 products in pages of 10: every row appears exactly once.',
      'Save before and after `EXPLAIN ANALYZE` output in `PLANS.md`.',
    ],
    check: 'No row is skipped or repeated, and `PLANS.md` shows an index scan.',
  },
  'mk-search-index': {
    brief: 'Add product search using PostgreSQL full-text search, with the name counting for more than the description.',
    steps: [
      'Write migration `003_product_search.sql` with a generated search column and a GIN index.',
      'Implement `Search` using `websearch_to_tsquery`.',
      'Test ranking (name beats description), word forms ("run" finds "Running"), exclusion (`desk -chair`) and a quoted phrase.',
      'Test hostile input like `& | ( "` and note measured timings in `PLANS.md`.',
    ],
    check: 'Search returns the right order and never errors on odd input.',
  },
  'mk-search-sync': {
    brief: 'Keep a search index in step with the database without losing changes, using an outbox table written in the same transaction.',
    steps: [
      'Add an `outbox` table and change create, update and delete to write an outbox row in the same transaction.',
      'Write `RelayOnce` using `FOR UPDATE SKIP LOCKED` to send changes to a fake index.',
      'Run two workers at once and check each change is applied once and in version order.',
      'Write a drift check that compares the database with the index and reports differences.',
    ],
    check: 'The drift check reports zero differences after the relay runs.',
  },
  'mk-redis-cache-aside': {
    brief: 'Speed up product reads with a Redis cache that wraps the catalog and keeps working if Redis dies.',
    steps: [
      'Start Redis (or Valkey) with Docker Compose and write a `Cached` wrapper that overrides read and write methods.',
      'Test with a counting fake database: five reads cause one load, and a missing id is cached briefly.',
      'Add a TTL with random jitter and delete the cache key after a commit on update.',
      'Make Redis errors fall through to the database, and record before and after latency.',
    ],
    check: 'Repeated reads hit Redis, and with Redis stopped reads still succeed.',
  },
  'mk-cache-stampede': {
    brief: 'Stop many simultaneous cache misses from all hitting the database at once.',
    steps: [
      'Write a test with 100 goroutines and a slow fake database; watch it report 100 loads.',
      'Add `singleflight` and watch it drop to 1 load.',
      'Add hit, miss, load and error counters and log the hit ratio.',
      'Load test with Redis stopped and write down what happens to throughput.',
    ],
    check: '100 concurrent cold reads cause exactly one database read.',
  },
  'mk-nosql-cap': {
    brief: 'Store product reviews in MongoDB and see the trade-off a distributed database makes when part of it cannot be reached.',
    steps: [
      'Start MongoDB and set up a unique user-per-product index, a newest-first index and a schema validator.',
      'Write `Add` and test that a duplicate review and 7 stars are refused, even by a raw insert.',
      'Query flexible attributes without a migration and compute ratings with an aggregation.',
      'Run the three-replica model and compare a consistent store refusing writes with an available one accepting them.',
    ],
    check: 'A duplicate review is refused and the model shows the consistency-versus-availability difference.',
  },
  'mk-cart-model': {
    brief: 'Model carts and orders so an order keeps the price the buyer saw, even if the seller changes it or deletes the product.',
    steps: [
      'Write migration `006_orders.sql` for cart items, orders and order lines.',
      'Implement `SetItem`, `RemoveItem` and `Cart` with `ON CONFLICT DO UPDATE`.',
      'Add the order `Move` rules with a table-driven test of legal and illegal moves.',
      'Test that an order keeps its price after the seller edits it, and survives the product being deleted.',
    ],
    check: 'The price on the order never changes after the seller edits the product.',
  },
  'mk-transactions-oversell': {
    brief: 'Reproduce the bug where two buyers get the last item, then fix it with a locked transaction.',
    steps: [
      'Write a naive checkout (read stock, pause, write) and run 50 buyers against 10 units; record how many orders it makes.',
      'Write the real `Checkout` in one transaction using `FOR UPDATE ... ORDER BY p.id`.',
      'Run the same 50 buyers and confirm exactly 10 orders.',
      'Test a multi-item cart bought from two directions at once to prove there is no deadlock.',
    ],
    check: 'The naive version oversells and the real one places exactly as many orders as there are units.',
  },
  'mk-locking-isolation': {
    brief: 'Cause a lost update on purpose, then fix it three ways: atomic update, retry, and a version check.',
    steps: [
      'Write a read-sleep-write counter and run 20 copies under READ COMMITTED; record the final value.',
      'Run the same under REPEATABLE READ with a retry helper that only retries errors 40001 and 40P01.',
      'Add a version column and make product edits fail when the version has moved.',
      'Write the atomic `SET x = x + 1` version and compare all three.',
    ],
    check: 'The final count equals the number of increments for each fixed version.',
  },
  'mk-idempotent-checkout': {
    brief: 'Make checkout safe to retry: the same Idempotency-Key must never create a second order.',
    steps: [
      'Write migration `007_idempotency.sql` keyed by user and key, with a column for the saved response.',
      'Make `POST /checkout` require the header (400 without it) and hash the request body.',
      'Replay the saved response for a repeated key, return 422 for the same key with a different body, and 409 while it is still running.',
      'Fire ten simultaneous requests and assert exactly one order exists.',
    ],
    check: 'Ten parallel requests create one order and all return identical responses.',
  },
  'mk-money-psp': {
    brief: 'Handle money in whole cents and talk to a payment provider without ever charging twice when a reply is lost.',
    steps: [
      'Write a `Money` type with `Add`, `Times`, `Percent` and `Allocate`, and a test that allocation always sums to the whole.',
      'Write a provider client with an idempotency header and a short timeout.',
      'Test approved, declined, repeated request, and a timeout returned as "unknown".',
      'Resolve the unknown outcome by looking the payment up instead of charging again.',
    ],
    check: 'A timeout never creates a second charge and no float is used for money.',
  },
  'mk-webhooks-signatures': {
    brief: 'Receive payment-provider callbacks safely: check the signature, reject old requests, and settle each payment only once.',
    steps: [
      'Write signature create and verify over the raw body with a five-minute window, plus a table test of seven rejection cases.',
      'Expose `POST /webhooks/psp` outside the login group, with a size limit.',
      'Ignore duplicate deliveries by event id.',
      'Send 20 concurrent deliveries of one event and assert the payment is settled once.',
    ],
    check: 'Forged, altered and replayed requests are rejected and a duplicate settles nothing twice.',
  },
  'mk-order-saga': {
    brief: 'Coordinate an order and a card charge without one big transaction, and recover from every way it can fail.',
    steps: [
      'Create a `payments` table with `UNIQUE (order_id)` and write `Pay`: record intent first, then call the provider using the payment id as the key.',
      'Write `markSucceeded` and `markFailed` with status guards.',
      'On a decline, cancel the order and return the stock.',
      'Write a reconciler that resolves a lost response, and a `needs_refund` path for a late success.',
    ],
    check: 'Each outcome has a test and no order is ever charged twice.',
  },
  'mk-outbox': {
    brief: 'Publish "order paid" events reliably by writing them in the same transaction as the payment.',
    steps: [
      'Add a `payload` column and an `AddEvent` that takes a transaction, then call it from `markSucceeded`.',
      'Write `RelayEvents` ordered by id that stops at the first failure and uses an advisory lock.',
      'Write a consumer that ignores duplicates.',
      'Test with the broker down: the event stays pending and is delivered once it returns.',
    ],
    check: 'No paid order is ever missing its event, even with the broker down.',
  },
  'mk-kafka-basics': {
    brief: 'Send your order-paid events to Kafka, keyed by order so one order\'s events stay in order.',
    steps: [
      'Start Redpanda with Docker Compose and create the `market.events` topic with 6 partitions.',
      'Write `events.Publisher` that sends synchronously with the order id as key and a `kind` header.',
      'Test that events for one order keep their order across partitions.',
      'Test that a failed publish leaves the outbox row pending.',
    ],
    check: 'Events for one order arrive in order and a failed publish is retried.',
  },
  'mk-consumers-groups': {
    brief: 'Consume paid-order events in a group, commit only after handling, and handle crashes and repeats safely.',
    steps: [
      'Write `Consume` with auto-commit off that commits the last completed record after each batch.',
      'Simulate a crash: read three records, commit one, close, and start a new member of the same group.',
      'Assert no record is lost and committed ones are not repeated.',
      'Deliver duplicates concurrently and assert each order is notified exactly once.',
    ],
    check: 'After a crash nothing is lost and each order is notified exactly once.',
  },
  'mk-retries-dlq': {
    brief: 'Retry temporary failures, and park bad messages in a dead-letter topic without blocking the good ones.',
    steps: [
      'Write a `Processor` with max attempts, backoff, a dead-letter client and a permanent-error marker.',
      'Feed it three valid events (one that always fails) and one malformed record.',
      'Assert two are handled and two reach the dead-letter topic with error, attempts and origin headers.',
      'Assert the consumer never stops on the bad ones.',
    ],
    check: 'Good events around the poison ones are still handled.',
  },
  'mk-queues-sqs': {
    brief: 'Use a work queue with a dead-letter queue and decide when a queue fits better than Kafka.',
    steps: [
      'Point the AWS SDK at Floci with test credentials and write create-with-DLQ, send, receive and delete.',
      'Test that a received message is hidden, then reappears after the visibility timeout.',
      'Test that a message received twice without delete moves to the dead-letter queue.',
      'Write a table assigning Kafka, SQS or a job table to six marketplace jobs, with one reason each.',
    ],
    check: 'Messages reappear after the timeout and dead-letter after two receives.',
  },
  'mk-rabbitmq-amqp': {
    brief: 'Set up RabbitMQ with routing, safe delivery and dead letters, and learn when it beats Kafka.',
    steps: [
      'Run RabbitMQ in a container and declare a topic exchange, a quorum queue with a dead-letter exchange, and bindings.',
      'Publish with persistence and confirms and test routing to two queues plus the "no route" return.',
      'Consume with manual acks and a prefetch limit and test competing consumers.',
      'Test bounded retries ending in the dead-letter queue.',
    ],
    check: 'Messages route correctly, unroutable ones are returned and failures end in the dead-letter queue.',
  },
  'mk-event-sourcing-cqrs': {
    brief: 'Store an order as a log of facts, and rebuild its current state and a read model from that log.',
    steps: [
      'Write the events plus `Apply`, `Replay` and the decide functions, and test every refused transition.',
      'Create the `order_events` table with a unique version key and write the append with a retry on conflict.',
      'Write a projector that updates a read model and its checkpoint in one transaction.',
      'Race several writers on one order and assert exactly one wins each version.',
    ],
    check: 'Dropping the read model and replaying the events rebuilds it identically.',
  },
  'mk-sse-websocket': {
    brief: 'Let a buyer watch an order change status live over server-sent events, and resume after a dropped connection.',
    steps: [
      'Write a `Hub` with non-blocking publish that drops slow subscribers, and test it.',
      'Write the `GET /orders/{id}/events` handler with the right headers, flushing and a heartbeat.',
      'Add an ownership check so another buyer gets 404.',
      'Support `Last-Event-ID` so a reconnecting client resumes without missing events.',
    ],
    check: 'A client that disconnects and reconnects receives every event exactly once.',
  },
  'mk-presigned-uploads': {
    brief: 'Let sellers upload images straight to object storage, and never show a file that is not what it claims to be.',
    steps: [
      'Create the `product_images` table and a `Start` that checks type, size and owner and returns a presigned URL for a key you choose.',
      'Write `Complete` that verifies the uploaded object with `HeadObject`.',
      'Test completing before uploading (409) and another seller completing it (refused).',
      'Delete mismatched files and add a cleanup job for stale uploads.',
    ],
    check: 'Only verified images are shown and stale uploads are cleaned up.',
  },
  'mk-background-jobs': {
    brief: 'Build a small job queue on PostgreSQL with workers that never run the same job twice and recover from crashes.',
    steps: [
      'Create the `jobs` table with `run_at` and `locked_until` and write `Enqueue` that accepts a transaction.',
      'Write `claim` with `FOR UPDATE SKIP LOCKED` and a worker pool with a limit.',
      'Add retry with backoff and mark exhausted jobs dead.',
      'Test one-run-per-job across workers, crash recovery, delays and a graceful shutdown.',
    ],
    check: 'Several workers never run the same job twice and a crashed job is picked up again.',
  },
  'mk-rate-limiting': {
    brief: 'Limit how often one client can call you, first inside one server and then shared across instances with Redis.',
    steps: [
      'Write a token `Bucket` with a fake clock and test burst, refill and idle-key cleanup.',
      'Add a `RateLimit` middleware and limit login to 5 per minute; test the sixth gets 429 with `Retry-After`.',
      'Write a Redis Lua limiter and test 100 concurrent requests from two instances allow exactly the burst.',
      'Make the limiter allow requests when Redis is down.',
    ],
    check: 'Exactly the burst is allowed across instances and a Redis outage does not block users.',
  },
  'mk-nginx-reverse-proxy': {
    brief: 'Put nginx in front of two instances to handle HTTPS, share load and limit abusive clients.',
    steps: [
      'Write the nginx config: TLS 1.2 and 1.3 only, HTTP redirect, two upstreams with least-connections and keep-alive, safe retries only.',
      'Add a global rate limit and a stricter one for `/login`, and validate with `nginx -t` in a container.',
      'Run two backends and nginx with a self-signed certificate and measure the traffic split.',
      'Stop one backend and confirm requests still succeed.',
    ],
    check: 'Load splits across both backends and failover works with one stopped.',
  },
  'mk-timeouts-breakers': {
    brief: 'Make the payment client fail fast when the provider is down and recover by itself when it returns.',
    steps: [
      'Write a `Breaker` with closed, open and half-open states and test each transition with a fake clock.',
      'Write a `Bulkhead` that caps concurrent calls and a `Retry` with jittered backoff.',
      'Wrap the payment client with both and return `ErrUnavailable` when open.',
      'Take the provider down and back up and confirm it recovers with no restart.',
    ],
    check: 'While the provider is down calls fail fast, and they succeed again after it returns.',
  },
  'mk-concurrency-goroutines': {
    brief: 'Run work in parallel safely: build a fast dashboard and a limited parallel helper, and find a race and a leak.',
    steps: [
      'Write a test where 100 goroutines update one map, run it with `-race`, and paste the first race report into `NOTES.md`.',
      'Build the seller dashboard with four lookups using `errgroup` and prove it is faster than serial.',
      'Write a parallel `Map` that keeps order, limits concurrency and recovers from panics.',
      'Reproduce a goroutine leak and fix it with a buffered channel.',
    ],
    check: 'All tests pass with `-race` and the leak test shows no leftover goroutines.',
  },
  'mk-replicas-sharding': {
    brief: 'Route reads to replicas without showing a buyer stale data right after their own write, and see how a hash ring splits keys.',
    steps: [
      'Write a `Router` that sends writes to the writer and reads to replicas, but sticks to the writer briefly after a user writes.',
      'Test the writer, another user, the end of the window, a lagging replica and unknown lag.',
      'Write a consistent-hash `Ring` with virtual nodes and print the key spread over four nodes.',
      'Add a fifth node and compare the share of moved keys with plain modulo hashing; write your scaling thresholds down.',
    ],
    check: 'Adding a node moves far fewer keys with the ring than with modulo.',
  },
  'mk-load-testing-pprof': {
    brief: 'Measure how fast the marketplace really is, using percentiles instead of averages, and find the slow part with a profile.',
    steps: [
      'Write `load.Run` and `Percentile` with a test showing 98 fast and 2 slow requests hide in the mean.',
      'Seed 20,000 products and record throughput, p50, p95 and p99 with the cache off and on.',
      'Take a CPU profile under load and write a one-paragraph conclusion in `LOADTESTS.md`.',
      'Expose pprof only on a localhost admin port.',
    ],
    check: '`LOADTESTS.md` has real numbers and pprof is not reachable from outside.',
  },
  'mk-grpc-protobuf': {
    brief: 'Move payments behind a gRPC service with a typed contract and tests that run over an in-memory connection.',
    steps: [
      'Write `payments.proto` with an unspecified-first enum and generate the Go code.',
      'Implement the server so business outcomes are in the response and only real failures are errors.',
      'Write a client that fits your existing payments interface.',
      'Test outcomes, deadlines, panics, retries and unknown fields, then run `buf lint` and `buf breaking`.',
    ],
    check: 'The same tests pass through gRPC and `buf breaking` catches a removed field.',
  },
  'mk-gateway-discovery': {
    brief: 'Put one front door in front of the services that checks identity, limits traffic and routes only to healthy instances.',
    steps: [
      'Write a `Pool` with round robin, passive failure reports and active health probes.',
      'Write the gateway: strip incoming identity headers, rate limit, authenticate non-public routes and set a request id.',
      'Add per-route timeouts and retry only GET requests on another instance.',
      'Write a discovery resolver that keeps the last good list if lookup fails.',
    ],
    check: 'A client cannot fake an identity header and a dead instance stops getting traffic.',
  },
  'mk-mtls-service-mesh': {
    brief: 'Make services prove who they are to each other with certificates, and rotate those certificates without a restart.',
    steps: [
      'Write `NewCA` and `Issue` for short-lived certificates carrying a service name.',
      'Run a TLS 1.3 server that requires and verifies client certificates.',
      'Allow callers by name: allowed gives 200, known but forbidden gives 403, no certificate gives 401.',
      'Rotate the server certificate while running and confirm the next connection uses the new one.',
    ],
    check: 'Only an allowed service succeeds and rotation needs no restart.',
  },
  'mk-contract-tests': {
    brief: 'Catch a breaking API change before the web front end does, by testing the real server against a written contract.',
    steps: [
      'Write `contract.Load` and `contract.Verify` that check status, field names and types.',
      'Write `web.json` describing the responses the front end relies on.',
      'Test that an added field passes, and a rename, a type change and a status change each fail with a clear message.',
      'Run it against the real router and database with provider state.',
    ],
    check: 'Renaming a response field makes the contract test fail with a message naming it.',
  },
  'mk-multitenancy': {
    brief: 'Keep each seller\'s private data invisible to other sellers by making PostgreSQL enforce it with row-level security.',
    steps: [
      'Write migration 015: the `seller_ledger` table, row-level security (enabled and forced), a policy and a limited `market_app` role.',
      'Write `tenant.Do` that sets the current seller for one transaction.',
      'Test with that role: seller A cannot see B\'s rows even with no `WHERE`, and no seller set returns nothing.',
      'Test that a cross-seller write is refused and that nothing leaks on a single-connection pool.',
    ],
    check: 'Queries return only the current seller\'s rows without any filter in the SQL.',
  },
  'mk-logs-metrics': {
    brief: 'Make the service observable: logs you can follow by request id and metrics that cannot explode in size.',
    steps: [
      'Write `NewLogger` that adds request and trace ids and hides passwords and Authorization headers.',
      'Write metrics middleware with a counter and a latency histogram labelled by route pattern, not raw path.',
      'Send 1,000 different ids and 50 junk paths and assert only two series exist.',
      'Run it, capture real `/metrics` output and save it.',
    ],
    check: 'No secret appears in logs and metric series stay bounded.',
  },
  'mk-tracing-otel': {
    brief: 'Follow one request across services, database queries and Kafka as a single trace.',
    steps: [
      'Create a tracer provider with an in-memory recorder for tests and install W3C propagation.',
      'Wrap handlers and the outgoing client with otelhttp, naming spans by route.',
      'Add a pgx tracer for query spans and carry trace context in Kafka headers.',
      'Write a two-service test proving the gateway and orders calls share one trace id.',
    ],
    check: 'One request produces one trace across both services.',
  },
  'mk-slos-alerts': {
    brief: 'Turn "99.9% available" into numbers and alerts that only wake someone when it matters.',
    steps: [
      'Write the `slo` package: budget, allowed downtime, burn rate and time to exhaustion with tests (43m12s for 99.9%).',
      'Write multi-window alert rules for fast burn, medium burn and latency.',
      'Write `deploy/alerts.yml` and a test that fails if a rule uses a metric the service does not export.',
      'Write a one-page runbook for the fast-burn alert.',
    ],
    check: 'A 2-minute outage pages and a 20-second blip does not.',
  },
  'mk-container-images': {
    brief: 'Package the service as a small, safe container image that shuts down cleanly.',
    steps: [
      'Write a two-stage Dockerfile and `.dockerignore`, build it and record the image size.',
      'Run it read-only with all capabilities dropped and call `/healthz` and `/readyz`.',
      'Run `docker stop` and confirm it exits 0 on SIGTERM.',
      'Run `govulncheck` and add a test that guards the Dockerfile rules (non-root, pinned base).',
    ],
    check: 'The image runs as non-root, answers health checks and `govulncheck` is clean.',
  },
  'mk-kubernetes-rollout': {
    brief: 'Deploy to Kubernetes so a release never lowers capacity and a database outage does not restart pods.',
    steps: [
      'Add `/readyz` that pings the database and test that `/healthz` stays 200 while `/readyz` fails when the database is down.',
      'Write the Deployment with 3 replicas, `maxUnavailable: 0`, three probes, a preStop hook and resource requests.',
      'Add a PodDisruptionBudget and a HorizontalPodAutoscaler.',
      'Write tests that read the manifest and fail when each rule is broken.',
    ],
    check: 'Each manifest rule has a test that fails if you remove it.',
  },
  'mk-serverless-lambda': {
    brief: 'Make thumbnails for uploaded images with a small Lambda function that is safe against repeated events.',
    steps: [
      'Define a `Store` interface with an in-memory version and write `Shrink` that keeps shape and never enlarges.',
      'Write the handler with URL-decoded keys, a guard against triggering itself, and a check for work already done.',
      'Test non-image files, corrupt files, duplicate events, partial failure and JPEG output.',
      'Cross-compile an arm64 binary.',
    ],
    check: 'Duplicate events create one thumbnail and the function never retriggers itself.',
  },
  'mk-cicd-pipeline': {
    brief: 'Build a pipeline that checks every change, builds an image tagged by commit, and rolls back a bad deploy by itself.',
    steps: [
      'Write the `check` job with Postgres and Redis services, caching and `make check`, plus `govulncheck` and a nightly run.',
      'Write the `image` job that builds with buildx and tags the image with the commit.',
      'Write the `deploy` job using an OIDC role, verify the rollout and undo it on failure.',
      'Write a test that fails if any of those rules is removed.',
    ],
    check: 'A failing check blocks the image and a bad rollout is undone automatically.',
  },
  'mk-terraform-aws': {
    brief: 'Describe your AWS setup as code, locked down by default, with a test that fails if a protection is removed.',
    steps: [
      'Write the `terraform` block, the provider with default tags and an S3 backend with locking.',
      'Write an ECR repository that is immutable and scanned, with a retention policy.',
      'Write a private, encrypted, versioned uploads bucket and an OIDC deploy role pinned to one repository.',
      'Write a Go test that fails when each protection is removed.',
    ],
    check: 'Removing any protection from the file makes the test fail.',
  },
  'mk-feature-flags-release': {
    brief: 'Release changes gradually with flags, a kill switch and a canary that stops itself when things go wrong.',
    steps: [
      'Write `Store`, `Flag` and `On` with precedence: unknown off, kill switch, deny, allow, then percentage.',
      'Write a stable bucket function and test the reached share at 1, 10, 50 and 90 percent over 20,000 users.',
      'Test that ramping up never switches anyone off and that flags are independent.',
      'Write a canary controller and test a healthy release and one that aborts.',
    ],
    check: 'Percentages land close to target and the unhealthy canary rolls itself back.',
  },
  'mk-security-hardening': {
    brief: 'Add safe headers, strict CORS, and an outbound HTTP client that cannot be tricked into calling your own network.',
    steps: [
      'Write `SecurityHeaders` and test every header, with `no-store` only when an Authorization header is present.',
      'Write `CORS` with an exact-match origin list and preflight handling; test look-alike origins are refused.',
      'Write an SSRF-safe client that blocks private ranges, including IPv4 inside IPv6, at dial time.',
      'Test that a redirect to an internal address is refused and never reaches the internal server.',
    ],
    check: 'Look-alike origins and internal addresses are all refused.',
  },
  'mk-incident-drill-review': {
    brief: 'Break the running system on purpose, fix what you find, and finish by proving every requirement has evidence.',
    steps: [
      'Run the service in a container with Postgres and Redis and record a baseline: requests per second, p50, p99, errors.',
      'Stop Redis and rerun the load; then freeze the database and rerun; record both.',
      'Fix whatever the drill exposes and add a regression test.',
      'Write a runbook and postmortem, then update `REQUIREMENTS.md` and `TRACEABILITY.md` with a test that every requirement points at real evidence.',
    ],
    check: 'Every requirement links to a test or measurement and the drill fix has a regression test.',
  },
};
