export interface CoverageTopic {
  topic: string;
  /** Lesson ids that teach it. Empty means not covered. */
  lessons: string[];
  note?: string;
}

export interface CoverageGroup {
  title: string;
  topics: CoverageTopic[];
}

/** roadmap.sh/backend, in the order the roadmap presents it. */
export const roadmapCoverage: CoverageGroup[] = [
  {
    title: 'Internet',
    topics: [
      { topic: 'How does the internet work?', lessons: ['http-web', 'internet-dns-hosting'] },
      { topic: 'What is HTTP?', lessons: ['http-web'] },
      { topic: 'What is a domain name?', lessons: ['internet-dns-hosting'] },
      { topic: 'What is hosting?', lessons: ['internet-dns-hosting'] },
      { topic: 'DNS and how it works', lessons: ['internet-dns-hosting'] },
      { topic: 'Browsers and how they work', lessons: ['internet-dns-hosting'] },
    ],
  },
  {
    title: 'Frontend basics',
    topics: [
      {
        topic: 'HTML, CSS, JavaScript',
        lessons: ['frontend-to-backend'],
        note: 'Assumed knowledge. The bridge lesson maps it onto the backend.',
      },
    ],
  },
  {
    title: 'Pick a backend language',
    topics: [
      {
        topic: 'Java',
        lessons: [
          'jvm-toolchain',
          'types-control-flow',
          'oop-interfaces',
          'collections-generics',
          'exceptions-resources',
          'streams-lambdas',
          'java-time',
          'concurrency',
          'jvm-memory-gc',
        ],
      },
      { topic: 'Build tools and project structure', lessons: ['maven-gradle', 'project-structure'] },
      { topic: 'Framework: Spring Boot', lessons: ['first-spring-app', 'di-ioc', 'rest-api', 'validation-errors', 'config-profiles', 'spring-http-clients', 'spring-background-jobs'] },
      {
        topic: 'JavaScript, Python, Go, Ruby, C#, Rust, PHP',
        lessons: [],
        note: 'This course teaches Java. The concepts transfer; the syntax does not.',
      },
    ],
  },
  {
    title: 'Version control and repo hosting',
    topics: [
      { topic: 'Git', lessons: ['terminal-git'] },
      { topic: 'GitHub, GitLab', lessons: ['terminal-git', 'ci-cd-pipelines'] },
    ],
  },
  {
    title: 'Relational databases',
    topics: [
      {
        topic: 'PostgreSQL, MySQL, MariaDB, SQLite',
        lessons: ['sql-indexes'],
        note: 'Examples use PostgreSQL; the ideas carry over to the others.',
      },
      { topic: 'MS SQL, Oracle', lessons: [], note: 'Vendor specifics are not covered.' },
      { topic: 'Normalization', lessons: ['sql-indexes'] },
      { topic: 'Database indexes', lessons: ['sql-indexes'] },
      { topic: 'ORMs', lessons: ['entity-mapping', 'jpa-n-plus-one'] },
      { topic: 'N+1 problem', lessons: ['jpa-n-plus-one'] },
      { topic: 'Transactions and ACID', lessons: ['transactions'] },
      { topic: 'Migrations', lessons: ['migrations'] },
      { topic: 'Profiling performance', lessons: ['sql-indexes', 'jvm-memory-gc', 'connection-pools'] },
      { topic: 'Failure modes', lessons: ['building-for-scale', 'resilience', 'spring-http-clients'] },
      { topic: 'Data replication', lessons: ['scaling-databases', 'consistency'] },
      { topic: 'Sharding strategies', lessons: ['scaling-databases', 'partitioning-idempotency'] },
      { topic: 'CAP theorem', lessons: ['consistency', 'sd-fundamentals'] },
    ],
  },
  {
    title: 'Learn about APIs',
    topics: [
      { topic: 'REST', lessons: ['rest-api', 'api-styles'] },
      { topic: 'JSON APIs', lessons: ['rest-api', 'validation-errors'] },
      { topic: 'SOAP, gRPC, GraphQL', lessons: ['api-styles'] },
      { topic: 'Open API specs', lessons: ['api-styles'] },
      { topic: 'Authentication: basic, token, cookie', lessons: ['auth-methods'] },
      { topic: 'JWT', lessons: ['security-jwt', 'auth-methods', 'aws-cognito-spring'] },
      { topic: 'OAuth, OpenID, SAML', lessons: ['auth-methods', 'aws-cognito-auth'] },
    ],
  },
  {
    title: 'Caching',
    topics: [
      { topic: 'Redis', lessons: ['caching', 'aws-elasticache-redis'] },
      { topic: 'Memcached', lessons: ['caching', 'cache-patterns'], note: 'Same patterns as Redis for simple caching.' },
      { topic: 'HTTP caching and CDN', lessons: ['sd-edge-layer', 'web-servers-proxies'] },
      { topic: 'Caching strategies', lessons: ['cache-patterns'] },
    ],
  },
  {
    title: 'Web servers',
    topics: [
      { topic: 'Nginx, Caddy', lessons: ['web-servers-proxies'] },
      { topic: 'Apache, MS IIS', lessons: ['web-servers-proxies'], note: 'Same role; configuration differs.' },
    ],
  },
  {
    title: 'Web security',
    topics: [
      { topic: 'MD5, SHA, scrypt, bcrypt', lessons: ['web-security'] },
      { topic: 'HTTPS, SSL/TLS', lessons: ['web-security'] },
      { topic: 'CORS, CSP', lessons: ['web-security'] },
      { topic: 'OWASP risks', lessons: ['web-security'] },
      { topic: 'Server security', lessons: ['web-security', 'aws-iam'] },
    ],
  },
  {
    title: 'Testing',
    topics: [
      { topic: 'Unit testing', lessons: ['unit-junit', 'mockmvc-slices'] },
      { topic: 'Integration testing', lessons: ['integration-testcontainers'] },
      { topic: 'Functional / end-to-end testing', lessons: ['test-strategy'] },
    ],
  },
  {
    title: 'CI / CD',
    topics: [{ topic: 'CI/CD pipelines', lessons: ['ci-cd-pipelines', 'docker-deploy'] }],
  },
  {
    title: 'Architectural patterns',
    topics: [
      { topic: 'Monolith, microservices, SOA, serverless', lessons: ['architecture-patterns', 'aws-lambda-api-gateway'] },
      { topic: 'Service mesh, twelve-factor apps', lessons: ['architecture-patterns'] },
    ],
  },
  {
    title: 'Containerization',
    topics: [
      { topic: 'Docker', lessons: ['docker-deploy'] },
      { topic: 'Kubernetes', lessons: ['kubernetes-basics'] },
      { topic: 'LXC', lessons: [], note: 'Mentioned by the roadmap; Docker covers the same ideas.' },
    ],
  },
  {
    title: 'Message brokers',
    topics: [
      { topic: 'Kafka', lessons: ['messaging-kafka', 'kafka-delivery', 'aws-msk-kafka'] },
      { topic: 'RabbitMQ', lessons: ['message-brokers'] },
      { topic: 'Managed queues and topics on AWS (SQS, SNS)', lessons: ['aws-sqs-dlq', 'aws-sns-fanout'] },
    ],
  },
  {
    title: 'Search engines',
    topics: [{ topic: 'Elasticsearch, Solr', lessons: ['search-engines'] }],
  },
  {
    title: 'Real-time data',
    topics: [{ topic: 'WebSockets, server-sent events, long and short polling', lessons: ['realtime-data'] }],
  },
  {
    title: 'Scaling databases and NoSQL',
    topics: [
      { topic: 'Scaling databases', lessons: ['scaling-databases', 'connection-pools'] },
      { topic: 'NoSQL: Redis, MongoDB, DynamoDB, Cassandra, Neo4j and others', lessons: ['nosql-databases', 'aws-dynamodb'] },
    ],
  },
  {
    title: 'Building for scale',
    topics: [
      { topic: 'Graceful degradation, throttling, load shifting', lessons: ['building-for-scale'] },
      { topic: 'Backpressure', lessons: ['message-brokers', 'async-communication'] },
      { topic: 'Circuit breaker', lessons: ['resilience', 'building-for-scale'] },
      { topic: 'Observability: instrumentation, monitoring, telemetry', lessons: ['observability', 'aws-cloudwatch', 'aws-grafana'] },
    ],
  },
  {
    title: 'AI for backend developers',
    topics: [
      { topic: 'How LLMs work, embeddings, vectors, RAG', lessons: ['llm-basics-rag'] },
      { topic: 'AI vs traditional coding', lessons: ['llm-basics-rag', 'ai-assisted-coding'] },
      { topic: 'AI-assisted coding, prompting, code review', lessons: ['ai-assisted-coding'] },
      { topic: 'Agents, MCP, skills', lessons: ['agents-mcp'] },
      { topic: 'Integration: streaming, structured outputs, function calling', lessons: ['llm-api-spring'] },
    ],
  },
];

