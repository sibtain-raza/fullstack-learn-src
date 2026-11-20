import type { Track } from './types';

/**
 * The Marketplace path, in build order. One track per phase of the project.
 * Lessons live in lessons/market/ and are listed in lessons/market/index.ts.
 * A track with no lessons yet shows as "planned".
 */
export const marketTrackMeta: Omit<Track, 'lessons' | 'path'>[] = [
  {
    id: 'mk-kickoff',
    title: 'Kickoff: requirements and skeleton',
    kicker: 'Phase 0',
    description:
      'Turn the idea into requirements and a domain model, choose a modular monolith on purpose, lay out a Go module, and get a server that starts, reads config, logs and shuts down cleanly with CI behind it.',
    accent: 'amber',
    requires: [],
  },
  {
    id: 'mk-identity',
    title: 'Identity and access',
    kicker: 'Phase 1',
    description:
      'Sign-up and login for buyers, sellers and admins: password hashing, sessions against JWTs, middleware, OAuth2 and OIDC sign-in, and role-based access that is checked on the server.',
    accent: 'teal',
    requires: ['mk-kickoff'],
  },
  {
    id: 'mk-catalog',
    title: 'Catalog and data',
    kicker: 'Phase 2',
    description:
      'The product catalog on PostgreSQL: schema design, migrations, typed queries with sqlc and pgx, validation, a REST API with pagination and an OpenAPI contract, and reading a query plan before an index goes in.',
    accent: 'blue',
    requires: ['mk-identity'],
  },
  {
    id: 'mk-search',
    title: 'Search and caching',
    kicker: 'Phase 3',
    description:
      'Product search with a search engine kept in step with the database, Redis for hot reads, and the failure modes that come with both: stale data, invalidation and cache stampedes.',
    accent: 'violet',
    requires: ['mk-catalog'],
  },
  {
    id: 'mk-orders',
    title: 'Cart and orders',
    kicker: 'Phase 4',
    description:
      'Checkout that never oversells stock: transactions, isolation levels, optimistic and pessimistic locking, and idempotent requests so a retry never creates a second order.',
    accent: 'rose',
    requires: ['mk-catalog'],
  },
  {
    id: 'mk-payments',
    title: 'Payments',
    kicker: 'Phase 5',
    description:
      'Take money safely: money as integers, idempotency keys, a stub payment provider, signed webhooks, the saga that ties an order to a payment, and the outbox pattern that keeps the database and the messages consistent.',
    accent: 'lime',
    requires: ['mk-orders'],
  },
  {
    id: 'mk-events',
    title: 'Events and async work',
    kicker: 'Phase 6',
    description:
      'Order events drive email, stock and analytics: Kafka topics and consumer groups, delivery guarantees, retries with a dead-letter queue, and where a managed queue such as SQS fits instead.',
    accent: 'sky',
    requires: ['mk-payments'],
  },
  {
    id: 'mk-realtime',
    title: 'Realtime and files',
    kicker: 'Phase 7',
    description:
      'Live order tracking over server-sent events and WebSockets, product images through presigned uploads to object storage behind a CDN, and background jobs for the slow work.',
    accent: 'amber',
    requires: ['mk-events'],
  },
  {
    id: 'mk-scale',
    title: 'Scale and resilience',
    kicker: 'Phase 8',
    description:
      'Make it survive load and failure: rate limiting, timeouts and context cancellation, circuit breakers and bulkheads, worker pools, read replicas, sharding trade-offs, and a k6 load test read together with a pprof profile.',
    accent: 'teal',
    requires: ['mk-events'],
  },
  {
    id: 'mk-services',
    title: 'Splitting into services',
    kicker: 'Phase 9',
    description:
      'Extract payments and notifications on purpose: gRPC and protobuf contracts, an API gateway, service discovery, contract tests, and tenant isolation for many sellers.',
    accent: 'blue',
    requires: ['mk-scale'],
  },
  {
    id: 'mk-observe',
    title: 'Observability',
    kicker: 'Phase 10',
    description:
      'See what the system is doing: structured logs, metrics, distributed tracing with OpenTelemetry, dashboards in Grafana, SLOs, alerts that deserve a page, and the basics of being on call.',
    accent: 'violet',
    requires: ['mk-services'],
  },
  {
    id: 'mk-ship',
    title: 'Ship it',
    kicker: 'Phase 11',
    description:
      'Containers, Kubernetes, a CI/CD pipeline, Terraform on AWS, feature flags and a zero-downtime release, security hardening, an incident drill, and a final design review of what you built.',
    accent: 'rose',
    requires: ['mk-observe'],
  },
];
