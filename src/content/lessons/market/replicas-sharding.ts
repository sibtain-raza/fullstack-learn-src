import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const replicasSharding: LessonSource = {
  id: 'mk-replicas-sharding',
  title: 'Scaling the database: read replicas, read-your-writes and sharding with a hash ring',
  level: 'Advanced',
  summary:
    'When one PostgreSQL is not enough: how read replicas add capacity and what replication lag does to correctness, how to route reads so a seller sees their own edit, and how consistent hashing lets you shard data across nodes while moving a fraction of keys when you add one.',
  objectives: [
    'Explain vertical scaling, read replicas and sharding, and which problem each one solves',
    'Describe replication lag and design routing that gives read-your-writes and skips lagging replicas',
    'Implement a consistent-hash ring with virtual nodes and measure its spread and its key movement against modulo hashing',
    'Name the costs of sharding (cross-shard queries, transactions, rebalancing) and the steps to try first',
  ],
  sections: [
    {
      heading: 'The ladder of database scaling',
      paragraphs: [
        'Every database eventually becomes the bottleneck, because the application tier scales by adding stateless copies and the database holds the state. The sensible order of remedies is the order of increasing cost. First, **make the queries cheaper**: indexes, plans, caching, fewer round trips. The earlier phases did exactly that and it is by far the best return, because a 200 ms query fixed once beats any architecture. Second, **scale up** (a larger machine, more memory so the working set stays in RAM): boring, effective, and good for years for most systems. Third, **add read replicas**. Fourth, **partition or shard** the data.',
        'Skip steps only with evidence. Teams that shard early pay its complexity on every feature for years to solve a problem they did not yet have, and many companies of large scale ran on one well-tuned primary with replicas for far longer than people expect. The load tests in the next lesson are how you find out where you really are.',
        'Terms. A **read replica** is a copy of the primary that applies its changes shortly afterwards and serves read-only queries. **Sharding** splits the data itself so that each node holds only part of it: sellers A to M on one database and N to Z on another. Replicas multiply **read** capacity but not write capacity (all writes still go to the single primary). Sharding multiplies both, at a much higher price.',
      ],
    },
    {
      heading: 'Replicas and the problem of lag',
      paragraphs: [
        'PostgreSQL streams its write-ahead log to replicas, which replay it. That takes time: usually milliseconds, but seconds or minutes during a heavy write burst, a long-running query on the replica, or a network problem. This **replication lag** is the whole difficulty, because a read from a replica may return **old data**. Consider the marketplace: a seller changes a price and the page reloads from a replica 800 ms behind, showing the **old price**. The seller concludes the save failed and saves again, or worse, a buyer sees a price that has already been corrected.',
        'Not every read cares. A buyer browsing the catalog can tolerate a second of staleness, and these reads are most of your traffic, which is why replicas pay off. A read that is **part of a write decision** must never use a replica: the stock check in checkout reads the primary inside the transaction, always, or you re-create the oversell bug.',
        'Two rules make replicas safe in practice. **Read-your-writes**: after a user changes something, send **that user\'s** reads to the primary for a short while (our `Router` uses a stick window, say five seconds, longer than typical lag), so people always see their own changes. Other users keep using replicas, so one seller\'s edit does not push everyone onto the primary. And **skip a lagging replica**: measure the lag (PostgreSQL exposes `now() - pg_last_xact_replay_timestamp()` on a replica) and when it exceeds a limit, route reads to the primary or another replica; when the lag is **unknown**, the primary is the safe default. The tests cover the writer\'s stickiness, other users staying on the replica, the stick window ending, a 30-second lag sending anonymous reads to the primary, and unknown lag defaulting to the primary.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/dbroute/route.go',
          code: `func (r *Router) choose(userID string) string {
	if r.Lag == nil || r.Lag() > r.MaxLag {
		return "primary" // an unknown or large lag means a replica could serve stale data
	}
	if t, ok := r.wrote[userID]; ok && r.now().Sub(t) < r.StickFor {
		return "primary" // this user's own recent write might not have reached the replica yet
	}
	return "replica"
}`,
        },
      ],
    },
    {
      heading: 'Sharding and consistent hashing',
      paragraphs: [
        'When the write volume or the data size outgrows one primary, you **shard**: pick a **shard key** (here, the seller id, so that one seller\'s products and orders live together), and a rule mapping each key to a node. The simplest rule is **`hash(key) mod N`**. It spreads keys evenly, and it has a disastrous property when N changes. We measured it on 40,000 keys going from 4 nodes to 5: **79% of the keys moved** to a different node. Adding a node would mean migrating most of your data at once, which is exactly the moment you can least afford to.',
        '**Consistent hashing** fixes this. Imagine a circle of numbers. Each node is placed on the circle at many points (**virtual nodes**, 200 here), and each key is hashed to a point and belongs to the **first node clockwise** from it. Adding a node adds its points to the circle and takes over only the keys between its points and the previous points. In the same experiment adding the fifth node moved **17% of the keys** (close to the ideal 1/5), and **every one of them moved to the new node**, none shuffled between old nodes. Removing a node hands only its own keys to its neighbours.',
        'The quality of the hash matters, and the first version of our ring showed how. Using FNV-1a alone, 40,000 keys over four nodes landed as **4,900, 5,900, 22,690 and 6,510**: one node held more than half. The virtual-node names (`db1#0`, `db1#1`, ...) differ only in the last character, and FNV barely changes its high bits for such inputs, so each node\'s points clustered together on the circle. Adding a bit-mixing finalizer (the one from MurmurHash3) gave **10,201, 9,773, 9,467 and 10,559**, within 6% of even. The lesson is general: **always measure the spread of a hash you choose**, with realistic keys, in a test.',
      ],
      walkthrough: {
        title: 'Adding a fifth database node to a ring of four',
        steps: [
          'The ring has 4 nodes with 200 virtual points each, 800 points around the circle. Each key is hashed and assigned to the next point clockwise, so each node owns about a quarter of the keys.',
          'The new node `db5` is added: 200 new points are inserted at positions derived from `db5#0` to `db5#199`, scattered all around the circle.',
          'A key whose next clockwise point is now one of the new points belongs to `db5`; every other key\'s next point is unchanged, so it keeps its owner. About 1/5 of keys move, all to `db5`.',
          'A migration job copies only those keys (found by comparing old and new owners) and then switches routing; nothing else is touched. With `hash mod N`, four of five keys would have moved.',
          'If `db2` later fails and is removed, only the keys it owned are reassigned, spread across the remaining nodes by their next points, so the others carry its load evenly.',
        ],
      },
    },
    {
      heading: 'The costs of sharding, and what to do first',
      paragraphs: [
        'Sharding trades a scaling problem for a set of permanent ones. **Cross-shard queries**: "top ten sellers by revenue" now needs every shard and a merge, and "all orders for buyer X" needs a lookup of which shards hold them. **Cross-shard transactions**: a join or a transaction touching two sellers on different shards cannot be one database transaction, so the saga and outbox patterns from earlier phases become your normal way of working. **Hot shards**: one huge seller makes one node much busier than the rest, and a good ring will not fix a key that is itself too heavy. **Operations**: backups, migrations, schema changes and monitoring multiply by the number of shards, and rebalancing is a live data migration.',
        'So before sharding, exhaust the cheaper options in order: fix slow queries, add indexes, cache hot reads, move heavy analytics to a replica or a separate warehouse, **partition large tables inside one PostgreSQL** (time-based partitions make deleting old data a single drop and keep indexes small), and archive cold data. Choose the shard key for **locality** (the data accessed together lives together), high **cardinality** (many distinct values) and even **load**. And consider managed or distributed SQL systems (Citus, Vitess, CockroachDB, Spanner) if you truly need to shard, so you do not build and operate the routing and rebalancing yourself.',
      ],
      callout: {
        tone: 'deep',
        title: 'The hash ring is useful far beyond databases',
        body: 'The same structure decides which cache node holds a key, which worker owns a user\'s WebSocket, and which Kafka-like partition a message goes to. Whenever a set of servers changes at runtime and you want most keys to stay where they are, consistent hashing is the answer.',
      },
    },
  ],
  takeaways: [
    'Scale in order of cost: fix queries, scale up, add read replicas, and only then shard, and only with measured evidence.',
    'Replicas add read capacity, not write capacity, and replication lag means a replica read can be stale.',
    'Route a user\'s reads to the primary for a short window after they write, skip replicas whose lag is too high or unknown, and never use a replica for a read that feeds a write decision.',
    'hash mod N moved 79% of keys when going from 4 nodes to 5; a consistent-hash ring moved 17%, all to the new node.',
    'Measure the spread of your hash (FNV alone gave 22,690 keys on one node; with mixing, within 6% of even), and weigh sharding\'s costs: cross-shard queries and transactions, hot shards and operations.',
  ],
  recall: [
    {
      prompt: 'What do read replicas scale and what do they not?',
      answer: 'They scale read capacity. All writes still go to the single primary, so write capacity is unchanged.',
    },
    {
      prompt: 'What is read-your-writes and how is it implemented here?',
      answer: 'A user sees their own changes. After a write the router sends that user\'s reads to the primary for a stick window, while other users keep using replicas.',
    },
    {
      prompt: 'Why is hash mod N a bad sharding rule?',
      answer: 'When N changes most keys map to a different node (79% moved going from 4 to 5), forcing a huge migration. A consistent-hash ring moves only about 1/N of keys.',
    },
    {
      prompt: 'Why did the first ring give one node more than half the keys?',
      answer: 'FNV-1a barely changes its high bits for virtual-node names that differ only in the last character, so a node\'s points clustered; a bit-mixing finalizer spread them evenly.',
    },
  ],
  exercises: [
    {
      title: 'Weighted nodes and a migration plan',
      prompt:
        'Extend the ring so a node can have a **weight**: `AddWeighted(node string, weight int)` places `vnodes * weight` points. Then write `Plan(old, new *Ring, keys []string) map[string][]string` returning, for each destination node, the keys that must be copied there when going from `old` to `new`. Test: a node with weight 2 gets about twice the keys of weight-1 nodes (within 15%), and after adding a node, `Plan` lists only keys whose owner changed and every one is destined for the new node.',
      hints: [
        'Reuse `Add`: loop `i < vnodes*weight` with the same naming, so a weight of 1 is identical to the old behaviour.',
        'Plan compares `old.Node(k)` with `new.Node(k)` for each key and appends to the map when they differ.',
        'Build the "new" ring by adding the extra node to a second ring constructed the same way, since a Ring is mutable.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/shard/weighted.go',
          code: `// AddWeighted places vnodes*weight points for the node, so a bigger machine owns proportionally more keys.
func (r *Ring) AddWeighted(node string, weight int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := 0; i < r.vnodes*weight; i++ {
		p := hash(fmt.Sprintf("%s#%d", node, i))
		r.owner[p] = node
		r.points = append(r.points, p)
	}
	sort.Slice(r.points, func(i, j int) bool { return r.points[i] < r.points[j] })
}

// Plan lists, per destination node, the keys that must be copied when the ring changes from old to new.
func Plan(old, new *Ring, keys []string) map[string][]string {
	moves := map[string][]string{}
	for _, k := range keys {
		if from, to := old.Node(k), new.Node(k); from != to {
			moves[to] = append(moves[to], k)
		}
	}
	return moves
}`,
        },
      ],
      explanation:
        'Weights let unequal machines carry unequal load. A plan computed by comparing the two rings is exactly the list of keys a migration job has to copy, and nothing else, which is what makes adding a node a bounded operation.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A read-routing component with read-your-writes and lag awareness, and a consistent-hash ring with tests that print the key spread over four nodes and the share of keys moved when adding a fifth, compared with modulo hashing, plus a written scaling plan with your thresholds.',
    minutes: 100,
    steps: [
      'Write `Router` with `Wrote`, `ForRead`, a stick window and a lag function; test the writer, another user, the end of the window, a lagging replica and unknown lag.',
      'Write the `Ring` with virtual nodes using FNV-1a and run the spread test; record how uneven it is, then add a bit-mixing finalizer and record the improvement.',
      'Write the movement test: add a fifth node and assert the ring moved under 30% of keys, all to the new node, while `hash mod N` moved over 70%.',
      'Write `SCALING.md`: the order of steps you would take as load grows, the number that would make you take each one, and which read in the marketplace must never use a replica.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A database is at 90% CPU on a read-heavy workload. Which step is usually the cheapest and best first?',
      [
        'Fix the slow queries, add indexes and cache hot reads',
        'Shard the data across eight databases immediately now',
        'Rewrite the application in a different language at once',
        'Add many replicas before looking at any query plan',
      ],
      0,
      'Making queries cheaper gives the biggest return for the least complexity. Sharding comes last.',
    ),
    q(
      undefined,
      'A seller changes a price and reloads the page, but a replica still shows the old price. What fixes this?',
      [
        'Route that seller\'s reads to the primary for a short window',
        'Send every read from every user to the primary for good',
        'Make the replica refuse all reads until lag reaches zero',
        'Ask the seller to wait an hour before reloading the page',
      ],
      0,
      'Read-your-writes: the writer\'s next reads go to the primary for a window longer than typical lag, while others still use replicas.',
    ),
    q(
      undefined,
      'Which read must never be served by a replica?',
      [
        'The stock check inside the checkout transaction',
        'A product page shown to an anonymous visitor',
        'A category listing on the home page of the shop',
        'A seller\'s monthly report that is built overnight',
      ],
      0,
      'A read that feeds a write decision needs current data inside the transaction, or the oversell bug returns.',
    ),
    q(
      'Predict the output',
      'Forty thousand keys are placed with hash mod N on 4 nodes and again on 5 nodes. Roughly what share of keys changes node?',
      [
        'About four fifths of them',
        'About one fifth of them',
        'Almost none of them at all',
        'Exactly half of them in total',
      ],
      0,
      'Changing N changes the result of the modulo for most keys (79% in our test), which is why it is a poor sharding rule.',
      `nodes4 := []string{"db1", "db2", "db3", "db4"}
nodes5 := append(append([]string{}, nodes4...), "db5")
moved := 0
for _, k := range keys { // 40,000 seller ids
	if shard.Modulo(k, nodes4) != shard.Modulo(k, nodes5) {
		moved++
	}
}`,
    ),
    q(
      undefined,
      'You add a node to a consistent-hash ring. Which statement is true?',
      [
        'Only keys moving to the new node change owner, about 1/N of them',
        'Every key is reassigned at random across all of the old nodes',
        'Keys can move between two old nodes as well as to the new one',
        'No key changes owner until the old nodes have been restarted',
      ],
      0,
      'The new node takes over the arcs next to its points, so keys move only to it, and about a fifth move when going from four to five.',
    ),
    q(
      undefined,
      'Why did the first ring put 22,690 of 40,000 keys on one node?',
      [
        'The hash gave poorly spread values for similar virtual node names',
        'That node had the most memory and so the ring favoured it',
        'The ring always favours the node that was added the earliest',
        'Keys are assigned by length and that node got the longest ones',
      ],
      0,
      'FNV-1a changes its high bits little when inputs differ in the last character, so the virtual nodes clustered. A mixing finalizer fixed it.',
    ),
  ],
};
