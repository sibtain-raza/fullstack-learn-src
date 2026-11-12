import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designWebCrawler: LessonSource = {
  id: 'design-web-crawler',
  title: 'Worked design: a web crawler',
  level: 'Advanced',
  summary:
    'Design a crawler that discovers and downloads a billion pages a month: the URL frontier, politeness and robots.txt, deduplication of URLs and content, crawler traps, and partitioning the work by host.',
  objectives: [
    'Estimate fetch rate, bandwidth and storage for a crawler',
    'Design the URL frontier with politeness, priority and per-host queues',
    'Deduplicate URLs (normalisation, Bloom filter) and content (fingerprints)',
    'Recognise crawler traps and design limits against them',
  ],
  designFirst:
    'Design a web crawler that collects pages for a search engine: start from some seed URLs, follow links, download pages, and store them. Write your assumptions (pages to crawl, how often to re-crawl), the main components and the loop they run, how you avoid hammering one website, how you avoid crawling the same page twice, and what you think could go wrong on the real web. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** Given seed URLs, repeatedly: take a URL, download the page, extract its links, add the new ones to the work list, and store the content for later indexing. The crawler must respect **robots.txt**, be **polite** (not overload any one site), avoid duplicates, and **re-crawl** pages periodically so the corpus stays fresh. **Out of scope**: indexing and ranking (the consumer of the crawl), JavaScript rendering, authentication. **Non-functional.** High throughput, **robustness** (the web is full of broken and hostile pages), **extensibility** (new content types later) and politeness.',
        '**Numbers.** Assume 1 billion pages a month, re-crawled monthly. That is 1 B / 2.5 M seconds = **400 pages a second** sustained, 800 at peak. At an average of 100 KB per page, that is 40 MB a second of download (about **320 Mbit/s**), and **100 TB a month** of raw storage, 1.2 PB a year before compression and dedup. A fetcher thread spends most of its time waiting for the network: at 500 ms a page, one thread does about 2 pages a second, so **200 to 400 concurrent fetches** deliver the rate. The numbers say the job is **I/O-bound and parallel**, comfortably a cluster of tens of machines, with storage in object storage and bandwidth the main cost.',
        'The single most important fact about the web is that it is **not yours**. You are a guest on millions of other people\'s servers, and a crawler that misbehaves gets blocked, or takes a small site down. The design is as much about restraint as about speed.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'The crawl is a loop with several components. The **URL frontier** holds URLs waiting to be crawled and decides which comes next. **Fetchers** (many, concurrent) take a URL, resolve its host (with a **DNS cache**, since DNS lookups are slow and repeated), check **robots.txt**, download the page and hand it on. A **parser** extracts the text and the links. A **URL filter and deduplicator** normalises the discovered links, drops those already seen or disallowed, and adds the rest to the frontier. A **content store** keeps the page (object storage) and a **content fingerprint** index detects duplicate pages. Downstream, the indexer reads the stored pages.',
        'Run the stages as separate pools connected by queues, so a slow stage (a parser busy with a huge page) does not stall the fetchers, and each stage scales independently. Keep the fetchers **stateless** and fed by the frontier, so a dead one just means its URLs are retried.',
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**The frontier and politeness.** A naive single FIFO queue is dangerous: pages link mostly to pages on the same site, so the queue fills with one host\'s URLs and the crawler hits it with hundreds of simultaneous requests. A **polite frontier** has **one queue per host** and a rule that each host is contacted at most once per delay (for example one request per second, or the `Crawl-delay` in its robots.txt). A scheduler picks from hosts that are **ready**. A **front layer** of priority queues orders what to crawl first (important or fast-changing pages first, by link popularity, freshness or a content-quality score) and a **back layer** of per-host queues enforces politeness. To spread the load, **partition by host**: hash the host name to choose the worker, so all of a site\'s URLs go to one worker and its politeness state is local, with no cross-machine coordination.',
        '**robots.txt.** Before crawling a host, fetch `/robots.txt` (cached for a day) and obey its `Disallow` rules and `Crawl-delay`. It is both courtesy and protection: it keeps you out of areas that are expensive or private.',
        '**Duplicate URLs.** The same page is reachable under many spellings: `HTTP://Example.com:80/a#top`, `http://example.com/a`, `http://example.com/a/`. **Normalise** before comparing: lowercase the scheme and host, drop default ports and fragments, resolve `.` and `..`, and sort query parameters if your policy allows. Then ask "have I seen this URL?" With **billions** of URLs a hash set in memory is too big (50 bytes each is 50 GB per billion), so use a **Bloom filter**: a compact bit array that answers "definitely not seen" or "probably seen". At about 10 bits per URL and a 1% false-positive rate it needs roughly 1.2 GB per billion URLs. The price is that 1% of new pages are wrongly skipped, which a crawler tolerates; a confirmed check against a disk-based store can be added if exactness matters.',
        '**Duplicate content.** Different URLs often serve the same content (mirrors, tracking parameters, print versions). Compute a **fingerprint** of the page (a hash of the normalised text, or **SimHash** to catch near-duplicates) and skip pages whose fingerprint is already stored. This saves storage and downstream indexing work.',
        '**Crawler traps.** The web contains infinite structures: a calendar with a "next month" link forever, session ids in URLs that make every link unique, a script that generates endless paths. Defences: a **maximum depth** from the seed, a **maximum URL length** and a **cap on pages per host**, a limit on repeated path segments, stripping known session parameters, and **watching per-host metrics** so a host that yields only near-duplicates is deprioritised or flagged.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Normalize.java',
          code: `// All of these are the same page:
//   HTTP://Example.COM:80/a/./b/../c#section
//   http://example.com/a/c
static String normalize(String raw) {
    URI u = URI.create(raw).normalize();                       // resolves "." and ".."
    String scheme = u.getScheme().toLowerCase();
    String host = u.getHost().toLowerCase();
    int port = u.getPort();
    boolean defaultPort = port == -1 || (scheme.equals("http") && port == 80) || (scheme.equals("https") && port == 443);
    String path = u.getPath().isEmpty() ? "/" : u.getPath();
    return scheme + "://" + host + (defaultPort ? "" : ":" + port) + path + (u.getQuery() == null ? "" : "?" + u.getQuery());
}`,
        },
      ],
      walkthrough: {
        title: 'One URL through the crawler',
        steps: [
          'The parser finds the link `HTTP://News.Example.com:80/a/./b/../story#comments` on a page. The **normaliser** turns it into `http://news.example.com/a/story` (lowercase, port dropped, path resolved, fragment removed).',
          'The **Bloom filter** is asked about it: "definitely not seen". The URL is added to the filter and passed on. (Had the answer been "probably seen", it would be dropped.)',
          'The **robots check** consults the cached rules for `news.example.com`: `/a/` is allowed. The URL goes to the frontier, **partitioned to the worker that owns `news.example.com`** by host hash.',
          'In that worker\'s frontier it joins the **queue for that host**. The scheduler releases at most one URL per second per host; this URL waits behind earlier ones, so the site sees a steady trickle, not a burst.',
          'A **fetcher** takes it, resolves the host from the **DNS cache**, downloads the page with a timeout and a size cap, and passes the bytes to the parser.',
          'The page is fingerprinted. It is a near-duplicate of a stored page (a print view), so it is **not stored again**, but its links are still extracted. The crawl continues with the new links.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and freshness',
      paragraphs: [
        '**Scale** by adding workers: hash-partitioning by host keeps politeness local and balances load, and a consistent hash lets you add machines without reshuffling everything. Fetch workers are I/O-bound, so many cheap machines (or high concurrency per machine with async I/O) fit. Store pages in object storage and the URL metadata (last crawl time, fingerprint, status) in a key-value store.',
        '**Failure.** Network calls fail constantly: use timeouts, retry transient errors with backoff a limited number of times, and back off a host that returns errors or 429s. A worker crash must not lose work: keep the frontier in **persistent storage** (a disk-backed queue or a database) with a small in-memory buffer, and have workers **lease** URLs so an unfinished one returns to the queue.',
        '**Freshness.** Re-crawl by **change frequency**: a news front page every few minutes, a static page every few weeks. Estimate it from the history of observed changes, use `If-Modified-Since` / ETag so unchanged pages cost a tiny 304 response, and prioritise by importance. **Measure**: pages per second, fetch error rate, per-host request rate (it must never exceed the delay), frontier size and age of the oldest waiting URL, duplicate rate, and the share of the corpus older than its target freshness.',
      ],
      callout: {
        tone: 'warn',
        title: 'Politeness is a requirement, not a nicety',
        body: 'A crawler with one global queue and no per-host limit will overload small sites and get blocked or sued. One queue per host, a minimum delay, robots.txt and a pages-per-host cap are part of the core design, not features to add later.',
      },
    },
  ],
  takeaways: [
    'A billion pages a month is about 400 fetches a second and 100 TB: I/O-bound work on a cluster, with storage and bandwidth the cost.',
    'The frontier is the heart: priority queues in front, one queue per host behind, with a minimum delay per host.',
    'Partition by host hash so a site\'s URLs and politeness state live on one worker.',
    'Normalise URLs, then dedupe with a Bloom filter (compact, a small false-positive rate) instead of a giant set.',
    'Fingerprint content (hash or SimHash) to skip duplicate and near-duplicate pages.',
    'Traps (calendars, session ids) need depth, length and per-host caps; failures need leases, retries and backoff.',
  ],
  exercises: [
    {
      title: 'Size the Bloom filter and the frontier',
      prompt:
        'You must remember 5 billion seen URLs with a 1% false-positive rate (about 10 bits per URL). How much memory does a Bloom filter need, and how much would a hash set of 50-byte URLs need? Then, a host has 100,000 queued URLs and a 2-second crawl delay: how long to drain that host\'s queue, and what does this say about the frontier\'s design? Run the lab to build the normaliser and polite frontier.',
      hints: [
        '5 billion × 10 bits, converted to GB.',
        '100,000 × 2 seconds, converted to days.',
        'Does one slow host block other hosts?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Bloom filter: 5e9 x 10 bits = 5e10 bits = 6.25 GB (spread over a few machines).
Hash set:     5e9 x 50 B = 250 GB. The Bloom filter is 40x smaller, at the cost of ~1% of new URLs being skipped.
Draining:     100,000 x 2 s = 200,000 s = ~2.3 days for that single host. That is fine: the frontier must NOT wait
              for it. With one queue per host the scheduler skips hosts that are not ready and serves others, so a
              slow or large site never blocks the crawl; it just takes a long time to finish.`,
        },
      ],
      explanation:
        'The two numbers justify two design choices: a probabilistic structure for the seen set, and per-host queues so politeness delays do not stall the whole crawler.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A URL normaliser and a polite crawl frontier: dedupes normalised URLs, honours robots.txt prefixes, releases at most one URL per host per delay, and serves hosts fairly in first-seen order.',
    minutes: 55,
    steps: [
      'Run `./lab design-web-crawler`. `UrlNormalizer` canonicalises a URL; `Frontier` uses it, with an injected clock.',
      '`UrlNormalizer.normalize(raw)` returns the canonical form (lowercase scheme and host, default ports 80 and 443 removed, fragment removed, `.` and `..` resolved, empty path becomes `/`, query kept) or empty for anything that is not a valid http or https URL.',
      '`Frontier.add(url)` normalises, ignores URLs already seen (crawled or pending), URLs whose path starts with a prefix the host disallows (`setDisallowed(host, prefixes)`), and URLs beyond `maxPerHost` for that host.',
      '`Frontier.next()` returns the oldest pending URL whose host was last released at least `delay` ago (or never), marks that time, and returns empty when no host is ready. URLs for one host come out in the order added.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Why does the frontier keep one queue per host instead of a single global queue?',
      [
        'It makes URL parsing faster',
        'It enforces a per-host delay',
        'It removes the need for dedup',
        'It stores pages more compactly',
      ],
      1,
      'With per-host queues the scheduler can release at most one URL per host per delay and still serve other hosts meanwhile. A single queue fills with one site\'s links and overloads it.',
    ),
    q(
      'Predict the output',
      'After normalisation, how many distinct URLs are in this list? HTTP://Example.com:80/a#x, http://example.com/a, http://example.com:80/a/./',
      ['1', '2', '3', '0'],
      1,
      'The first two normalise to http://example.com/a. The third resolves to http://example.com/a/ which keeps its trailing slash, so it is a different URL. That makes 2.',
      `HTTP://Example.com:80/a#x
http://example.com/a
http://example.com:80/a/./`,
    ),
    q(
      'Spot the bug',
      'A crawler stores seen URLs in a HashSet<String>. At 3 billion URLs the machines run out of memory. What is the best fix?',
      [
        'Store full URLs in a database',
        'Use a Bloom filter for seen URLs',
        'Crawl only half as many hosts',
        'Compress each URL string in memory',
      ],
      1,
      'A Bloom filter holds a billion URLs in about a gigabyte, trading a small false-positive rate (a few new URLs wrongly skipped) for a large memory saving. A plain set is far too large.',
      `private final Set<String> seen = new HashSet<>();
boolean isNew(String url) { return seen.add(normalize(url)); }`,
    ),
    q(
      undefined,
      'A calendar page links to "next month" forever. Which defence works best?',
      [
        'A depth limit and per-host page cap',
        'A larger Bloom filter for URLs',
        'Retrying failed fetches much more often',
        'Ignoring robots.txt for that host',
      ],
      0,
      'Traps generate unlimited unique URLs, so a Bloom filter does not help. Depth and per-host limits (and spotting hosts that yield only duplicates) bound the damage.',
    ),
    q(
      undefined,
      'Why partition the frontier by hashing the host name?',
      [
        'All of a site\'s URLs reach one worker',
        'Hashes make URLs shorter to store',
        'It guarantees evenly sized pages always',
        'It avoids the need for a fetcher',
      ],
      0,
      'Then one worker owns each host, so its politeness delay and queue are local state with no cross-machine coordination, while hashing still balances hosts across workers.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe the components of a crawler and the numbers that size it.',
      answer:
        'URL frontier, fetchers (with a DNS cache and robots.txt check), parser, URL normaliser/deduplicator, content store and fingerprint index. A billion pages a month is about 400 fetches a second, 40 MB/s download and 100 TB a month raw: I/O-bound, parallel, partitioned by host.',
    },
    {
      prompt: 'How does a polite frontier work?',
      answer:
        'Priority queues in front decide importance; behind them one queue per host, with a scheduler releasing at most one URL per host per delay (or the robots Crawl-delay) and skipping hosts not ready. Partition by host hash so each host\'s queue and timing live on one worker; obey robots.txt Disallow rules; cap pages per host.',
    },
    {
      prompt: 'How do you avoid duplicates and traps?',
      answer:
        'Normalise URLs (lowercase scheme/host, drop default port and fragment, resolve dot segments), test a Bloom filter for seen URLs, fingerprint content (hash or SimHash) to skip duplicate pages. Traps: max depth, max URL length, per-host page cap, strip session ids, and watch hosts that produce only near-duplicates.',
    },
  ],
};
