import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designTwitterTimeline: LessonSource = {
  id: 'design-twitter-timeline',
  title: 'Worked design: a social media timeline',
  level: 'Advanced',
  summary:
    'Design the home timeline of a Twitter-like service. The core problem is fan-out: do you do the work when someone posts or when someone reads, and what do you do about accounts with millions of followers?',
  objectives: [
    'Estimate the read and write amplification of a timeline service',
    'Compare fan-out on write, fan-out on read and the hybrid approach',
    'Design the timeline cache, pagination and storage of posts',
    'Handle celebrities, unfollows and deleted posts without breaking the feed',
  ],
  designFirst:
    'Design the home timeline of a Twitter-like service: users post short messages, follow other users, and see a feed of posts from the people they follow, newest first. Write your assumptions (users, posts per day, average followers, reads per user), the data model, how a post reaches followers\' feeds, and what breaks when someone has 50 million followers. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** Post a short message. Follow and unfollow users. View the **home timeline**: posts from people you follow, newest first, paginated. View a user\'s own profile timeline. **Out of scope**: ranking by relevance, search, media upload, direct messages, notifications. **Non-functional.** Reading the timeline must be **very fast** (it is the main screen); posting can take a moment to appear in followers\' feeds (**eventual consistency is fine**: a few seconds of delay is invisible); the service must stay available when a famous user posts.',
        '**Numbers.** Assume 300 million monthly users and 100 million daily active users. Each active user views their timeline about 10 times a day, and 50 million posts are made a day. **Reads**: 100 M × 10 = 1 billion timeline views a day, about **12,000 a second**, 60,000 at peak. **Writes**: 50 M posts / 100,000 s = **500 posts a second**. The read-to-write ratio is about 20:1, so reads dominate. The average user follows about 200 accounts and has about 200 followers. A post is about 300 bytes of text plus metadata, so 50 M × 300 B = 15 GB a day, **5.5 TB a year**, which is easy storage.',
        'The number that matters is **amplification**. If every post is copied into every follower\'s feed, 500 posts a second × 200 followers is **100,000 feed writes a second**: heavy but feasible. But the average hides the problem: an account with 50 million followers turns **one post into 50 million feed writes**. Averages are fine; the **tail of the follower distribution** is what breaks the design.',
      ],
    },
    {
      heading: 'Step 2: the data model and the obvious design',
      paragraphs: [
        'There are three kinds of data. **Posts** (`post_id, author_id, text, created_at`), keyed by `post_id` and also readable by author (for profile pages). The **follow graph** (`follower_id, followee_id`), queried both ways: whom do I follow (to build a feed) and who follows me (to fan out). And **timelines**: for each user, an ordered list of post ids to show. Use **time-ordered IDs** (Snowflake style, from the earlier lesson) for posts, so sorting by id is sorting by time and you never need a separate sort key.',
        'The simplest design is **fan-out on read** (pull). To show Priya\'s timeline, find the 200 accounts she follows, fetch each one\'s recent posts, merge them by time and take the top 20. Posting is trivial (one write), no storage is duplicated, and a celebrity\'s post costs nothing extra. But **every read** does 200 lookups and a merge, and reads are the dominant traffic: 12,000 timeline views a second × 200 lookups is 2.4 million lookups a second. It is correct and far too slow for the main screen.',
        'The opposite is **fan-out on write** (push). When someone posts, look up their followers and **insert the post id into each follower\'s precomputed timeline** (a list in a cache such as Redis, capped at a few hundred entries). Reading a timeline is then **one fast lookup** of a ready list. This optimises the dominant operation: reads become O(1), and the cost moves to the less frequent writes. That is the right trade for a 20:1 read-heavy system, and it is the heart of the design.',
      ],
    },
    {
      heading: 'Step 3: the hard part, celebrities, and the hybrid',
      paragraphs: [
        'Pure push breaks on **accounts with huge follower counts**. One post by a user with 50 million followers is 50 million writes. At a few hundred thousand writes a second, that is minutes of fan-out, during which the post is missing from many feeds, and a few such accounts posting at once saturate the system. Most of those writes go to followers who are not even online, so the work is mostly wasted.',
        'The **hybrid** approach fixes this. For **normal accounts** (below a follower threshold such as 10,000), use fan-out on write: push the post into followers\' timelines. For **celebrities**, do **not** fan out. Instead, when a user reads their timeline, take their precomputed list (the pushed posts) and **merge in the recent posts of the celebrities they follow**, fetched at read time. A user follows few celebrities, so this adds only a handful of lookups to a read. The result: normal posts cost one write per follower, celebrity posts cost nothing at write time, and reads stay fast.',
        'Some details complete the design. **Cap the cached timeline** (say 800 post ids per user); older entries are fetched from storage on demand when the user scrolls far back. **Paginate by cursor** (the post id of the last item seen), not by page number, so new posts arriving do not shift the pages and cause duplicates. **Only precompute for active users**: do not fan out to accounts that have not logged in for 30 days; build their timeline on demand when they return. **Unfollow** and **delete**: the timeline holds ids, so on read **filter** out posts by accounts the user no longer follows and posts that were deleted, instead of rewriting every list.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Timeline.java',
          code: `List<Post> timeline(long userId, int limit) {
    List<Long> ids = new ArrayList<>(cache.get(userId));            // pushed posts (normal accounts)
    for (long celebrity : follows.celebritiesFollowedBy(userId)) {
        ids.addAll(posts.recentIds(celebrity, limit));               // pulled at read time
    }
    return ids.stream()
        .distinct()
        .sorted(Comparator.reverseOrder())                           // time-ordered ids: newest first
        .filter(id -> follows.follows(userId, posts.authorOf(id)))   // drop unfollowed authors
        .limit(limit)
        .map(posts::get)
        .toList();
}`,
        },
      ],
      walkthrough: {
        title: 'One normal post and one celebrity post',
        steps: [
          '**Dana** has 300 followers. She posts. The post is stored (id 9001) and a fan-out job inserts 9001 at the head of each follower\'s cached timeline list. 300 small writes, done in parallel by workers in a second or two.',
          '**A star** with 40 million followers posts (id 9002). The server sees the author is above the threshold, stores the post, and does **no fan-out**. The write returns immediately.',
          'Priya follows Dana and the star. She opens her timeline. The server reads her cached list (it contains 9001) and notices she follows one celebrity, so it fetches that account\'s last 20 posts (including 9002).',
          'It merges the two lists, removes duplicates, sorts by id descending (newest first) and returns the top 20: 9002, 9001, and her other recent posts. Two lookups and a merge, still milliseconds.',
          'Priya **unfollows Dana**. Nothing is rewritten. On the next read, the filter drops post 9001 because she no longer follows its author; the stale id ages out of her capped list.',
          'The star deletes post 9002. Reads that fetch it notice it is gone (tombstone) and skip it. No fan-out of the delete is needed either.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Storage.** Posts are append-only and keyed by id: shard by author or by post id (hash), in a store that scales writes (Cassandra or a sharded SQL). The follow graph is sharded by user id, with both directions stored (two tables). Timelines live in a memory cache (Redis lists) sharded by user id; they are **derived data**, so if a cache node is lost, rebuild its timelines from the follow graph and posts instead of treating them as precious.',
        '**Fan-out workers** consume a queue of "new post" events (Kafka), so the posting request returns at once and spikes smooth out. Fan-out is idempotent (inserting the same id twice is harmless when you deduplicate on read), so retries after a worker crash are safe. If the queue backs up, timelines lag but nothing is lost, which matches the eventual consistency requirement.',
        '**Failure.** Cache down: fall back to fan-out on read from the post store for a degraded but correct feed (with a limit on the follows scanned). A very hot post: cache the post content itself. Graph store slow: serve the cached timeline as is. **Measure**: timeline read latency percentiles, fan-out lag (time from post to appearing in a follower\'s feed), queue depth, cache hit rate, and the follower-count distribution, which tells you where to set the celebrity threshold.',
      ],
      callout: {
        tone: 'deep',
        title: 'Optimise the common path, special-case the tail',
        body: 'Fan-out on write is right for the common case because reads dominate. The celebrity tail breaks it, so it gets a different path (pull at read). Hybrid designs like this appear everywhere: find the 1% that dominates cost and give it its own treatment.',
      },
    },
  ],
  takeaways: [
    'Estimate amplification, not just averages: one post times the follower count is the write cost.',
    'Fan-out on read is simple but makes the dominant operation (reads) expensive.',
    'Fan-out on write precomputes timelines so a read is one cache lookup; it suits read-heavy systems.',
    'Pure push fails for accounts with millions of followers; the hybrid pulls celebrity posts at read time.',
    'Cap cached timelines, paginate by cursor, and only precompute for active users.',
    'Timelines are derived data holding ids: filter unfollowed and deleted posts on read, and rebuild lost caches.',
  ],
  exercises: [
    {
      title: 'Choose the threshold',
      prompt:
        'Your service has 100 million daily users, an average of 200 followers, and a follower distribution where 0.01% of accounts have more than 100,000 followers. A fan-out worker pool can do 200,000 timeline writes per second. A celebrity with 20 million followers posts. How long would pure fan-out on write take for that one post, and what threshold would you set for the hybrid? Then run the lab to build the hybrid timeline.',
      hints: [
        'Divide the follower count by the write rate.',
        'The threshold should keep per-post fan-out to seconds, not minutes.',
        'A read pulls posts from every celebrity the user follows. How many is that for a typical user?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `20,000,000 followers / 200,000 writes per second = 100 seconds of the whole worker pool for ONE post.
If five such accounts post together the pool is busy for ~8 minutes and normal posts queue behind them.
Threshold: around 10,000-100,000 followers. At 100,000 a post takes ~0.5 s of pool capacity; accounts above it are
pulled at read time. A user following ~5 celebrities adds ~5 lookups to a read, which is cheap.`,
        },
      ],
      explanation:
        'The threshold is a trade between write cost (grows with followers) and read cost (grows with how many celebrities each user follows). Pick it from the follower distribution and your worker capacity.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A hybrid timeline: posts from normal accounts are pushed into followers\' capped cached timelines, posts from celebrities are pulled at read time, and reads merge, deduplicate, filter unfollowed authors and return the newest first.',
    minutes: 55,
    steps: [
      'Run `./lab design-twitter-timeline`. `HybridTimeline` keeps the follow graph, a post store and per-user cached timelines in memory. Post ids increase with every post, so a bigger id is a newer post.',
      '`post(author, text)` stores the post and, if the author has fewer than `celebrityThreshold` followers right now, pushes its id into each follower\'s cached timeline (newest first, trimmed to `cacheSize`). Celebrity posts are not pushed. Count each push in `fanOutWrites()`.',
      '`timeline(user, limit)` combines the cached ids with the recent posts of followed celebrities (those with followers >= the threshold), removes duplicates, keeps only posts by authors the user still follows, orders newest first and returns at most `limit` posts.',
      '`follow`, `unfollow` and `deletePost(id)` complete the model: deleted posts never appear in any timeline.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A timeline service is read-heavy, 20 reads for each post. Which default makes reads cheapest?',
      [
        'Merge followed accounts on read',
        'Push posts into follower timelines',
        'Query every post by time range',
        'Cache only the profile pages',
      ],
      1,
      'Fan-out on write does the work once per post so a read is a single lookup of a ready list. Since reads dominate, moving cost from reads to writes pays off.',
    ),
    q(
      'Predict the output',
      'With pure fan-out on write, a user with 20 million followers posts. Workers can do 200,000 timeline writes per second. Roughly how long does that single post occupy the pool?',
      ['About 1 second', 'About 10 seconds', 'About 100 seconds', 'About 1,000 seconds'],
      2,
      '20,000,000 divided by 200,000 is 100 seconds of the entire pool for one post, which is why celebrities need a different path.',
    ),
    q(
      'Spot the bug',
      'Users complain that after unfollowing someone, that person\'s old posts still show for days. The timeline cache holds post ids. What is the best fix?',
      [
        'Rewrite every follower list',
        'Filter by current follows on read',
        'Disable timeline caching entirely',
        'Delete all of the user\'s posts',
      ],
      1,
      'Timelines are derived data of ids, so checking the follow relationship at read time is cheap and avoids rewriting lists. The stale ids age out of the capped cache.',
      `List<Post> timeline(long userId, int limit) {
    return cache.get(userId).stream().limit(limit).map(posts::get).toList();   // no follow check
}`,
    ),
    q(
      undefined,
      'Why paginate a timeline with a cursor (the last post id seen) rather than a page number?',
      [
        'Cursors make the query shorter',
        'New posts do not shift the pages',
        'Page numbers cannot be cached',
        'Cursors avoid any sorting entirely',
      ],
      1,
      'With page numbers, a post arriving at the top pushes everything down, so the next page repeats an item. A cursor says "older than this id" and stays stable.',
    ),
    q(
      undefined,
      'A cache node holding timelines is lost. What is the right response?',
      [
        'Restore from the nightly backup',
        'Rebuild from follows and posts',
        'Stop all posting until recovered',
        'Move the follow graph into cache',
      ],
      1,
      'Timelines are derived from the follow graph and posts, so they can be recomputed (lazily on read, or by a rebuild job). Treating them as precious would add unnecessary cost.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare fan-out on read, fan-out on write and the hybrid for a timeline.',
      answer:
        'On read: merge followed accounts\' posts at read time; trivial writes, expensive reads. On write: push each post id into followers\' cached timelines; reads are one lookup, writes cost one per follower. Hybrid: push for normal accounts, skip fan-out for celebrities (above a follower threshold) and pull their recent posts at read time, merging with the cached list.',
    },
    {
      prompt: 'List the details that make a timeline cache practical.',
      answer:
        'Cap each cached timeline (hundreds of ids) and fetch older posts from storage on demand; paginate by cursor (post id) not page number; only precompute for recently active users; use time-ordered ids so sorting by id is sorting by time; filter unfollowed authors and deleted posts at read time; treat timelines as derived data that can be rebuilt.',
    },
    {
      prompt: 'Why do averages mislead in this design and how do you size the threshold?',
      answer:
        'Average followers (about 200) makes push look cheap, but the tail (accounts with millions of followers) turns one post into millions of writes. Choose the celebrity threshold from the follower distribution and worker capacity so per-post fan-out takes about a second, accepting a few extra lookups per read for each celebrity a user follows.',
    },
  ],
};
