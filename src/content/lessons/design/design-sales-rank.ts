import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designSalesRank: LessonSource = {
  id: 'design-sales-rank',
  title: 'Worked design: sales rank by category',
  level: 'Advanced',
  summary:
    'Design the "best sellers in category" ranking for a large retailer: stream sales into windowed counts, roll up through a category tree, keep a top-N per category, and decide how fresh and how exact the ranking has to be.',
  objectives: [
    'Choose between batch, streaming and hybrid aggregation for a ranking',
    'Model sliding time windows with buckets and expire old data',
    'Roll counts up a category hierarchy and keep top-N cheaply',
    'Serve rankings from a precomputed, cached read model',
  ],
  designFirst:
    'Design "Best Sellers" for a large online retailer: for each product category (and its parent categories) show the top 100 products by sales over the last 7 days, and show each product\'s own rank within its category. Write your assumptions (products, sales per day, number of categories, freshness needed), where sales events come from, how you compute the ranking, how you serve it, and what you would trade away (exactness, freshness) to keep it cheap. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** For each category, show the **top N products by units sold** in a recent window (the last day or week). Categories form a **tree** (Electronics → Cameras → Mirrorless), and a product sits in one leaf but should appear in the ranking of every ancestor. Each product page shows its **rank within its category**. **Out of scope**: personalised rankings, ratings, revenue-based ranking. **Non-functional.** Product pages and category pages are **very high traffic**, so reads must be fast and cheap; the ranking can be **minutes to an hour old**; and it must not slow the checkout path that produces the sales.',
        '**Numbers.** Assume 100 million products, 5,000 categories, and 100 million sales a day, about **1,200 a second** (peak a few thousand). A sales event is about 100 bytes, so 10 GB a day of raw events. **Reads** dwarf writes: category and product pages see perhaps **100,000 requests a second**, but there are only 5,000 category rankings to serve. That gap is the whole design: the answers are **few and slow to change**, the questions are **many and fast**. So compute the rankings **ahead of time** and serve them from a cache or small store; never compute them per request.',
        'The second observation is about **exactness**. Nobody can tell whether the 3rd best seller sold 4,812 or 4,790 units. A ranking that is a few minutes stale, or slightly approximate in the tail, costs nothing in value but saves a great deal of machinery. State this trade-off explicitly in the design.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'The checkout service publishes a **"sale" event** (`product_id, category_id, quantity, timestamp`) to a **log** such as Kafka. This decouples ranking from checkout completely: if ranking is slow or down, sales continue and the events wait in the log. A **stream or batch aggregation** job consumes the events and maintains **counts per product per time bucket** (say per hour). A **ranking job** periodically sums the buckets in the window, **rolls the counts up** to ancestor categories, selects the **top N** per category, and writes the result to a **serving store** (a key-value store or cache keyed by category id, with the top-100 list as the value, plus a per-product rank record). The **read API** is a simple lookup of that precomputed list.',
        'There are three ways to compute it. A **batch** job (a nightly or hourly MapReduce or Spark job over all events in the window) is simple, exact and easy to re-run, but stale by the interval. A **streaming** job (Flink, Kafka Streams) updates counts continuously and gives minute-level freshness, at the cost of more operational complexity and care about late and duplicate events. A **hybrid** (the lambda or kappa style) runs a stream for freshness and periodically re-runs a batch to correct drift. For a best-sellers list, **hourly batch plus a modest stream** is more than enough, and starting with the simple batch is the right call.',
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Sliding windows with buckets.** "Sales in the last 7 days" is a moving target. Do not re-scan 7 days of raw events every hour. Instead keep **pre-aggregated counts per product per time bucket** (per hour or per day): `(product, day) → units`. The 7-day total is the sum of the last 7 daily buckets, and **sliding the window** means adding the newest bucket and dropping the oldest, which is a few additions per product instead of a re-aggregation. Buckets older than the window are **deleted** (expiry), which also bounds storage: 100 million products × 7 buckets × 16 bytes is about 11 GB, not 70 GB of events. The bucket size sets the trade-off between **precision of the window edge** and storage.',
        '**The category hierarchy.** A sale in Mirrorless must count towards Cameras and Electronics as well. Two approaches. **Roll-up at write**: when aggregating, emit the count to the product\'s category **and every ancestor**, so each category\'s totals are ready (a tree depth of 4 means 4 writes per sale, cheap). Or **roll-up at read/compute time**: compute leaf rankings, then merge children\'s top lists into the parent\'s. The merge is correct only if you keep **enough candidates** from each child: the parent\'s top 100 can include item 100 of one child but never item 101, so keeping each child\'s top 100 is sufficient (the parent\'s top-N is always within the union of the children\'s top-N lists). Roll-up at write is simpler and handles products that belong to several categories.',
        '**Top-N selection.** To find the top 100 of millions of products in a category, do **not** sort everything. Keep a **min-heap of size N**: for each product, if its count beats the heap\'s smallest, replace it. That is O(M log N) time and O(N) memory, instead of O(M log M). In a distributed job, each partition computes its **local top N**, and a final step merges the partial lists (the same argument: the global top N is within the union of the local top N).',
        '**Product rank.** "This is #37 in Cameras" needs a rank for **every** product, not just the top 100. Computing exact ranks for 100 million products is a big sort, but it is only needed to show a number. Options: compute exact ranks in the periodic batch job (a sort per category, fine at hourly frequency); show **only the top 100 exactly** and bucket the rest ("top 1%", "top 10%") or give an approximate rank by sampling or from a count histogram. Most retailers show ranks only for products inside a meaningful top range.',
        '**Duplicates and late events.** A retried publish can emit the same sale twice, and a mobile client can deliver an old event late. Include an **event id** and dedupe within the window, or make aggregation idempotent by keying the bucket write on `(event id)`. Assign a sale to a bucket by **event time**, not arrival time, and accept that late events within a small allowed lateness update an older bucket; very late ones are dropped or fixed by the next batch run.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TopN.java',
          code: `// Top N by count using a min-heap of size N: O(M log N) instead of sorting all M
List<Entry<String, Long>> topN(Map<String, Long> counts, int n) {
    PriorityQueue<Entry<String, Long>> heap =
        new PriorityQueue<>(Comparator.comparingLong(Entry::getValue));   // smallest on top
    for (Entry<String, Long> e : counts.entrySet()) {
        if (heap.size() < n) heap.add(e);
        else if (e.getValue() > heap.peek().getValue()) { heap.poll(); heap.add(e); }
    }
    List<Entry<String, Long>> result = new ArrayList<>(heap);
    result.sort(Comparator.comparingLong((Entry<String, Long> e) -> e.getValue()).reversed());
    return result;
}`,
        },
      ],
      walkthrough: {
        title: 'From a sale to a rank on a page',
        steps: [
          'A customer buys 2 units of mirrorless camera `p-881` (category Electronics > Cameras > Mirrorless). Checkout publishes `{eventId, p-881, categoryPath, qty: 2, ts}` to the log and returns to the customer immediately.',
          'The hourly aggregation job reads the new events, **drops any event ids it has already counted**, and adds 2 to the bucket `(p-881, 2026-04-12)` and to the roll-up buckets for Cameras and Electronics.',
          'It then slides the window: for each category it sums the **last 7 daily buckets** per product, and drops the buckets older than 7 days.',
          'For each of the 5,000 categories it selects the **top 100 with a min-heap** (computing local top-100s per partition and merging them), and writes `category:cameras → [p-12, p-881, ...]` to the serving store.',
          'A shopper opens the Cameras page. The server reads one key, `category:cameras`, from the cache, enriches the 100 ids with product details from the product service, and renders the page in milliseconds. **No ranking is computed on the request path.**',
          'The product page for `p-881` reads its precomputed rank record (`Mirrorless: #4`). If the job is an hour late, the page shows a slightly old rank, which is acceptable by the stated requirements; a freshness metric alerts if it is later than that.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and measure',
      paragraphs: [
        '**Scale.** The aggregation is embarrassingly parallel: partition the events by **product id** so all of a product\'s counts land on one worker, compute local counts and local top-N, and merge. Sales events grow with the business, so scale the log partitions and workers; the serving store stays tiny (5,000 lists of 100 ids is a few megabytes) and is replicated and cached everywhere. **Hot categories** (Electronics near Black Friday) are just bigger inputs; the heap needs no more memory.',
        '**Failure.** If the aggregation job fails, the previous ranking is still served (**stale but available**), and the job re-runs from the log, since events are retained and the job is idempotent (deduped by event id). If the serving store is down, serve from the edge cache. If the log lags, rankings age but remain valid. **Measure** the **freshness** of the ranking (now minus the data time), the aggregation lag, the duplicate rate, the job duration against its interval, and the size of the largest category, which predicts the next scaling problem.',
        'A caution about **gaming**: a ranking is a target. Sellers can inflate it with fake orders or returns. Count only completed, non-refunded, deduplicated orders, cap the weight of one buyer, and exclude flagged accounts. This does not change the architecture but belongs in the definition of "a sale".',
      ],
      callout: {
        tone: 'tip',
        title: 'Precompute what is expensive and slow to change',
        body: '5,000 answers, asked 100,000 times a second: compute them once an hour and serve them from a cache. Whenever the questions vastly outnumber the distinct answers and a little staleness is acceptable, move the work off the read path.',
      },
    },
  ],
  takeaways: [
    'Few answers (5,000 rankings), many questions (100,000 reads a second): precompute and serve from a cache.',
    'Decouple ranking from checkout with an event log; hourly batch plus a stream is plenty for a best-sellers list.',
    'Keep counts in time buckets so the window slides by adding a bucket and dropping the oldest.',
    'Roll counts up the category tree at aggregation time; the parent\'s top N lies within the union of its children\'s top N.',
    'Select top N with a min-heap of size N, and merge partial top-N lists across partitions.',
    'Dedupe events by id, bucket by event time, and trade exactness and freshness for cost explicitly.',
  ],
  exercises: [
    {
      title: 'Choose the freshness',
      prompt:
        'Product wants the ranking updated "in real time". Each sale adds 100 bytes of event and the ranking job over 100 million products takes 20 minutes. Argue for or against real time: what does it cost, what does a user gain, and what do you propose? Also say what happens to the parent category\'s top 100 if you keep only the top 50 of each child. Run the lab to build the bucketed window counter.',
      hints: [
        'Would a user notice a ranking that is 10 minutes old?',
        'What is the cost difference between hourly batch and continuous streaming?',
        'Could the 100th item in the parent be the 80th of a child?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Real time: costs a continuously running streaming job, state management, exactly-once and late-data handling,
and more operational load, for a list where a 10 minute delay changes nothing a shopper can see.
Proposal: hourly (or 15 minute) batch for the full ranking, optionally a small stream only for the top few
categories during sales events. Alert on freshness instead of chasing real time.
Top 50 of each child: wrong for a parent top 100. The parent's 100th product may be 80th in its own child
if the other children are weak. Keep at least N (100) per child, or aggregate with roll-up at write time
so the parent is computed from counts, not from truncated child lists.`,
        },
      ],
      explanation:
        'Requirements phrased as "real time" usually mean "not nightly". Ask what the user can perceive, and price the difference.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A windowed sales counter: daily buckets per product, a category tree roll-up, top-N selection with a bounded heap, product rank within a category, and expiry of buckets that left the window.',
    minutes: 55,
    steps: [
      'Run `./lab design-sales-rank`. `SalesRank` keeps counts per (product, day) and knows each product\'s category path. Dates are `LocalDate`s so the tests are exact.',
      '`registerCategory(category, parent)` builds the tree (parent may be null). `record(eventId, product, category, quantity, day)` ignores an event id seen before and otherwise adds the quantity to the product\'s bucket for that day.',
      '`topN(category, n, asOf)` ranks products of that category **or any descendant** by units over the window (`asOf` and the previous `windowDays - 1` days), highest first, ties by product id ascending, at most n entries. Use a bounded heap rather than sorting everything.',
      '`rank(product, category, asOf)` is the 1-based rank of the product in that category (including descendants), or empty if it has no sales in the window. `purge(asOf)` deletes buckets older than the window and returns how many it removed.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Category pages get 100,000 views a second but there are only 5,000 rankings that change hourly. Where should the ranking be computed?',
      [
        'On each page request',
        'Ahead of time, then served',
        'In the browser of each shopper',
        'Only when a product sells',
      ],
      1,
      'With few distinct answers and many reads, compute once per interval and serve from a cache. Computing per request would repeat the same expensive work 100,000 times a second.',
    ),
    q(
      'Predict the output',
      'The window is 7 days, with daily buckets. Product P has counts on days 1 to 8 of 10, 10, 10, 10, 10, 10, 10, 100. What is its total as of day 8?',
      ['70', '100', '160', '170'],
      2,
      'The window ending day 8 covers days 2 to 8. That is six days of 10 units (days 2 to 7) plus 100 on day 8, so 60 + 100 = 160. Day 1 has already left the window.',
    ),
    q(
      'Spot the bug',
      'A parent category\'s top 100 misses a product that is clearly 90th. The job keeps only the top 50 of each child category and merges. What is the flaw?',
      [
        'Merging requires sorting by name',
        'Truncating children loses candidates',
        'Parents must be ranked before children',
        'Heaps cannot hold 100 items',
      ],
      1,
      'The parent\'s 90th product can be 70th within its own child. To be correct, each child must contribute at least as many candidates as the parent needs (N), or the roll-up must be done from counts.',
      `for (Category child : children) candidates.addAll(topN(child, 50));   // parent needs 100
return topN(candidates, 100);`,
    ),
    q(
      undefined,
      'Why select the top 100 of millions of products with a min-heap of size 100?',
      [
        'It sorts all products faster',
        'It avoids sorting all the products',
        'It guarantees unique counts',
        'It removes duplicate events',
      ],
      1,
      'The heap holds only the best 100 seen so far and discards anything smaller, costing O(M log 100) time and tiny memory, instead of sorting millions of entries.',
    ),
    q(
      undefined,
      'How should a sale event that arrives hours late be counted?',
      [
        'In the bucket of its arrival time',
        'In the bucket of its event time',
        'It must always be discarded',
        'In the very first bucket',
      ],
      1,
      'Assigning by event time keeps counts correct when delivery is delayed. Very late events outside the allowed lateness can be ignored or corrected by the next batch recompute.',
    ),
  ],
  recall: [
    {
      prompt: 'Why precompute the ranking and how is it computed?',
      answer:
        'There are few distinct answers (about 5,000 category rankings) but huge read traffic, and a little staleness is acceptable, so compute hourly and serve from a cache. Checkout publishes sale events to a log; a batch (or stream) job counts per product per time bucket, rolls up the category tree, selects the top N and writes the lists to a serving store.',
    },
    {
      prompt: 'Explain bucketed sliding windows and top-N selection.',
      answer:
        'Keep counts per product per time bucket (hourly or daily); the window total is the sum of the last K buckets, so sliding means adding the newest and deleting the oldest, which also bounds storage. Top N uses a min-heap of size N (O(M log N)); in a distributed job each partition computes a local top N and the lists are merged, since the global top N lies within the union.',
    },
    {
      prompt: 'How do you handle hierarchy, duplicates and late events?',
      answer:
        'Roll counts up to every ancestor category when aggregating (or merge children\'s top N, keeping at least N from each). Dedupe by event id so retries do not double count. Assign sales to buckets by event time and accept late events within an allowed lateness, correcting very late ones in the next batch run.',
    },
  ],
};
