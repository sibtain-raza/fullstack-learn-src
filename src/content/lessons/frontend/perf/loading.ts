import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const loadingPerf: LessonSource = {
  id: 'perf-loading',
  title: 'Loading performance: priorities, images, fonts and caching',
  level: 'Intermediate',
  summary:
    'How to read a network waterfall, steer what the browser fetches first with hints and priorities, ship images and fonts that are small and stable, and cache assets so that repeat visits are nearly free.',
  objectives: [
    'Read a network waterfall and find late-discovered or blocking resources',
    'Use `preconnect`, `preload`, `fetchpriority` and lazy loading correctly',
    'Set cache headers for hashed assets and HTML, and name the compression and protocol choices that matter',
  ],
  sections: [
    {
      heading: 'Reading the waterfall',
      paragraphs: [
        'Loading speed is decided by **what the browser requests, in what order, and how soon it finds out**. The Network panel draws each request as a bar on a time axis, the **waterfall**. Look for four things. **Long chains**, where one resource only starts after another finishes, such as HTML to CSS to a font named inside the CSS, because every link in the chain adds a round trip. **Late starts**: an important resource whose bar begins late, which means the browser found it late. **Blocking resources**: CSS and synchronous scripts in the head, which hold up first paint. And **big bars**: large files, and large numbers of small ones.',
        'Recall the browser lessons: the **preload scanner** reads ahead in the raw HTML and starts fetching images, stylesheets and scripts it sees there, even while the parser is blocked. Resources it **cannot see** are found late: an image set in JavaScript, a font referenced only inside a CSS file, a background image in a stylesheet, or content rendered by client-side code. A lot of loading optimisation is simply making important resources visible in the HTML, early.',
        'Work from the goal. For LCP, find the LCP resource and ask whether it starts as early as it could and downloads as fast as it could. Do not optimise a resource that is not on the critical path, because shaving time off a script that loads after the page is visible does nothing for LCP and may only add work.',
      ],
    },
    {
      heading: 'Hints and priorities',
      paragraphs: [
        'You can tell the browser things it cannot guess. **`<link rel="preconnect" href="https://cdn.example.com" crossorigin>`** opens the connection (DNS, TCP and TLS) to another origin ahead of time, which saves several round trips for the first request to it, so use it for the two or three origins you will definitely use, such as your image CDN or font host. `dns-prefetch` does only the DNS step and is a cheap fallback. **`<link rel="preload" as="image" href="/hero.avif">`** starts fetching a specific resource at high priority before the browser would discover it, which is right for an LCP image that is referenced from CSS, or a font. Fonts need the `crossorigin` attribute even when same-origin, or they download twice.',
        'Priority is a separate control. The attribute **`fetchpriority="high"`** on the LCP `<img>` raises its priority in the queue, and `fetchpriority="low"` lowers it for below-the-fold images and non-critical fetches. Together with `loading="lazy"` for off-screen images, which defers their download until the user scrolls near them, this lets you spend the early bandwidth on what matters. **Never lazy-load the LCP image**, and do not mark everything high priority, since priorities only help when most things are not high. `prefetch` fetches something likely to be needed on the **next** page at low priority when idle, and `modulepreload` does the same early fetching for JavaScript modules.',
        'Use hints sparingly and verify them. A preload that is never used within a few seconds triggers a console warning and wastes bandwidth. An unused `preconnect` costs a socket. After adding one, check in the waterfall that the resource now starts earlier, and that nothing else got slower.',
      ],
      code: [
        {
          lang: 'html',
          file: 'head.html',
          code: `<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />

  <!-- Open the connection to the image CDN early -->
  <link rel="preconnect" href="https://images.example.com" crossorigin />

  <!-- A font used above the fold: fetch now, crossorigin is required for fonts -->
  <link rel="preload" as="font" type="font/woff2" href="/fonts/inter-var.woff2" crossorigin />

  <link rel="stylesheet" href="/app.4f9c2a.css" />
  <script src="/app.7d1e0b.js" defer></script>
</head>
<body>
  <!-- The LCP image: discoverable in the HTML, high priority, sized, not lazy -->
  <img src="/hero.avif" alt="Blue ceramic mug on a table" width="1200" height="600"
       fetchpriority="high" decoding="async" />

  <!-- Below the fold: lazy, low priority -->
  <img src="/gallery-1.avif" alt="Mug in use" width="600" height="400" loading="lazy" />
</body>`,
        },
      ],
    },
    {
      heading: 'Images and fonts',
      paragraphs: [
        'Images are usually the heaviest part of a page, so they offer the biggest savings. Serve a **modern format**: AVIF is the smallest, WebP is widely supported and smaller than JPEG, and the `<picture>` element lets a browser pick the first format it understands. Serve the **right size**: a 4000-pixel photo displayed at 400 pixels wastes ninety percent of its bytes, so use `srcset` with `sizes` so that each device downloads an appropriate width, or let your framework or image CDN do it. Compress at a sensible quality (about 75 to 85 for photos is usually indistinguishable), use **SVG** for logos and icons, and replace animated GIFs with a muted autoplaying looped `<video>`, which is often a tenth of the size. Always set `width` and `height` so layout space is reserved.',
        'Fonts are small but blocking and shifty. Use **WOFF2**, which compresses well. **Subset** them to the characters you need, and prefer a **variable font** when you use several weights, since one file replaces many. Choose `font-display`: `swap` shows text at once in a fallback and swaps when the font loads, which is good for reading and can cause shift, and `optional` uses the font only if it arrives very quickly, which avoids shift entirely. Reduce the swap shift with a **fallback font whose metrics are adjusted** (`size-adjust`, `ascent-override`), which frameworks such as Next.js generate for you. Limit the number of families and weights, because each is a request and a render cost.',
      ],
    },
    {
      heading: 'Caching, compression and the network',
      paragraphs: [
        'The fastest request is the one that never happens. **Caching** is controlled by response headers. Build tools put a **content hash in the file name** (`app.7d1e0b.js`), so the name changes whenever the content changes. Such files can be cached **forever**: `Cache-Control: public, max-age=31536000, immutable`. The **HTML** document, which references those names, must stay fresh, so serve it with `Cache-Control: no-cache` (store it, but revalidate each time using an `ETag`) or a short lifetime. This combination gives instant repeat visits, and an update reaches users as soon as the new HTML points to new file names. Never give a short cache lifetime to a hashed asset or a long one to an unhashed file name, since users would then be stuck on old code.',
        'Make the bytes smaller on the wire. Enable **Brotli** compression (with gzip as a fallback) for text assets: HTML, CSS, JavaScript, JSON and SVG. Use **HTTP/2 or HTTP/3**, which multiplex many requests over one connection, so the old tricks of bundling everything into one file or spreading across domains no longer help. Put static assets and ideally cacheable pages on a **CDN** near your users, to cut latency and TTFB. Avoid **redirect chains**, which add a round trip each, and keep **TTFB** low by caching and by streaming HTML as discussed in the Next.js track.',
        'The **back/forward cache (bfcache)** is a hidden win: browsers can keep a whole page frozen in memory so that the back button restores it instantly. Pages can lose eligibility through an `unload` event listener, `Cache-Control: no-store` on the document, or open connections, so avoid those. Finally, treat **third-party scripts**, tags, chat widgets, A/B tools and analytics, as a budget: they compete for the same bandwidth and main thread, so load them late, audit them regularly, and remove any that no one owns.',
      ],
      walkthrough: {
        title: 'Why a repeat visit loads almost instantly',
        steps: [
          'On the first visit, the browser requests the HTML. The server returns it with `Cache-Control: no-cache` and an `ETag`.',
          'The HTML references `app.7d1e0b.css` and `app.7d1e0b.js`. They are downloaded and stored with `max-age=31536000, immutable`.',
          'On the second visit, the browser asks for the HTML again, sending the `ETag`. The server replies `304 Not Modified` with no body, a tiny response.',
          'The browser reads the cached HTML and sees the same hashed names, so it takes the CSS and JavaScript straight from disk without any network request.',
          'You deploy a change. The build produces `app.a83b11.js`, and the new HTML points to it.',
          'The next visit revalidates the HTML, gets the new version, and fetches only the file whose name changed, while everything else stays cached.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Hash the name, then cache forever',
        body: 'Long caching is safe only for files whose names change with their content. If an asset keeps the same name and is cached for a year, users keep running the old version until their cache clears, and you cannot reach them.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'web.dev has guides to [fetch priority](https://web.dev/articles/fetch-priority), [preconnect and DNS prefetch](https://web.dev/articles/preconnect-and-dns-prefetch), [preloading critical assets](https://web.dev/articles/preload-critical-assets), [images](https://web.dev/learn/images), [font best practices](https://web.dev/articles/font-best-practices), [the HTTP cache](https://web.dev/articles/http-cache) and the [back/forward cache](https://web.dev/articles/bfcache). MDN explains [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching), and the [DevTools Performance panel](https://developer.chrome.com/docs/devtools/performance) shows the waterfall in context.',
      ],
    },
  ],
  takeaways: [
    'Read the waterfall for long chains, late starts, blocking resources and large files.',
    'Make important resources discoverable in the HTML; the preload scanner cannot see script- or CSS-referenced ones.',
    '`preconnect` for key origins, `preload` for late-discovered critical files, and `fetchpriority="high"` for the LCP image.',
    'Never lazy-load the LCP image; lazy-load off-screen ones.',
    'Serve AVIF or WebP at the right size, and WOFF2 subset fonts with a metric-matched fallback.',
    'Cache hashed assets forever and HTML with revalidation; compress with Brotli, use HTTP/2 or 3 and a CDN.',
  ],
  recall: [
    {
      prompt: 'Why is an image set in CSS or JavaScript discovered late?',
      answer: 'The preload scanner reads only the HTML, so such an image is found after the stylesheet or script has been downloaded and run.',
    },
    {
      prompt: 'What cache headers suit a hashed JavaScript file, and what suits the HTML?',
      answer: 'The hashed file can use a long max-age with immutable. The HTML should use no-cache with an ETag, or a short lifetime, so updates reach users.',
    },
    {
      prompt: 'Why must you not lazy-load the LCP image?',
      answer: 'Lazy loading delays its download until it is near the viewport, which pushes LCP later. It should start early with high priority.',
    },
    {
      prompt: 'What does `crossorigin` do on a font preload?',
      answer: 'Fonts are fetched with CORS, so without it the preload does not match the later font request and the file is downloaded twice.',
    },
  ],
  exercises: [
    {
      title: 'Fix the head and the headers',
      prompt:
        'The page below loads slowly. List what is wrong (at least six) and rewrite the head and the image markup. Then write the cache headers you would send for `/`, `/assets/app.7d1e0b.js` and `/logo.svg`.',
      starter: {
        lang: 'html',
        file: 'page.html',
        code: `<head>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@100;300;400;500;700;900">
  <script src="/analytics.js"></script>
  <link rel="stylesheet" href="/styles.css">   <!-- contains: .hero { background: url(/hero.png) } and @font-face for a font -->
</head>
<body>
  <div class="hero"></div>
  <img src="/photo-4000px.png" loading="lazy">
  <img src="/photo2-4000px.png" loading="lazy">
</body>`,
      },
      hints: [
        'Which resources are render-blocking, and which could use defer or async?',
        'Is the LCP element discoverable in the HTML, and is it lazy?',
        'How many font weights and formats are being loaded?',
      ],
      solution: [
        {
          lang: 'html',
          file: 'fixed.html',
          code: `<head>
  <link rel="preconnect" href="https://images.example.com" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="/fonts/inter-var.woff2" crossorigin>   <!-- self-hosted variable font -->
  <link rel="stylesheet" href="/styles.4f9c2a.css">
  <script src="/analytics.js" defer></script>                  <!-- no longer blocks the parser -->
</head>
<body>
  <img src="/hero.avif" alt="Describe the hero image" width="1200" height="600"
       fetchpriority="high" decoding="async">                   <!-- LCP: in the HTML, high priority, not lazy -->
  <picture>
    <source srcset="/photo-800.avif 800w, /photo-1600.avif 1600w" sizes="(min-width: 768px) 50vw, 100vw" type="image/avif">
    <img src="/photo-800.jpg" alt="Describe the photo" width="800" height="600" loading="lazy">
  </picture>
</body>

Headers:
  /                          Cache-Control: no-cache            (plus an ETag; revalidate on every visit)
  /assets/app.7d1e0b.js      Cache-Control: public, max-age=31536000, immutable   (the name is hashed)
  /logo.svg                  Cache-Control: public, max-age=86400                 (stable name: a day, or hash it)
  All text responses: Content-Encoding: br (Brotli), served over HTTP/2 or HTTP/3`,
        },
      ],
      explanation:
        'The hero moves from a CSS background to a discoverable high-priority image, the blocking script and the heavy Google font are replaced, large images get modern formats and sizes, and caching follows the hashed-name rule.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page whose network waterfall is read and improved step by step, with before and after screenshots, LCP numbers and a correct set of cache headers verified with curl.',
    minutes: 60,
    steps: [
      'Build a page with a CSS-background hero, a multi-weight Google Fonts stylesheet, a blocking analytics script and two 4000-pixel PNGs. Record the waterfall with Slow 4G throttling and note the LCP and the longest chain.',
      'Apply the fixes one at a time: an `img` with `fetchpriority`, `defer` on the script, self-hosted WOFF2 variable font with preload, sized AVIF images with `srcset`. After each, reload and record what moved in the waterfall.',
      'Serve the build with a small server that sets the headers from the lesson. Use `curl -I` to verify them, then reload twice in DevTools and confirm the second load fetches the assets from disk cache and revalidates the HTML with a 304.',
      'Run the page in Lighthouse and check the bfcache test. Add an `unload` listener on purpose, see the test fail, and remove it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which resource can the preload scanner NOT discover early?',
      [
        'An image set in a CSS background',
        'An img tag in the HTML',
        'A script tag in the head',
        'A stylesheet link in the head',
      ],
      0,
      'The scanner reads the HTML only. A resource referenced from CSS or JavaScript is found after that file is downloaded and processed.',
    ),
    q(
      undefined,
      'What cache header suits a file named app.7d1e0b.js?',
      [
        'A very long max-age with immutable',
        'no-store',
        'A max-age of ten seconds',
        'No caching header at all',
      ],
      0,
      'A hashed name changes whenever the content changes, so the old file can be cached for a year safely. A new deploy creates a new name.',
    ),
    q(
      'Spot the bug',
      'The hero image is the LCP element, yet it loads after the gallery images. What is wrong?',
      [
        'It is lazy-loaded with default priority',
        'It uses the AVIF format',
        'It has width and height set',
        'It sits in the HTML',
      ],
      0,
      'Lazy loading defers an image until it nears the viewport and gives it no early priority. The LCP image should have `fetchpriority="high"` and no lazy attribute.',
      `<img src="/hero.avif" alt="Hero" loading="lazy">`,
    ),
    q(
      undefined,
      'A font preload makes the file download twice. What is the likely cause?',
      [
        'The crossorigin attribute is missing',
        'The font is in WOFF2 format',
        'The font is variable',
        'The preload is in the head',
      ],
      0,
      'Fonts are fetched in anonymous CORS mode. Without `crossorigin` on the preload, the browser sees a different request and fetches the file again.',
      `<link rel="preload" as="font" type="font/woff2" href="/fonts/inter.woff2">`,
    ),
    q(
      undefined,
      'How should the HTML document itself usually be cached?',
      [
        'no-cache with revalidation',
        'max-age of one year',
        'immutable forever',
        'Never stored on the server',
      ],
      0,
      'The HTML points to the current hashed assets, so it must be revalidated to deliver updates, using an ETag so that unchanged pages return a tiny 304.',
    ),
    q(
      'Which is better',
      'You show a short animated clip as decoration. Which format is usually smallest?',
      [
        'A muted looping video',
        'An animated GIF',
        'A very large PNG sequence',
        'An uncompressed bitmap',
      ],
      0,
      'Modern video codecs compress animation far better than GIF, often to a tenth of the size, and can autoplay muted and loop inline.',
    ),
  ],
};
