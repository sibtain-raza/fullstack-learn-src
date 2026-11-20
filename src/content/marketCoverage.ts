import type { CoverageGroup } from './coverage';

/**
 * roadmap.sh/backend, mapped to the Marketplace lessons. Same sections and order as the Backend path's table,
 * so a learner can compare. A topic with no lessons is shown as not covered, with the reason in the note.
 */
export const marketRoadmapCoverage: CoverageGroup[] = [
  {
    title: 'Internet',
    topics: [
      { topic: 'How does the internet work?', lessons: ['mk-internet-dns-http'] },
      { topic: 'What is HTTP?', lessons: ['mk-internet-dns-http', 'mk-http-server-chi'] },
      { topic: 'What is a domain name?', lessons: ['mk-internet-dns-http'] },
      { topic: 'What is hosting?', lessons: ['mk-internet-dns-http', 'mk-nginx-reverse-proxy'] },
      { topic: 'DNS and how it works', lessons: ['mk-internet-dns-http'] },
      { topic: 'Browsers and how they work', lessons: ['mk-internet-dns-http'], note: 'The request path up to the server; rendering is the frontend path.' },
    ],
  },
  {
    title: 'Frontend basics',
    topics: [{ topic: 'HTML, CSS, JavaScript', lessons: [], note: 'Assumed knowledge. The Frontend path teaches it.' }],
  },
  {
    title: 'Pick a backend language',
    topics: [
      { topic: 'Go', lessons: ['mk-go-layout-modules', 'mk-http-server-chi', 'mk-concurrency-goroutines'] },
      { topic: 'Build tools and project structure', lessons: ['mk-go-layout-modules', 'mk-config-shutdown-ci'] },
      { topic: 'Other languages and frameworks', lessons: [], note: 'This path uses Go only; the ideas carry over.' },
    ],
  },
  {
    title: 'Version control and repo hosting',
    topics: [
      { topic: 'Git', lessons: ['mk-git-workflow'] },
      { topic: 'GitHub, GitLab', lessons: ['mk-git-workflow', 'mk-cicd-pipeline'] },
    ],
  },
  {
    title: 'Relational databases',
    topics: [
      { topic: 'PostgreSQL', lessons: ['mk-schema-migrations', 'mk-pgx-queries'] },
      { topic: 'MS SQL, Oracle, MySQL', lessons: [], note: 'Vendor specifics are not covered.' },
      { topic: 'Normalization', lessons: ['mk-normalization-acid'] },
      { topic: 'Database indexes and query plans', lessons: ['mk-pagination-query-plans'] },
      { topic: 'ORMs', lessons: [], note: 'The project uses pgx with hand-written SQL; the trade-off is discussed in the queries lesson.' },
      { topic: 'N+1 problem', lessons: ['mk-pagination-query-plans', 'mk-graphql-soap'] },
      { topic: 'Transactions and ACID', lessons: ['mk-normalization-acid', 'mk-transactions-oversell', 'mk-locking-isolation'] },
      { topic: 'Migrations', lessons: ['mk-schema-migrations'] },
      { topic: 'Failure modes', lessons: ['mk-timeouts-breakers', 'mk-incident-drill-review'] },
      { topic: 'Data replication', lessons: ['mk-replicas-sharding'] },
      { topic: 'Sharding strategies', lessons: ['mk-replicas-sharding'] },
      { topic: 'CAP theorem', lessons: ['mk-nosql-cap'] },
    ],
  },
  {
    title: 'Learn about APIs',
    topics: [
      { topic: 'REST and JSON APIs', lessons: ['mk-rest-validation-openapi'] },
      { topic: 'Open API specs', lessons: ['mk-rest-validation-openapi', 'mk-contract-tests'] },
      { topic: 'GraphQL and SOAP', lessons: ['mk-graphql-soap'] },
      { topic: 'gRPC', lessons: ['mk-grpc-protobuf'] },
      { topic: 'Authentication: basic, token, cookie', lessons: ['mk-sessions-vs-jwt', 'mk-auth-middleware-rbac'] },
      { topic: 'JWT', lessons: ['mk-sessions-vs-jwt'] },
      { topic: 'OAuth and OpenID', lessons: ['mk-oauth-oidc'] },
      { topic: 'SAML and enterprise SSO', lessons: [], note: 'Mentioned only; OAuth 2 and OpenID Connect are covered.' },
      { topic: 'Password hashing', lessons: ['mk-password-hashing'] },
    ],
  },
  {
    title: 'Caching',
    topics: [
      { topic: 'Redis', lessons: ['mk-redis-cache-aside', 'mk-cache-stampede'] },
      { topic: 'Memcached', lessons: [], note: 'Same patterns as Redis; not built.' },
      { topic: 'HTTP caching and CDN', lessons: ['mk-nginx-reverse-proxy', 'mk-presigned-uploads'] },
      { topic: 'Caching strategies', lessons: ['mk-redis-cache-aside', 'mk-cache-stampede'] },
    ],
  },
  {
    title: 'Web servers',
    topics: [
      { topic: 'Nginx', lessons: ['mk-nginx-reverse-proxy'] },
      { topic: 'Caddy, Apache, MS IIS', lessons: [], note: 'Same role as nginx; configuration differs.' },
    ],
  },
  {
    title: 'Web security',
    topics: [
      { topic: 'Hashing: bcrypt, scrypt, argon2', lessons: ['mk-password-hashing'] },
      { topic: 'HTTPS, SSL/TLS', lessons: ['mk-internet-dns-http', 'mk-nginx-reverse-proxy', 'mk-mtls-service-mesh'] },
      { topic: 'CORS, CSP and security headers', lessons: ['mk-security-hardening'] },
      { topic: 'OWASP risks and SSRF', lessons: ['mk-security-hardening', 'mk-webhooks-signatures'] },
      { topic: 'Service-to-service identity', lessons: ['mk-mtls-service-mesh', 'mk-gateway-discovery'] },
    ],
  },
  {
    title: 'Testing',
    topics: [
      { topic: 'Unit testing', lessons: ['mk-requirements-domain', 'mk-ddd-patterns'], note: 'Tests are written in every lesson, with the race detector.' },
      { topic: 'Integration testing', lessons: ['mk-transactions-oversell', 'mk-outbox'], note: 'Against real PostgreSQL, Redis and Kafka.' },
      { topic: 'Contract and end-to-end testing', lessons: ['mk-contract-tests', 'mk-incident-drill-review'] },
    ],
  },
  {
    title: 'CI / CD',
    topics: [{ topic: 'CI/CD pipelines', lessons: ['mk-config-shutdown-ci', 'mk-cicd-pipeline'] }],
  },
  {
    title: 'Architectural patterns',
    topics: [
      { topic: 'Monolith and microservices', lessons: ['mk-requirements-domain', 'mk-gateway-discovery', 'mk-multitenancy'] },
      { topic: 'Domain-driven design and design patterns', lessons: ['mk-ddd-patterns'] },
      { topic: 'CQRS and event sourcing', lessons: ['mk-event-sourcing-cqrs'] },
      { topic: 'Serverless', lessons: ['mk-serverless-lambda'] },
      { topic: 'Service mesh', lessons: ['mk-mtls-service-mesh'], note: 'The mechanism is built; no mesh is installed.' },
      { topic: 'Twelve-factor apps', lessons: ['mk-config-shutdown-ci'] },
    ],
  },
  {
    title: 'Containerization and infrastructure',
    topics: [
      { topic: 'Docker', lessons: ['mk-container-images'] },
      { topic: 'Kubernetes', lessons: ['mk-kubernetes-rollout'] },
      { topic: 'Infrastructure as code', lessons: ['mk-terraform-aws'], note: 'Written and policy-tested, never applied.' },
      { topic: 'Feature flags and releases', lessons: ['mk-feature-flags-release'] },
    ],
  },
  {
    title: 'Message brokers',
    topics: [
      { topic: 'Kafka', lessons: ['mk-kafka-basics', 'mk-consumers-groups', 'mk-retries-dlq'] },
      { topic: 'RabbitMQ', lessons: ['mk-rabbitmq-amqp'] },
      { topic: 'SQS and SNS', lessons: ['mk-queues-sqs'] },
      { topic: 'Outbox and sagas', lessons: ['mk-outbox', 'mk-order-saga'] },
    ],
  },
  {
    title: 'Search engines',
    topics: [{ topic: 'Search indexes and keeping them in sync', lessons: ['mk-search-index', 'mk-search-sync'] }],
  },
  {
    title: 'Real-time data',
    topics: [{ topic: 'WebSockets, server-sent events, polling', lessons: ['mk-sse-websocket'] }],
  },
  {
    title: 'Scaling and NoSQL',
    topics: [
      { topic: 'NoSQL: MongoDB, document stores', lessons: ['mk-nosql-cap'] },
      { topic: 'Cassandra, Neo4j, DynamoDB', lessons: [], note: 'Named as families in the NoSQL lesson; not built.' },
      { topic: 'Load balancing', lessons: ['mk-nginx-reverse-proxy'] },
      { topic: 'Rate limiting and throttling', lessons: ['mk-rate-limiting'] },
      { topic: 'Circuit breaker and bulkheads', lessons: ['mk-timeouts-breakers'] },
      { topic: 'Concurrency and load testing', lessons: ['mk-concurrency-goroutines', 'mk-load-testing-pprof'] },
      { topic: 'Background jobs and file uploads', lessons: ['mk-background-jobs', 'mk-presigned-uploads'] },
      { topic: 'Idempotency and payments', lessons: ['mk-idempotent-checkout', 'mk-money-psp'] },
    ],
  },
  {
    title: 'Observability and operations',
    topics: [
      { topic: 'Logs and metrics', lessons: ['mk-logs-metrics'] },
      { topic: 'Distributed tracing', lessons: ['mk-tracing-otel'] },
      { topic: 'SLOs, alerts and incident response', lessons: ['mk-slos-alerts', 'mk-incident-drill-review'] },
    ],
  },
];
