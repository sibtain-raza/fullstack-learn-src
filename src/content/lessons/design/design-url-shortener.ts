import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designUrlShortener: LessonSource = {
  id: 'design-url-shortener',
  title: 'Worked design: a URL shortener',
  level: 'Intermediate',
  summary:
    'The four-step method applied end to end: estimate the load, sketch the service, solve unique short codes with base62 and range allocation, then scale reads with caching and handle failure.',
  objectives: [
    'Run scope, sketch, deep dive and scale on a concrete problem',
    'Estimate reads, writes and storage for a shortener',
    'Generate short unique codes with base62 and ID ranges, and compare with hashing',
    'Choose between 301 and 302 redirects and design for read-heavy traffic',
  ],
  designFirst:
    'Design a service like bit.ly. Users paste a long URL and get a short one; anyone opening the short URL is redirected. Write your assumptions (users, links per month, read-to-write ratio), the API, the data you store, how you will generate the short code, and what you expect to be the hard part. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** Create a short URL from a long one (optionally with a custom alias). Redirect from a short URL to the long one. Optional: expiry, and click counts. **Out of scope** for now: user accounts, link editing, malware scanning. **Non-functional.** Redirects must be **fast** (tens of milliseconds) and **highly available**, because a broken short link is a broken page somewhere on the internet. Short links must be **unpredictable enough** that they cannot be trivially enumerated for private links, and codes must **never collide**.',
        '**Numbers.** Assume 100 million new links a month and a **100:1 read-to-write ratio**. Writes: 100 M / 2.5 M seconds is about **40 per second**. Reads: 100 times that, about **4,000 per second** on average and perhaps 20,000 at peak. Storage: each record (code, long URL, created, expiry) is about 500 bytes, so 100 M × 500 B is 50 GB a month, **3 TB over five years, 9 TB with three copies**. These numbers say three things: the data is **small** (a single modern database holds it), writes are **trivial**, and **reads are the load**, so caching is the main scaling tool. The code length follows from the count: 6 billion links over five years with base62 needs 62^7 = 3.5 trillion, so **7 characters** is plenty.',
        '**API.** `POST /links {longUrl, alias?, expiresAt?}` returns `201 {code, shortUrl}`. `GET /{code}` returns a redirect to the long URL (or 404 if unknown or expired). Keep it that small.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'The request path is short. A client resolves the short domain via DNS to a **load balancer**, which forwards to a pool of **stateless application servers**. On a redirect, the server looks the code up in a **cache** (Redis or similar) and, on a miss, in the **database**, then answers with a redirect. On creation, the server generates a code, writes `(code → longUrl)` to the database, and returns it. One table is enough: `links(code PRIMARY KEY, long_url, created_at, expires_at)`.',
        'The database choice is not demanding: lookups are by primary key and there are no joins, so a relational database works fine for the data size, and a key-value or wide-column store scales further if the numbers grow. Put a **replica** for reads and a standby for failover. Because the application tier is stateless, it scales out behind the load balancer; because reads dominate and a small share of links are very popular, a **cache** in front of the database absorbs most of the 4,000 reads a second.',
        '**301 or 302?** A **301 Moved Permanently** redirect is cached by browsers, so repeat visits skip your servers entirely: less load and faster, but you **never see those clicks** and cannot change the target. A **302 Found** is not cached, so every click reaches you, which you need for **analytics** and for expiry or editable links, at the cost of more traffic. If click counts matter, use 302; if raw performance matters most, 301.',
      ],
    },
    {
      heading: 'Step 3: the hard part, unique short codes',
      paragraphs: [
        'Everything else is routine. The interesting problem is generating **short, unique** codes without collisions, from many servers, at scale. Three approaches are worth comparing.',
        '**Hash the long URL** (MD5 or SHA-256, take the first 7 base62 characters). It is stateless and gives the same code to the same URL, but **collisions** are possible (seven characters is a truncation), so every write needs a check and a retry with a salt on conflict. That is an extra read per write, and the retry logic is fiddly. **Random codes**: pick seven random characters and insert, retrying on a unique-constraint violation. Simple and unguessable, and collisions are rare until the space fills (with 6 billion of 3.5 trillion used, about 0.2%).',
        '**A counter encoded in base62** avoids collisions by construction: ids 1, 2, 3, ... turn into `1`, `2`, ... `z`, `10`, ... Each id is unique, so each code is. The problem is that a single central counter is a **bottleneck and a single point of failure**, and sequential codes are **guessable** (a competitor can enumerate your links). The standard fix for the first is **range allocation**: a central service (a database row, ZooKeeper) hands each application server a **block of ids**, say 10,000 at a time. The server issues ids from its block with no coordination, and asks for a new block only when it runs out. The central service is touched once per 10,000 links, so it is not a bottleneck, and a server that crashes loses at most the rest of its block, which does not matter with a 3.5-trillion space. To fix guessability, **scramble** the counter before encoding (multiply by a large odd number modulo 62^7, which is a permutation) or XOR with a secret, so consecutive ids look random but remain unique.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Base62.java',
          code: `static final String ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

static String encode(long n) {
    if (n == 0) return "0";
    StringBuilder sb = new StringBuilder();
    while (n > 0) {
        sb.append(ALPHABET.charAt((int) (n % 62)));
        n /= 62;
    }
    return sb.reverse().toString();     // 125 -> "21" because 2*62 + 1
}`,
        },
      ],
      walkthrough: {
        title: 'Creating a link and following it',
        steps: [
          '**Create**: the client posts `https://example.com/a/very/long/path?x=1`. The server validates it is an `http` or `https` URL of reasonable length, and rejects anything else (no `javascript:` links).',
          'The server takes the next id from its local block (a counter currently at 1,000,042), applies the scrambling permutation, and base62-encodes it into `4fR9aKz`.',
          'It inserts `(code, long_url, now, expiry)`. If the user asked for an alias that is already taken, the **unique constraint** fails and the server returns `409 Conflict` instead of overwriting.',
          '**Follow**: a browser requests `GET /4fR9aKz`. The server checks the cache; on a hit it answers `302 Location: https://example.com/...` in about a millisecond.',
          'On a miss it queries the database by primary key, stores the result in the cache with a TTL, and answers. An unknown code is cached briefly as "not found" so scanners cannot hammer the database with random codes.',
          'The cache keeps the popular few percent of links, which carry most of the traffic; that is why a cache of a few gigabytes protects a database holding terabytes.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Reads.** Cache the hot links (LRU with TTL), and put the cache on the redirect path before the database. If a CDN or edge function is available, cache `301` responses there too. A cache-miss storm after a restart is the main risk: warm the cache, and use single-flight so a thousand requests for one code cause one database read.',
        '**Writes and storage.** At 40 writes a second there is nothing to scale. For storage at larger scale, partition by a hash of the code so each shard holds a share and a lookup touches one shard (the code is the primary key and the only query). Expired links are removed by a background job, or simply ignored on read and cleaned later.',
        '**Failure.** The app tier is stateless, so a dead server is a non-event behind the load balancer. The database fails over to its standby (accept a brief write outage; reads continue from the cache and replicas). If the central range allocator is down, servers keep issuing from their current blocks, which is a good reason for blocks to be large. **Abuse**: rate-limit creation per user or IP, check URLs against a block list, and expire unused links.',
        '**Measure** redirect latency percentiles, cache hit rate (it should be above 90%), database read rate, the error rate on creation, and the fraction of the code space used. Those are the numbers that tell you when to add a cache node, a shard or a longer code.',
      ],
      callout: {
        tone: 'tip',
        title: 'What the design really turned on',
        body: 'The estimate said reads are 100 times writes and the data is small, so caching and a cheap lookup matter, while sharding is premature. The only genuinely hard problem was unique code generation, and range allocation solved it with a coordination step once per 10,000 links.',
      },
    },
  ],
  takeaways: [
    'Estimate first: 40 writes a second, 4,000 reads a second and 9 TB over five years says reads are the load and the data is small.',
    'Seven base62 characters give 3.5 trillion codes, enough for years of links.',
    'Hash-and-truncate needs collision handling; a counter avoids collisions but needs coordination and is guessable.',
    'Range allocation hands each server a block of ids, so the central counter is touched rarely.',
    'Scramble the counter before encoding so codes are unique but not enumerable.',
    '302 sees every click (analytics, expiry); 301 is cached by browsers (less load, no visibility).',
  ],
  exercises: [
    {
      title: 'Extend the shortener',
      prompt:
        'Product asks for (1) per-link click counts shown to the owner, (2) links that expire after a chosen date, and (3) a limit of 100 new links a day per user. For each, say what you store, where it is checked, and what it does to the redirect path. Then run the lab to build the code generator and the service.',
      hints: [
        'Click counting on every redirect would be a write on the read path. What can you do about it?',
        'Where is the cheapest place to check expiry?',
        'Rate limits belong near the edge of the creation path.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Clicks:  do not update the database on each redirect. Publish a click event to a queue (or increment an in-memory
         counter) and aggregate in batches; the redirect path stays read-only. Needs 302 so clicks reach you.
Expiry:  store expires_at; the redirect checks it after the lookup (and the cache TTL is min(normal TTL, time until
         expiry)). A background job deletes expired rows later.
Limit:   token bucket or counter per user id, checked in POST /links before generating a code; return 429. It does
         not touch the redirect path at all.`,
        },
      ],
      explanation:
        'Each requirement is placed on the path it belongs to. The read path stays fast because counting and limiting are moved off it.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Build the pieces of the shortener: base62 encode and decode, a range allocator with a per-server code generator, and a URL shortener service with aliases, validation and expiry.',
    minutes: 55,
    steps: [
      'Run `./lab design-url-shortener`. Three small classes build on each other: `Base62`, `CodeGenerator` (with `RangeAllocator`) and `UrlShortener`.',
      '`Base62.encode/decode` use the alphabet `0-9a-zA-Z` and round-trip. Negative numbers and invalid characters are rejected with `IllegalArgumentException`.',
      '`RangeAllocator.nextRange(size)` hands out consecutive blocks `[start, start+size)` and never repeats one, even from many threads. `CodeGenerator.next()` uses its current block and asks for a new one only when it is used up, returning `Base62.encode(id)`.',
      '`UrlShortener.shorten(url, alias, expires)` accepts only http or https URLs, uses the alias if given (a taken alias throws `AliasTakenException`) or a generated code, and `resolve(code)` returns the URL, or empty if unknown or expired (using the injected clock).',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A shortener must count every click per link. Which redirect status fits?',
      ['301', '302', '404', '204'],
      1,
      'A 302 is not cached by browsers, so every click reaches your servers where it can be counted. A 301 would be cached and hide repeat clicks.',
    ),
    q(
      'Predict the output',
      'With the alphabet 0-9, a-z, A-Z, what does Base62.encode(125) return?',
      ['"21"', '"7d"', '"125"', '"2z"'],
      0,
      '125 = 2 × 62 + 1, so the digits are 2 and 1, giving "21". The alphabet puts 0 to 9 first, so digit values 2 and 1 print as 2 and 1.',
      `static String encode(long n) {
    StringBuilder sb = new StringBuilder();
    while (n > 0) { sb.append(ALPHABET.charAt((int) (n % 62))); n /= 62; }
    return sb.reverse().toString();
}`,
    ),
    q(
      'Spot the bug',
      'Two app servers each keep their own counter starting at 0 and encode it to make short codes. What goes wrong?',
      [
        'Codes become too long to store',
        'Both servers issue the same codes',
        'The database refuses sequential keys',
        'Base62 cannot encode small numbers',
      ],
      1,
      'Independent counters repeat the same values, so two different long URLs get the same code. Range allocation gives each server a disjoint block of ids.',
      `class CodeGenerator {
    private long counter = 0;                       // per server, starts at 0
    String next() { return Base62.encode(counter++); }
}`,
    ),
    q(
      undefined,
      'Why does range allocation keep the central counter from becoming a bottleneck?',
      [
        'Servers share one in-memory counter',
        'It is called once per block of ids',
        'Codes are generated by hashing URLs',
        'Each server stores every issued code',
      ],
      1,
      'A server asks the central service only when its block of, say, 10,000 ids is exhausted, so the coordination cost is amortised across 10,000 links.',
    ),
    q(
      undefined,
      'From the estimate (4,000 reads per second, 40 writes per second, 9 TB), what is the main scaling tool?',
      [
        'Sharding the link table',
        'A cache in front of lookups',
        'A message queue for writes',
        'Multi-region active-active writes',
      ],
      1,
      'Reads are 100 times writes and the data fits one database, so absorbing popular reads in a cache gives the most benefit; sharding and queues solve problems the numbers do not show.',
    ),
  ],
  recall: [
    {
      prompt: 'Give the numbers for a shortener with 100 M new links a month and 100:1 reads, and what they imply.',
      answer:
        'Writes about 40/s, reads about 4,000/s average (about 20,000 at peak), storage about 9 TB over five years with three copies, and 7 base62 characters (62^7 = 3.5 trillion) are enough. So the data is small, writes are trivial and reads are the load: cache the hot links; sharding is premature.',
    },
    {
      prompt: 'Compare hashing, random codes and a counter for generating short codes, and the fix for the counter\'s weakness.',
      answer:
        'Hashing the URL is stateless and deterministic but truncation can collide, needing check-and-retry. Random codes are simple and unguessable but need retry on conflict. A counter encoded in base62 never collides but is a central bottleneck and guessable. Fix: range allocation (servers take blocks of ids) and scrambling the id before encoding.',
    },
    {
      prompt: 'Describe the flow of a redirect and the 301 versus 302 decision.',
      answer:
        'Browser request reaches the load balancer and an app server, which checks the cache, falls back to the database by primary key, caches the result and answers with a redirect (or 404, briefly cached). 301 is cached by browsers (less load, no click visibility, cannot change target); 302 reaches you every time (analytics, expiry, editing) at the cost of more traffic.',
    },
  ],
};