/** donnemartin/system-design-primer, in the order of its index. */
export const primerCoverage: CoverageGroup[] = [
  {
    title: 'Foundations',
    topics: [
      { topic: 'Performance vs scalability', lessons: ['sd-fundamentals'] },
      { topic: 'Latency vs throughput', lessons: ['sd-fundamentals'] },
      { topic: 'Availability vs consistency, CAP theorem', lessons: ['consistency'] },
      { topic: 'Consistency patterns: weak, eventual, strong', lessons: ['consistency'] },
      { topic: 'Availability patterns: fail-over, replication, nines', lessons: ['sd-fundamentals'] },
    ],
  },
  {
    title: 'Network and edge',
    topics: [
      { topic: 'Domain name system', lessons: ['internet-dns-hosting', 'sd-edge-layer'] },
      { topic: 'Content delivery network: push and pull', lessons: ['sd-edge-layer'] },
      { topic: 'Load balancer: layer 4 and 7, horizontal scaling', lessons: ['sd-edge-layer', 'scaling-load-balancing'] },
      { topic: 'Reverse proxy', lessons: ['web-servers-proxies', 'sd-edge-layer'] },
    ],
  },
  {
    title: 'Application layer',
    topics: [{ topic: 'Microservices and service discovery', lessons: ['architecture-patterns'] }],
  },
  {
    title: 'Database',
    topics: [
      { topic: 'Replication, federation, sharding, denormalization', lessons: ['scaling-databases'] },
      { topic: 'SQL tuning', lessons: ['scaling-databases', 'sql-indexes'] },
      { topic: 'NoSQL: key-value, document, wide column, graph', lessons: ['nosql-databases'] },
      { topic: 'SQL or NoSQL', lessons: ['nosql-databases'] },
    ],
  },
  {
    title: 'Cache',
    topics: [
      { topic: 'Where to cache: client, CDN, server, database, application', lessons: ['cache-patterns'] },
      { topic: 'Cache-aside, write-through, write-behind, refresh-ahead', lessons: ['cache-patterns', 'caching'] },
    ],
  },
  {
    title: 'Asynchronism and communication',
    topics: [
      { topic: 'Message queues, task queues, back pressure', lessons: ['async-communication', 'message-brokers'] },
      { topic: 'TCP and UDP', lessons: ['async-communication'] },
      { topic: 'RPC and REST', lessons: ['async-communication', 'api-styles'] },
    ],
  },
  {
    title: 'Security and appendix',
    topics: [
      { topic: 'Security', lessons: ['web-security', 'security-jwt'] },
      { topic: 'Powers of two, latency numbers every programmer should know', lessons: ['sd-interview-method'] },
      { topic: 'How to approach a system design interview question', lessons: ['sd-interview-method'] },
    ],
  },
  {
    title: 'System design interview questions',
    topics: [
      { topic: 'Pastebin.com (or Bit.ly)', lessons: ['design-pastebin', 'design-url-shortener'] },
      { topic: 'Twitter timeline and search', lessons: ['design-twitter-timeline'] },
      { topic: 'Web crawler', lessons: ['design-web-crawler'] },
      { topic: 'Mint.com', lessons: ['design-mint'] },
      { topic: 'Data structures for a social network', lessons: ['design-social-graph'] },
      { topic: 'Key-value store for a search engine', lessons: ['design-query-cache'] },
      { topic: 'Amazon sales rank by category', lessons: ['design-sales-rank'] },
      { topic: 'Scale to millions of users on AWS', lessons: ['design-scale-aws', 'aws-s3', 'aws-iam', 'aws-lambda-api-gateway'] },
    ],
  },
  {
    title: 'Object-oriented design questions',
    topics: [
      { topic: 'LRU cache', lessons: ['ood-lru-cache'] },
      { topic: 'Parking lot', lessons: ['ood-lru-cache'] },
      { topic: 'Hash map, call center, deck of cards, chat server', lessons: [], note: 'Same method as the covered examples; practise them yourself.' },
    ],
  },
];
