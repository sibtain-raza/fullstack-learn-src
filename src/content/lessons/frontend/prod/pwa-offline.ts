import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const pwaOffline: LessonSource = {
  id: 'prod-pwa-offline',
  title: 'Service workers, caching strategies and offline apps',
  level: 'Advanced',
  summary:
    'How a service worker sits between your page and the network, its install and update lifecycle, the caching strategies to choose from, how to ship an update without leaving users stuck on an old version, and the mistakes that can break a site for good.',
  objectives: [
    'Explain the service worker lifecycle: register, install, waiting, activate, and control',
    'Choose between cache-first, network-first and stale-while-revalidate for each kind of request',
    'Ship updates safely, add an offline fallback and a manifest, and avoid the common failure modes',
  ],
  sections: [
    {
      heading: 'A programmable proxy in the browser',
      paragraphs: [
        'A **service worker** is a script that the browser runs **in the background, separate from any page**, with no access to the DOM. It acts as a **programmable network proxy** for your site: when a page you control makes a request, the worker\'s `fetch` event fires, and it can answer from a cache, from the network, or from something it builds itself. That is what makes **offline** support, instant repeat loads, background updates and push notifications possible. It requires **HTTPS** (except on localhost), because a script with that much control over your traffic must be tamper-proof.',
        'A service worker is a strong tool with sharp edges, so decide whether you need one. It earns its place when users need the app **offline or on unreliable networks** (field apps, travel, transit), when you want **instant repeat visits**, or when you need **push notifications** or installation as an app. For a marketing site or a normal dashboard on reliable connections, the browser\'s HTTP cache and a good CDN deliver most of the speed with none of the risk. Many teams add a service worker through a library such as **Workbox** or a framework plugin, instead of writing the caching logic by hand.',
        'A service worker is a **progressive enhancement**: the site must work without it, and it simply gets faster and more resilient when it is available. Design the online experience first, then add the offline behaviour on top, and treat the worker as code that can be wrong, and that needs a way to be undone.',
      ],
    },
    {
      heading: 'The lifecycle',
      paragraphs: [
        'The lifecycle is the part that surprises people, because the worker is replaced in stages. Your page calls `navigator.serviceWorker.register("/sw.js")`. The browser downloads the file and fires **`install`** in the new worker, where you typically **precache** the files the app shell needs, using `caches.open` and `cache.addAll`. If the install succeeds, the worker moves to **waiting**. It does **not take over yet**, because the previous version may still be controlling open tabs, and swapping code in the middle of a session could break them. When no tab uses the old version, the new worker is **activated**, and the `activate` event is the place to **delete old caches**. From then on it **controls** pages, and each request passes through its `fetch` handler.',
        'Two calls change the timing. **`self.skipWaiting()`** makes a new worker activate immediately, and **`clients.claim()`** lets it control already-open pages. Together they apply an update at once, which is convenient and risky: a page that loaded the old JavaScript may suddenly talk to a worker with new caches and new assumptions. The safer pattern is to **detect the waiting worker, tell the user "A new version is available" with a Reload button**, and activate it only when they agree, by posting a message that triggers `skipWaiting()` and then reloading.',
        'The browser checks the worker file for changes about once a day and on navigation, and does a **byte comparison**: any change makes it a new version. Never let the worker file itself be cached for long, or users will not receive updates. Serve `sw.js` with `Cache-Control: no-cache`, and **version your caches** (`app-v12`) so that you can clean up the old ones during `activate`.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'sw.ts',
          code: `/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;

const VERSION = 'v12';
const SHELL = 'shell-' + VERSION;
const PAGES = 'pages-' + VERSION;
const SHELL_FILES = ['/', '/offline.html', '/assets/app.7d1e0b.js', '/assets/app.4f9c2a.css'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)));   // precache the shell
  // no skipWaiting here: wait until the user agrees to update
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => ![SHELL, PAGES].includes(k)).map((k) => caches.delete(k))),   // remove old caches
    ),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();            // the page asks after the user clicks Reload
});

// page code
// const reg = await navigator.serviceWorker.register('/sw.js');
// reg.addEventListener('updatefound', () => {
//   reg.installing?.addEventListener('statechange', function () {
//     if (this.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(() => {
//       reg.waiting?.postMessage('SKIP_WAITING');
//       navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
//     });
//   });
// });`,
        },
      ],
      walkthrough: {
        title: 'Rolling out version 13 without breaking open tabs',
        steps: [
          'Users have version 12 of the worker controlling their tabs. You deploy a new build and a changed `sw.js` with `VERSION = "v13"`.',
          'The browser notices the file changed, downloads it and runs `install` for v13, which precaches the new shell into a cache named `shell-v13`.',
          'Version 12 keeps controlling the open tabs, and v13 sits in the waiting state, because replacing it mid-session could break those pages.',
          'The page detects the waiting worker and shows a banner: "A new version is available. Reload". The user keeps working until they are ready.',
          'The user clicks Reload. The page posts `SKIP_WAITING`, v13 activates, deletes the old `shell-v12` and `pages-v12` caches and takes control.',
          'The `controllerchange` event fires, the page reloads, and now both the page and the worker are the new version, so no mismatch is possible.',
        ],
      },
    },
    {
      heading: 'Caching strategies',
      paragraphs: [
        'A strategy decides, per request, how to combine the **cache** and the **network**. **Cache first** (cache falling back to network) returns the stored response if there is one and goes to the network only on a miss: it is the fastest and right for **versioned, immutable files** such as hashed JavaScript, CSS, fonts and images, which never change under the same URL. **Network first** (network falling back to cache) tries the network and uses the cache only if it fails or times out: right for **content that should be fresh**, such as HTML pages or an API list, while still working offline with the last copy.',
        '**Stale while revalidate** returns the cached copy **immediately** and, in the background, fetches a fresh one to update the cache for next time, so the user gets speed now and freshness soon: right for content that can be slightly old, such as avatars, a feed or a non-critical API. **Network only** is for requests that must never be cached, such as payments, and **cache only** for precached shell files. Many apps combine them: cache first for hashed assets, network first with a fallback for navigations, stale while revalidate for images and public API reads.',
        'Be careful what you cache. **Never cache authenticated or personalised API responses** in a shared cache without the user in the key, and clear caches on logout, or one user\'s data can appear for the next person on a shared device. Do not cache **non-GET** requests, error responses (cache only `response.ok`), or opaque cross-origin responses blindly, since they can fill your storage quota. For **offline writes**, queue the changes, for example in IndexedDB, and replay them when the connection returns (Background Sync, where supported), and tell the user clearly what is pending.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'strategies.ts',
          code: `self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;                              // never cache writes
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;                        // leave third parties alone

  if (url.pathname.startsWith('/assets/')) {                         // hashed files: cache first
    event.respondWith(
      caches.match(request).then((hit) => hit ?? fetch(request).then((res) => {
        if (res.ok) caches.open(SHELL).then((c) => c.put(request, res.clone()));
        return res;
      })),
    );
    return;
  }

  if (request.mode === 'navigate') {                                 // pages: network first, offline fallback
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(request)) ?? (await caches.match('/offline.html'))!),
    );
    return;
  }

  if (request.destination === 'image') {                             // images: stale while revalidate
    event.respondWith(
      caches.open(PAGES).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; });
        return cached ?? network;                                    // answer now, refresh in the background
      }),
    );
  }
});`,
        },
      ],
    },
    {
      heading: 'Installability, offline pages and safety',
      paragraphs: [
        'A **web app manifest**, a JSON file linked with `<link rel="manifest">`, gives the browser the name, icons, theme colour, start URL and display mode (`standalone` removes the browser chrome), and, together with HTTPS and a service worker with a fetch handler, makes the site **installable** to the home screen or desktop. Provide proper icons (including a maskable one), a short name and a start URL that works offline. Installation is optional, and many users never use it, so the benefit lies more in the resilience than in the icon.',
        'Always provide a **meaningful offline experience**: at least an `offline.html` page that explains what is unavailable and what still works, instead of the browser\'s dinosaur, and ideally cached content that the user has already seen. Design the interface to show **connection state** and the age of the data, and to degrade gracefully, disabling actions that need the network with an explanation.',
        'Finally, plan for failure. A buggy worker can **break your site for everyone who has installed it**, serving a broken cached page forever, and it is hard to remove since the worker controls the requests. Protect yourself: serve `sw.js` uncached, **version your caches**, never cache the HTML shell with a long life without a way to refresh, test the update path as carefully as the first install, and keep a **kill switch**, a worker version that unregisters itself and clears caches (`registration.unregister()` and `caches.delete`), ready to ship in an emergency. In DevTools, the **Application** panel shows the worker state, lets you skip waiting, simulate offline and clear storage.',
      ],
      code: [
        {
          lang: 'json',
          file: 'manifest.webmanifest',
          code: `{
  "name": "Shop Admin",
  "short_name": "Shop",
  "start_url": "/?source=pwa",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#3b6cff",
  "icons": [
    { "src": "/icons/192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}`,
        },
        {
          lang: 'ts',
          file: 'kill-switch-sw.ts',
          code: `// Emergency version of sw.js: removes itself and every cache
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => (client as WindowClient).navigate(client.url));   // reload on the network
  })());
});`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Test the update, not only the install',
        body: 'Most service worker disasters happen on the second deploy. Test the path from an old worker to a new one with a real cached session, and keep a kill-switch worker ready, because a bad worker can keep users on a broken version indefinitely.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'web.dev has a PWA course with chapters on [service workers](https://web.dev/learn/pwa/service-workers), [caching](https://web.dev/learn/pwa/caching) and [offline data](https://web.dev/learn/pwa/offline-data), plus an article on the [service worker lifecycle](https://web.dev/articles/service-worker-lifecycle). MDN covers [using service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers), the [Cache API](https://developer.mozilla.org/en-US/docs/Web/API/Cache) and the [web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest). [Workbox](https://developer.chrome.com/docs/workbox) packages the strategies and precaching, so that you rarely write them by hand.',
      ],
    },
  ],
  takeaways: [
    'A service worker is a background proxy that can answer requests from a cache, so apps work offline.',
    'Lifecycle: register, install (precache), waiting, activate (clean old caches), then control.',
    'Prompt the user to update instead of forcing `skipWaiting`, and reload only after the new worker takes control.',
    'Cache first for hashed assets, network first for pages, and stale while revalidate for images and soft content.',
    'Never cache authenticated data in a shared cache, non-GET requests or error responses.',
    'Serve `sw.js` uncached, version caches, test the update path and keep a kill-switch worker ready.',
  ],
  recall: [
    {
      prompt: 'Why does a new service worker wait instead of activating at once?',
      answer: 'The old version may still control open tabs, and swapping code mid-session could break them, so the new one waits until no tab uses the old.',
    },
    {
      prompt: 'Which strategy suits hashed JavaScript files, and which suits HTML pages?',
      answer: 'Cache first for hashed files, since they never change at the same URL. Network first, with a cached fallback, for pages that should be fresh.',
    },
    {
      prompt: 'What does stale-while-revalidate do?',
      answer: 'It returns the cached response immediately and fetches a fresh copy in the background to update the cache for next time.',
    },
    {
      prompt: 'What is a kill-switch worker?',
      answer: 'An emergency worker version that deletes all caches and unregisters itself, so users are freed from a broken worker.',
    },
  ],
  exercises: [
    {
      title: 'Find the faults in a service worker',
      prompt:
        'The worker below has at least seven problems. List each one with its consequence, then write the corrected install, activate and fetch logic with a safe update flow and an offline fallback.',
      starter: {
        lang: 'ts',
        file: 'sw.ts',
        code: `const CACHE = 'app';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/app.js'])));
  self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      caches.open(CACHE).then((c) => c.put(e.request, res));
      return res;
    })),
  );
});
// sw.js is served with Cache-Control: max-age=31536000`,
      },
      hints: [
        'What happens to old caches, and to HTML and API responses?',
        'Which requests are cached that should not be, and what about failed responses?',
        'How will users ever receive a new sw.js?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'sw.ts',
          code: `// Problems: one unversioned cache name and no activate cleanup (stale files forever); skipWaiting at install
// swaps code under open pages; cache first for everything, so HTML and API responses go stale forever;
// non-GET requests, errors and cross-origin responses are cached; the response body is put without clone();
// no offline fallback; and sw.js is cached for a year, so users never get updates.

const VERSION = 'v1';
const SHELL = 'shell-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/offline.html', '/assets/app.7d1e0b.js'])));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL).map((k) => caches.delete(k)))));
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.startsWith('/assets/')) {                         // hashed: cache first
    e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req).then((res) => {
      if (res.ok) caches.open(SHELL).then((c) => c.put(req, res.clone()));
      return res;
    })));
  } else if (req.mode === 'navigate') {                              // pages: network first, offline fallback
    e.respondWith(fetch(req).catch(async () => (await caches.match(req)) ?? (await caches.match('/offline.html'))!));
  }                                                                  // API and everything else: network only
});
// Serve sw.js with Cache-Control: no-cache, and show an update banner that posts SKIP_WAITING.`,
        },
      ],
      explanation:
        'Versioned caches with cleanup, the right strategy per request type, cloned and filtered responses, an offline page, a user-driven update and an uncached worker file fix each fault.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small app with a hand-written service worker (precache, three strategies, offline page), an update banner, tested through a real v1 to v2 upgrade, and a kill-switch worker verified in DevTools.',
    minutes: 70,
    steps: [
      'Add a manifest and a service worker that precaches the shell and implements cache first for hashed assets, network first with an offline page for navigations and stale while revalidate for images. Use the Application panel to confirm each cache.',
      'Switch DevTools to Offline and reload. Confirm the offline page appears for uncached routes, cached pages still load, and a banner explains the connection state.',
      'Deploy a v2 with a changed file. Observe the waiting worker in the Application panel, add the update banner and `SKIP_WAITING` message, and confirm that open tabs stay on v1 until the user clicks Reload.',
      'Break the worker on purpose by caching an HTML page forever, then ship the kill-switch worker and verify that caches are cleared and the worker unregisters. Compare your hand-written logic with the same strategies in Workbox.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which strategy suits a hashed file such as app.7d1e0b.js?',
      ['Cache first', 'Network only', 'Network first with a short timeout', 'Never cache it'],
      0,
      'A hashed file never changes under the same URL, so serving it from the cache without asking the network is both safe and fastest.',
    ),
    q(
      undefined,
      'What happens to a newly installed service worker when an older one controls open tabs?',
      [
        'It waits until the older one is no longer in use',
        'It replaces the older one immediately',
        'It is deleted automatically',
        'It controls only new tabs forever',
      ],
      0,
      'Replacing code under open pages could break them, so the new version waits, unless you call `skipWaiting`, ideally after the user agrees.',
    ),
    q(
      'Spot the bug',
      'Users never receive the latest worker after a deploy. What is the likely cause?',
      [
        'sw.js is cached for a very long time',
        'The worker uses fetch events',
        'The cache name contains a version',
        'The manifest has an icon',
      ],
      0,
      'If the worker file itself is served with a long cache lifetime, the browser keeps using the old copy. Serve `sw.js` with no-cache so changes are detected.',
      `// response headers for /sw.js\nCache-Control: public, max-age=31536000`,
    ),
    q(
      undefined,
      'Which requests should the worker usually NOT cache?',
      [
        'POST requests and signed-in API replies',
        'Hashed JavaScript files from the build',
        'The offline fallback page for the app',
        'Self-hosted font files for the interface',
      ],
      0,
      'Writes must go to the network, and authenticated responses in a shared cache can leak one user\'s data to the next. Hashed assets and fonts are ideal to cache.',
    ),
    q(
      'Spot the bug',
      'After logout, the next person on the same device briefly sees the previous user\'s data offline. What is wrong?',
      [
        'Personalised responses stayed in the cache',
        'The manifest is missing a name',
        'The worker has no install event',
        'The icons are not maskable',
      ],
      0,
      'Personalised API responses cached without clearing on logout can be served to the next user. Do not cache them, or clear the caches when the user signs out.',
      `caches.open('api').then((c) => c.put(request, response.clone()));   // includes /api/me and /api/orders`,
    ),
    q(
      'Which is better',
      'A broken worker is serving a bad page to all returning users. What do you ship?',
      [
        'A kill-switch worker that clears caches and unregisters',
        'A new page with the same worker file',
        'A message asking users to clear their cache',
        'Nothing, because workers expire quickly',
      ],
      0,
      'A worker controls requests, so the fix must come through the worker file. A self-removing version deletes caches, unregisters and restores normal network behaviour.',
    ),
  ],
};
