import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsDynamodb: LessonSource = {
  id: 'aws-dynamodb',
  title: 'DynamoDB: designing around access patterns',
  level: 'Advanced',
  summary:
    'Amazon DynamoDB is a key-value and document database that scales without limit if you design for how you read: partition and sort keys, Query versus Scan, conditional writes, optimistic locking and atomic counters.',
  objectives: [
    'Choose a partition key and sort key from the access patterns',
    'Explain why Query is cheap and Scan is not, and handle pagination',
    'Use conditional writes and a version attribute for optimistic locking',
    'Use update expressions for atomic changes instead of read-modify-write',
  ],
  sections: [
    {
      heading: 'A different way to think about data',
      paragraphs: [
        'With a relational database you model the **data** and answer questions later with joins and any query you like. **DynamoDB** is the opposite: it gives you very fast, predictable reads and writes at any scale, in exchange for a **narrow set of questions you must decide up front**. You model the **access patterns** first ("get an order by customer and id", "list a customer\'s orders by date") and shape the table around them. There are no joins, no ad-hoc queries, no foreign keys. In return a table handles a handful of requests or a million per second with single-digit-millisecond latency, with no servers or index tuning, and you pay per request (**on-demand**) or for provisioned capacity.',
        'Every item has a **primary key** that identifies it. A **partition key** alone gives plain key-value access. A **partition key plus a sort key** (a composite key) gives you a collection: all items with the same partition key are stored together, **ordered by the sort key**. The partition key is hashed to choose the physical partition, so items spread across machines, and the sort key lets you read a slice of one partition efficiently: "all orders for customer 42", "orders for customer 42 between two dates", "the latest 10". Choose a partition key with **many distinct values and even traffic**, because a single hot key (one celebrity, one tenant, today\'s date) concentrates load on one partition and limits throughput.',
        'Other limits shape design. An item is at most **400 KB**. Attributes are schemaless (items in a table can differ) with types such as string, number, binary, list, map and set. **Query** reads items by partition key (and an optional sort-key condition), efficiently, returning at most **1 MB per call** with a `LastEvaluatedKey` to continue. **Scan** reads the **whole table** and then filters, costing time and money in proportion to the table size; it is for exports and small tables, never for serving requests. If you need another access pattern, add a **global secondary index (GSI)**: a copy of the data keyed differently, maintained automatically (eventually consistent).',
      ],
      code: [
        {
          lang: 'java',
          file: 'Queries.java',
          code: `// Orders table: partition key customerId, sort key orderId
// Access pattern: a customer's orders in a date range (orderId starts with the date)
dynamo.query(b -> b.tableName("orders")
    .keyConditionExpression("customerId = :c AND orderId BETWEEN :from AND :to")
    .expressionAttributeValues(Map.of(
        ":c",    AttributeValue.fromS("cust-42"),
        ":from", AttributeValue.fromS("2026-04-01"),
        ":to",   AttributeValue.fromS("2026-04-30~"))));

// Continue while LastEvaluatedKey is present: a Query returns at most 1 MB per call.`,
        },
      ],
    },
    {
      heading: 'Writing safely: conditions, versions and atomic updates',
      paragraphs: [
        'DynamoDB is built for concurrent writers, so you must write defensively. A **conditional write** attaches a **condition expression** that must hold or the whole write is rejected with `ConditionalCheckFailedException`. `attribute_not_exists(orderId)` on a put makes "create only if new", turning an unconditional overwrite into a safe insert. `attribute_exists(orderId)` on an update means "only if it is already there", so an update never accidentally creates a half-filled item.',
        'The classic bug is **read-modify-write**: read the item, change it in code, write it back. Two concurrent callers both read version 5 and both write, and one change is silently lost (a **lost update**). Two tools fix it. **Optimistic locking** keeps a `version` attribute and writes with the condition `version = :expected` while setting `version = version + 1`. If someone else got there first the condition fails, and you re-read and retry or report a conflict. And for numeric changes, use an **update expression** that applies the change **on the server**: `SET totalCents = totalCents + :delta` is atomic, so forty concurrent increments produce exactly the sum, with no read at all. Atomic counters, sets and list appends are the tools to reach for before you reach for a lock.',
        'A few more habits. Use `ReturnValues ALL_NEW` to get the updated item back in the same call. Reads are **eventually consistent** by default (cheaper, may lag a moment after a write); request a **strongly consistent read** when you must see your own write. **Transactions** (`TransactWriteItems`) give all-or-nothing across up to 100 items when you really need them, at double the cost. Add a **TTL attribute** (an epoch-seconds timestamp) to let DynamoDB delete expired items for free, which suits sessions and temporary data. And remember pagination: a Query that reaches 1 MB stops, even if a `Limit` was not set, so always loop on `LastEvaluatedKey`.',
      ],
      walkthrough: {
        title: 'Two clerks update the same order',
        steps: [
          'Order `o-001` is stored with `status = NEW` and `version = 1`. Two clerks both open it in the admin tool, so both hold version 1.',
          'Clerk A marks it PAID. The service runs an update: `SET status = :s, version = version + 1` with the **condition** `version = 1`. It matches, the item becomes `PAID`, version 2.',
          'Clerk B, looking at a stale screen, marks it CANCELLED with the same condition `version = 1`. The stored version is now 2, so the condition **fails**, DynamoDB rejects the write, and the service throws a `StaleVersionException`.',
          'The admin tool tells clerk B "this order changed, reload". Nothing was silently overwritten; B sees PAID and decides again.',
          'Meanwhile a payment service adds a 5 euro fee with `SET totalCents = totalCents + :five`. This needs no version and no read, so it is safe even while A and B are fighting over the status.',
          'Without the condition, B\'s write would have replaced A\'s: the **lost update**. The version attribute plus a conditional write costs one extra attribute and prevents it.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never Scan to serve a request',
        body: 'A Scan reads every item in the table. It looks fine with 100 rows and becomes slow and expensive at 100 million. If a request needs it, you are missing a key or an index: redesign the keys or add a GSI for that access pattern.',
      },
    },
  ],
  takeaways: [
    'Design DynamoDB tables around known access patterns; there are no joins or ad-hoc queries.',
    'A partition key spreads data; a sort key orders items within a partition so you can read slices with Query.',
    'Choose partition keys with many values and even traffic to avoid hot partitions; items are at most 400 KB.',
    'Query is efficient and returns at most 1 MB per call (follow LastEvaluatedKey); Scan reads the whole table.',
    'Conditional writes prevent overwrites; a version attribute gives optimistic locking against lost updates.',
    'Use update expressions (SET x = x + :n) for atomic changes instead of read-modify-write; use TTL for expiry.',
  ],
  exercises: [
    {
      title: 'Model a chat app',
      prompt:
        'Design the key schema for a chat app\'s messages. Required: show the latest 50 messages of a conversation, load older messages page by page, show a user\'s unread count per conversation, and delete a conversation\'s messages after 30 days. Choose the partition key, sort key, how you store the unread counter safely, and how expiry works. Say which patterns need a GSI and what a hot partition would look like. Then run the lab.',
      hints: [
        'Which key puts all messages of a conversation together and ordered by time?',
        'A counter updated by many writers must be atomic.',
        'What attribute can DynamoDB use to delete items for you?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Table messages:  partition key conversationId, sort key a time-ordered id (timestamp or ULID).
Latest 50:       Query with ScanIndexForward=false and Limit=50. Older pages: use LastEvaluatedKey as the next start key.
Unread count:    a separate item (userId, conversationId) with an atomic counter: SET unread = unread + :one on each message,
                 and SET unread = :zero when the user opens the conversation. No read-modify-write.
Expiry:          a ttl attribute (epoch seconds, created + 30 days) with TTL enabled on the table.
GSI:             only if you need "all messages by user"; key it userId / time.
Hot partition:   one enormous group chat with very high write volume; split by (conversationId, hour bucket) if needed.`,
        },
      ],
      explanation:
        'Every requirement became either a key choice, an atomic expression or a table setting. None needed a scan.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'An order repository on DynamoDB: a composite key table, conditional create, paginated Query and sort-key ranges, optimistic locking with a version attribute, and atomic counters that survive concurrent callers.',
    minutes: 55,
    steps: [
      'Start the emulator and run `./lab aws-dynamodb`. One uniquely named table is created for the test class and dropped at the end.',
      '`createTable()` uses partition key `customerId` and sort key `orderId`, on-demand billing, waits until the table exists and tolerates it already existing. `create` is a conditional put (`attribute_not_exists(orderId)`) that always stores version 1.',
      '`listForCustomer` and `listForCustomerBetween` are Queries (never Scans) that follow `LastEvaluatedKey`; the tests use a page size of 5 against 12 items.',
      '`updateStatus` is the optimistic lock: `SET #st = :s, version = version + :one` with the condition `version = :expected`, returning the new item. `addToTotal` uses `SET totalCents = totalCents + :delta` with `attribute_exists`; the tests run 40 concurrent increments and 8 competing writers.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Two services update the same order and occasionally one change disappears. What is the flaw in this update?',
      [
        'It uses a string status value',
        'It reads, modifies and writes back',
        'It does not use a transaction',
        'It reads with a strong consistency',
      ],
      1,
      'Read-modify-write loses updates when two callers read the same version and both write. A conditional write on a version attribute, or an atomic update expression, prevents it.',
      `Order o = repo.get(c, id);
o.setTotal(o.total() + 500);       // another caller may have changed it meanwhile
repo.put(o);                       // unconditional overwrite`,
    ),
    q(
      'Which is better',
      'You need "all orders of customer 42, newest first". What is the right DynamoDB operation?',
      [
        'A Scan with a filter on customer',
        'A Query on the partition key',
        'A GetItem for each order id',
        'A transaction across all items',
      ],
      1,
      'A Query reads only the items with that partition key, ordered by the sort key (reverse with ScanIndexForward=false). A Scan reads the entire table first, which does not scale.',
    ),
    q(
      'Predict the output',
      'Forty callers each run the update SET totalCents = totalCents + :delta with delta 25 on an item that starts at 0. What is the final total?',
      ['25', '400', '1,000', 'It varies by timing'],
      2,
      'An update expression is applied atomically on the server, so no increment is lost: 40 × 25 = 1,000. The same logic as read-modify-write would give varying results.',
    ),
    q(
      undefined,
      'Why does a partition key such as today\'s date cause trouble for a busy table?',
      [
        'Dates cannot be sorted',
        'All writes hit one partition',
        'Queries need the full year',
        'Items become too large',
      ],
      1,
      'A key with few distinct values concentrates the traffic on one partition, which has a throughput limit. Choose keys with many values, such as customer or conversation id.',
    ),
    q(
      undefined,
      'What does a failed ConditionExpression on a put usually tell you?',
      [
        'The table needs more capacity',
        'The condition did not hold',
        'The network dropped the call',
        'The item exceeded 400 KB',
      ],
      1,
      'ConditionalCheckFailedException means the precondition (for example the item must not exist, or the version must match) was false, so the write was rejected and nothing changed.',
    ),
  ],
  recall: [
    {
      prompt: 'How do partition and sort keys work and how do you choose them?',
      answer:
        'The partition key is hashed to place the item, spreading data across machines; the sort key orders items within a partition so Query can read slices (ranges, latest N). Choose the keys from the access patterns, with a partition key that has many values and even traffic to avoid hot partitions. A GSI adds another key for another pattern.',
    },
    {
      prompt: 'Compare Query and Scan, and say how pagination works.',
      answer:
        'Query reads only items for a partition key (plus a sort-key condition), efficiently. Scan reads the whole table then filters, costing proportional to table size, so it is only for exports or tiny tables. Both return at most 1 MB per call with a LastEvaluatedKey, which you pass as ExclusiveStartKey until it is absent.',
    },
    {
      prompt: 'How do you avoid lost updates in DynamoDB?',
      answer:
        'Never read-modify-write blindly. Use conditional writes (attribute_not_exists for inserts), optimistic locking with a version attribute (write with condition version = :expected and set version = version + 1, retry or report on ConditionalCheckFailedException), and update expressions such as SET x = x + :n for atomic counters. Transactions give all-or-nothing across items when needed.',
    },
  ],
};
