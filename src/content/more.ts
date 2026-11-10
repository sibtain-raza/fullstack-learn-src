import type { ExtraLesson } from './extra';

/** Lessons added to align with roadmap.sh/backend and the system design primer. */
export const moreLessons: ExtraLesson[] = [
  // --------------------------------------------------------- Start: DNS and hosting
  {
    trackId: 'start',
    after: 'http-web',
    lesson: {
      id: 'internet-dns-hosting',
      title: 'DNS, hosting and where the browser fits',
      minutes: 16,
      level: 'Beginner',
      summary:
        'How a name becomes an address, which DNS record does what, the hosting options from a VM to serverless, and the browser behaviours that surface as backend bugs.',
      objectives: [
        'Trace a DNS lookup and read A, CNAME, MX and TXT records',
        'Choose between a VM, a platform service, containers and serverless',
        'Explain which errors come from the browser rather than your server',
      ],
      sections: [
        {
          heading: 'Names to addresses',
          paragraphs: [
            'A domain name is a human label; the network needs an IP address. **DNS** is the distributed directory that maps one to the other. Your machine asks a recursive resolver, which asks a root server, then the top-level-domain server (`.com`), then the domain\'s authoritative server, and caches the answer for the record\'s **TTL**.',
            'Records carry different information. `A` and `AAAA` map a name to an IPv4 or IPv6 address. `CNAME` makes one name an alias of another. `MX` says where mail goes, `TXT` holds free-form proofs such as domain verification and SPF, and `NS` names the authoritative servers.',
            'DNS has costs worth knowing. Every first lookup adds latency, so reuse connections. Caches mean a change is not instant: lower the TTL a day before a migration, then raise it again. And because everything depends on it, DNS is a popular DDoS target and a single point of failure unless you use a provider with many servers.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `dig +short api.example.com A          # the address(es) the name resolves to
dig +short example.com MX             # mail servers
dig api.example.com +trace            # follow root -> TLD -> authoritative
dig api.example.com | grep -A1 ANSWER # the number before IN is the remaining TTL`,
            },
          ],
        },
        {
          heading: 'Where your code runs',
          paragraphs: [
            'Three things are easy to confuse: the **registrar** (where you bought the name), the **DNS host** (who answers queries for it) and the **hosting** (where your server runs). They can be three different companies. Moving one does not move the others.',
            'Hosting is a ladder of how much you manage. A **virtual machine** gives you a whole OS to patch. A **platform service** (PaaS) runs your jar or container and handles scaling and TLS. **Containers on an orchestrator** give control and portability at the price of operating the cluster. **Serverless** runs functions per request and scales to zero, with cold starts and execution limits.',
            'Pick the smallest amount of infrastructure you can operate well. A single platform service with a managed database beats a Kubernetes cluster nobody on the team understands.',
          ],
        },
        {
          heading: 'The browser is a client with opinions',
          paragraphs: [
            'A browser fetches HTML, then the scripts and styles it references, runs the scripts, and applies security rules your server never sees. The **same-origin policy** stops a page from reading responses from another origin unless that server opts in with CORS headers.',
            'That is why a "CORS error" is raised by the browser, not by your API: `curl` works and the page fails. It is also why cookies, cache headers and redirects behave differently in a browser than in a script. When something works in `curl` but not in the UI, suspect a browser rule first.',
          ],
          callout: {
            tone: 'tip',
            title: 'Read the Network tab',
            body: 'The browser developer tools show every request, its headers, timing and whether it was served from cache. It is the front-end counterpart of `curl -i` and the fastest way to see what the server actually received.',
          },
        },
      ],
      quiz: [
        {
          question: 'What does a CNAME record do?',
          options: [
            'Maps a name to an IPv4 address',
            'Makes one name an alias of another name',
            'Routes email',
            'Stores the TLS certificate',
          ],
          answer: 1,
          explanation:
            'A CNAME points a name at another name, which is then resolved further. A and AAAA are the records that hold addresses.',
        },
        {
          question: 'Why lower a record\'s TTL before migrating a server?',
          options: [
            'It makes the new server faster',
            'Resolvers cache the old answer for the TTL, so a short TTL makes clients pick up the change sooner',
            'It encrypts DNS traffic',
            'The registrar requires it',
          ],
          answer: 1,
          explanation:
            'Cached answers live until the TTL expires. Shortening it in advance bounds how long clients keep using the old address.',
        },
      ],
      takeaways: [
        'DNS maps names to addresses through a cached, hierarchical lookup; TTL controls how fast changes spread.',
        'Registrar, DNS host and hosting are separate roles; choose the least infrastructure you can run well.',
        'CORS and cookie problems are browser rules: check the Network tab before blaming the server.',
      ],
      exercises: [
        {
          title: 'Trace a real lookup',
          prompt:
            'Pick any site you use. With `dig`, find its **A record and TTL**, its **MX servers**, and the **name servers** that answer for it. Then say what you would change, and when, if you were moving it to a new IP address.',
          starter: {
            lang: 'bash',
            file: 'terminal',
            code: `dig +noall +answer example.com A
dig +short example.com MX
dig +short example.com NS`,
          },
          hints: [
            'In the answer section the number after the name is the TTL in seconds.',
            'NS records name the authoritative servers; those are the ones that must be updated.',
            'A safe migration lowers the TTL first, waits one old TTL, switches the record, then raises the TTL.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'plan',
              code: `1. Note the current A record TTL (say 3600 s).
2. Lower the TTL to 60 s, then wait at least the OLD TTL (1 hour) so caches expire.
3. Start the new server and verify it works by its IP.
4. Change the A record to the new IP. Clients move within about a minute.
5. Watch traffic on both servers, then raise the TTL again (e.g. 3600 s).`,
            },
          ],
          explanation:
            'Waiting one full old TTL is the step people skip. Until it passes, some resolvers still hold the long TTL and would not see your short one.',
        },
      ],
    },
  },

  // ------------------------------------------------------------- Data: NoSQL
  {
    trackId: 'data',
    after: 'transactions',
    lesson: {
      id: 'nosql-databases',
      title: 'NoSQL: key-value, document, wide-column and graph',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'The four NoSQL families, what each is good at, how to model from your queries instead of your entities, and an honest way to decide between SQL and NoSQL.',
      objectives: [
        'Name the four NoSQL families and a typical product for each',
        'Model data from access patterns rather than normal forms',
        'Decide between SQL and NoSQL with explicit trade-offs',
      ],
      sections: [
        {
          heading: 'Four families, four access patterns',
          paragraphs: [
            '**Key-value** stores (Redis, DynamoDB) look a value up by key in constant time: sessions, counters, caches. **Document** stores (MongoDB, CouchDB) keep a JSON-like document you can read and write whole: catalogs, content, user profiles. **Wide-column** stores (Cassandra, ScyllaDB) spread huge write-heavy tables across many nodes, queried by partition key: time series, messages, event logs. **Graph** databases (Neo4j, Neptune) store relationships as first-class data for traversals: recommendations, fraud rings, social networks.',
            'There are specialists too: time-series databases (InfluxDB, TimescaleDB) for metrics, and columnar analytics engines (ClickHouse) for fast aggregation over billions of rows. None replaces your transactional database; each answers a question that database is poor at.',
            'The common thread is that you design around **queries**. A relational schema starts from entities and normalises; a Cassandra table starts from "show me the latest messages in this conversation" and is shaped to answer exactly that, even if it duplicates data.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderDoc.java',
              code: `@Document("orders")
record OrderDoc(@Id String id, String customerId, Instant createdAt, List<Line> lines) {
    record Line(String sku, int qty, long cents) {}
}

interface OrderDocRepository extends MongoRepository<OrderDoc, String> {
    List<OrderDoc> findByCustomerIdOrderByCreatedAtDesc(String customerId);
}`,
            },
            {
              lang: 'sql',
              file: 'orders_by_customer.cql',
              code: `-- One table per query. Partition key = customer, rows sorted newest first.
CREATE TABLE orders_by_customer (
    customer_id uuid,
    created_at  timestamp,
    order_id    uuid,
    total_cents bigint,
    PRIMARY KEY ((customer_id), created_at, order_id)
) WITH CLUSTERING ORDER BY (created_at DESC, order_id ASC);`,
            },
          ],
        },
        {
          heading: 'SQL or NoSQL?',
          paragraphs: [
            'Start with a relational database. It gives you joins, constraints, transactions and ad-hoc queries, and one well-run PostgreSQL handles far more load than most products ever see. Reach for NoSQL when a specific need is clear: a flexible or document-shaped schema, very high write throughput, massive scale, simple key-based access, or graph traversals.',
            'Know what you trade. Many NoSQL systems give up cross-entity transactions and ad-hoc joins, offer eventual consistency, and push duplication onto you: when a product name changes you update every copy. This is the **BASE** side of the trade (basically available, soft state, eventually consistent) against ACID.',
            'Mixing is normal. A common shape is PostgreSQL as the system of record, Redis for caching and rate limits, and a search or analytics store fed from it. Keep one source of truth and treat the rest as derived.',
          ],
          callout: {
            tone: 'warn',
            title: '"Schemaless" is not "no schema"',
            body: 'The schema moves into your code. Every reader must cope with every shape that was ever written, so version your documents and migrate them deliberately.',
          },
        },
      ],
      quiz: [
        {
          question: 'How do you start designing a Cassandra table?',
          options: [
            'Normalise the entities to third normal form',
            'List the queries it must answer, then choose the partition and clustering keys to serve them',
            'Add a foreign key for every relationship',
            'Pick the column types first',
          ],
          answer: 1,
          explanation:
            'Wide-column stores are query-first. The partition key decides where data lives and the clustering key decides its order within the partition.',
        },
        {
          question: 'Which is a common cost of choosing a document or wide-column store?',
          options: [
            'No way to store JSON',
            'Weaker joins and cross-entity transactions, with duplicated data you must keep consistent',
            'It cannot scale horizontally',
            'It cannot be backed up',
          ],
          answer: 1,
          explanation:
            'You gain scale and flexibility but usually give up ad-hoc joins and multi-entity transactions, and you own the consistency of any copies.',
        },
      ],
      takeaways: [
        'Key-value, document, wide-column and graph stores each fit a distinct access pattern.',
        'Model from the queries you must answer; duplication is expected and must be managed.',
        'Default to a relational database and add NoSQL for a named need, keeping one source of truth.',
      ],
      exercises: [
        {
          title: 'Model chat messages',
          prompt:
            'You store chat messages. The main query is "the latest 50 messages in a conversation". Write a Cassandra-style table that answers it in one partition read. Say why `user_id` alone would be a poor partition key and what could go wrong with one giant conversation.',
          starter: {
            lang: 'sql',
            file: 'messages.cql',
            code: `CREATE TABLE messages_by_conversation (
    -- TODO
);`,
          },
          hints: [
            'The partition key must appear in the query\'s equality filter: which id is that?',
            'Clustering columns decide the order inside the partition.',
            'A partition that grows without bound becomes a hot, oversized partition.',
          ],
          solution: [
            {
              lang: 'sql',
              file: 'messages.cql',
              code: `CREATE TABLE messages_by_conversation (
    conversation_id uuid,
    bucket          text,        -- e.g. '2026-11' to cap partition size
    sent_at         timestamp,
    message_id      uuid,
    sender_id       uuid,
    body            text,
    PRIMARY KEY ((conversation_id, bucket), sent_at, message_id)
) WITH CLUSTERING ORDER BY (sent_at DESC, message_id ASC);

-- SELECT * FROM messages_by_conversation
--   WHERE conversation_id = ? AND bucket = '2026-11' LIMIT 50;`,
            },
          ],
          explanation:
            'user_id would scatter one conversation across many partitions and need a fan-out read. Keying by conversation keeps the answer in one place; the time bucket stops a very busy conversation from becoming one unbounded partition.',
        },
      ],
    },
  },

  // --------------------------------------------------- Data: scaling databases
  {
    trackId: 'data',
    after: 'nosql-databases',
    lesson: {
      id: 'scaling-databases',
      title: 'Scaling databases: replicas, sharding and SQL tuning',
      minutes: 26,
      level: 'Advanced',
      summary:
        'Read replicas, federation, sharding and denormalization, with the tuning checklist to run before any of them: the order in which to reach for each tool.',
      objectives: [
        'Order the scaling tools from cheapest to most disruptive',
        'Route read traffic to replicas and handle replication lag',
        'Apply SQL tuning and partitioning before sharding',
      ],
      sections: [
        {
          heading: 'Tune first, then scale out',
          paragraphs: [
            'Most "database is slow" problems are fixed without new hardware. Tighten the schema (correct types, `NOT NULL`, sensible lengths), add the indexes your queries need, avoid expensive joins and `SELECT *`, paginate with a key instead of a huge offset, and cache hot reads. Measure with `EXPLAIN ANALYZE` after each change.',
            'Only when a single well-tuned primary is not enough do you scale out, in roughly this order: **read replicas**, then **partitioning** within one database, then **federation** (split databases by function), and last **sharding** (split one table across servers). Each step adds operational cost and removes a capability such as cross-table joins or simple transactions.',
          ],
          code: [
            {
              lang: 'sql',
              file: 'keyset.sql',
              code: `-- Keyset pagination: cost does not grow with page depth (an OFFSET scan does).
SELECT id, created_at, total_cents
FROM orders
WHERE (created_at, id) < ('2026-11-01 10:00:00+00', 98122)
ORDER BY created_at DESC, id DESC
LIMIT 50;`,
            },
            {
              lang: 'sql',
              file: 'partitioning.sql',
              code: `CREATE TABLE events (
    id         bigint GENERATED ALWAYS AS IDENTITY,
    created_at timestamptz NOT NULL,
    payload    jsonb,
    PRIMARY KEY (id, created_at)          -- the key must include the partition column
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2026_11 PARTITION OF events
    FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
-- Old months can be dropped instantly with DROP TABLE instead of a slow DELETE.`,
            },
          ],
        },
        {
          heading: 'Replication, federation and sharding',
          paragraphs: [
            'With **master-slave** (primary-replica) replication, writes go to the primary and are shipped to replicas that serve reads. It scales reads and gives you a failover candidate, but replicas lag, so a read right after a write can return old data. **Master-master** accepts writes on two nodes, which adds write availability and the problem of resolving conflicts.',
            '**Federation** splits databases by function: users, orders and products each get their own. Smaller databases mean less read and write traffic each, but joins across them move into application code. **Sharding** splits one table across servers by a shard key. It scales writes and storage, at the price of cross-shard joins, harder transactions and painful rebalancing when you add shards. Pick the key very carefully.',
            '**Denormalization** trades write cost and duplicated data for faster reads: store a computed total or a copied display name. It is useful and dangerous: you now own keeping the copies in sync.',
          ],
          code: [
            {
              lang: 'java',
              file: 'config/ReplicaRoutingDataSource.java',
              code: `class ReplicaRoutingDataSource extends AbstractRoutingDataSource {
    @Override
    protected Object determineCurrentLookupKey() {
        // readOnly transactions go to a replica, everything else to the primary
        return TransactionSynchronizationManager.isCurrentTransactionReadOnly()
                ? "replica" : "primary";
    }
}
// Wrap it in a LazyConnectionDataSourceProxy so the connection is chosen after
// the transaction has declared whether it is read-only.`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Replica reads are not free of surprises',
            body: 'After a user writes, send that user\'s next reads to the primary for a short window, or return the written value in the response. Otherwise they will see stale data and report a bug.',
          },
        },
      ],
      quiz: [
        {
          question: 'Which is the best first move for a slow, read-heavy query?',
          options: [
            'Shard the table',
            'Check the query plan and add a suitable index or cache before scaling out',
            'Switch to NoSQL',
            'Add a second primary',
          ],
          answer: 1,
          explanation:
            'Tuning is cheap and reversible. Sharding and other scale-out steps add permanent complexity and should come after measurement shows they are needed.',
        },
        {
          question: 'What is a main downside of sharding?',
          options: [
            'Reads become slower on a single key',
            'Cross-shard joins and transactions become hard, and rebalancing is painful',
            'You can no longer use indexes',
            'It removes the need for backups',
          ],
          answer: 1,
          explanation:
            'Data is split across servers, so anything touching several shards needs application-level coordination, and moving data between shards is operationally heavy.',
        },
      ],
      takeaways: [
        'Tune the schema, queries and indexes first; scale out in order of increasing cost.',
        'Replicas scale reads but lag; design for read-your-writes.',
        'Sharding scales writes and storage but removes joins and simple transactions: choose the key with care.',
      ],
      exercises: [
        {
          title: 'Choose the scaling step',
          prompt:
            'For each situation, choose the **cheapest effective step**: tune/index, cache, read replica, partition, federate, or shard. Give one sentence of reasoning.',
          starter: {
            lang: 'text',
            file: 'situations.txt',
            code: `1. 95% reads; the product page query takes 400 ms with a sequential scan
2. 95% reads; the same 200 rows are fetched on every page view
3. A 2 TB events table where only the last 30 days are queried
4. Orders, users and catalog share one database and compete for connections
5. A single primary cannot keep up with write volume even after tuning`,
          },
          hints: [
            'A sequential scan on a hot query is a tuning problem before it is a scaling problem.',
            'Dropping a whole partition is far cheaper than deleting rows.',
            'Only one of these genuinely needs the most expensive option.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `1. Tune/index        - fix the plan; no new infrastructure needed
2. Cache            - the same small result set is perfect for a cache
3. Partition        - range-partition by date; drop old partitions instantly
4. Federate         - give each domain its own database and pool
5. Shard            - write scale beyond one primary is what sharding is for`,
            },
          ],
          explanation:
            'Only the last situation needs the expensive tool. Stating the cheapest step that works is the discipline interviewers and incident reviewers both look for.',
        },
      ],
    },
  },

  // ----------------------------------------------------- Production: brokers
  {
    trackId: 'production',
    after: 'messaging-kafka',
    lesson: {
      id: 'message-brokers',
      title: 'Queues, task queues and RabbitMQ vs Kafka',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Queue versus log, how RabbitMQ routes and acknowledges messages, task queues for background work, and how back pressure keeps a slow consumer from sinking the system.',
      objectives: [
        'Choose between a queue broker and a log broker',
        'Configure a RabbitMQ consumer with acknowledgements and a dead-letter queue',
        'Apply back pressure instead of letting a queue grow without bound',
      ],
      sections: [
        {
          heading: 'Queue or log?',
          paragraphs: [
            'A **message queue** (RabbitMQ, SQS) delivers each message to one consumer and removes it once acknowledged. It is built for work distribution: send emails, resize images, generate invoices. Producers publish to an **exchange**, bindings route to **queues**, and consumers acknowledge when done so a crashed worker\'s message is redelivered.',
            'A **log** (Kafka) keeps messages for a retention period and lets many independent consumer groups read at their own pace, and replay. It is built for event streams and for feeding several systems from one source. The Kafka lesson covers it in depth.',
            'A rough rule: if the message is a **task** that should be done once by one worker, use a queue. If it is a **fact** that many consumers care about and you may want to replay, use a log. Many systems use both.',
          ],
          code: [
            {
              lang: 'java',
              file: 'billing/InvoiceWorker.java',
              code: `@Configuration
class InvoiceQueues {
    @Bean
    Queue invoices() {
        return QueueBuilder.durable("invoices.generate")
                .withArgument("x-dead-letter-exchange", "invoices.dlx")   // poison messages go here
                .build();
    }
}

@Component
class InvoiceWorker {
    @RabbitListener(queues = "invoices.generate", concurrency = "2-4")
    void generate(InvoiceJob job) {
        // throw an exception and the message is rejected (and dead-lettered, depending on config)
    }
}`,
            },
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `spring:
  rabbitmq:
    listener:
      simple:
        prefetch: 10          # at most 10 unacknowledged messages per consumer
        default-requeue-rejected: false   # do not loop poison messages forever`,
            },
          ],
        },
        {
          heading: 'Task queues and back pressure',
          paragraphs: [
            'A **task queue** runs background work outside the request: the API enqueues a job and answers immediately, and workers process it later with retries. In Java this is usually RabbitMQ or SQS plus a worker, or a scheduler library such as JobRunr or Quartz for delayed and recurring jobs. Make jobs idempotent, since retries mean duplicates.',
            '**Back pressure** is how a system says "slow down". If producers outrun consumers, an unbounded queue just moves the outage into memory and disk. Bound the queue, limit each consumer\'s in-flight messages with `prefetch`, watch queue depth and consumer lag as metrics, and when the limit is reached make producers wait, drop low-priority work, or return 429 or 503.',
            'Decide in advance what happens at the limit. "The queue grows until the broker falls over" is a decision too, just not a good one.',
          ],
          callout: {
            tone: 'tip',
            title: 'Alert on depth and age',
            body: 'Queue depth alone can look fine while the oldest message is an hour old. Alert on the age of the oldest message, because that is what users feel.',
          },
        },
      ],
      quiz: [
        {
          question: 'What is the core difference between RabbitMQ and Kafka?',
          options: [
            'RabbitMQ cannot persist messages',
            'A queue delivers each message to one consumer and removes it on ack; a log retains messages so several consumer groups can read and replay',
            'Kafka does not support consumer groups',
            'RabbitMQ is only for streaming analytics',
          ],
          answer: 1,
          explanation:
            'Queues are for distributing tasks; logs are for retained, replayable event streams read independently by many consumers.',
        },
        {
          question: 'What is back pressure?',
          options: [
            'Compressing messages',
            'A mechanism that slows or rejects producers when consumers cannot keep up',
            'Increasing the queue size indefinitely',
            'Encrypting traffic between services',
          ],
          answer: 1,
          explanation:
            'It stops an overloaded consumer from being buried, by bounding queues and signalling producers to wait, shed load or fail fast.',
        },
      ],
      takeaways: [
        'Queue for tasks done once by one worker; log for facts many consumers read and replay.',
        'Acknowledge after the work is done and dead-letter poison messages.',
        'Bound queues, limit prefetch, and decide what happens when the limit is reached.',
      ],
      exercises: [
        {
          title: 'Pick the broker',
          prompt:
            'For each requirement choose **RabbitMQ-style queue** or **Kafka-style log** and give the deciding reason: (a) send a welcome email after signup, (b) feed every order event to billing, analytics and search, (c) rebuild a search index from the last 7 days of events, (d) fan out thumbnail generation to a pool of workers.',
          hints: [
            'Ask: is it a task for one worker, or a fact for many readers?',
            'Replay from the past needs retention.',
            'Several independent consumers of the same events point to consumer groups.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) Queue - a task for one worker, done once, retried on failure
(b) Log   - one stream, several independent consumer groups
(c) Log   - replay needs retained history
(d) Queue - work distribution across a worker pool, ack when finished`,
            },
          ],
          explanation:
            'Task versus fact is the quickest test. Plenty of real systems use a queue for (a) and (d) and a log for (b) and (c) at the same time.',
        },
      ],
    },
  },

  // ------------------------------------------------------ Production: search
  {
    trackId: 'production',
    after: 'message-brokers',
    lesson: {
      id: 'search-engines',
      title: 'Full-text search with Elasticsearch',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'Inverted indexes, analyzers and relevance, keeping a search index in sync with your database, and writing a query that combines text matching with filters.',
      objectives: [
        'Explain why an inverted index beats LIKE for text search',
        'Keep a search index consistent with the source database',
        'Write a bool query mixing full-text matching and filters',
      ],
      sections: [
        {
          heading: 'Why not LIKE?',
          paragraphs: [
            '`WHERE name LIKE \'%headphones%\'` cannot use a normal B-tree index, so it scans the table, and it knows nothing about words, plurals, typos or relevance. A search engine builds an **inverted index**: for every term, the list of documents containing it. Looking up a word is then fast and the engine can score how well each document matches.',
            'Text goes through an **analyzer** at index time and query time: lowercase, split into tokens, strip stop words, optionally stem ("running" becomes "run"). Results are ranked by a relevance score (BM25 by default). Elasticsearch splits an index into **shards** spread across nodes, and new documents become searchable after a refresh, about one second by default, so it is near-real-time, not instant.',
            'Elasticsearch and Solr are both built on Lucene and solve the same problem. PostgreSQL full-text search is a good first step if your needs are modest and you want to avoid another system.',
          ],
          code: [
            {
              lang: 'json',
              file: 'PUT /products (mapping)',
              code: `{
  "mappings": {
    "properties": {
      "name":        { "type": "text" },
      "category":    { "type": "keyword" },
      "price_cents": { "type": "long" },
      "in_stock":    { "type": "boolean" }
    }
  }
}`,
            },
            {
              lang: 'json',
              file: 'POST /products/_search',
              code: `{
  "query": {
    "bool": {
      "must":   [{ "match": { "name": "wireless headphones" } }],
      "filter": [
        { "term":  { "in_stock": true } },
        { "range": { "price_cents": { "lte": 20000 } } }
      ]
    }
  },
  "size": 20
}`,
            },
          ],
        },
        {
          heading: 'The index is derived data',
          paragraphs: [
            'Treat the search index as a **read model**, not the source of truth. Your database holds the real data with its transactions and constraints; the index is a copy shaped for search. If it is lost or wrong, you rebuild it.',
            'Keep it in sync by publishing changes: write the row and an event in one transaction (the outbox pattern), and a consumer updates the index, or use change data capture. Expect a short delay between a write and its appearance in search, and design the UI around it.',
            'Mappings are hard to change in place. Reindex into a new index and switch an **alias** so searches move over atomically with no downtime. Use `keyword` for exact matching, sorting and aggregations, and `text` for full-text search; many fields want both.',
          ],
          callout: {
            tone: 'warn',
            title: 'Do not use it as your only store',
            body: 'Search engines favour search speed over strict durability and transactional guarantees. Keep the authoritative record in a database.',
          },
        },
      ],
      quiz: [
        {
          question: 'What does an inverted index map?',
          options: [
            'Each document to its title',
            'Each term to the documents that contain it',
            'Each shard to a node',
            'Each query to its cached answer',
          ],
          answer: 1,
          explanation:
            'Mapping terms to documents makes finding every document with a word a quick lookup instead of a table scan.',
        },
        {
          question: 'Why keep the primary data in a database rather than only in Elasticsearch?',
          options: [
            'Elasticsearch cannot store text',
            'The index is a derived, near-real-time copy with weaker transactional guarantees, so it must be rebuildable from the source of truth',
            'Databases are always faster at search',
            'Elasticsearch does not support filters',
          ],
          answer: 1,
          explanation:
            'A search index is optimised for querying, not as a transactional system of record. If it is lost, you reindex from the database.',
        },
      ],
      takeaways: [
        'An inverted index plus analyzers gives fast, ranked text search that LIKE cannot.',
        'The index is derived data: sync it through events and be able to rebuild it.',
        'Use text for search, keyword for exact match and sorting, and aliases for zero-downtime reindexing.',
      ],
      exercises: [
        {
          title: 'Search blog posts',
          prompt:
            'Write a mapping for blog posts with `title` (searchable text), `tags` (exact values), and `published_at` (date). Then write a query for posts matching "garbage collection" that are tagged `java` and published since 2026-01-01.',
          hints: [
            '`tags` should be `keyword` so a filter matches exactly.',
            'Text matching belongs in `must`; exact conditions belong in `filter`.',
            'A `range` query on a date field takes `gte`.',
          ],
          solution: [
            {
              lang: 'json',
              file: 'mapping + query',
              code: `PUT /posts
{
  "mappings": {
    "properties": {
      "title":        { "type": "text" },
      "tags":         { "type": "keyword" },
      "published_at": { "type": "date" }
    }
  }
}

POST /posts/_search
{
  "query": {
    "bool": {
      "must":   [{ "match": { "title": "garbage collection" } }],
      "filter": [
        { "term":  { "tags": "java" } },
        { "range": { "published_at": { "gte": "2026-01-01" } } }
      ]
    }
  }
}`,
            },
          ],
          explanation:
            'Filters do not affect the score and can be cached, so they are the right place for yes/no conditions. Only the text match should influence ranking.',
        },
      ],
    },
  },

  // --------------------------------------------------- Production: Kubernetes
  {
    trackId: 'production',
    after: 'docker-deploy',
    lesson: {
      id: 'kubernetes-basics',
      title: 'Kubernetes essentials',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'Pods, Deployments, Services, config and secrets, autoscaling, and the kubectl commands that explain most failures.',
      objectives: [
        'Describe how Pods, Deployments and Services relate',
        'Write a Deployment with probes, resources and a Service',
        'Diagnose CrashLoopBackOff, ImagePullBackOff and Pending pods',
      ],
      sections: [
        {
          heading: 'Declare the state you want',
          paragraphs: [
            'Kubernetes is a control loop: you declare the desired state in YAML and controllers keep making reality match it. A **Pod** is one or more containers sharing a network namespace and is the smallest unit that runs. You almost never create Pods directly: a **Deployment** manages a set of identical Pods through a ReplicaSet, replaces them gradually on update and can roll back.',
            'Pods get new IP addresses whenever they restart, so clients use a **Service**, a stable name and virtual IP that load-balances across the Pods matching a label selector. An **Ingress** (or the newer Gateway API) routes external HTTP traffic to Services. **ConfigMaps** and **Secrets** inject configuration as environment variables or files, keeping the image identical in every environment.',
            'Set resource **requests** (what the scheduler reserves) and **limits** (the ceiling). Without requests Pods get packed unpredictably; a memory limit that is too low gets the container killed with OOMKilled.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'shop.yaml',
              code: `apiVersion: apps/v1
kind: Deployment
metadata: { name: shop }
spec:
  replicas: 3
  selector: { matchLabels: { app: shop } }
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
  template:
    metadata: { labels: { app: shop } }
    spec:
      containers:
        - name: app
          image: registry.example.com/shop:1.4.2
          ports: [{ containerPort: 8080 }]
          envFrom:
            - secretRef: { name: shop-secrets }
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
          resources:
            requests: { cpu: 500m, memory: 512Mi }
            limits:   { memory: 768Mi }
---
apiVersion: v1
kind: Service
metadata: { name: shop }
spec:
  selector: { app: shop }
  ports: [{ port: 80, targetPort: 8080 }]`,
            },
            {
              lang: 'yaml',
              file: 'hpa.yaml',
              code: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: shop }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: shop }
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } }`,
            },
          ],
        },
        {
          heading: 'Debugging with kubectl',
          paragraphs: [
            'Work from the outside in: is the Deployment at its desired replica count, are the Pods Running and Ready, what do the events and logs say. `kubectl describe` shows events, which usually name the problem outright.',
            '**CrashLoopBackOff**: the container starts and exits repeatedly; read `kubectl logs --previous`. **ImagePullBackOff**: the image name, tag or registry credentials are wrong. **Pending**: the scheduler cannot place the Pod, usually insufficient CPU or memory requests. **OOMKilled**: the container exceeded its memory limit. A Pod that is Running but not Ready fails its readiness probe and receives no traffic.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `kubectl get pods -l app=shop
kubectl describe pod shop-6d5f9c7b8-x2k4q      # read the Events section
kubectl logs shop-6d5f9c7b8-x2k4q --previous   # logs of the crashed container
kubectl rollout status deployment/shop
kubectl rollout undo deployment/shop           # roll back the last change
kubectl port-forward svc/shop 8080:80          # test the Service from your laptop`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Treat manifests as code',
            body: 'Keep YAML in Git, review it like code and apply it from CI (or a GitOps tool). Editing a live cluster by hand creates drift nobody can reproduce.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why use a Deployment rather than creating Pods directly?',
          options: [
            'Pods cannot run containers',
            'A Deployment keeps the desired number of replicas, performs rolling updates and can roll back',
            'Deployments are faster than Pods',
            'Pods cannot have labels',
          ],
          answer: 1,
          explanation:
            'A bare Pod is not replaced if it dies and cannot be updated gradually. A Deployment adds replica management and controlled rollouts.',
        },
        {
          question: 'A Pod shows CrashLoopBackOff. What do you check first?',
          options: [
            'The Ingress certificate',
            '`kubectl logs --previous` for the crashed container, and `describe` for events',
            'The DNS TTL',
            'The Service type',
          ],
          answer: 1,
          explanation:
            'The container is starting and dying. Its previous logs and the pod events normally show the exception or the failed probe.',
        },
      ],
      takeaways: [
        'Declare desired state; Deployments manage Pods, Services give them a stable address.',
        'Set requests and limits, and add readiness and liveness probes.',
        'Debug with get, describe and logs --previous, and keep manifests in version control.',
      ],
      exercises: [
        {
          title: 'Write the manifest',
          prompt:
            'Write a Deployment for `registry.example.com/orders:2.0.1` with **3 replicas**, a **readiness probe** on `/actuator/health/readiness`, a **memory request of 256Mi and limit of 512Mi**, and the `DATABASE_PASSWORD` environment variable read from a Secret named `orders-db` (key `password`). Add a ClusterIP Service on port 80.',
          hints: [
            'An environment variable from a Secret uses `valueFrom.secretKeyRef` with `name` and `key`.',
            'The Service selector must match the Pod template labels.',
            'Requests and limits go under `resources`.',
          ],
          solution: [
            {
              lang: 'yaml',
              file: 'orders.yaml',
              code: `apiVersion: apps/v1
kind: Deployment
metadata: { name: orders }
spec:
  replicas: 3
  selector: { matchLabels: { app: orders } }
  template:
    metadata: { labels: { app: orders } }
    spec:
      containers:
        - name: app
          image: registry.example.com/orders:2.0.1
          ports: [{ containerPort: 8080 }]
          env:
            - name: DATABASE_PASSWORD
              valueFrom:
                secretKeyRef: { name: orders-db, key: password }
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
          resources:
            requests: { memory: 256Mi }
            limits:   { memory: 512Mi }
---
apiVersion: v1
kind: Service
metadata: { name: orders }
spec:
  type: ClusterIP
  selector: { app: orders }
  ports: [{ port: 80, targetPort: 8080 }]`,
            },
          ],
          explanation:
            'The label on the Pod template, the selector on the Deployment and the selector on the Service must all agree. A mismatch gives a Service with no endpoints, a very common first mistake.',
        },
      ],
    },
  },

  // ----------------------------------------------------------- Production: CI/CD
  {
    trackId: 'production',
    after: 'kubernetes-basics',
    lesson: {
      id: 'ci-cd-pipelines',
      title: 'CI/CD pipelines in practice',
      minutes: 20,
      level: 'Intermediate',
      summary:
        'Continuous integration, delivery and deployment, a GitHub Actions workflow with caching and a matrix, least-privilege secrets, and what makes a pipeline trustworthy.',
      objectives: [
        'Distinguish continuous integration, delivery and deployment',
        'Write a GitHub Actions workflow with a build matrix and a gated deploy job',
        'Apply least privilege to pipeline permissions and secrets',
      ],
      sections: [
        {
          heading: 'Three different promises',
          paragraphs: [
            '**Continuous integration** means every change is merged to the shared branch often and verified automatically: compile, test, analyse. **Continuous delivery** means every green build is a releasable artifact, deployed with a manual approval. **Continuous deployment** removes the approval: every green build on the main branch goes to production.',
            'These need trunk-based habits: short-lived branches, small pull requests, and **feature flags** to merge unfinished work without exposing it. A branch that lives for three weeks is the opposite of integration.',
            'Protect the main branch: require passing checks and a review before merging. The pipeline is only a safety net if nobody can route around it.',
          ],
          code: [
            {
              lang: 'yaml',
              file: '.github/workflows/ci.yml',
              code: `name: ci
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read            # least privilege: no write access unless a job asks for it

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        java: ['21', '25']
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: \${{ matrix.java }}
          cache: maven
      - run: ./mvnw -B verify`,
            },
          ],
        },
        {
          heading: 'A pipeline you can trust',
          paragraphs: [
            'Build once and promote the same artifact: the image tested in staging is the image that reaches production, tagged with the commit SHA. Run the fast checks first so failures arrive in minutes, and cache dependencies. A slow, flaky pipeline gets bypassed.',
            'Secrets are inputs, not source code. Store them in the platform\'s secret store, scope them to the jobs and environments that need them, and prefer short-lived credentials (OIDC federation to your cloud) over long-lived keys pasted into settings. Pin third-party actions to a version, or better a commit SHA, because they run with your credentials.',
            'Add a deploy job that depends on the tests, runs only on the main branch, and targets a protected **environment** so a required reviewer can approve production.',
          ],
          code: [
            {
              lang: 'yaml',
              file: '.github/workflows/ci.yml (deploy job)',
              code: `  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production      # can require a manual approval
    permissions:
      contents: read
      id-token: write            # short-lived cloud credentials through OIDC
    steps:
      - uses: actions/checkout@v4
      - run: ./deploy.sh registry.example.com/shop:\${{ github.sha }}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Pipelines are an attack surface',
            body: 'A workflow that runs on pull requests from forks with secrets available can leak them. Keep secrets away from untrusted code and review changes to workflow files like production code.',
          },
        },
      ],
      quiz: [
        {
          question: 'What distinguishes continuous deployment from continuous delivery?',
          options: [
            'Deployment skips testing',
            'Delivery needs a manual approval before production; deployment releases every green main-branch build automatically',
            'Delivery only builds the code',
            'They are the same thing',
          ],
          answer: 1,
          explanation:
            'Both produce releasable artifacts. The difference is whether a human approves the final step.',
        },
        {
          question: 'Why set `permissions: contents: read` at the top of a workflow?',
          options: [
            'It speeds up the build',
            'It limits what the workflow token can do, so a compromised step cannot push code or change settings',
            'It is required for caching',
            'It disables secrets',
          ],
          answer: 1,
          explanation:
            'Least privilege shrinks the damage from a malicious or buggy step. Jobs that need more should request it explicitly.',
        },
      ],
      takeaways: [
        'CI verifies every change; delivery keeps builds releasable; deployment automates release.',
        'Build once, tag by commit SHA, and promote the same artifact through environments.',
        'Give pipelines least privilege, short-lived credentials and protected production environments.',
      ],
      exercises: [
        {
          title: 'Gate the image build',
          prompt:
            'Add a `docker` job to the workflow that builds and tags `registry.example.com/shop:<commit sha>`, runs **only after `test` succeeds** and **only on pushes to `main`**.',
          hints: [
            '`needs: test` creates the dependency.',
            '`if: github.ref == \'refs/heads/main\'` restricts the branch.',
            'The commit SHA is available as `github.sha`.',
          ],
          solution: [
            {
              lang: 'yaml',
              file: '.github/workflows/ci.yml',
              code: `  docker:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t registry.example.com/shop:\${{ github.sha }} .`,
            },
          ],
          explanation:
            'The needs line is what stops a broken build from ever being packaged. Tagging with the SHA makes the image traceable to the exact commit that produced it.',
        },
      ],
    },
  },
];
