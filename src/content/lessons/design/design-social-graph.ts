import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designSocialGraph: LessonSource = {
  id: 'design-social-graph',
  title: 'Worked design: data structures for a social network',
  level: 'Advanced',
  summary:
    'Model friendships as a graph and answer "how are we connected?" and "who should I follow?" across hundreds of millions of users: adjacency lists, breadth-first search, bidirectional search, and what changes when the graph no longer fits on one machine.',
  objectives: [
    'Represent a social graph and size it',
    'Find the shortest connection between two users with BFS and bidirectional BFS',
    'Compute friend suggestions from mutual friends',
    'Design the graph store when it is sharded across machines',
  ],
  designFirst:
    'Design the data structures and services behind a social network\'s graph: users befriend each other, and the product needs (1) the shortest chain of friends between two users, and (2) a list of "people you may know". Write your assumptions (users, friends per user), how you store the graph, how you would find the shortest path, what gets slow at 500 million users, and what you would do about it. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** Add and remove a friendship (undirected, both people must agree; a follower model is directed, and the same structures work). Given two users, find the **shortest path** between them (how many hops). Given a user, suggest **people they may know**. **Out of scope**: the feed, messaging, privacy settings, ranking suggestions with machine learning. **Non-functional.** Queries must be interactive (well under a second), friendship changes must be reflected quickly, and the system must handle very popular nodes.',
        '**Numbers.** Assume 500 million users, an average of 300 friends each. That is 500 M × 300 = 150 billion **edge entries** (each friendship is stored twice, once per side), which is 75 billion friendships. At 8 bytes per user id, the adjacency data is about **1.2 TB**. That does not fit in one machine\'s memory, but it fits comfortably in a **cluster of memory-rich machines** (a few dozen machines with 64 GB each, with replicas). Query rate: if 100 million users do about 2 graph queries a day, that is 2,000 a second. The graph is **read-heavy and the reads are small and local**: "get this user\'s friends" is the primitive everything else is built from.',
        'The shape of the data is important. Social graphs are **sparse** (300 friends out of 500 million possible), **small-world** (any two people are connected by about 4 to 6 hops), and have **hubs** (accounts with millions of connections). The small-world property is both a gift and a trap: shortest paths are short, but the number of people within a few hops **explodes**. With 300 friends each, 3 hops reaches about 27 million people.',
      ],
    },
    {
      heading: 'Step 2: representing the graph',
      paragraphs: [
        'The standard in-memory structure is an **adjacency list**: a map from user id to the collection of that user\'s friend ids. It uses space proportional to the number of edges (versus an adjacency matrix, which would be 500 million squared, impossible), gives you a user\'s friends in one lookup, and adding or removing an edge is O(1) with a hash set. For an undirected friendship, add each id to the other\'s list. For storage, a user\'s adjacency list is one **row** keyed by user id (in a key-value store, a wide-column store such as Cassandra, or a graph database), which makes "friends of X" a single-partition read.',
        'The queries are all **graph traversals**. "Are A and B friends?" is a set-membership check. "Mutual friends of A and B" is a set intersection of two adjacency lists. "Friends of friends" is a two-step expansion. "Shortest path" is **breadth-first search** (BFS): explore all users at distance 1, then distance 2, and so on, until you meet the target. BFS visits nodes in order of distance, so the **first time** you reach the target you have the shortest path. You keep a `visited` set (to avoid cycles) and a `parent` map (to rebuild the path).',
      ],
      code: [
        {
          lang: 'java',
          file: 'Bfs.java',
          code: `Optional<List<String>> shortestPath(String from, String to) {
    Map<String, String> parent = new HashMap<>();
    Deque<String> queue = new ArrayDeque<>(List.of(from));
    parent.put(from, null);
    while (!queue.isEmpty()) {
        String user = queue.poll();
        if (user.equals(to)) return Optional.of(rebuild(parent, to));
        for (String friend : friends(user)) {
            if (parent.putIfAbsent(friend, user) == null) queue.add(friend);   // first visit
        }
    }
    return Optional.empty();                  // not connected
}`,
        },
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Plain BFS is too slow at this size.** If the target is 6 hops away and everyone has 300 friends, BFS from one side visits on the order of 300^5 users before reaching it: far more than the whole network, so in practice it visits **most of the graph**. **Bidirectional BFS** fixes the explosion by searching from **both ends** at once: expand a level from the source, then a level from the target, and stop when the two searches **meet**. Each side only needs to go about **half the distance**. For a distance of 6, each side expands 3 levels, about 300^3 = 27 million users per side instead of 300^6. That is a reduction of **orders of magnitude** (roughly the square root of the work), and it is the single most important idea in this design. Expand the side with the **smaller frontier** first to keep the work balanced, and finish when a node is discovered by both searches.',
        '**Friend suggestions** ("people you may know") use **mutual friends**. Take the friends of your friends, remove yourself and your current friends, and count how many of your friends each candidate shares with you. Rank by that count (more mutual friends means more likely to know them). Computing this on demand for a user with 300 friends touches about 90,000 entries, which is fine; for **hubs** (a friend with a million connections) skip or sample their lists, since a hub adds little signal. For heavy use, **precompute** suggestions offline in a batch job (a map-reduce over the graph) and store the top results per user, refreshing them periodically.',
        '**Sharding the graph.** When the graph no longer fits on one machine, partition the users across machines (hash of user id; the earlier partitioning lesson applies). A user\'s adjacency list lives on one **shard**. A BFS then needs to look up friends on **other** shards at every step: each level becomes a **batch of requests** to many shards (group the frontier\'s users by shard, send one request per shard, merge the results). A **lookup service** maps user id to shard. Latency is dominated by the number of network round trips, which is why **fewer levels** (bidirectional search) matters even more across machines: three levels from each side is far fewer round trips than six from one.',
        'Two refinements help. **Smart partitioning** places friends on the same shard (by region, school or community detection) so that traversals cross fewer shards, at the cost of a more complex and less even partitioning. And **caching** hot adjacency lists (popular users) in memory on the query servers cuts shard lookups. For anything past a few hops, accept **approximate** answers: cap the search depth (say 6) and cap the visited nodes (say a few million), and answer "no short connection found" rather than let one query consume the cluster.',
      ],
      walkthrough: {
        title: 'Finding the path from Ann to Zed in 6 hops',
        steps: [
          '**Plain BFS** from Ann: level 1 is her 300 friends, level 2 is about 90,000, level 3 about 27 million, and level 4 is already most of the network. By level 6 it has touched nearly everyone. Far too much work for one query.',
          '**Bidirectional**: keep `visitedA = {Ann}` and `visitedZ = {Zed}`, with a frontier on each side. Expand the **smaller frontier** one level: at first both are 1, so expand Ann\'s: it becomes her 300 friends.',
          'Now Zed\'s frontier (1) is smaller: expand it to his 300 friends. Check whether any of Zed\'s friends is in `visitedA`. No. Expand whichever frontier is smaller again, alternating.',
          'After 3 levels from each side, each side has visited about 27 million users, and the sets **intersect**: some user M is in both. That meeting point proves a path Ann ... M ... Zed of total length 3 + 3 = 6.',
          'Rebuild the path by following the `parent` links from M back to Ann, and from M forward to Zed (the parents on Zed\'s side), then join them.',
          'The work was about 2 × 27 million node visits instead of billions. Across shards, each level is one batched request per shard, so the query needs about 6 rounds of batched calls in total, not hundreds of thousands of single lookups.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and limits',
      paragraphs: [
        '**Updates.** Friendship changes write to two adjacency lists, which may be on **different shards**: a distributed write that must be applied to both. Make it idempotent (adding an existing edge is a no-op) and retry until both sides are written (a queue of "edge" events), accepting that for a moment one side shows the friendship and the other does not. Unfriending is the same in reverse. The source of truth can be a relational table of edges (`user_a, user_b`) with the in-memory graph rebuilt from it.',
        '**Failure.** Shards are replicated, so a lost machine is served from a replica. If a shard is slow or down during a BFS, return a partial result or a clear "try again", because a traversal touches many shards and the chance that one is slow rises with the number of lookups. Use timeouts per batch and a global budget per query.',
        '**Measure**: query latency percentiles by search depth, nodes visited per query (it should be orders of magnitude below the graph size), cache hit rate on adjacency lists, shard load balance (hubs create hot shards), and the age of precomputed suggestions. A query that visits far more nodes than expected is the early sign that a hub or a missing depth cap is about to hurt.',
      ],
      callout: {
        tone: 'deep',
        title: 'Why meeting in the middle works',
        body: 'The search frontier grows exponentially with depth, so cost is roughly b^d. Searching from both ends costs 2 × b^(d/2). For b = 300 and d = 6 that is about 54 million instead of 729 billion: the exponent is halved, not just the constant.',
      },
    },
  ],
  takeaways: [
    'Store the graph as adjacency lists (map from user to friends): space proportional to edges, one lookup per user.',
    'Social graphs are sparse, small-world and have hubs: paths are short but the nodes within a few hops explode.',
    'BFS finds a shortest path in an unweighted graph; bidirectional BFS halves the search depth and cuts the work from b^d to about 2 × b^(d/2).',
    'Expand the smaller frontier first, and stop at the first node both searches have reached.',
    'Suggestions: friends of friends minus existing friends, ranked by mutual friend count; precompute for heavy use and skip hubs.',
    'When sharded, each BFS level is a batched request per shard, so fewer levels means far fewer round trips; cap depth and visited nodes.',
  ],
  exercises: [
    {
      title: 'Cost the searches',
      prompt:
        'Everyone has 100 friends and two users are 6 hops apart. Estimate nodes visited by (1) plain BFS to depth 6, and (2) bidirectional BFS with 3 levels each side. Then explain how you would answer "mutual friends of A and B" for users with 300 and 5,000 friends, and what you would do about a celebrity friend with 50 million connections when computing suggestions. Run the lab to build bidirectional BFS and suggestions.',
      hints: [
        '100^6 versus 2 x 100^3.',
        'Intersect the smaller list against the larger one\'s set.',
        'Does a hub tell you much about who you know?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Plain BFS to depth 6:   ~100^6 = 1 trillion (in practice: most of the network, hundreds of millions).
Bidirectional (3+3):    ~2 x 100^3 = 2 million. About 500,000 times less.
Mutual friends:         put the larger list in a hash set (5,000 entries) and iterate the smaller one (300),
                        checking membership: O(300), not O(5,000 x 300).
Celebrity friend:       skip or sample hubs when expanding friends-of-friends: a person with 50 million connections
                        is a weak signal that you know someone, and expanding them would dominate the cost.`,
        },
      ],
      explanation:
        'In graph problems the exponent is what matters: halving the depth squares-roots the work. And hubs need explicit handling.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'An undirected social graph with adjacency lists, a bidirectional BFS shortest path that expands far fewer nodes than plain BFS, and mutual-friend based suggestions.',
    minutes: 55,
    steps: [
      'Run `./lab design-social-graph`. `SocialGraph` keeps adjacency lists in memory. The tests compare your path lengths against a plain BFS and check how many nodes you expand.',
      '`addFriendship(a, b)` is undirected and idempotent; a user cannot befriend themselves. `friends(user)` returns the set (empty for unknown users).',
      '`shortestPath(a, b)` returns the user ids from a to b inclusive with the fewest hops, or empty if either user is unknown or they are not connected. `a == b` gives a path of one user. Search from both ends, always expanding the side with the smaller frontier by one full level.',
      '`nodesExpanded()` reports how many users had their friend lists read in the last `shortestPath` call. `suggestions(user, limit)` returns non-friends (not the user) ordered by the number of mutual friends, descending, ties alphabetical.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Two users are 6 hops apart and everyone has about 300 friends. Which search does the least work?',
      [
        'Plain BFS from the source',
        'Bidirectional BFS from both ends',
        'Depth-first search from the source',
        'Scanning all users for a match',
      ],
      1,
      'Bidirectional BFS searches about 3 levels from each side, roughly 2 × 300^3 nodes, instead of 300^6. DFS does not even guarantee a shortest path.',
    ),
    q(
      'Predict the output',
      'Ann is friends with Bob and Cy. Bob is friends with Ann, Dee and Eve. Cy is friends with Ann and Dee. Whom would "people you may know" rank first for Ann?',
      ['Dee', 'Eve', 'Bob', 'Cy'],
      0,
      'Dee shares two mutual friends with Ann (Bob and Cy) and Eve only one (Bob). Bob and Cy are already friends, so they are excluded.',
    ),
    q(
      'Spot the bug',
      'A BFS that finds the shortest path sometimes loops forever on a graph with cycles. What is missing?',
      [
        'A priority queue for neighbours',
        'A visited set or parent map',
        'A larger queue capacity limit',
        'Sorting each friend list first',
      ],
      1,
      'In a cyclic graph, friends lead back to nodes already seen. Without a visited set (or parent map used as one) the search re-enqueues them endlessly.',
      `while (!queue.isEmpty()) {
    String user = queue.poll();
    for (String friend : friends(user)) queue.add(friend);     // never records visited users
}`,
    ),
    q(
      undefined,
      'Why does an adjacency list suit a social graph better than an adjacency matrix?',
      [
        'Matrices cannot store booleans',
        'The graph is sparse, so space tracks edges',
        'Lists allow directed edges only',
        'Matrices need sorted user ids',
      ],
      1,
      'With 500 million users a matrix would need 250 quadrillion cells, nearly all empty. An adjacency list stores only the real edges, about 300 per user.',
    ),
    q(
      undefined,
      'When the graph is sharded, why does bidirectional search help even more?',
      [
        'It needs fewer network round trips',
        'It avoids replicating the shards',
        'It removes the lookup service',
        'It makes every friend list smaller',
      ],
      0,
      'Each BFS level is a batch of cross-shard requests. Meeting in the middle halves the number of levels, so a query needs far fewer round trips.',
    ),
  ],
  recall: [
    {
      prompt: 'How is the graph stored and sized, and what do the three shape facts imply?',
      answer:
        'Adjacency lists: a map from user id to a set of friend ids (each friendship stored twice), space proportional to edges. 500 M users × 300 friends is 150 billion entries, about 1.2 TB: a memory cluster, not one machine. The graph is sparse, small-world (4 to 6 hops) and has hubs, so paths are short but nodes within a few hops explode.',
    },
    {
      prompt: 'Explain bidirectional BFS and why it is so much faster.',
      answer:
        'Search from both source and target at once, expanding the smaller frontier one level at a time with visited and parent maps, and stop when a node is reached from both sides; join the two parent chains. Each side goes half the distance, so work drops from about b^d to about 2 × b^(d/2), and across shards it halves the number of round trips.',
    },
    {
      prompt: 'How do you compute friend suggestions and handle sharding and hubs?',
      answer:
        'Take friends of friends, remove yourself and current friends, count mutual friends per candidate and rank by count; precompute offline for heavy use and skip or sample hub lists. When sharded, group each BFS level\'s frontier by shard and send one batched request per shard; cap depth and visited nodes and cache hot adjacency lists.',
    },
  ],
};
