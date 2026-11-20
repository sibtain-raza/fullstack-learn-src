import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const nosqlCap: LessonSource = {
  id: 'mk-nosql-cap',
  title: 'Choosing a database that is not relational: documents for reviews, the CAP trade-off and eventual consistency',
  level: 'Advanced',
  summary:
    'Store product reviews and free-form attributes in MongoDB where the data is read and written whole, with a unique index, a schema validator and an aggregation pipeline, and learn when that beats PostgreSQL. Then model three replicas and a network partition to see what CAP really forces: refuse requests, or answer differently on each side and sell the last item twice.',
  objectives: [
    'Name the four families of NoSQL stores and the access pattern each is good at',
    'Model reviews as documents in MongoDB, with indexes, a validator and an aggregation pipeline',
    'Explain the CAP theorem precisely and show CP and AP behaviour during a partition',
    'Choose between a relational and a document store for a given piece of marketplace data, and say what you give up',
  ],
  sections: [
    {
      heading: 'More than one kind of database',
      paragraphs: [
        'PostgreSQL has carried this project so far, and it should remain the default: it gives transactions, constraints, joins and a mature ecosystem. "NoSQL" is a loose name for stores built for access patterns where a relational database is awkward or expensive. There are four common families. A **key-value** store (Redis, DynamoDB) maps a key to a value and is extremely fast for lookups by key. A **document** store (MongoDB) keeps self-contained JSON-like documents that can differ in shape. A **wide-column** store (Cassandra) spreads huge write-heavy tables across many machines. A **graph** database (Neo4j) stores nodes and relationships for questions like "friends of friends". Each trades some relational power, usually joins and multi-row transactions, for scale or flexibility.',
        'Choose by access pattern, not fashion. A good fit for documents has three properties: the data is read and written **as a whole unit**, its shape **varies** between items, and it is rarely joined to other data. Product reviews fit. A review is created once, shown with its text and ratings, and mostly queried by product. Different categories collect different details: shoe reviews note "fit: runs small", laptop reviews note "battery_h: 12". In a relational schema that is a column per attribute that is NULL for most rows, or an entity-attribute-value table that is painful to query. In a document it is just a map.',
        'What stays in PostgreSQL is equally clear: orders, payments, inventory and the ledger need multi-row transactions and constraints, which is why the marketplace never moved them. Using a second database is a cost, because you now run, back up, monitor and secure two systems, so adopt one only when a measured access pattern justifies it.',
      ],
    },
    {
      heading: 'Reviews as documents in MongoDB',
      paragraphs: [
        'The package `internal/reviews` uses the official Go driver against MongoDB 7. A `Review` has a product id, user id, stars, text, a free-form `attrs` map and a timestamp. `Setup` creates the collection with two indexes and a **validator**. The unique index on `(product_id, user_id)` enforces one review per user per product: our test added a second review by the same user and received `ErrDuplicate` from the duplicate-key error. The compound index on `(product_id, at descending)` serves the main query, the newest reviews of a product; we asked the server to **explain** that query and confirmed the plan used `IXSCAN`, not `COLLSCAN`, which is the document-store version of the query-plans lesson.',
        'A document database has no fixed schema, but it can still refuse nonsense. The collection is created with a `$jsonSchema` validator requiring product, user, stars, text and time, and limiting stars to 1 to 5. The test **bypassed the application code** and inserted a document with `stars: 7` straight into the collection; the server refused it. This matters: "schemaless" does not mean "rules-free", and validation in the database protects you from the script and the second service that skips your Go checks.',
        'Flexibility is demonstrated by three reviews with different attributes: a shoe with `fit` and `size`, a laptop with `battery_h` and `ram_gb`, and a mug with none. No migration was needed and the queries `attrs.fit = "runs small"` and `attrs.battery_h = 12` each found exactly the right review. An **aggregation pipeline** does reporting inside the database: group by product, compute the average and count, keep only products with at least three reviews, sort by average. In the test, product `b` with four five-star reviews ranked first, product `a` with thirty mixed reviews second, and product `c` with a single review was excluded, because one review is not a ranking.',
        'Design choice: **embed or reference**. Embedding puts related data inside one document (a review\'s replies inside the review), which reads in one fetch but makes the document grow without bound if replies are unlimited. Referencing stores ids and needs a second query. Embed what is bounded and read together; reference what grows or is shared. And because MongoDB does not join across collections as cheaply as SQL, you shape documents around the queries you will run, the reverse of normalizing around the facts.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/reviews/reviews.go',
          code: `c := db.Collection(name)
_, err := c.Indexes().CreateMany(ctx, []mongo.IndexModel{
	// one review per user per product: the index is the rule
	{Keys: bson.D{{Key: "product_id", Value: 1}, {Key: "user_id", Value: 1}}, Options: options.Index().SetUnique(true)},
	// newest reviews of a product, served from the index
	{Keys: bson.D{{Key: "product_id", Value: 1}, {Key: "at", Value: -1}}},
})

// An aggregation pipeline: group, filter and sort inside the database.
cur, err := s.C.Aggregate(ctx, mongo.Pipeline{
	{{Key: "$group", Value: bson.M{"_id": "$product_id", "avg": bson.M{"$avg": "$stars"}, "n": bson.M{"$sum": 1}}}},
	{{Key: "$match", Value: bson.M{"n": bson.M{"$gte": minCount}}}},
	{{Key: "$sort", Value: bson.D{{Key: "avg", Value: -1}, {Key: "_id", Value: 1}}}},
})`,
        },
      ],
    },
    {
      heading: 'CAP: what a partition forces you to give up',
      paragraphs: [
        'The moment data lives on several machines, a network problem can split them into groups that cannot talk to each other: a **partition**. The **CAP theorem** says that during a partition a system must choose between **consistency** (every read sees the latest write, or the system refuses) and **availability** (every request to a working node gets an answer, even if it may be stale). It is often misquoted as "pick two of three"; the real statement is narrower: partitions will happen, so when one does, you choose C or A. When there is no partition you can have both, and the interesting trade-off then is latency against consistency.',
        'The package `internal/capdemo` models three replicas deterministically so the choice can be seen. In **CP** mode a write or read needs a **majority** (two of three) on the same side. Partition replica `c` away from `a` and `b`: `c` alone cannot reach a majority, so both its writes and its reads fail with `ErrNoQuorum`, because its data may be stale. The majority side keeps working, and after healing, `c` reads the newest value. Nobody ever sees two different truths, at the price that the isolated node is unavailable. In **AP** mode every replica answers from what it has. During the same partition a write of 9 on the majority side and a write of 7 on `c` both succeed; reading stock gave **9 on one side and 7 on the other**. After healing, **last write wins**: everyone saw 9 and the write of 7 was silently lost.',
        'The test that makes the cost concrete: stock of one item, a buyer on each side of the partition. In CP the second buyer is refused, so the item was sold **once**. In AP both sides saw "1" and both sold it, so it was sold **twice**. That is the oversell the Orders phase worked so hard to prevent, and it is why inventory and money use a CP system (a single PostgreSQL primary with synchronous commit) while the review counter, a product-view count or a "recently viewed" list can be AP: being briefly wrong or merging later costs nothing. The decision is per piece of data, not per company.',
        '**Eventual consistency** is the AP bargain: if writes stop, all replicas converge to the same value. How they converge is a design decision. Last-write-wins is simple and loses updates. Better options are **merge functions** (a shopping cart as a set where union keeps both sides\' additions), **version vectors** that detect concurrent writes and hand the conflict to the application, and **CRDTs**, data types designed so merges always converge. MongoDB itself is a primary-secondary system: writes go to one primary and, with a majority write concern and majority reads, it behaves as CP for those operations, while reads from secondaries are faster and may lag. Check the settings of any store you adopt, because the defaults decide which side of CAP you are on.',
      ],
      walkthrough: {
        title: 'Two buyers, one item, a split network',
        steps: [
          'Three replicas hold `stock = 1`. A network failure separates replica `c` from `a` and `b`. Buyer one is served by `a`, buyer two by `c`.',
          'In CP mode, buyer one reads `stock` through a majority (a and b) and sees 1, then writes 0 with a majority. Buyer two\'s read at `c` finds no majority and is refused, so the page shows "try again shortly".',
          'In AP mode, buyer two\'s read at `c` returns its local value 1, and the write of 0 succeeds locally. Both buyers receive a confirmation and the item is sold twice.',
          'The network heals. In CP mode `c` catches up and everyone agrees on 0. In AP mode last-write-wins keeps one of the two writes of 0 and the system has no record that two sales happened.',
          'The business must now apologise to one buyer. That cost, compared with a refused request, is what decides whether this data should be CP or AP.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Ask the business the CAP question',
        body: 'For each piece of data ask: if two sides disagree for a minute, which is worse, refusing a customer or telling one of them something untrue? Money and stock say refuse; likes and view counts say answer.',
      },
    },
  ],
  takeaways: [
    'Choose a store by access pattern: key-value for lookups, documents for whole units with varying shape, wide-column for huge writes, graph for relationships; keep transactional data in PostgreSQL.',
    'In MongoDB a unique compound index enforced one review per user per product, and explain() confirmed an index scan for the newest-reviews query.',
    'A $jsonSchema validator refused stars of 7 even when the application was bypassed: schemaless does not mean rules-free.',
    'CAP: during a partition choose consistency (refuse the minority side) or availability (answer differently on each side).',
    'In the model, AP sold the last item twice and last-write-wins lost a write, while CP refused one buyer; decide CP or AP per piece of data.',
  ],
  recall: [
    {
      prompt: 'What makes review data a good fit for a document store?',
      answer: 'It is read and written as a whole, its attributes vary by product category, and it is rarely joined to other data.',
    },
    {
      prompt: 'What does the CAP theorem actually say?',
      answer: 'When a network partition happens, a system must choose between consistency and availability; without a partition it can offer both.',
    },
    {
      prompt: 'What happened to the write of 7 in the AP model after healing?',
      answer: 'Last-write-wins kept the newest timestamp, so the write of 7 was silently lost.',
    },
    {
      prompt: 'Why is a validator useful in a schemaless database?',
      answer: 'It lets the database refuse invalid documents from any writer, including code that bypasses the application checks.',
    },
  ],
  exercises: [
    {
      title: 'Make a cart merge instead of lose',
      prompt:
        'In `capdemo`, last-write-wins would lose an item added on one side of a partition. Model a cart as a set: add `PutSet(at, key, item)` that, in AP mode, adds the item to the local side\'s set, and make `Heal` merge by **union** instead of picking one value. Test that during a partition `a` adds "desk" and `c` adds "lamp", and after healing every replica has both.',
      hints: [
        'Store sets as a separate map of map[string]struct{} per replica.',
        'On heal, compute the union of every replica\'s set for each key and write it to all of them.',
        'Union is commutative and idempotent, which is why the order of merging does not matter.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/capdemo/capdemo.go',
          code: `// A set that merges by union: both sides' additions survive, in any order, however often they are merged.
func (r *Replica) addToSet(key, item string) {
	if r.sets == nil {
		r.sets = map[string]map[string]struct{}{}
	}
	if r.sets[key] == nil {
		r.sets[key] = map[string]struct{}{}
	}
	r.sets[key][item] = struct{}{}
}

func (c *Cluster) mergeSets() {
	union := map[string]map[string]struct{}{}
	for _, r := range c.R {
		for k, s := range r.sets {
			if union[k] == nil {
				union[k] = map[string]struct{}{}
			}
			for it := range s {
				union[k][it] = struct{}{}
			}
		}
	}
	for _, r := range c.R {
		r.sets = map[string]map[string]struct{}{}
		for k, s := range union {
			r.sets[k] = map[string]struct{}{}
			for it := range s {
				r.sets[k][it] = struct{}{}
			}
		}
	}
}`,
        },
      ],
      explanation:
        'A merge that is commutative and idempotent converges whatever order replicas exchange data in. That is the idea behind CRDTs and why a cart is a good AP candidate while a stock counter is not.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A reviews package on MongoDB with a unique per-user-per-product index, a newest-first compound index confirmed by explain, a JSON-schema validator tested by bypassing the code, flexible attributes queried without migration and an aggregation pipeline for ratings, plus a deterministic three-replica model that shows CP refusing the minority side and AP selling the last item twice.',
    minutes: 120,
    steps: [
      'Start MongoDB in a container; write `Setup` with the two indexes and the validator, and `Add` with duplicate and range handling.',
      'Write tests: duplicate review refused, validator refuses stars 7 via a raw insert, attribute queries across categories, explain shows IXSCAN, and the ratings pipeline ranks and excludes correctly.',
      'Write the replica model with CP (majority needed) and AP (local answers) modes, partition and heal; test the minority refusal, the two different answers and the lost write.',
      'Write the last-item test for both modes, then add the union-merge cart from the exercise and decide which of your marketplace data is CP and which is AP.',
    ],
  },
  quiz: [
    q(
      undefined,
      'During a network partition, a CP system receives a write on the side that cannot reach a majority. What does it do?',
      [
        'It refuses the write, keeping every reader from seeing two different truths',
        'It accepts the write on that side and merges it with the other side later on',
        'It accepts the write and copies it to both sides at once over the broken link',
        'It deletes the data on that side until the network is working correctly again',
      ],
      0,
      'A CP system gives up availability on the minority side so that consistency is never violated.',
    ),
    q(
      undefined,
      'In the AP model, what became of the write of 7 after the partition healed?',
      [
        'It was lost, because last-write-wins kept the newer write of 9',
        'It was kept, because the larger of the two values always wins out',
        'It was merged with 9 into a single value by adding the numbers up',
        'It was refused at that moment because the data had already changed',
      ],
      0,
      'Last-write-wins picks the newest timestamp and silently discards the other write.',
    ),
    q(
      undefined,
      'Which marketplace data is the best candidate for an AP, eventually consistent store?',
      [
        'A product view counter, where a briefly wrong number costs nothing',
        'The stock level of the last unit, where two sales would be an oversell',
        'The ledger of seller payouts, where every cent has to be accounted for',
        'The payment status of an order, where a mistake would charge a buyer twice',
      ],
      0,
      'Being briefly stale is harmless for a counter, but money and stock need consistency.',
    ),
    q(
      'Predict the output',
      'What happens at the last line?',
      [
        'The insert is refused by the validator, even though the application code was bypassed',
        'The insert succeeds, because a schemaless collection accepts any document you send it',
        'The insert succeeds, and a background job later removes the invalid review from it',
        'The insert is refused only if the unique index on product and user already has a match',
      ],
      0,
      'The collection was created with a $jsonSchema validator limiting stars to 1 to 5, and the server enforces it for every writer.',
      `// collection created with validator: stars is an int between 1 and 5
_, err := s.C.InsertOne(ctx, bson.M{
	"product_id": "p", "user_id": "u", "stars": int32(7), "text": "x", "at": "now",
})
fmt.Println(err != nil)`,
    ),
    q(
      undefined,
      'You query the newest reviews of a product and want to confirm the index is used. What do you look for in explain?',
      [
        'An IXSCAN stage, rather than a COLLSCAN stage that reads the whole collection',
        'A COLLSCAN stage, because it shows the collection was scanned completely',
        'A $group stage, because it shows the results were grouped by the product',
        'A $lookup stage, because it shows that the reviews were joined to products',
      ],
      0,
      'An index scan reads only the matching range; a collection scan reads every document.',
    ),
    q(
      undefined,
      'Why do orders and payments stay in PostgreSQL rather than moving to a document store?',
      [
        'They need multi-row transactions and constraints that protect money and stock',
        'A document store cannot hold numbers, so a price could not be stored in it',
        'PostgreSQL is always faster than a document store for every kind of query',
        'Document stores cannot be backed up, so the financial data would be at risk',
      ],
      0,
      'Money and inventory depend on atomic multi-row changes and constraints, which relational databases provide most simply.',
    ),
  ],
};
