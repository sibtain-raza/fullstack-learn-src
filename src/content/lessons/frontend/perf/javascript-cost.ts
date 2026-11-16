import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const javascriptCost: LessonSource = {
  id: 'perf-javascript',
  title: 'The cost of JavaScript: bundles, long tasks and workers',
  level: 'Advanced',
  summary:
    'Why a kilobyte of JavaScript costs far more than a kilobyte of image, how to read a bundle, tree shake and split code, and how to keep the main thread free by breaking up long tasks or moving work to a worker.',
  objectives: [
    'Explain the three costs of JavaScript: download, parse and compile, and execution',
    'Analyse a bundle, remove heavy dependencies and split code by route and interaction',
    'Break up long tasks with `scheduler.yield()` and move heavy computation into a Web Worker',
  ],
  sections: [
    {
      heading: 'Why JavaScript is the expensive byte',
      paragraphs: [
        'An image of 200 KB is downloaded and then decoded off the main thread. A **script** of 200 KB compressed is only the beginning of its cost. The browser must **download** it, **parse and compile** it into bytecode, and **execute** it, and those last two steps happen on the **main thread**, the same thread that handles input and painting. On a mid-range phone, which is several times slower than a laptop, a bundle that feels fine on your machine can block the thread for seconds. That is why heavy JavaScript hurts INP and LCP even when the network is fast.',
        'The cost has a second part: **hydration**. A framework-rendered page sends HTML that looks ready, then runs JavaScript to attach behaviour, and until that finishes clicks may do nothing. Every component you ship to the client adds to this. This is the reasoning behind Server Components, which send no JavaScript for non-interactive UI, and behind the general rule of the performance track: **the fastest JavaScript is the JavaScript you do not send**.',
        'Think in terms of a **budget**. A common target is to keep the JavaScript needed for the first route under roughly 150 to 200 KB compressed, and to treat each new dependency as a cost that must be justified. A budget turns performance from a one-time cleanup into a rule that CI can enforce, as the budgets lesson shows.',
      ],
    },
    {
      heading: 'Reading and shrinking a bundle',
      paragraphs: [
        'You cannot shrink what you have not seen. A **bundle analyser** draws the final bundle as a treemap where each rectangle is a module sized by bytes: `rollup-plugin-visualizer` for Vite, `@next/bundle-analyzer` for Next.js, and `source-map-explorer` for any build. Look for surprises, a date library with every locale, a charting library on every page, two copies of the same package at different versions, or a whole icon set imported for three icons. The browser DevTools **Coverage** tab adds another view, showing how much of each loaded file ran during the visit.',
        'Several techniques follow. **Tree shaking** removes exports nobody imports, and it works only with **ES module** `import` and `export` syntax, so prefer `lodash-es` or `date-fns` to the CommonJS `lodash` and `moment`, import named functions (`import { format } from "date-fns"`), and be wary of **barrel files** (`index.ts` that re-export everything) which can defeat it. A package that is safe to prune declares `"sideEffects": false`. **Replace heavy dependencies**: check a package\'s cost before adding it (Bundlephobia shows size), and prefer native features such as `Intl.DateTimeFormat`, `fetch`, `structuredClone` and `URLSearchParams` over libraries. Set a modern **browserslist** target, so your build does not ship polyfills and transpiled syntax that today\'s browsers do not need.',
        '**Code splitting** is the other half: send only what the current screen needs. Split by **route**, so each page loads its own chunk (frameworks do this automatically), and by **interaction or visibility**, loading a chart library, rich-text editor or modal only when the user opens it, using dynamic `import()`. Prefetch the chunk on hover or when idle so that opening it still feels instant. Avoid splitting into dozens of tiny chunks, because each is a request, and measure the result.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'split.tsx',
          code: `import { lazy, Suspense, useState } from 'react';

// 1. Import only what you use (named, from an ES module package)
import { format } from 'date-fns';                 // not: import moment from 'moment'

// 2. Split a heavy component by interaction
const Editor = lazy(() => import('./RichTextEditor'));

export function Composer() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onMouseEnter={() => import('./RichTextEditor')}      // warm the chunk when the user shows intent
        onClick={() => setOpen(true)}
      >
        New post
      </button>
      {open && (
        <Suspense fallback={<p role="status">Loading editor...</p>}>
          <Editor />                                          {/* its 300 KB are not in the first bundle */}
        </Suspense>
      )}
    </>
  );
}

// vite.config.ts: add the visualiser to see where the bytes are
// import { visualizer } from 'rollup-plugin-visualizer';
// plugins: [react(), visualizer({ open: true, gzipSize: true })]`,
        },
      ],
    },
    {
      heading: 'Long tasks and keeping the thread free',
      paragraphs: [
        'You met long tasks in the event loop lesson: any task longer than about **50 milliseconds** blocks input and painting, and the DevTools trace marks them with a red corner. They come from large JavaScript parsing, big render passes, heavy loops over large arrays, JSON parsing of huge payloads and third-party scripts. To fix one, first **do less**: avoid the work, cache the result, process less data, or move it to the server. If it must run, **break it up** so the browser can handle input between chunks.',
        'The modern way to yield is **`scheduler.yield()`**, which pauses your function, lets the browser process pending input and rendering, and **resumes your work with priority** afterwards. Where it is unavailable, `await new Promise((r) => setTimeout(r))` yields with a lower priority. A loop that processes ten thousand rows can call the yield function every few milliseconds, which keeps each task short. For non-urgent background work, `requestIdleCallback` runs it only when the browser is idle. React\'s transitions, from the concurrent lesson, apply the same idea to rendering.',
        'When the computation is genuinely heavy, such as parsing a large file, image processing, search indexing or complex maths, move it to a **Web Worker**. A worker runs JavaScript on a **separate thread** with its own event loop, so it cannot block the page. It has no access to the DOM, and communicates with the page by `postMessage`, with data copied by **structured clone** (or moved without copying using **transferable** objects such as `ArrayBuffer`). The library Comlink wraps this so that you call worker functions like ordinary async functions. The cost is the copy and the setup, so workers pay off for work that takes tens of milliseconds or more.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'yield.ts',
          code: `// Process a large list without blocking input for more than a few milliseconds at a time
async function processAll<T>(items: T[], work: (item: T) => void) {
  let deadline = performance.now() + 40;
  for (const item of items) {
    work(item);
    if (performance.now() > deadline) {
      await (globalThis as any).scheduler?.yield?.() ?? new Promise((r) => setTimeout(r));   // let input run
      deadline = performance.now() + 40;
    }
  }
}

// worker.ts : runs on another thread
self.onmessage = (event: MessageEvent<number[]>) => {
  const sorted = [...event.data].sort((a, b) => a - b);          // heavy work, no DOM available
  self.postMessage(sorted);
};

// main.ts
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
worker.onmessage = (event) => render(event.data);
worker.postMessage(hugeArray);                                    // copied with structured clone`,
        },
      ],
      walkthrough: {
        title: 'Fixing a 900 ms click on a data table',
        steps: [
          'Field data shows poor INP on the reports page. In the Performance panel, clicking "Apply filter" shows one 900 ms task.',
          'The flame chart shows most of it in a function that filters, sorts and groups 60,000 rows in the main thread.',
          'First you do less: you move the grouping to the server for large ranges and cap the visible rows, which cuts the work by two thirds.',
          'The remaining filter and sort still take about 250 ms, so you move it to a Web Worker with the data sent once and filter parameters sent per click.',
          'The click handler now posts a message and shows a spinner. The main thread is free, so the interaction paints within one frame.',
          'The trace shows only short tasks, INP in the lab falls under 100 ms, and you verify the field metric over the following weeks.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Try the Coverage tab',
        body: 'In DevTools, open Coverage, reload, and sort by unused bytes. A file that is 70 percent unused during the first visit is a candidate for splitting, lazy loading or removal.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'web.dev explains [optimising long tasks](https://web.dev/articles/optimize-long-tasks), [script evaluation and long tasks](https://web.dev/articles/script-evaluation-and-long-tasks) and [code splitting](https://web.dev/articles/reduce-javascript-payloads-with-code-splitting). Use [rollup-plugin-visualizer](https://github.com/btd/rollup-plugin-visualizer) and [Bundlephobia](https://bundlephobia.com/) to inspect cost, and read the [Rollup introduction](https://rollupjs.org/introduction/) on tree shaking and the [DevTools Coverage guide](https://developer.chrome.com/docs/devtools/coverage). MDN documents [`scheduler.yield()`](https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield), [Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API) and [`requestIdleCallback`](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestIdleCallback), and [Comlink](https://github.com/GoogleChromeLabs/comlink) simplifies worker calls.',
      ],
    },
  ],
  takeaways: [
    'JavaScript costs download, parse and compile, and execution, mostly on the main thread.',
    'The fastest JavaScript is the JavaScript you do not send; set and enforce a budget.',
    'Use a bundle analyser and the Coverage tab, and remove or replace heavy dependencies.',
    'Tree shaking needs ES modules, named imports and care with barrel files.',
    'Split code by route and by interaction with dynamic `import()`.',
    'Break long tasks with `scheduler.yield()`, and move heavy computation to a Web Worker.',
  ],
  recall: [
    {
      prompt: 'Why does a kilobyte of JavaScript cost more than a kilobyte of image?',
      answer: 'The script must also be parsed, compiled and executed on the main thread, which blocks input and rendering, while image decoding happens off it.',
    },
    {
      prompt: 'What makes tree shaking work or fail?',
      answer: 'It needs ES module syntax and named imports. CommonJS packages and barrel files that re-export everything can prevent unused code from being removed.',
    },
    {
      prompt: 'What does `scheduler.yield()` do?',
      answer: 'It pauses your function so the browser can handle input and rendering, then resumes it with priority, which keeps individual tasks short.',
    },
    {
      prompt: 'What are the limits of a Web Worker?',
      answer: 'It has no access to the DOM and communicates only by messages, with data copied by structured clone, so it suits heavy computation but not UI work.',
    },
  ],
  exercises: [
    {
      title: 'Trim and split a heavy page',
      prompt:
        'The bundle report below shows 1.4 MB of JavaScript on the home page. For each item, say what you would do, then write the code to lazy-load the chart on click and to process 50,000 rows without a long task.',
      starter: {
        lang: 'text',
        file: 'report.txt',
        code: `moment + all locales                  290 KB   used on one date label
lodash (CommonJS)                     72 KB    used: debounce and groupBy
chart library                         410 KB   used only on /reports
rich text editor                      300 KB   used only when "New post" is clicked
three polyfills for modern browsers   45 KB
the app code                          180 KB

function summarise(rows) {
  const out = [];
  for (const r of rows) out.push(expensive(r));    // 50,000 rows, about 600 ms
  return out;
}`,
      },
      hints: [
        'Which items are used on every page, and which only sometimes?',
        'What native API could replace moment for a single date label?',
        'How can the loop give the browser a chance to handle input?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'answer.tsx',
          code: `// moment (290 KB): replace with Intl.DateTimeFormat or date-fns format (a few KB, tree shaken).
// lodash CommonJS (72 KB): use lodash-es named imports, or write a small debounce and use Object.groupBy.
// chart library (410 KB): load only on /reports (a route chunk) and lazy-load the chart component.
// rich text editor (300 KB): dynamic import on "New post", prefetch on hover.
// polyfills (45 KB): set a modern browserslist target and drop them.

const label = new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date);

const Chart = lazy(() => import('./Chart'));
// <button onClick={() => setShow(true)}>Show chart</button>
// {show && <Suspense fallback={<p role="status">Loading chart...</p>}><Chart /></Suspense>}

async function summarise(rows: Row[]) {
  const out: Result[] = [];
  let deadline = performance.now() + 40;
  for (const r of rows) {
    out.push(expensive(r));
    if (performance.now() > deadline) {
      await (globalThis as any).scheduler?.yield?.() ?? new Promise((res) => setTimeout(res));
      deadline = performance.now() + 40;
    }
  }
  return out;                       // for work this heavy, a Web Worker is the better home
}`,
        },
      ],
      explanation:
        'Each dependency is replaced with a native feature or a tree-shakeable one, or loaded only where used. The loop yields every 40 ms so no task stays long, and a worker is the next step for heavy work.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A real app bundle analysed, reduced and split, with before and after numbers, plus a long task found in the Performance panel and fixed with yielding and then with a Web Worker.',
    minutes: 65,
    steps: [
      'Add `rollup-plugin-visualizer` (or the Next.js bundle analyzer) to a project of yours, build, and screenshot the treemap. List the five biggest modules and what each is used for.',
      'Replace one heavy dependency with a native API or a lighter library, add a dynamic import for one route or modal, and rebuild. Record the compressed size before and after.',
      'Create a 60,000-row computation triggered by a click. Record a trace with 4x CPU throttling, find the long task and note its duration. Fix it with `scheduler.yield()` chunks and record again.',
      'Move the same computation to a Web Worker (with or without Comlink), compare INP in the trace, and note what the copy of data cost. Use the Coverage tab to find unused code in one file.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is a script costlier per byte than an image?',
      [
        'It is parsed and run on the main thread',
        'Scripts can never be compressed in transit',
        'Images are never actually downloaded at all',
        'Browsers are unable to cache any scripts',
      ],
      0,
      'Beyond the download, JavaScript is compiled and executed on the main thread, which blocks input and rendering. Image decoding is done off that thread.',
    ),
    q(
      undefined,
      'Which import is friendlier to tree shaking?',
      [
        'A named import from an ES module package',
        'A default import from a CommonJS package',
        'A require call inside a function',
        'A barrel file that re-exports every module',
      ],
      0,
      'Static named imports from ESM let the bundler see exactly which exports are used and drop the rest. CommonJS and wide barrel files can defeat it.',
    ),
    q(
      'Spot the bug',
      'Clicking the button freezes the page for about 600 ms. What is the likely fix?',
      [
        'Yield between chunks or move work to a worker',
        'Add a key prop to the button',
        'Preload the script in the head',
        'Compress the response with Brotli',
      ],
      0,
      'A single long synchronous loop blocks the thread. Break it into short tasks with yielding, or run it in a Web Worker so input can be handled.',
      `button.onclick = () => {\n  for (const row of rows) results.push(expensive(row)); // 60,000 rows\n  render(results);\n};`,
    ),
    q(
      undefined,
      'What cannot a Web Worker do directly?',
      [
        'Access the DOM',
        'Run JavaScript',
        'Use fetch',
        'Receive messages',
      ],
      0,
      'Workers run on a separate thread with no DOM access. They communicate with the page by messages, and can use many APIs such as fetch.',
    ),
    q(
      'Which is better',
      'A 400 KB rich-text editor is needed only when the user opens a dialog. What should you do?',
      [
        'Load it with a dynamic import on demand',
        'Include it in the main bundle',
        'Inline it in the HTML',
        'Load it on every page in the head',
      ],
      0,
      'Splitting by interaction keeps the code out of the first load, and it can be warmed on hover so that opening the dialog still feels fast.',
    ),
    q(
      'Which is better',
      'You need a date label formatted once on a page. Which choice costs the least JavaScript?',
      [
        'Intl.DateTimeFormat, built into the browser',
        'The full moment library with locales',
        'A copy of a date library in the repo',
        'A server call for each label',
      ],
      0,
      'Native Intl APIs add no bytes to the bundle. A large date library with all locales adds hundreds of kilobytes for one formatted string.',
    ),
  ],
};
