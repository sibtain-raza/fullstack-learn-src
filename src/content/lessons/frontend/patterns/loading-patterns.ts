import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const loadingPatterns: LessonSource = {
  id: 'patterns-loading',
  title: 'Loading and performance patterns: split, defer, preload, virtualise',
  level: 'Intermediate',
  summary:
    'The patterns for shipping less JavaScript and loading it at the right moment: route and component splitting, import on interaction and on visibility, preload and prefetch, tree shaking, compression and list virtualisation, with how to decide among them using measurement.',
  objectives: [
    'Apply route-based splitting, import on interaction and import on visibility with dynamic import and Suspense',
    'Choose between preload, prefetch and lazy loading for a given resource and explain the priority trade-off',
    'Use tree shaking, compression and virtualised lists, and verify the effect with the bundle analyser and a performance trace',
  ],
  sections: [
    {
      heading: 'Ship less, then load the rest at the right time',
      paragraphs: [
        'Every byte of JavaScript costs **three times**: the network to download it, the CPU to parse and compile it, and the main thread to run it. On a mid-range phone the last two often cost more than the first. The loading patterns all follow one idea: **send only what the first view needs, and load the rest when it is likely to be used**. They are performance tools, so the order of work matters: measure first with the bundle analyser and the Performance panel, then pick the pattern that targets the biggest cost.',
        'Start with the simplest win, which is to send **less**. **Tree shaking** drops exports that nothing imports, but only if the code is written as ES modules with named exports and the package declares itself free of side effects; importing a whole utility library for one function defeats it, so import the single function (or use the library\'s per-method packages). **Compression** (Brotli, falling back to gzip) shrinks text assets by a large factor and is a server or CDN setting that you verify in the Network panel. Remove unused dependencies, prefer the platform to a library (`Intl`, `fetch`, `structuredClone`) and watch for duplicate versions of the same package.',
        'The next idea is to **split** what remains. A bundle is cut into chunks that load independently, and the pattern names tell you where the cut goes: by route, by interaction, by visibility, or by feature. The browser can also be told about a resource before it is needed, with **preload** and **prefetch**. Together these determine the **loading sequence**, which is the order in which things arrive and the thing users feel as speed.',
      ],
    },
    {
      heading: 'Splitting: route, interaction and visibility',
      paragraphs: [
        '**Route-based splitting** gives each page its own chunk, so the home page does not download the settings page. Bundlers split on dynamic `import()`, and frameworks such as Next.js do it automatically per route, while in a React single-page app you use `React.lazy(() => import("./Settings"))` inside a `Suspense` boundary with a fallback. It is the highest-value, lowest-risk split, so do it first.',
        '**Import on interaction** loads code when the user first needs it: the chart library when they click "Show chart", the rich text editor when they focus the field, the emoji picker when they open it. The cost is a delay on first use, so soften it by **preloading on hover or focus** (the intent signal arrives about a hundred milliseconds before the click) or after the page is idle. **Import on visibility** loads a component when it scrolls near the viewport, using `IntersectionObserver` with a root margin so that loading starts before it is seen, which suits below-the-fold sections such as comments, maps or related products. In Next.js `next/dynamic` and in React `lazy` both support these shapes.',
        'Two details separate a good implementation from a risky one. First, **always reserve space** for the lazy part (a fixed height or aspect ratio), or it causes layout shift when it arrives. Second, **handle failure**: a chunk can fail to load on a flaky network or after a new deploy removed the old file, so wrap lazy components in an error boundary with a retry, and avoid splitting so finely that the number of requests and waterfalls outweighs the savings.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'lazy-patterns.tsx',
          code: `import { lazy, Suspense, useEffect, useRef, useState } from 'react';

// Route-based: one chunk per page (frameworks usually do this for you).
const Settings = lazy(() => import('./pages/Settings'));

// Import on interaction, with preload on hover or focus to hide the delay.
const loadChart = () => import('./Chart');
const Chart = lazy(loadChart);

export function Report() {
  const [show, setShow] = useState(false);
  return (
    <>
      <button onMouseEnter={loadChart} onFocus={loadChart} onClick={() => setShow(true)}>
        Show chart
      </button>
      {show ? (
        <Suspense fallback={<div style={{ height: 320 }} aria-busy="true">Loading chart…</div>}>
          <Chart />
        </Suspense>
      ) : null}
    </>
  );
}

// Import on visibility: start loading shortly before the section scrolls into view.
const Comments = lazy(() => import('./Comments'));

export function CommentsSection() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' },                           // begin before it is visible
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{ minHeight: 400 }}>            {/* reserved space: no layout shift */}
      {near ? (
        <Suspense fallback={null}>
          <Comments />
        </Suspense>
      ) : null}
    </div>
  );
}`,
        },
      ],
    },
    {
      heading: 'Preload, prefetch and virtualisation',
      paragraphs: [
        '**Preload** tells the browser to fetch a resource it will need **on this page, soon**, at high priority: the hero image, a key font, a critical script that is discovered late. Use it sparingly, because everything marked high priority competes with everything else, and a preload that is never used wastes bandwidth and triggers a console warning. **Prefetch** fetches a resource that **a later navigation** is likely to need, at low priority and when the browser is idle, such as the next route\'s chunk. Frameworks do this for links in view. **Preconnect** warms a connection to another origin you will call soon. The summary is: preload for the current page, prefetch for the next, preconnect for the origin.',
        'These ideas are combined in the **PRPL** pattern: **P**ush or preload the critical resources, **R**ender the initial route as soon as possible, **P**re-cache the remaining assets (service worker), and **L**azy-load other routes and non-critical assets. You do not need to apply every letter, but it is a good checklist for a first load plan. Mind the **loading sequence** too: critical CSS and fonts early, the main script deferred, third-party scripts last (or loaded on interaction), and images below the fold lazy. Check the result in the waterfall instead of trusting the plan.',
        '**List virtualisation** applies the same "do less" idea to the DOM. A page with 10,000 rows creates 10,000 sets of elements, which costs memory, layout and style time on every update. A virtualised list renders only the rows near the viewport (plus a small buffer) and positions them with a spacer or transform, reusing elements as you scroll. Libraries such as TanStack Virtual and react-window handle the arithmetic. The trade-offs are real: **find-in-page** and some accessibility features cannot see unrendered rows, variable row heights need measuring, and scroll restoration needs care, so use it when the list is genuinely large and measure that it helps. Paging or "load more" is often simpler and kinder to assistive technology.',
      ],
      walkthrough: {
        title: 'Cutting a dashboard\'s first load',
        steps: [
          'The dashboard loads in 6.2 seconds on a throttled phone. The bundle analyser shows one 1.4 MB chunk, of which 700 KB is a charting library and 250 KB is a date library used for one format call.',
          'You replace the date library import with `Intl.DateTimeFormat` and the build drops 250 KB. Tree shaking is verified because the analyser no longer lists the unused functions.',
          'The chart appears below a tab, so you load it on interaction and preload it on hover and focus of the tab. The first chart click now has no visible delay.',
          'The comments and activity panels are below the fold, so they use import on visibility with a 300px margin and reserved height, and layout shift stays at zero.',
          'The hero image is the largest contentful element and is discovered late in a CSS background. You move it to an image element with a preload hint and `fetchpriority="high"`, and LCP falls by 1.1 seconds.',
          'The 8,000 row table is virtualised, cutting DOM nodes from 90,000 to about 1,200. You keep a "download CSV" action because find-in-page no longer sees every row. First load is now 2.7 seconds, recorded with the method in the case study.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Splitting has a cost too',
        body: 'More chunks mean more requests, more waterfalls and more failure points. Split where the analyser shows a big, rarely needed chunk, and confirm the gain in a trace instead of splitting everything.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read patterns.dev on [route-based splitting](https://www.patterns.dev/vanilla/route-based/), [bundle splitting](https://www.patterns.dev/vanilla/bundle-splitting/), [import on interaction](https://www.patterns.dev/vanilla/import-on-interaction/), [import on visibility](https://www.patterns.dev/vanilla/import-on-visibility/), [tree shaking](https://www.patterns.dev/vanilla/tree-shaking/), [preload](https://www.patterns.dev/vanilla/preload/), [prefetch](https://www.patterns.dev/vanilla/prefetch/), [PRPL](https://www.patterns.dev/vanilla/prpl/), [compression](https://www.patterns.dev/vanilla/compression/), [loading sequence](https://www.patterns.dev/vanilla/loading-sequence/) and [virtual lists](https://www.patterns.dev/vanilla/virtual-lists/).',
      ],
    },
  ],
  takeaways: [
    'JavaScript costs download, parse and execution time, so ship only what the first view needs.',
    'Tree shaking and compression send less; routes, interaction and visibility split what remains.',
    'Preload for the current page, prefetch for the next navigation and preconnect for other origins.',
    'Always reserve space for lazy parts and handle chunk load failures with an error boundary.',
    'Virtualise very large lists, accepting limits on find-in-page and accessibility.',
    'Measure with the analyser and a trace, and keep the numbers that prove each change helped.',
  ],
  recall: [
    {
      prompt: 'What are the three costs of JavaScript?',
      answer: 'Downloading it, parsing and compiling it, and executing it on the main thread.',
    },
    {
      prompt: 'What is the difference between preload and prefetch?',
      answer: 'Preload fetches a resource needed soon on the current page at high priority; prefetch fetches one for a likely later navigation at low priority.',
    },
    {
      prompt: 'Why reserve space for a lazily loaded component?',
      answer: 'Without a reserved height or ratio, the content that arrives later shifts the layout and hurts the layout shift metric.',
    },
    {
      prompt: 'What does virtualisation give up?',
      answer: 'Unrendered rows are invisible to find-in-page and some assistive tools, and variable heights and scroll restoration need extra work.',
    },
  ],
  exercises: [
    {
      title: 'Plan the loading of a page',
      prompt:
        'A product page has a hero image, a 600 KB 3D viewer opened by a button, reviews far below the fold, a recommendations carousel and a 15,000 row compare table in a tab. For each part pick a pattern (preload, import on interaction, import on visibility, prefetch, virtualise, none), say what you would reserve or guard, and how you would verify the effect.',
      starter: {
        lang: 'text',
        file: 'plan.txt',
        code: `Hero image:
3D viewer:
Reviews:
Recommendations carousel:
Compare table:
Verification:`,
      },
      hints: [
        'Which part decides the largest contentful paint?',
        'Which parts are used only by a fraction of visitors?',
        'What measurement proves each change helped?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Hero image: render as an img with explicit size, preload it and set fetchpriority high; never lazy-load it.
3D viewer: import on interaction, preload on hover and focus of the button; fixed-size container; error boundary with retry.
Reviews: import on visibility with a 300px margin and a reserved height.
Recommendations carousel: load after idle or when near the viewport; prefetch images lazily; reserve space.
Compare table: virtualise the rows, keep a CSV export for find-in-page, test keyboard and screen reader behaviour.
Verification: bundle analyser before and after; Lighthouse and a Performance trace on a throttled phone for LCP, CLS and INP; the waterfall to see order and priority.`,
        },
      ],
      explanation:
        'The hero decides LCP so it is preloaded and never deferred. Rarely used or far-away parts are split by intent or visibility with reserved space, and the large table is virtualised with its accessibility limits handled.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page whose first load you reduced with at least four of these patterns, with before and after numbers from the analyser and a throttled trace.',
    minutes: 120,
    steps: [
      'Build or pick a page with a heavy library, a below-the-fold section, a hidden feature and a long list. Record the baseline: bundle size by chunk, LCP, CLS and total blocking time on a throttled profile.',
      'Apply tree shaking (replace a heavy import), route or interaction splitting with preload on hover, and import on visibility with reserved space. Re-measure after each change.',
      'Add a preload for the LCP image and virtualise the long list. Check keyboard behaviour and find-in-page, and add an error boundary with retry around the lazy parts.',
      'Simulate a failing chunk by blocking the file in DevTools and confirm the retry works. Write a table of every change with its before and after numbers, including one that did not help.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which pattern loads a heavy chart library only when the user clicks "Show chart"?',
      [
        'Import on interaction',
        'Preloading every chunk at startup so the user never waits',
        'Compressing all of the static assets on the server',
        'Rendering the chart on the server for every visitor',
      ],
      0,
      'Import on interaction defers the code until the user needs it, and preloading on hover hides most of the delay.',
    ),
    q(
      undefined,
      'What is preload meant for?',
      [
        'Resources needed soon on this page',
        'Resources for a page the user may visit later in the session',
        'Resources that no page uses and may be needed one day',
        'Every image and script on the page, at equal priority',
      ],
      0,
      'Preload raises the priority of something this page needs shortly. Prefetch is for a likely later navigation.',
    ),
    q(
      'Spot the bug',
      'After this change, the page jumps when the section appears. What is missing?',
      [
        'Reserved space for the lazy part',
        'A longer root margin value',
        'A second observer on the window',
        'A larger bundle for the main route',
      ],
      0,
      'Content that appears later pushes other content down unless its space is reserved with a height or aspect ratio.',
      `<div ref={ref}>\n  {near ? <Suspense fallback={null}><Comments /></Suspense> : null}\n</div>`,
    ),
    q(
      undefined,
      'A team imports a whole utility library for one function. Which problem results?',
      [
        'Tree shaking cannot remove the rest',
        'The browser blocks the import entirely',
        'The function always runs more than once',
        'Compression stops working for all text files',
      ],
      0,
      'Importing the whole package, especially from a non-ES module build, ships code that is never used. Import the single function instead.',
    ),
    q(
      'Which is better',
      'Which is the main drawback of a virtualised table?',
      [
        'Find-in-page misses unrendered rows',
        'It increases the number of DOM nodes',
        'It prevents any keyboard use',
        'It forces server rendering for each scroll',
      ],
      0,
      'Only nearby rows exist in the DOM, so browser find and some assistive features cannot see the rest. Provide an alternative such as search or export.',
    ),
    q(
      undefined,
      'A lazy chunk fails to load after a new deploy removed the old file. What protects the user?',
      [
        'An error boundary with retry',
        'A larger Suspense fallback element',
        'Disabling code splitting in production only',
        'A longer cache lifetime for the HTML page',
      ],
      0,
      'Chunk loads can fail, so wrap lazy components in an error boundary that offers a retry or a page reload.',
    ),
  ],
};
