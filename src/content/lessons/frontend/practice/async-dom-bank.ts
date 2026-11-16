import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const asyncDomBank: LessonSource = {
  id: 'practice-async-dom',
  title: 'Practice set 2: promises, async control and the DOM',
  level: 'Advanced',
  summary:
    'Eight problems on the parts of the platform that interviews love to probe: re-implementing Promise.all and allSettled, de-duplicating in-flight requests, latest-wins calls, polling, event delegation, tree walking and a tiny store.',
  objectives: [
    'Re-implement promise combinators with correct ordering, empty-input and error behaviour',
    'Control concurrency problems: duplicate requests, stale responses, polling and timeouts',
    'Use event delegation and tree traversal correctly, and build a minimal observable store',
  ],
  sections: [
    {
      heading: 'What these problems test',
      paragraphs: [
        'Asynchronous code is where most real frontend bugs live, so interviewers use it to separate people who memorised syntax from people who understand **timing**. The questions come in three families. The first re-implements a **promise combinator** (`Promise.all`, `allSettled`, `race`) and checks that you know how results are ordered and how rejection propagates. The second is **control flow around requests**: do not fire the same request twice, ignore a response that arrived late, poll until something is ready, give up after a time limit. The third is **the DOM**: attach one listener instead of a hundred, walk a tree, react to changes.',
        'Hold five facts in your head, because most answers follow from them. A promise settles **once**, and later calls to its resolve or reject functions are ignored. `then` callbacks run as **microtasks**, after the current synchronous code and before the next timer. A rejected promise with no handler becomes an **unhandled rejection**, which is a bug even if nothing visibly breaks. Results of parallel work must be stored **by index**, never pushed in the order they finish. And there is no cancellation in a promise: to stop work you need an `AbortSignal` or a flag that the work checks.',
        'For each problem, practise the same sequence as in the first practice set: clarify, write test cases, solve under a timer, compare, and redo two days later. Add one habit specific to async code: **test the failure and the ordering paths**, not only the happy path. A promise helper that passes with three fast promises and fails when the first one rejects, or when the inputs finish in reverse order, is a helper that an interviewer will break in thirty seconds.',
        'The DOM problems expect you to know the platform well enough to avoid libraries. Know `closest`, `contains`, `children` versus `childNodes`, `classList`, `addEventListener` with `once` and `signal` options, and the difference between `event.target` and `event.currentTarget`. Event **delegation** works because most events bubble from the element that was hit up through its ancestors, so one listener on a stable parent can handle clicks for children that are added later.',
      ],
      walkthrough: {
        title: 'Building Promise.all aloud',
        steps: [
          'Clarify: "Input is any iterable of values or promises? Results keep input order? The first rejection rejects the whole thing? An empty input resolves to an empty array?" All yes.',
          'Test cases: three promises resolving in reverse order give results in input order; one rejection rejects with that reason; a plain value mixed in is accepted; an empty array resolves immediately.',
          'Plan: wrap the work in `new Promise`, copy the input into an array, create a results array of the same length and a counter of remaining items.',
          'For each item, `Promise.resolve(item).then(...)`: store the value at its index and decrement the counter, resolving when it reaches zero. Pass `reject` as the second argument so the first failure rejects immediately.',
          'Walk the tests by hand and catch the empty-array case: with no items, no callback ever runs, so you must resolve up front.',
          'Follow-ups to volunteer: later rejections are ignored because a promise settles once, `race` is simpler (resolve or reject on the first settle), and `allSettled` never rejects because each item is converted into a status object first.',
        ],
      },
    },
    {
      heading: 'The async bugs interviewers plant, and how to spot them',
      paragraphs: [
        'Many rounds hand you **broken** code and ask you to fix it, so learn the usual suspects. **A missing `await`** in front of a promise, so the code continues with a pending promise and reports success before the work is done. **`forEach` with an async callback**, which starts every call and returns immediately, so nothing waits for the results; use `for...of` with `await` for sequence, or `Promise.all` with `map` for parallel work. **An async function in `setInterval`** that starts a new run before the previous one finished, causing overlapping requests. **Swallowed errors**: a `try` block that catches and ignores, or a `.then` chain with no `.catch`, which turns a failure into silence.',
        'Next, **shared mutable state across awaits**: code that reads a variable, awaits, then writes back a value computed from the old read, so that two overlapping calls overwrite each other (a lost update). **Forgetting cleanup**: a timer, listener or request that outlives the component or the test, which later changes state that no longer exists. **Racing on unmount**: a response arriving after navigation and updating the wrong screen. And **sequential awaits that could be parallel**, where two independent requests run one after the other and double the wait.',
        'When you review such code aloud, follow a fixed order: find every promise and ask who awaits it, find every place an error can occur and ask who handles it, find every piece of shared state and ask what happens if two calls interleave, and find every resource that is opened and ask where it is closed. Naming those four questions, even before you find the bug, shows a systematic approach, and it is the same checklist that catches real production bugs.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read [javascript.info on promises](https://javascript.info/promise-basics) and the [event loop](https://javascript.info/event-loop), the MDN pages on [Promise combinators](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise) and [event delegation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling#event_delegation), and practise further with the [GreatFrontEnd JavaScript questions](https://www.greatfrontend.com/questions/formats/javascript) (some are paid).',
      ],
    },
  ],
  takeaways: [
    'A promise settles once, and results of parallel work are stored by index, not by finish order.',
    'Handle empty input, failure and out-of-order completion in every async helper.',
    'Dedupe in-flight requests by key, and make stale responses lose to the latest call.',
    'Polling needs an interval, a stop condition and a deadline.',
    'Event delegation uses bubbling with `closest` and `contains` to handle children added later.',
    'Test the failure and ordering paths, not only the happy path.',
  ],
  recall: [
    {
      prompt: 'Why store promise results by index?',
      answer: 'Promises finish in any order, and the output must match the input order.',
    },
    {
      prompt: 'What happens to a rejection after Promise.all has already rejected?',
      answer: 'It is ignored for the result, because a promise settles only once, but it must still have been handled to avoid an unhandled rejection.',
    },
    {
      prompt: 'How does event delegation handle elements added later?',
      answer: 'One listener on a stable ancestor catches bubbling events, and closest finds the matching element at event time.',
    },
    {
      prompt: 'How do you stop a stale response from overwriting a newer one?',
      answer: 'Tag each call with an increasing id or use an AbortController, and ignore results that are not from the latest call.',
    },
  ],
  exercises: [
    {
      title: '1. promiseAll',
      prompt:
        'Implement `promiseAll(inputs)` like `Promise.all`: an iterable of values or promises, results in input order, rejects on the first rejection, resolves `[]` for an empty input. Follow-ups: `race`, `any`, a concurrency limit.',
      starter: {
        lang: 'ts',
        file: 'promiseAll.ts',
        code: `export function promiseAll<T>(inputs: Iterable<T | PromiseLike<T>>): Promise<Awaited<T>[]> {
  // your code
}`,
      },
      hints: [
        'Create the results array and a counter of items still pending.',
        'Wrap each item with Promise.resolve so plain values work.',
        'With no items nothing ever calls back, so resolve immediately.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'promiseAll.ts',
          code: `export function promiseAll<T>(inputs: Iterable<T | PromiseLike<T>>): Promise<Awaited<T>[]> {
  return new Promise((resolve, reject) => {
    const items = [...inputs];
    const results: Awaited<T>[] = new Array(items.length);
    let remaining = items.length;
    if (remaining === 0) {
      resolve(results);
      return;
    }
    items.forEach((item, index) => {
      Promise.resolve(item).then((value) => {
        results[index] = value as Awaited<T>;      // by index, so finish order does not matter
        if (--remaining === 0) resolve(results);
      }, reject);                                   // the first rejection wins; later ones are ignored
    });
  });
}`,
        },
      ],
      explanation:
        'Results go in by index, the counter decides when everything is done, and reject is passed straight through because a promise settles once. The empty case must resolve up front. For race, resolve or reject on the first settle.',
    },
    {
      title: '2. promiseAllSettled',
      prompt:
        'Implement `promiseAllSettled(inputs)` returning, for every input, either `{ status: "fulfilled", value }` or `{ status: "rejected", reason }`. It must never reject. Follow-ups: how it differs from `all`, when to prefer it.',
      starter: {
        lang: 'ts',
        file: 'allSettled.ts',
        code: `type Settled<T> = { status: 'fulfilled'; value: T } | { status: 'rejected'; reason: unknown };

export function promiseAllSettled<T>(inputs: Iterable<T | PromiseLike<T>>): Promise<Settled<Awaited<T>>[]> {
  // your code
}`,
      },
      hints: [
        'Turn each input into a promise that cannot reject.',
        'The second argument of then handles the rejection.',
        'Then combine the safe promises with Promise.all.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'allSettled.ts',
          code: `type Settled<T> = { status: 'fulfilled'; value: T } | { status: 'rejected'; reason: unknown };

export function promiseAllSettled<T>(inputs: Iterable<T | PromiseLike<T>>): Promise<Settled<Awaited<T>>[]> {
  return Promise.all(
    [...inputs].map((item) =>
      Promise.resolve(item).then(
        (value): Settled<Awaited<T>> => ({ status: 'fulfilled', value: value as Awaited<T> }),
        (reason): Settled<Awaited<T>> => ({ status: 'rejected', reason }),
      ),
    ),
  );
}`,
        },
      ],
      explanation:
        'Converting each input into a status object means no promise can reject, so Promise.all always resolves with every outcome in input order. Prefer it when partial success is acceptable, such as loading independent dashboard widgets.',
    },
    {
      title: '3. dedupe in-flight requests',
      prompt:
        'Write `dedupe(fn, key?)` for an async function: while a call with the same key is still pending, return the same promise instead of calling `fn` again; once it settles, the next call runs normally. Follow-ups: caching results for a time, cancellation, errors.',
      starter: {
        lang: 'ts',
        file: 'dedupe.ts',
        code: `export function dedupe<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: (...args: A) => string = (...args) => JSON.stringify(args),
): (...args: A) => Promise<R> {
  // your code
}`,
      },
      hints: [
        'Keep a Map from key to the pending promise.',
        'Return the stored promise when the key is present.',
        'Delete the entry when the promise settles, success or failure.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'dedupe.ts',
          code: `export function dedupe<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: (...args: A) => string = (...args) => JSON.stringify(args),
): (...args: A) => Promise<R> {
  const inFlight = new Map<string, Promise<R>>();
  return (...args: A): Promise<R> => {
    const k = key(...args);
    const existing = inFlight.get(k);
    if (existing) return existing;
    const promise = fn(...args).finally(() => inFlight.delete(k));   // clears on success and on failure
    inFlight.set(k, promise);
    return promise;
  };
}`,
        },
      ],
      explanation:
        'Sharing the pending promise means concurrent callers get one request and the same outcome. Cleaning up in finally ensures that a failure does not block later retries. It is the core of what data libraries do for identical queries.',
    },
    {
      title: '4. latest-wins',
      prompt:
        'Write `latest(fn)` for an async function such as a search call: when several calls overlap, only the most recent call should deliver a result; earlier ones resolve to `undefined` and their errors are ignored. Follow-ups: AbortController instead, why debounce alone is not enough.',
      starter: {
        lang: 'ts',
        file: 'latest.ts',
        code: `export function latest<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | undefined> {
  // your code
}`,
      },
      hints: [
        'A counter incremented on every call identifies the latest one.',
        'Compare the call id with the counter when the promise settles.',
        'An old call returns undefined instead of its value or its error.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'latest.ts',
          code: `export function latest<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | undefined> {
  let counter = 0;
  return (...args: A): Promise<R | undefined> => {
    const id = ++counter;
    return fn(...args).then(
      (value) => (id === counter ? value : undefined),   // a stale result is dropped
      (error) => {
        if (id === counter) throw error;                 // only the latest call reports failure
        return undefined;
      },
    );
  };
}`,
        },
      ],
      explanation:
        'The counter identifies the newest call, so a slow earlier response cannot overwrite newer data. Debounce reduces requests but does not order the responses, so you still need this or an AbortController that cancels the older request.',
    },
    {
      title: '5. poll until done',
      prompt:
        'Write `poll(task, done, { interval, timeout })` that calls `task` repeatedly, waiting `interval` ms between calls, until `done(result)` is true, and rejects with an error when `timeout` ms have passed. Follow-ups: backoff, abort signal, errors thrown by the task.',
      starter: {
        lang: 'ts',
        file: 'poll.ts',
        code: `export async function poll<T>(
  task: () => Promise<T>,
  done: (value: T) => boolean,
  options: { interval?: number; timeout?: number } = {},
): Promise<T> {
  // your code
}`,
      },
      hints: [
        'Compute a deadline once at the start.',
        'Loop: run the task, return if done, otherwise check the deadline before waiting.',
        'Do not wait if the next attempt would pass the deadline.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'poll.ts',
          code: `export async function poll<T>(
  task: () => Promise<T>,
  done: (value: T) => boolean,
  { interval = 500, timeout = 10_000 }: { interval?: number; timeout?: number } = {},
): Promise<T> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await task();
    if (done(value)) return value;
    if (Date.now() + interval > deadline) throw new Error('Polling timed out');
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}`,
        },
      ],
      explanation:
        'A fixed deadline bounds the total time, the check happens before waiting so that it does not sleep past it, and waiting after the task (not on a fixed clock) avoids overlapping runs. Add exponential backoff and an AbortSignal for production use.',
    },
    {
      title: '6. event delegation',
      prompt:
        'Write `delegate(root, selector, type, handler)` that attaches one listener to `root` and calls `handler(event, matchedElement)` when the event originated inside an element matching `selector` within `root`. It returns a function that removes the listener. Follow-ups: events that do not bubble, text node targets.',
      starter: {
        lang: 'ts',
        file: 'delegate.ts',
        code: `export function delegate<K extends keyof HTMLElementEventMap>(
  root: HTMLElement,
  selector: string,
  type: K,
  handler: (event: HTMLElementEventMap[K], match: Element) => void,
): () => void {
  // your code
}`,
      },
      hints: [
        '`event.target` is where the event started; `closest(selector)` finds the matching ancestor.',
        'Make sure the match is inside root, not an ancestor above it.',
        'Return a function that calls removeEventListener with the same listener.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'delegate.ts',
          code: `export function delegate<K extends keyof HTMLElementEventMap>(
  root: HTMLElement,
  selector: string,
  type: K,
  handler: (event: HTMLElementEventMap[K], match: Element) => void,
): () => void {
  const listener = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;           // ignore text nodes and window targets
    const match = target.closest(selector);
    if (match && root.contains(match)) handler(event as HTMLElementEventMap[K], match);
  };
  root.addEventListener(type, listener);
  return () => root.removeEventListener(type, listener);
}`,
        },
      ],
      explanation:
        'One listener on a stable parent handles children added later because the event bubbles. closest handles clicks on inner elements such as an icon inside a button, and the contains check stops a match above the root. Events that do not bubble (focus, blur) need focusin and focusout or the capture phase.',
    },
    {
      title: '7. find by class name',
      prompt:
        'Write `findByClass(root, className)` that returns every descendant element of `root` that has the class, in document order, without using `querySelectorAll` or `getElementsByClassName`. Follow-ups: iterative version for very deep trees, multiple classes.',
      starter: {
        lang: 'ts',
        file: 'findByClass.ts',
        code: `export function findByClass(root: Element, className: string): Element[] {
  // your code
}`,
      },
      hints: [
        'Walk the children recursively.',
        'Check each child before descending to keep document order.',
        'Use classList.contains, not string matching on className.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'findByClass.ts',
          code: `export function findByClass(root: Element, className: string): Element[] {
  const out: Element[] = [];
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (child.classList.contains(className)) out.push(child);   // visit before descending: document order
      walk(child);
    }
  };
  walk(root);
  return out;
}`,
        },
      ],
      explanation:
        'A depth-first walk that checks a node before its children yields document order. classList.contains avoids false matches on substrings like "btn" in "btn-large". For extremely deep trees use an explicit stack instead of recursion.',
    },
    {
      title: '8. a tiny store',
      prompt:
        'Write `createStore(reducer, initial)` with `getState()`, `dispatch(action)` and `subscribe(listener)`, where subscribe returns an unsubscribe function and listeners run after every dispatch. Follow-ups: selectors, middleware, why `useSyncExternalStore` fits.',
      starter: {
        lang: 'ts',
        file: 'store.ts',
        code: `export function createStore<S, A>(reducer: (state: S, action: A) => S, initial: S) {
  // your code
}`,
      },
      hints: [
        'Keep the state in a closure variable.',
        'dispatch replaces the state with the reducer result, then notifies.',
        'Notify using a copy of the listeners so unsubscribing inside a listener is safe.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'store.ts',
          code: `export function createStore<S, A>(reducer: (state: S, action: A) => S, initial: S) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action: A) {
      state = reducer(state, action);
      [...listeners].forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}`,
        },
      ],
      explanation:
        'The closure holds the state privately, the reducer keeps updates pure and the Set makes unsubscribing cheap. The getState and subscribe pair is the contract that useSyncExternalStore expects, so this store works with React directly.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'All eight problems solved with tests that cover failure and ordering, a jsdom test for the DOM problems, and a short note on the follow-ups you could answer.',
    minutes: 180,
    steps: [
      'Create a Vitest project with jsdom. Write test cases for each problem first, including reverse-order completion, a rejection in the middle, an empty input and a stale response.',
      'Solve each problem against a fifteen minute timer. For the DOM problems, build small trees in jsdom and dispatch real events.',
      'Compare with the solutions, note every difference and add tests for each case you missed. Re-solve all eight cold two days later.',
      'Write answers (three sentences each) for the follow-ups: race and any, cache with time-to-live, AbortController instead of a counter, backoff for polling, focusin for delegation.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why must `promiseAll` resolve immediately for an empty input?',
      [
        'No callback would ever run to resolve it',
        'Empty arrays are not iterable in JavaScript',
        'The counter would start with a negative value',
        'Promises cannot be created from an empty list',
      ],
      0,
      'Resolution happens when the last pending item finishes. With no items there is none, so the promise would stay pending forever.',
    ),
    q(
      undefined,
      'What is the main difference between `all` and `allSettled`?',
      [
        'allSettled never rejects',
        'allSettled runs the promises one after another in sequence',
        'all returns the results in the order they finished',
        'all only accepts arrays of plain non-promise values',
      ],
      0,
      'allSettled waits for every input and reports each outcome, so it always resolves. all rejects as soon as one input rejects.',
    ),
    q(
      'Spot the bug',
      'Results sometimes come back in the wrong order. What is the cause?',
      [
        'Results are pushed in finish order',
        'The array is declared with const',
        'The promises are wrapped in Promise.resolve',
        'The function returns a new Promise',
      ],
      0,
      'Parallel promises finish in any order. Store each result at its input index so that the output order matches the input.',
      `const results: number[] = [];\nitems.forEach((item) => item.then((value) => results.push(value)));`,
    ),
    q(
      undefined,
      'A search box debounces input, yet an old response sometimes replaces a newer one. What fixes it?',
      [
        'Ignore responses from earlier calls',
        'Make the debounce delay much longer',
        'Cache every response forever in memory',
        'Remove the loading indicator from the page',
      ],
      0,
      'Debounce reduces requests but does not order responses. Tag calls with an id or abort the old request so that only the latest result is used.',
    ),
    q(
      'Which is better',
      'A list adds and removes rows dynamically. Which approach to click handling is best?',
      [
        'One delegated listener on the list',
        'A new listener on every row, never removed',
        'Inline onclick attributes on every row',
        'Polling the DOM for changes every second',
      ],
      0,
      'Delegation uses bubbling, so one stable listener handles current and future rows without cleanup.',
    ),
    q(
      undefined,
      'Why does `dedupe` clear its map entry in `finally`?',
      [
        'So a failed request can be retried later',
        'To free memory for the function arguments only',
        'Because promises cannot be stored in a Map',
        'To make the request run on a worker thread',
      ],
      0,
      'Clearing on both success and failure means that a rejected request does not block every later call with the same key.',
    ),
  ],
};
