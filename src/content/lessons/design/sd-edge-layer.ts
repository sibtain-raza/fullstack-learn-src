import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sdEdgeLayer: LessonSource = {
  id: 'sd-edge-layer',
  title: 'DNS, CDN, load balancers and reverse proxies in a design',
  level: 'Intermediate',
  summary:
    'What sits between the user and your application servers, and what each piece buys you: DNS routing, CDNs and the Cache-Control headers that drive them, reverse proxies and where TLS ends.',
  objectives: [
    'Trace a request from the browser to an origin server through DNS, CDN and proxy layers',
    'Read Cache-Control headers and decide what a CDN may cache',
    'Explain push versus pull CDNs and how to invalidate cached content',
    'Place TLS termination, compression and rate limiting at the right layer',
  ],
  sections: [
    {
      heading: 'The path of a request',
      paragraphs: [
        'Before a request reaches your code it passes through several layers, and in a design discussion each is a place to **absorb load or add safety**. Walk it in order. The browser asks **DNS** for the address of `example.com`. DNS answers with the address of a **CDN edge** near the user. The edge serves the request itself if it holds a fresh copy, and otherwise forwards to your **origin**, which is a **load balancer** or **reverse proxy** in front of the application servers. Those servers may hit a cache and then a database. Every layer that answers a request is a layer the next one never sees.',
        'The aim in a design is to answer as much as possible as early as possible. A request served from the browser\'s own cache costs you nothing. One served from a CDN edge costs a little bandwidth and no application work. One that reaches the database has used every layer\'s capacity. A typical read-heavy site serves the bulk of its bytes (images, scripts, stylesheets, popular pages) from the edge and sends only the personalised or fresh part to the origin.',
        '**DNS** can do more than map a name to one address. It can return several addresses (round robin across data centres), return the address of the nearest region (**latency-based** or **geo** routing), or fail over by removing an unhealthy address using health checks. Its big limitation is the **TTL**: resolvers and browsers cache answers, so a change takes up to the TTL to be seen everywhere. Lower the TTL before a planned migration, and do not rely on DNS for instant failover.',
      ],
    },
    {
      heading: 'CDNs and Cache-Control',
      paragraphs: [
        'A **content delivery network** is a fleet of caches spread around the world. A user in Mumbai is served from a Mumbai edge instead of crossing an ocean to your origin in Virginia, which cuts latency by one or two hundred milliseconds and takes most of the traffic off your servers. CDNs also absorb traffic spikes and a share of denial-of-service attacks, because the edge has far more capacity than one origin.',
        'There are two ways content gets there. A **pull CDN** fetches from your origin on the first request (a cache **miss**), keeps the copy and serves later requests from it. It needs no upload step and caches only what is actually requested, so it is the default. A **push CDN** has you upload content in advance, which suits large files that change rarely (a software release, a video) and avoids the first-request penalty, but makes you responsible for what is stored and when it is removed.',
        'Your application controls the edge with the **`Cache-Control`** response header. `max-age=N` lets any cache keep the response for N seconds; `s-maxage=N` sets the lifetime for shared caches such as a CDN only (it overrides `max-age` there). `public` allows shared caches to store it; `private` restricts it to the user\'s browser (use it for anything personalised); `no-store` forbids caching anywhere; `no-cache` allows storing but requires **revalidation** with the origin before each reuse. Versioned static files (`app.3f9a1c.js`) can take `max-age=31536000, immutable`, since a new version gets a new name.',
        '**Invalidation** is the hard part. A cached copy with a long lifetime keeps being served after you change the content. The safe patterns are: put a version or content hash in the URL so a change is a new URL and nothing needs invalidating; keep lifetimes short for content that changes; or call the CDN\'s **purge** API for a specific path when something must change now. Purging is slow to propagate and easy to forget, so design the URLs first and purge as the exception.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CacheHeaders.java',
          code: `// Versioned asset: cache for a year anywhere
response.setHeader("Cache-Control", "public, max-age=31536000, immutable");

// Public page: browsers 60 s, CDN 5 min
response.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");

// Personalised page: only the user's own browser may keep it
response.setHeader("Cache-Control", "private, max-age=0, must-revalidate");

// Never store (account balance, tokens)
response.setHeader("Cache-Control", "no-store");`,
        },
      ],
      walkthrough: {
        title: 'One URL, two users, and the cache that leaked',
        steps: [
          'A news site serves `/home` and, for logged-in users, adds "Welcome back, Priya" and personal recommendations in the same HTML. The developer sets `Cache-Control: public, max-age=300` on the whole response.',
          'Priya loads `/home`. The CDN edge misses, fetches from the origin, **stores the personalised page** because it was told it may, and serves it to her.',
          'A minute later Dan, on the same edge, requests `/home`. The edge has a fresh copy keyed by URL, so it serves Priya\'s page: Dan sees "Welcome back, Priya" and her recommendations.',
          'This is a real class of incident: personal data cached in a shared cache. The cache key was only the URL, and nothing in the response said the content varied by user.',
          '**Fix**: mark responses that depend on the user as `private` (or `no-store`), or split the page so the shared shell is `public` and the personal part is fetched separately with an authenticated call. Verify with `curl -I` against the edge and check for `Age` and cache-hit headers.',
        ],
      },
    },
    {
      heading: 'Reverse proxies and where to terminate things',
      paragraphs: [
        'A **reverse proxy** accepts requests on behalf of your servers: it routes by host and path, load balances, and handles chores so the application does not have to. Nginx, HAProxy, Envoy and cloud load balancers all play this role. A **forward proxy** is the opposite: it sits in front of clients and makes requests on their behalf, for example a corporate proxy.',
        'Decide where each chore lives. **TLS termination** at the edge or proxy is usual: one place holds certificates, application servers speak plain HTTP on a private network (or re-encrypt if your security rules require it). **Compression** (gzip, brotli) is also best at the proxy or CDN. **Rate limiting** and basic abuse protection belong at the edge, before the traffic reaches expensive code. **Authentication** can be checked at the proxy for coarse rules but fine-grained authorisation stays in the application, which knows the data.',
        'Each layer has costs. Every proxy adds a hop and a place to misconfigure (a wrong `X-Forwarded-For` makes every client look like the proxy, which breaks per-IP limits and logs). Every cache adds staleness you must reason about. Add a layer when a number shows it pays: a CDN when static traffic or global latency is the problem, a proxy when you need routing, TLS or limits in one place. A small service with one region often needs only a load balancer.',
      ],
      callout: {
        tone: 'warn',
        title: 'Personalised responses and shared caches',
        body: 'If a response depends on who is asking (a cookie, an Authorization header), it must be `private` or `no-store`, or the cache key must include that dependency (`Vary`). Caching it as `public` is how one user\'s data is shown to another.',
      },
    },
  ],
  takeaways: [
    'Answer as early as possible: browser cache, then CDN edge, then proxy, then application, then database.',
    'DNS can route by region and fail over, but its TTL means changes are not instant.',
    'Pull CDNs fetch on demand and are the default; push CDNs suit large, rarely changing files.',
    'Cache-Control drives the edge: max-age, s-maxage, public, private, no-store, no-cache.',
    'Prefer versioned URLs over purging; personalised responses must never be cached as public.',
    'Terminate TLS, compress and rate-limit at the edge; keep authorisation in the application.',
  ],
  exercises: [
    {
      title: 'Choose the headers',
      prompt:
        'For each response choose a Cache-Control value and say why: (1) `/static/app.8c1f2e.js`, a hashed bundle; (2) `/api/products/42`, public data that changes a few times a day; (3) `/api/me`, the logged-in user\'s profile; (4) `/api/payments/9`, a receipt; (5) `/index.html`, the shell that references the bundle. Then run the lab to see an edge cache apply them.',
      hints: [
        'A new bundle version gets a new file name.',
        'Which of these differ per user?',
        'The shell must pick up a new bundle name quickly.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. public, max-age=31536000, immutable        (content hash in the name: a change is a new URL)
2. public, max-age=60, s-maxage=300            (shared data; a few minutes of staleness is acceptable)
3. private, max-age=0, must-revalidate         (per user: only that user's browser may keep it)
4. no-store                                    (sensitive: never write it to any cache)
5. public, max-age=0, must-revalidate          (or a short max-age): it must notice the new bundle name`,
        },
      ],
      explanation:
        'The pattern: immutable things get long lifetimes, shared-but-changing things get short ones, per-user things are private, secrets are no-store.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Parse Cache-Control headers and build a small edge cache that stores only what it is allowed to, honours s-maxage over max-age, and expires entries by a clock.',
    minutes: 40,
    steps: [
      'Run `./lab sd-edge-layer`. `CacheControl.parse` turns a header into a record; `EdgeCache` is a shared cache keyed by URL.',
      '`CacheControl.parse(header)` is case-insensitive, trims spaces, ignores unknown directives and a missing or malformed number (treated as absent). A null or blank header gives the default (nothing set).',
      '`ttlSeconds()` for a shared cache: 0 if `no-store`, `private` or `no-cache`; otherwise `s-maxage` if present, else `max-age`, else 0.',
      '`EdgeCache.get(url, origin)` returns a cached body while it is fresh (using the injected clock), otherwise calls the origin, stores the result only if its TTL is above zero, and counts hits and misses.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A product page is the same for everyone and changes a few times a day. What header fits?',
      [
        'no-store',
        'private, max-age=0',
        'public, max-age=60, s-maxage=300',
        'public, max-age=31536000, immutable',
      ],
      2,
      'Shared data tolerates a few minutes of staleness, so a short shared lifetime protects the origin. A year-long lifetime would serve stale prices; no-store and private would waste the CDN.',
    ),
    q(
      'Spot the bug',
      'Users report seeing another person\'s name on the home page. The response header is below. What went wrong?',
      [
        'max-age is too short',
        'The page is cached as public',
        'The CDN ignored the header',
        'DNS routed to the wrong region',
      ],
      1,
      'The personalised HTML was marked public, so the edge stored it under the plain URL and served it to the next visitor. Personalised responses must be private or no-store.',
      `HTTP/1.1 200 OK
Cache-Control: public, max-age=300
Content-Type: text/html

<h1>Welcome back, Priya</h1>`,
    ),
    q(
      'Predict the output',
      'A shared cache receives `Cache-Control: max-age=60, s-maxage=600`. How long may a CDN keep the response?',
      ['60 seconds', '600 seconds', '660 seconds', 'It may not store it'],
      1,
      's-maxage applies to shared caches and overrides max-age there, so the CDN keeps it for 600 seconds, while a browser (a private cache) uses 60.',
    ),
    q(
      undefined,
      'Why does a DNS change not take effect everywhere immediately?',
      [
        'Resolvers cache answers for their TTL',
        'CDNs ignore DNS changes completely',
        'Browsers refuse new addresses at first',
        'Load balancers pin the old address',
      ],
      0,
      'Resolvers and browsers keep the previous answer until its TTL expires, so a change spreads gradually. Lower the TTL before a planned move.',
    ),
    q(
      undefined,
      'What is the safest way to update a cached static bundle?',
      [
        'Purge it every deployment',
        'Use a hash in the file name',
        'Set no-store on the bundle',
        'Shorten DNS lifetimes for it',
      ],
      1,
      'A new file name is a new cache key, so old copies are simply never requested again. It needs no purge call and cannot serve a stale bundle.',
    ),
  ],
  recall: [
    {
      prompt: 'Trace a request from the browser to the database and say what each layer saves you.',
      answer:
        'Browser cache (no request at all), DNS (routes to a nearby edge or healthy region), CDN edge (serves cached content, no application work), reverse proxy or load balancer (TLS, routing, limits, spreads load), application servers, application cache, database. Each layer that answers means the next never sees the request.',
    },
    {
      prompt: 'List the main Cache-Control directives and what each does.',
      answer:
        'max-age=N: any cache may keep it N seconds. s-maxage=N: same for shared caches only, overriding max-age. public: shared caches may store. private: only the user\'s browser. no-store: never cache. no-cache: store but revalidate before each use. immutable plus a long max-age suits hashed filenames.',
    },
    {
      prompt: 'How do you invalidate content on a CDN, in order of preference?',
      answer:
        'First, avoid it: put a version or content hash in the URL so a change is a new URL. Second, keep lifetimes short for content that changes. Third, use the CDN purge API for a specific path when a change must appear now; it propagates slowly and is easy to forget, so it is the exception.',
    },
  ],
};
