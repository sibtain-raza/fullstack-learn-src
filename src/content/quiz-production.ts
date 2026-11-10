import type { QuizQuestion } from './types';
import { q } from './quiz-foundations';

export const quizProduction: Record<string, QuizQuestion[]> = {
  // ---------------------------------------------------------------- Production
  'security-jwt': [
    q(
      'Spot the bug',
      'A JWT is accepted after the user logs out. Why?',
      [
        'JWTs are valid until they expire unless the server tracks revocation',
        'JWTs are encrypted',
        'The signature is too long',
        'Logout deletes the database',
      ],
      0,
      'Stateless tokens cannot be recalled on their own. Use short lifetimes plus refresh tokens or a deny list.',
    ),
    q(
      'Which is better',
      'Why must the server verify the JWT signature and not just decode it?',
      [
        'Anyone can create or edit the payload, and only the signature proves who issued it',
        'Decoding is slow',
        'Signatures compress the token',
        'It is optional if the token looks right',
      ],
      0,
      'The payload is only base64. Trust comes from the verified signature and the checked claims (`exp`, `iss`, `aud`).',
    ),
    q(
      'Which is better',
      'Where is the right place to check that a user may view `/orders/43`?',
      [
        'On the server for every request, comparing the order owner with the caller',
        'Only by hiding the link in the UI',
        'In the browser',
        'Nowhere, the id is random',
      ],
      0,
      'Hiding UI is not security. This class of bug is broken access control, so authorise every object access.',
    ),
  ],
  caching: [
    q(
      'Which is better',
      'A very popular cache key expires and thousands of requests hit the database at once. What is this called?',
      ['A cache stampede', 'A deadlock', 'A phantom read', 'Garbage collection'],
      0,
      'Prevent it with request coalescing, jittered TTLs or refreshing before expiry.',
    ),
    q(
      'Fill the blank',
      'In the ______ pattern the application checks the cache, and on a miss reads the database and fills the cache.',
      ['cache-aside', 'write-behind', 'read-through proxy of the OS', 'sticky session'],
      0,
      'Cache-aside keeps the logic in the application and caches only what is requested.',
    ),
    q(
      'Which is better',
      'Which data is a poor fit for a long TTL cache?',
      [
        'An account balance that must be exact',
        'A product category list',
        'Static configuration',
        'A rendered public page',
      ],
      0,
      'Cache data that tolerates staleness. Exact, fast-changing values need care or no cache.',
    ),
  ],
  'messaging-kafka': [
    q(
      'Which is better',
      'Two consumers in the same group read a topic with four partitions. How is the work split?',
      [
        'Each partition is read by only one consumer in the group',
        'Both read every message',
        'Messages are copied between them',
        'One consumer sleeps forever',
      ],
      0,
      'A partition is assigned to exactly one consumer in a group, which is why partitions cap parallelism.',
    ),
    q(
      'Spot the bug',
      'A consumer crashes after processing a message but before committing the offset. What happens on restart?',
      [
        'The message is delivered again, so handlers must be idempotent',
        'The message is lost forever',
        'Kafka deletes the topic',
        'The offset resets to zero for everyone',
      ],
      0,
      'At-least-once delivery means duplicates are possible. Make processing idempotent.',
    ),
    q(
      'Which is better',
      'What should you choose as the message key to keep all events for one order in order?',
      [
        'The order id',
        'A random number',
        'The current time',
        'Nothing at all',
      ],
      0,
      'Messages with the same key go to the same partition, which preserves their order.',
    ),
  ],
  'message-brokers': [
    q(
      'Which is better',
      'A message keeps failing and blocks the queue. What is the standard remedy?',
      [
        'Retry with a limit, then move it to a dead-letter queue',
        'Retry forever immediately',
        'Delete the queue',
        'Restart the database',
      ],
      0,
      'A dead-letter queue parks poison messages so healthy traffic keeps flowing.',
    ),
    q(
      'Which is better',
      'You need tasks to be done once by any available worker. Which model fits?',
      [
        'A work queue with competing consumers',
        'A broadcast to everyone',
        'A cron job per worker',
        'An email list',
      ],
      0,
      'Competing consumers share a queue so each task is handled by one worker.',
    ),
    q(
      'Which is better',
      'Why make a queue consumer idempotent?',
      [
        'Redelivery can repeat a message, and the effect must not repeat',
        'To make it faster',
        'To save disk',
        'To avoid logging',
      ],
      0,
      'Most brokers guarantee at-least-once delivery, so duplicates must be harmless.',
    ),
  ],
  'search-engines': [
    q(
      'Which is better',
      'Why does search find "running" when you query "run"?',
      [
        'An analyser applies stemming when indexing and querying',
        'It guesses randomly',
        'The database is sorted',
        'The query is cached',
      ],
      0,
      'Analysers tokenise, lowercase and stem so related word forms match.',
    ),
    q(
      'Which is better',
      'A SQL `LIKE \'%word%\'` query is slow on a big table because…',
      [
        'A leading wildcard cannot use a normal index, so it scans',
        'SQL cannot search text',
        'The table is encrypted',
        'LIKE is deprecated',
      ],
      0,
      'A full-text engine uses an inverted index, which is built for this.',
    ),
    q(
      'Which is better',
      'How should data reach the search index?',
      [
        'Asynchronously from the source of truth, with a way to reindex',
        'Only by hand',
        'By making search the primary database',
        'Never',
      ],
      0,
      'Treat the index as a derived view that you can rebuild.',
    ),
  ],
  observability: [
    q(
      'Which is better',
      'Which signal tells you which service in a chain of calls added the latency?',
      ['Distributed traces', 'A total request counter', 'A CPU gauge', 'Git blame'],
      0,
      'Traces follow one request across services and show time spent in each span.',
    ),
    q(
      'Which is better',
      'Why add a correlation or trace id to every log line?',
      [
        'To find all logs for one request across services',
        'To shrink the log file',
        'To skip log levels',
        'To encrypt logs',
      ],
      0,
      'A shared id ties log lines together during an investigation.',
    ),
    q(
      'Which is better',
      'Which log practice is the best default in production?',
      [
        'Structured (JSON) logs with levels and no secrets',
        'Printing everything with `System.out`',
        'Logging full request bodies with passwords',
        'No logs at all',
      ],
      0,
      'Structured logs are searchable, and keeping secrets out avoids leaks.',
    ),
  ],
  'docker-deploy': [
    q(
      'Spot the bug',
      'The image rebuilds all dependencies on every small code change. How do you fix the Dockerfile?',
      [
        'Copy the build files and download dependencies in an earlier layer than the source',
        'Copy the source first',
        'Delete the cache',
        'Use a bigger server',
      ],
      0,
      'Layers are cached top-down. Put rarely changing steps first.',
      'FROM eclipse-temurin:21\nCOPY . .\nRUN ./mvnw package',
    ),
    q(
      'Which is better',
      'Why run the container as a non-root user?',
      [
        'It limits the damage if the process is compromised',
        'It speeds up startup',
        'It reduces the image size to zero',
        'It is required by Java',
      ],
      0,
      'Least privilege reduces what an attacker can do after a break-in.',
    ),
    q(
      'Which is better',
      'How does a rolling deploy avoid downtime?',
      [
        'New instances become ready before old ones are stopped',
        'Everything is stopped, then started',
        'Users are asked to retry',
        'DNS is deleted',
      ],
      0,
      'Readiness gates traffic so capacity stays available throughout.',
    ),
  ],
  'kubernetes-basics': [
    q(
      'Which is better',
      'What does a Service give a set of Pods?',
      [
        'A stable address and load balancing across them',
        'A bigger CPU',
        'A new image',
        'A database',
      ],
      0,
      'Pods come and go, while a Service provides a stable virtual address.',
    ),
    q(
      'Fill the blank',
      'Environment-specific, non-secret settings are usually stored in a ______.',
      ['ConfigMap', 'Dockerfile comment', 'Secret only', 'Node'],
      0,
      'ConfigMaps hold plain configuration. Secrets hold sensitive values.',
    ),
    q(
      'Which is better',
      'A Pod is repeatedly killed with `OOMKilled`. What is the likely cause?',
      [
        'The container exceeded its memory limit',
        'The image is too small',
        'DNS is slow',
        'The port is wrong',
      ],
      0,
      'Raise the limit or fix the memory use. Set the JVM heap relative to the container limit.',
    ),
  ],
  'ci-cd-pipelines': [
    q(
      'Which is better',
      'Which step belongs as early as possible in a pipeline?',
      [
        'Fast checks such as compile, lint and unit tests',
        'A manual approval for every commit',
        'The slowest end-to-end suite',
        'Production deploy',
      ],
      0,
      'Fail fast and cheaply so developers get feedback quickly.',
    ),
    q(
      'Which is better',
      'How should a CI job get a cloud deploy credential?',
      [
        'A short-lived credential or a repository secret, never committed',
        'Hard-coded in the workflow file',
        'Printed in the logs',
        'Stored in the README',
      ],
      0,
      'Secrets live in the CI secret store, and short-lived OIDC credentials are better still.',
    ),
    q(
      'Which is better',
      'Why keep the pipeline definition in the repository?',
      [
        'It is versioned, reviewed and reproducible with the code',
        'It runs faster',
        'It hides it from the team',
        'It avoids tests',
      ],
      0,
      'Pipeline-as-code can be reviewed like any other change.',
    ),
  ],

  // ---------------------------------------------------------------- Architecture
  'architecture-patterns': [
    q(
      'Which is better',
      'When do microservices start to pay off?',
      [
        'When independent teams need to deploy and scale parts separately',
        'On day one of every project',
        'When there is one developer',
        'When the app is small',
      ],
      0,
      'They trade simplicity for independence. The cost of distribution is real.',
    ),
    q(
      'Which is better',
      'What is a common hidden cost of splitting a monolith?',
      [
        'Network failures, distributed data and harder debugging',
        'Faster builds only',
        'Fewer deployments',
        'No more tests',
      ],
      0,
      'Calls that were method calls become network calls that can fail or be slow.',
    ),
    q(
      'Which is better',
      'Which twelve-factor idea applies to logs?',
      [
        'Treat them as an event stream written to stdout',
        'Write them to a file inside the container forever',
        'Email them to the team',
        'Store them in the database',
      ],
      0,
      'The platform collects stdout, so the app does not manage log files.',
    ),
  ],
  'building-for-scale': [
    q(
      'Which is better',
      'A burst of traffic arrives but the work can be done a little later. What helps?',
      [
        'Put it on a queue and process at a steady rate',
        'Reject every request',
        'Process all of it at once',
        'Turn off the database',
      ],
      0,
      'Load levelling smooths spikes by decoupling arrival from processing.',
    ),
    q(
      'Which is better',
      'What does graceful degradation mean?',
      [
        'Serving a reduced but working experience when a dependency fails',
        'Crashing quietly',
        'Retrying forever',
        'Hiding errors from logs',
      ],
      0,
      'For example show cached or default recommendations when the ranking service is down.',
    ),
    q(
      'Which is better',
      'Which header tells a throttled client when to retry?',
      ['`Retry-After`', '`Content-Length`', '`ETag`', '`Host`'],
      0,
      'A 429 response with `Retry-After` lets well-behaved clients back off.',
    ),
  ],
};
