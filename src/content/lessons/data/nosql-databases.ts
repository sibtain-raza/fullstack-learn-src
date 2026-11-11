import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const nosqlDatabases: LessonSource = {
  id: 'nosql-databases',
  title: 'NoSQL: key-value, document, wide-column and graph',
  level: 'Intermediate',
  summary:
    'Four families of non-relational database, each built around one access pattern. What each stores, the one thing it does very well, what you give up to get it, and why "design the table from the query" replaces "normalise the data".',
  objectives: [
    'Describe the data model of key-value, document, wide-column and graph stores and name a typical use of each',
    'Design a wide-column table from a query, with a partition key and a clustering key',
    'Judge when a relational database is still the right choice',
  ],
  sections: [
    {
      heading: 'Why anything other than SQL',
      paragraphs: [
        'A relational database is a generalist. Normalised tables, joins and transactions let you ask almost any question of your data, including ones nobody thought of when the schema was designed. That generality has a price that shows up in two situations.',
        'The first is **scale**. A relational database is easiest to run on one machine. When the data or the write volume outgrows the largest machine you can buy, it must be split across several, and joins and transactions that span machines are slow and complicated. The second is **shape**. Some data does not fit rows and columns comfortably: a product whose attributes differ per category, a social graph, a stream of sensor readings.',
        '"NoSQL" is a loose label for databases that give up part of the relational model to do one thing much better. They are not newer or better in general. Each is a specialist, and the skill is recognising which access pattern you have. The second big difference is in how you design for them. With SQL you model the data and write queries later. With most NoSQL stores you start from the **queries** and shape the data so that each one is a single cheap lookup.',
      ],
    },
    {
      heading: 'Key-value stores',
      paragraphs: [
        'The simplest model: a giant dictionary. You store a value under a key and fetch it by that exact key. The database does not look inside the value and cannot search by it. In exchange, both operations are extremely fast, and because every key is independent, the data spreads across machines easily.',
        '**Redis** is the one you will meet first. It keeps data in memory, answers in well under a millisecond, and adds two features that make it far more useful than a plain map. Keys can have a **time to live** (TTL), after which they vanish by themselves, which is exactly what caches and sessions need. And it offers **atomic operations** on values: `INCR` adds one to a counter as a single indivisible step, however many clients call it at once, so there is no read-add-write race of the kind you met in the concurrency lesson. Its values can also be lists, sets, hashes and sorted sets, each with atomic commands.',
        'Typical uses: caching the result of an expensive query, storing login sessions, rate limiting ("at most 100 requests per minute per user" is one `INCR` on a key that expires after a minute), and leaderboards with sorted sets. Its limits are the model\'s limits: you must know the key, there are no joins or ad hoc queries, and memory is finite, so it usually holds a copy of data whose source of truth is elsewhere.',
      ],
      code: [
        {
          lang: 'text',
          file: 'redis commands',
          code: `SET   session:9f2c  "{\\"userId\\":42}"  EX 1800     # value with a 30-minute TTL
GET   session:9f2c                                # -> the value, or nil once expired

INCR  rate:user:42:2026-03-29T10:15               # atomic: returns the new count
EXPIRE rate:user:42:2026-03-29T10:15 60           # the counter cleans itself up

ZADD  leaderboard 3120 "asha"                     # sorted set: score, member
ZREVRANGE leaderboard 0 9 WITHSCORES              # top ten`,
        },
      ],
    },
    {
      heading: 'Document stores',
      paragraphs: [
        'A document store holds **documents**: self-contained JSON-like objects, grouped in collections. Unlike a key-value store, the database understands the structure, so you can query and index by any field, including nested ones. Unlike a relational table, documents in one collection need not share the same fields. **MongoDB** is the best-known example.',
        'The modelling idea is **embedding**. Where SQL would put an order and its lines in two tables and join them, a document store keeps the lines inside the order document. Reading an order is then one lookup with no join, and updating one document is atomic. This fits data that is read and written as a unit and that naturally forms a tree: a product with its variants, an article with its tags, a user profile with its settings.',
        'The cost appears when data is shared or referenced from many places. Embedding a customer\'s name in every order duplicates it, and changing it means updating many documents. Referencing the customer by id instead brings back the join, which the database does poorly or leaves to your application. Flexible schema is a second double-edged feature: nothing stops two documents spelling a field differently, so the validation a relational schema did for free now has to live in your code. Many teams use the JSON column type of a relational database (`JSONB` in PostgreSQL) to get document flexibility for a few fields while keeping constraints and joins for the rest.',
      ],
      code: [
        {
          lang: 'json',
          file: 'an order document',
          code: `{
  "_id": "o-1001",
  "customer": { "id": 42, "name": "Asha" },
  "status": "PAID",
  "lines": [
    { "sku": "KEY-1", "quantity": 1, "unitPriceCents": 5000 },
    { "sku": "MOU-2", "quantity": 2, "unitPriceCents": 1000 }
  ],
  "shipping": { "city": "Pune", "country": "IN" }
}

// db.orders.find({ "shipping.city": "Pune", "status": "PAID" })
// db.orders.createIndex({ "shipping.city": 1 })`,
        },
      ],
    },
    {
      heading: 'Wide-column stores',
      paragraphs: [
        'Wide-column stores, such as **Apache Cassandra** and (in a similar spirit) **Amazon DynamoDB**, are built for enormous volumes of writes spread over many machines. Their model looks like tables, but the primary key works very differently, and understanding it is the whole skill.',
        'The key has two parts. The **partition key** decides which machine holds the row: all rows with the same partition key live together on the same node. The **clustering key** decides the order of rows inside a partition; they are stored sorted by it on disk. A query must supply the partition key, and can then read a contiguous range of the clustering key. That is essentially the only efficient query there is. There are no joins, and filtering by a column that is not part of the key means scanning every machine.',
        'So you design one table **per query**, starting from the question the application asks.',
      ],
      walkthrough: {
        title: 'Designing a table for "the latest messages in a chat room"',
        steps: [
          'Write the query in words first: "give me the 50 most recent messages of room R". The application needs this constantly; it must be one cheap read.',
          'What must be supplied to find the data? The room. So `room_id` is the **partition key**: all messages of one room are stored together on one node.',
          'In what order must they come back? Newest first. So `sent_at` is the **clustering key**, sorted descending. Reading the first 50 rows of the partition is then a sequential read of data that is already in order.',
          'The table is `messages_by_room (room_id, sent_at, sender, text)` with primary key `((room_id), sent_at)`. The query is `SELECT ... WHERE room_id = ? LIMIT 50`.',
          'A second need appears: "all messages sent by user U". This table cannot answer it without scanning everything. The answer is a **second table**, `messages_by_sender`, partitioned by sender, and the application writes each message to both.',
          'Check partition size. A busy room would grow without bound, and very large partitions perform badly. Add a time bucket to the partition key, `((room_id, day), sent_at)`, so each room gets a new partition per day.',
        ],
      },
      code: [
        {
          lang: 'sql',
          file: 'cassandra (CQL)',
          code: `CREATE TABLE messages_by_room (
    room_id  text,
    day      date,
    sent_at  timestamp,
    sender   text,
    body     text,
    PRIMARY KEY ((room_id, day), sent_at)        -- (partition key), clustering key
) WITH CLUSTERING ORDER BY (sent_at DESC);

SELECT sender, body FROM messages_by_room
WHERE room_id = 'general' AND day = '2026-03-29'
LIMIT 50;                                        -- one partition, already sorted`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Duplication is the design, not a mistake',
        body: 'In a wide-column store, writing the same data into several tables shaped for different queries is normal. Storage is cheap and writes are fast; what the model cannot do is answer a question the tables were not designed for. Changing your queries later means building and backfilling a new table.',
      },
    },
    {
      heading: 'Graph databases',
      paragraphs: [
        'Some questions are about **connections**: friends of friends, the shortest route between two stations, which accounts share a device with a known fraudster. In a relational database each step along a connection is another self-join, and the cost grows quickly with the number of steps. A **graph database** such as **Neo4j** stores nodes and the relationships between them directly, so following a relationship is a pointer hop whose cost does not depend on the total size of the data.',
        'Queries describe a pattern to match. The Cypher query below reads almost like the question. Choose a graph store when relationships are the main thing you query and the depth of traversal varies: recommendations, fraud rings, network topologies, permission hierarchies. For data that is mostly records with a few simple relationships, it adds a system to operate without solving a problem you have.',
      ],
      code: [
        {
          lang: 'text',
          file: 'cypher',
          code: `// People Asha does not know yet, who are friends of her friends
MATCH (asha:Person {name: 'Asha'})-[:FRIEND]-(friend)-[:FRIEND]-(suggestion)
WHERE suggestion <> asha AND NOT (asha)-[:FRIEND]-(suggestion)
RETURN DISTINCT suggestion.name`,
        },
      ],
    },
    {
      heading: 'Choosing, and the default',
      paragraphs: [
        'These systems are usually added **beside** a relational database, not instead of one. A typical backend keeps its source of truth in PostgreSQL, puts Redis in front as a cache and for sessions, and perhaps feeds a search engine for text queries. Using each store for what it is good at is sometimes called polyglot persistence. Every additional store is also another thing to deploy, back up, monitor and keep in sync, so each one should earn its place.',
        'Be clear about what you give up. Most NoSQL stores offer atomic changes to a single key, document or partition, and little or nothing across several. Many favour availability over consistency when the network fails, so a read may briefly return stale data; the system design track covers that trade-off under the CAP theorem. If your operation must change two things together or not at all, that is a relational transaction.',
        'A practical default: **start with a relational database.** It handles far more load than people expect, a few million rows is small, and it leaves every query open. Reach for a specialist when you can name the access pattern that the relational database is serving badly: sub-millisecond lookups by key, documents with widely varying shape, write volumes beyond one machine with a known query, or deep traversals of relationships.',
      ],
    },
  ],
  takeaways: [
    'Each NoSQL family trades relational generality for one access pattern done very well.',
    'Key-value (Redis): lookups by exact key, TTLs and atomic counters; ideal for caches, sessions, rate limits.',
    'Document (MongoDB): embed what is read together; flexible shape, weak joins.',
    'Wide-column (Cassandra): partition key locates the data, clustering key orders it; one table per query.',
    'Graph (Neo4j): relationships are stored directly, so multi-step traversals stay cheap.',
    'Default to a relational database; add a specialist when you can name the pattern it serves.',
  ],
  exercises: [
    {
      title: 'Match the store to the job',
      prompt:
        'For each requirement, choose **relational**, **key-value**, **document**, **wide-column** or **graph**, and justify it in one sentence. For (e), also give the partition key and clustering key.\n\n(a) Store a login session and expire it after 30 minutes of inactivity. (b) Record an order, reduce stock and write a ledger entry, all or nothing. (c) A product catalogue where a laptop has RAM and screen size, a shirt has size and colour, and new categories appear monthly. (d) "People you may know": friends of friends who are not yet friends. (e) Ten thousand sensors each report a reading every second; the dashboard shows one sensor\'s last hour. (f) Allow each API key 100 requests per minute.',
      hints: [
        'Which of these needs several changes to succeed or fail together?',
        'Two of them are "look up by one known key, fast, and let it expire".',
        'For (e): what do you always know when you query, and what order do you want the rows in?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) key-value     Lookup by session id, with a TTL refreshed on each request.
(b) relational    Three changes in one ACID transaction across tables.
(c) document      Attributes vary per category; each product is read as one unit.
                  (A relational table with a JSON column is a reasonable alternative.)
(d) graph         A two-step traversal of relationships, which is what a graph store is for.
(e) wide-column   Very high write volume with one known query.
                  Partition key: (sensor_id, day)   Clustering key: reading_time DESC
(f) key-value     One atomic INCR per request on a key like rate:<apiKey>:<minute>, expiring after 60s.`,
        },
      ],
      explanation:
        'In each case the deciding factor is the access pattern, not the kind of data: how it is looked up, how much of it is written, and whether several changes must be atomic.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'Small in-memory versions of all four models behave as their real counterparts do: TTL and atomic increment, queries on nested document fields with an index, partition and clustering keys, and graph traversal.',
    minutes: 50,
    steps: [
      'Run `./lab nosql-databases`. These are plain Java classes with no database: the point is to build the access pattern of each model with your own hands.',
      '`KeyValueStore`: `set` with a TTL, `get` that treats expired keys as absent, and an `increment` that is correct under concurrent use.',
      '`DocumentCollection`: find documents by a dotted path such as `shipping.city`. Then add `createIndex(path)` so the same query no longer examines every document; the test checks how many were examined.',
      '`WideColumnTable`: rows live in partitions and are kept sorted by clustering key. Implement `put`, `range` within one partition, and `latest`.',
      '`SocialGraph`: `friendsOfFriends` and the length of the shortest path between two people, with a breadth-first search.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A Cassandra table has `PRIMARY KEY ((room_id), sent_at)`. Which query can it answer efficiently?',
      [
        'All messages from one sender',
        'Messages containing a keyword',
        'Recent messages of one room',
        'The ten busiest rooms today',
      ],
      2,
      'The partition key `room_id` locates the data and the clustering key `sent_at` orders it, so "one room, by time" is a single ordered read. The other queries do not supply the partition key and would scan every node.',
    ),
    q(
      'Which is better',
      'Many servers must count requests per user per minute, with no lost updates. Which Redis usage is correct?',
      [
        '`GET` the count, add one, then `SET`',
        'One `INCR` on a key that expires',
        'Append each request to a long list',
        'Store one key for every request',
      ],
      1,
      '`INCR` is atomic on the server, so concurrent callers cannot overwrite each other. `GET` then `SET` is the read-add-write race from the concurrency lesson, across machines.',
    ),
    q(
      'Spot the bug',
      'A team stores each order as a document that embeds the full customer record. What problem will they meet?',
      [
        'Orders cannot be read in one lookup',
        'The document cannot hold nested data',
        'A customer change touches many orders',
        'Order lines cannot be embedded too',
      ],
      2,
      'Embedding shared data duplicates it. When the customer\'s email changes, every order document that copied it must be updated, or the copies disagree. Embed what belongs to the document; reference what is shared.',
      `{
  "_id": "o-1001",
  "customer": { "id": 42, "name": "Asha", "email": "asha@example.com", "phone": "..." },
  "lines": [ { "sku": "KEY-1", "quantity": 1 } ]
}`,
    ),
    q(
      undefined,
      'What is the main reason a graph database beats a relational one for "friends of friends of friends"?',
      [
        'It keeps all of its data in memory',
        'It compresses the stored rows better',
        'It never needs any index at all',
        'It follows stored links, not joins',
      ],
      3,
      'Relationships are stored as direct links between nodes, so each hop is cheap regardless of total data size. In SQL each hop is another self-join over the whole relationship table.',
    ),
    q(
      'Which is better',
      'A checkout must create an order, decrement stock and record a payment, all or nothing. Where should that data live?',
      [
        'In a relational database',
        'In a key-value store',
        'In a wide-column store',
        'In a document per table',
      ],
      0,
      'Several changes that must succeed or fail together across different records is exactly what an ACID transaction provides. Most NoSQL stores guarantee atomicity only within one key, document or partition.',
    ),
    q(
      'Spot the bug',
      'Under heavy traffic this rate limiter lets some users exceed 100 requests a minute. What is the flaw?',
      [
        'The key never gets any expiry',
        'Reading then writing is not atomic',
        'Redis cannot store integer counts',
        'The limit is compared with a string',
      ],
      1,
      'Two requests can both `GET` the same count, both add one and both `SET` it, losing an increment. A single atomic `INCR` (with an expiry) has no such gap.',
      `String key = "rate:" + userId + ":" + minute;
int count = Integer.parseInt(redis.get(key) == null ? "0" : redis.get(key));
if (count >= 100) return false;
redis.set(key, String.valueOf(count + 1));
return true;`,
    ),
  ],
  recall: [
    {
      prompt: 'Name the four NoSQL families, the data model of each, and one typical use.',
      answer:
        'Key-value: values looked up by exact key, often with TTLs and atomic counters (caches, sessions, rate limits). Document: JSON-like documents queried by any field, with related data embedded (catalogues, content). Wide-column: rows grouped by partition key and sorted by clustering key (time series, messaging at very high write volume). Graph: nodes and stored relationships (recommendations, fraud detection).',
    },
    {
      prompt: 'In a wide-column store, what do the partition key and clustering key do, and how do you design a table?',
      answer:
        'The partition key decides which node stores the rows and must be given in every query. The clustering key orders rows within a partition, allowing range reads. Design from the query: the value you always know becomes the partition key, the order you need becomes the clustering key, and a different query gets its own table. Bound partition size, for example with a time bucket.',
    },
    {
      prompt: 'What do you typically give up by moving data from a relational database to a NoSQL store?',
      answer:
        'Joins and ad hoc queries (only the planned access patterns are efficient), multi-record transactions (atomicity is usually limited to one key, document or partition), schema enforcement by the database, and often immediate consistency under failures. You also take on another system to operate and keep in sync.',
    },
  ],
};
