import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const memoryLeaks: LessonSource = {
  id: 'perf-memory',
  title: 'Memory: garbage collection, leaks and heap snapshots',
  level: 'Advanced',
  summary:
    'How JavaScript decides what memory can be freed, the handful of patterns that cause almost every leak in a web app, and a repeatable way to find a leak with heap snapshots and the retainers view.',
  objectives: [
    'Explain reachability-based garbage collection and why a forgotten reference is a leak',
    'Recognise the common leaks: detached DOM nodes, listeners, timers, closures and unbounded caches',
    'Find a leak with the three-snapshot technique and fix it at its retaining path',
  ],
  sections: [
    {
      heading: 'How memory is freed',
      paragraphs: [
        'JavaScript has **automatic memory management**: you create objects and the engine frees them when they are no longer needed. The rule it uses is **reachability**. Starting from the **roots**, the global object, the current call stack and the active closures, the garbage collector follows every reference and marks everything it can reach. Anything it cannot reach is garbage and its memory is reclaimed. The practical meaning is that an object stays in memory for as long as **anything reachable still points at it**, even if your code will never use it again.',
        'That is the definition of a **leak** in a garbage-collected language: not memory that was forgotten and lost, as in C, but memory that is **still referenced** by something you stopped caring about. Modern engines such as V8 use a **generational** collector, because most objects die young. New objects go in a small young generation that is collected often and cheaply, and the survivors are promoted to an old generation that is collected rarely and at greater cost. A page that keeps creating long-lived objects makes the expensive collections more frequent, which shows up as pauses and jank.',
        'Memory problems matter in single-page apps because the page **does not reload**. A tiny leak per navigation, a few kilobytes, adds up over a long session to hundreds of megabytes, and the user sees a tab that slows down, a phone that overheats, or a crash. They are also easy to miss in development, since you rarely keep a page open for hours. A habit of checking memory after repeated actions catches them early.',
      ],
    },
    {
      heading: 'The usual suspects',
      paragraphs: [
        'Nearly all web app leaks come from a short list. **Event listeners** that are added and never removed keep their callback, and everything the callback closes over, alive, along with the element. **Timers** are the same: a `setInterval` that is never cleared keeps running and keeps its closure reachable. **Detached DOM nodes** are elements removed from the page but still referenced from a variable, an array or a closure, so the whole subtree and its listeners stay in memory. **Closures** that capture a large object, such as a handler created inside a function that held a 50 MB response, retain it as long as the handler lives.',
        '**Unbounded caches and collections** are another: a `Map` or an array that only grows, a memoisation cache keyed by every input, logs and history kept forever. **Subscriptions** to stores, sockets, observers (`IntersectionObserver`, `ResizeObserver`, `MutationObserver`) and `EventSource` streams must be closed. **Global variables** and module-level state are never collected for the life of the page. And in React, the typical form is an **effect without cleanup**, as the effects lesson showed, so each mount of a component adds another live listener or timer.',
        'The fixes are the mirror image: **clean up what you register** (remove listeners, clear timers, disconnect observers, close sockets and streams, abort fetches, all in the effect cleanup or a teardown function), **bound your caches** with a size limit or expiry, and **do not hold references you do not need**: set a variable to `null`, avoid storing DOM nodes in long-lived structures, and keep large data out of closures. For caches keyed by objects, a **`WeakMap`** holds its keys weakly, so an entry disappears when the key object is collected, and `WeakRef` offers weak references for special cases.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'leaks.tsx',
          code: `// Leak 1: a listener and a timer that survive the component
function BadChart() {
  useEffect(() => {
    window.addEventListener('resize', draw);              // never removed
    setInterval(poll, 1000);                               // never cleared
  }, []);
  return <canvas />;
}

// Fixed: everything registered is undone in the cleanup
function Chart() {
  useEffect(() => {
    const controller = new AbortController();
    window.addEventListener('resize', draw, { signal: controller.signal });
    const id = setInterval(poll, 1000);
    return () => { controller.abort(); clearInterval(id); };
  }, []);
  return <canvas />;
}

// Leak 2: a detached DOM node kept alive by an array
const removed: HTMLElement[] = [];
function removeRow(el: HTMLElement) {
  el.remove();
  removed.push(el);                                        // the node and its subtree can never be freed
}

// Leak 3: an unbounded cache. Bound it, or key it weakly.
const cache = new Map<string, Result>();                   // grows forever
const results = new WeakMap<object, Result>();             // entries vanish when the key object is collected

// Cap a cache
function remember(key: string, value: Result, max = 500) {
  if (cache.size >= max) cache.delete(cache.keys().next().value!);   // evict the oldest
  cache.set(key, value);
}`,
        },
      ],
    },
    {
      heading: 'Finding a leak with heap snapshots',
      paragraphs: [
        'Guessing at leaks wastes days, and the **Memory panel** in Chrome DevTools turns it into a procedure. First **confirm** that there is a problem: the **Performance monitor** (More tools) shows a live graph of **JS heap size**, **DOM nodes** and **event listeners**. Repeat an action, such as opening and closing a dialog, ten times. If the heap and the node count climb like a staircase and never drop after you click the garbage-collect button, something is retained.',
        'Then use the **three-snapshot technique**. Take a **heap snapshot** after the app has loaded and settled. Perform the suspect action a few times and take a second snapshot. Perform it a few times again and take a third. In the third snapshot, choose the view **"Objects allocated between Snapshot 1 and Snapshot 2"** (or compare two snapshots) and look for objects that appear in both batches and that you expected to be gone: classes of your own, `Detached` DOM nodes (you can type "Detached" in the filter), or growing arrays and closures. Objects that survive repeated actions are candidates.',
        'Finally, read the **Retainers** pane for one suspect object. It shows the **chain of references** from a root down to the object, which is exactly why it has not been freed: for example `window` to a `resize` listener to a closure to your component\'s state. The first link that belongs to your code is the thing to fix. Remove that reference, rerun the action and the snapshots, and confirm that the staircase has flattened. Keep in mind that **development builds, extensions and DevTools themselves** can hold references, so test in a clean profile and, where possible, a production build.',
      ],
      walkthrough: {
        title: 'Finding a leak in a modal dialog',
        steps: [
          'Support reports that the tab becomes slow after a day. You open the Performance monitor, open and close the modal 20 times, and see the JS heap and DOM node counts rise in steps.',
          'You force garbage collection with the trash can icon. The numbers barely drop, so the objects are still reachable.',
          'You take Snapshot 1, open and close the modal ten times, take Snapshot 2, repeat, and take Snapshot 3.',
          'In the comparison you filter by "Detached" and find ten detached `<div class="modal">` elements, one for each time the modal was opened.',
          'The Retainers pane shows the path: `window` to a `keydown` listener to a closure that references the modal element.',
          'You find a `keydown` listener added when the modal opens and never removed. You remove it in the close handler and the effect cleanup, repeat the test, and the heap now returns to its baseline after garbage collection.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Prefer AbortController for listeners',
        body: 'Passing `{ signal }` to `addEventListener` lets one `controller.abort()` remove many listeners at once, so teardown cannot miss one. It also works with `fetch`, which makes a single cleanup for a whole component easy to write.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Chrome DevTools guides cover [fixing memory problems](https://developer.chrome.com/docs/devtools/memory-problems), [heap snapshots](https://developer.chrome.com/docs/devtools/memory-problems/heap-snapshots) and the [Performance monitor](https://developer.chrome.com/docs/devtools/performance-monitor). MDN explains [memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Memory_management), [`WeakMap`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/WeakMap) and [`WeakRef`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/WeakRef). For the collector itself, read the V8 post [Trash talk](https://v8.dev/blog/trash-talk) and the [garbage collection chapter on javascript.info](https://javascript.info/garbage-collection).',
      ],
    },
  ],
  takeaways: [
    'Memory is freed when an object is unreachable from the roots; a leak is something still referenced.',
    'Young objects are collected cheaply and often; long-lived ones cost more, so avoid churning survivors.',
    'The usual leaks are listeners, timers, detached DOM nodes, closures over big data, unbounded caches and uncleaned subscriptions.',
    'Clean up in effect cleanups, bound caches, and use `WeakMap` for object-keyed caches.',
    'Confirm with the Performance monitor, then use the three-snapshot technique.',
    'Read the Retainers pane: the first link in your own code is what to fix.',
  ],
  recall: [
    {
      prompt: 'What is a memory leak in a garbage-collected language?',
      answer: 'Memory that is still reachable through a reference you no longer need, so the collector cannot free it.',
    },
    {
      prompt: 'Name four common causes of leaks in web apps.',
      answer: 'Listeners never removed, timers never cleared, detached DOM nodes held by variables, and unbounded caches or collections.',
    },
    {
      prompt: 'What does the three-snapshot technique show?',
      answer: 'Objects allocated between snapshots that survive repeated actions, which are the likely leaks you can then trace with retainers.',
    },
    {
      prompt: 'What does the Retainers pane tell you?',
      answer: 'The chain of references from a root to the object, which explains why it has not been freed.',
    },
  ],
  exercises: [
    {
      title: 'Find and fix four leaks',
      prompt:
        'The code below leaks memory in four ways. Find each leak, say what the Retainers path would look like, and rewrite the code so that nothing is retained after the component unmounts or the item is removed.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `const history: Event[] = [];
const rowCache = new Map<HTMLElement, number>();

function Live({ id }: { id: string }) {
  useEffect(() => {
    const source = new EventSource('/stream/' + id);
    source.onmessage = (e) => history.push(JSON.parse(e.data));
    document.addEventListener('keydown', onKey);
    const ro = new ResizeObserver(layout);
    ro.observe(document.body);
  }, [id]);
  return null;
}

function removeRow(el: HTMLElement) {
  rowCache.set(el, el.offsetHeight);
  el.remove();
}`,
      },
      hints: [
        'Which resources are opened in the effect, and what undoes each of them?',
        'Which data structure only ever grows?',
        'What holds the removed element after el.remove()?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// Leaks: the EventSource, the keydown listener and the ResizeObserver are never closed (retained by the
// stream, window and observer machinery); history grows forever; rowCache keeps removed DOM nodes alive.

const history: Event[] = [];
const MAX_HISTORY = 1000;
const rowHeights = new WeakMap<HTMLElement, number>();         // entries vanish with the element

function Live({ id }: { id: string }) {
  useEffect(() => {
    const controller = new AbortController();
    const source = new EventSource('/stream/' + id);
    source.onmessage = (e) => {
      history.push(JSON.parse(e.data));
      if (history.length > MAX_HISTORY) history.shift();        // bounded
    };
    document.addEventListener('keydown', onKey, { signal: controller.signal });
    const ro = new ResizeObserver(layout);
    ro.observe(document.body);

    return () => {                                              // undo everything that was registered
      source.close();
      controller.abort();
      ro.disconnect();
    };
  }, [id]);
  return null;
}

function removeRow(el: HTMLElement) {
  rowHeights.set(el, el.offsetHeight);                          // weak: does not keep the node alive
  el.remove();
}`,
        },
      ],
      explanation:
        'Each resource opened in the effect is closed in its cleanup, the history is bounded, and the cache is keyed weakly so removed elements can be collected.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small app with a deliberately leaky component, diagnosed with the Performance monitor and the three-snapshot technique, and fixed with a before and after graph of the heap.',
    minutes: 60,
    steps: [
      'Build a modal that adds a `keydown` listener on open and never removes it, a list that keeps removed nodes in an array, and a polling interval without cleanup. Open the Performance monitor and repeat the actions 20 times, screenshotting the rising JS heap, DOM nodes and listeners.',
      'Take three heap snapshots around the repeated action. Filter by "Detached", find the leaked nodes, and open the Retainers pane. Write down the reference chain for each leak.',
      'Fix each leak: remove the listener with an AbortController, clear the interval, and drop the node references or use a WeakMap. Re-run the 20 repeats and confirm the heap returns to baseline after garbage collection.',
      'Add a size-limited cache and a test that it never exceeds its limit. Write a short note on how you would catch such a regression in review.',
    ],
  },
  quiz: [
    q(
      undefined,
      'When can the garbage collector free an object?',
      [
        'When it is unreachable from the roots',
        'When it was created long ago',
        'When it is larger than a megabyte',
        'When the variable name is deleted',
      ],
      0,
      'Collection is based on reachability. An object that still has a reference from a root, directly or through other objects, stays in memory.',
    ),
    q(
      'Spot the bug',
      'The memory graph climbs each time the dialog opens and closes. What is the likely cause?',
      [
        'A listener added on open is never removed',
        'The dialog has too many CSS classes',
        'The page uses strict mode',
        'The dialog is declared as a function',
      ],
      0,
      'The listener keeps its callback, and everything the callback references, reachable. Remove it when the dialog closes, for example with an AbortController.',
      `function open() {\n  document.addEventListener('keydown', onKey);\n}\nfunction close() {\n  dialog.remove();\n}`,
    ),
    q(
      undefined,
      'What is a detached DOM node leak?',
      [
        'A removed element still referenced from code',
        'An element with no children',
        'A node placed in a shadow root',
        'An element with an empty class name',
      ],
      0,
      'An element taken out of the document remains in memory if a variable, array or closure still points to it, together with its whole subtree and listeners.',
    ),
    q(
      undefined,
      'Which structure lets entries disappear when their key object is collected?',
      ['WeakMap', 'Map', 'Array', 'Set'],
      0,
      'A WeakMap holds its keys weakly, so it does not keep them alive, and its entries vanish when the key objects become unreachable.',
    ),
    q(
      'Spot the bug',
      'The app slows down after a day with many sessions of search. What is the likely design flaw?',
      [
        'A cache that only grows',
        'An effect with a dependency array',
        'A function component',
        'A const declaration',
      ],
      0,
      'A cache with no limit keeps every result for the life of the page. Add a size limit or expiry, or key it weakly where the keys are objects.',
      `const results = new Map<string, Result>();\nfunction search(q: string) {\n  if (!results.has(q)) results.set(q, compute(q));\n  return results.get(q);\n}`,
    ),
    q(
      'Which is better',
      'You suspect a leak and want to know why an object is kept alive. Which DevTools view shows it?',
      [
        'The Retainers pane of a heap snapshot',
        'The Network waterfall',
        'The Lighthouse report',
        'The Elements panel styles',
      ],
      0,
      'Retainers lists the chain of references from a root to the object, which is the reason the garbage collector cannot free it.',
    ),
  ],
};
