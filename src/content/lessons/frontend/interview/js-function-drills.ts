import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const jsFunctionDrills: LessonSource = {
  id: 'interview-js-function-drills',
  title: 'JavaScript function drills: debounce, memoize, promises and friends',
  level: 'Advanced',
  summary:
    'The utility functions that frontend interviews keep asking for, written from first principles: debounce, throttle, memoize, curry, deep clone and promise helpers, with the edge cases that separate a working answer from a good one.',
  objectives: [
    'Implement debounce, throttle, memoize and curry correctly, including `this`, arguments, cancellation and cache keys',
    'Write promise utilities (retry, timeout, concurrency limit, all) and explain their error and ordering behaviour',
    'Run a repeatable process for a function question: clarify, test cases first, simple solution, edge cases, complexity',
  ],
  sections: [
    {
      heading: 'Why these questions exist, and how to approach them',
      paragraphs: [
        'Function questions test whether you understand the language underneath the frameworks: closures, `this`, higher-order functions, the event loop and promises. They are short enough to finish in twenty minutes, so interviewers can watch how you think. A senior answer is not the cleverest code. It is a **clear process**: ask about the requirements, state a few test cases before writing, write the simple version that works, then walk through edge cases and say what the complexity is.',
        'Use the same routine every time. **Clarify** the signature and the edge behaviour ("should the first call run immediately? what happens on error? is `this` preserved?"). **Write two or three test cases** in comments, including an awkward one. **Implement the straightforward version** and talk through it as you type. **Walk the tests** by hand, fix what breaks, then volunteer the improvements you would make with more time, such as cancellation, a leading-edge option or a bounded cache. Interviewers usually care more about the narrated reasoning than about a perfect first draft.',
        'The drills below are the ones that recur most, and each one teaches a specific mechanism. Debounce and throttle are closures plus timers. Memoize is closures plus a cache key. Curry is function length and argument collection. Deep clone is recursion with cycles. The promise helpers are the event loop and error propagation. If you can **explain why** each line exists, you can adapt to a variation you have never seen.',
      ],
    },
    {
      heading: 'Debounce, throttle, memoize and curry',
      paragraphs: [
        '**Debounce** delays a call until the caller has been quiet for a period, which suits search-as-you-type. The state is a single timer id kept in a closure: each call clears the previous timer and starts a new one. Two details matter. Preserve `this` and the arguments by using a regular `function` for the returned wrapper and calling `fn.apply(this, args)`, and offer **`cancel`** (and ideally `flush`) so that a component can clear the timer on unmount.',
        '**Throttle** runs at most once per interval, which suits scroll and resize handlers. A timestamp version records the last run and ignores calls that arrive too soon, while a timer version can also run a **trailing** call so that the final event is not lost. State your choice out loud, because "leading, trailing or both" is the question the interviewer is waiting for. **Memoize** caches results per argument. The default key `JSON.stringify(args)` is fine for primitives but fails for functions, `undefined`, cycles and object identity, so mention a `Map` keyed by the first argument or a custom `resolver`, and mention unbounded growth.',
        '**Curry** turns `f(a, b, c)` into `f(a)(b)(c)` and also accepts `f(a, b)(c)`. The trick is `fn.length`, the number of declared parameters: collect arguments until you have at least that many, then call the original. Note the limits, since default and rest parameters reduce `length`. For **deep clone**, handle primitives, arrays, plain objects, `Date`, `Map` and `Set` if asked, and **cycles** with a `WeakMap` of seen objects, and then mention `structuredClone`, which is built in and handles most of this. Naming the built-in shows you know the platform.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'drills.ts',
          code: `export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function debounced(this: unknown, ...args: A) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);   // restart the quiet period on every call
  }
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

export function throttle<A extends unknown[]>(fn: (...args: A) => void, wait: number) {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastArgs: A | undefined;
  return function (this: unknown, ...args: A) {
    const now = Date.now();
    const remaining = wait - (now - last);
    lastArgs = args;
    if (remaining <= 0) {                                    // leading edge: run now
      clearTimeout(timer);
      timer = undefined;
      last = now;
      fn.apply(this, args);
    } else if (!timer) {                                     // trailing edge: run once at the end of the window
      timer = setTimeout(() => {
        last = Date.now();
        timer = undefined;
        fn.apply(this, lastArgs as A);
      }, remaining);
    }
  };
}

export function memoize<A extends unknown[], R>(fn: (...args: A) => R, resolver: (...args: A) => unknown = (...a) => JSON.stringify(a)) {
  const cache = new Map<unknown, R>();
  return (...args: A): R => {
    const key = resolver(...args);
    if (!cache.has(key)) cache.set(key, fn(...args));       // has(): a cached undefined still counts as a hit
    return cache.get(key) as R;
  };
}

export function curry(fn: (...args: any[]) => any): (...args: any[]) => any {
  return function curried(this: unknown, ...args: any[]) {
    return args.length >= fn.length
      ? fn.apply(this, args)
      : (...more: any[]) => curried.apply(this, [...args, ...more]);
  };
}

export function deepClone<T>(value: T, seen = new WeakMap<object, unknown>()): T {
  if (typeof value !== 'object' || value === null) return value;
  if (seen.has(value)) return seen.get(value) as T;          // cycles
  if (value instanceof Date) return new Date(value.getTime()) as T;
  const copy: any = Array.isArray(value) ? [] : {};
  seen.set(value, copy);
  for (const key of Reflect.ownKeys(value)) copy[key] = deepClone((value as any)[key], seen);
  return copy;
}`,
        },
      ],
    },
    {
      heading: 'Promise utilities and the event loop',
      paragraphs: [
        'Promise questions check that you know **when things run and how errors travel**. A **timeout** wraps a promise with `Promise.race` against a rejecting timer, and the follow-up is that the original work keeps running unless you pass an `AbortSignal`, so say that cancellation is cooperative. **Retry** is a loop that awaits the call, catches failure, waits with **exponential backoff** (ideally with jitter so many clients do not retry in lockstep) and gives up after a maximum, rethrowing the last error. Mention that only **idempotent** operations are safe to retry blindly.',
        'A **concurrency limit** (run at most N tasks at once) is the one that separates candidates. Start N workers that each pull the next task from a shared index until none remain, and store each result at its **original index** so the output order matches the input. Re-implementing **`Promise.all`** tests ordering and rejection: results go into an array by index, you resolve when the count reaches the length, and the first rejection rejects the whole promise. Know the cousins: `allSettled` never rejects, `race` settles with the first to settle, and `any` fulfils with the first success.',
        'Underneath sits the **event loop**. Promise callbacks run as **microtasks**, which run after the current synchronous code and before the next timer, so `Promise.resolve().then(a); setTimeout(b, 0);` always runs `a` first. Being able to predict the order of a mixed sequence of `console.log`, `setTimeout`, promise `.then` and `await` is itself a common question. Practise tracing one by hand: code up to the first `await` runs synchronously, and the rest becomes a microtask.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'promises.ts',
          code: `export function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(\`Timed out after \${ms}ms\`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

export async function retry<T>(task: () => Promise<T>, attempts = 3, baseMs = 200): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (i < attempts - 1) {
        const delay = baseMs * 2 ** i * (0.5 + Math.random() / 2);   // backoff with jitter
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError;
}

export async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;                                   // claimed synchronously, so no two workers share an index
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}`,
        },
      ],
      walkthrough: {
        title: 'Tracing a debounced search box',
        steps: [
          'The user types "r", "re", "rea" quickly. Each keystroke calls the debounced function, which clears the previous timer and starts a new 300ms timer, so only the last one survives.',
          'No request has been sent after three keystrokes, because the quiet period never reached 300ms between them.',
          'The user stops. After 300ms the surviving timer fires and calls the real search with "rea" and the original `this` through `apply`.',
          'A slow response for "rea" is still in flight when the user types "reac". The new debounced call fires later with its own request.',
          'The older response for "rea" arrives after the one for "reac". Without protection it would overwrite the newer results, so the real fix is an AbortController or a request counter in the caller, not more debounce.',
          'When the component unmounts, `cancel()` clears any pending timer so that no call fires on a component that is gone.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Practise on the [JavaScript questions at GreatFrontEnd](https://www.greatfrontend.com/questions/formats/javascript) (some are paid), the free [front end interview handbook](https://github.com/yangshun/front-end-interview-handbook) and [javascript.info on promises and the event loop](https://javascript.info/event-loop). Write each function from memory, then test it with the cases you listed first.',
      ],
    },
  ],
  takeaways: [
    'Use a routine: clarify, write test cases, simple version, walk the tests, then improve and state complexity.',
    'Debounce and throttle are closures plus timers; preserve `this` and arguments, offer cancel, and say which edge you run on.',
    'Memoize needs a sensible cache key and a way to bound growth; use `Map.has` so cached `undefined` counts.',
    'Curry uses `fn.length`; deep clone needs cycles handled, and `structuredClone` exists.',
    'Timeouts do not cancel the work, retries need backoff and idempotence, and concurrency limits keep output order.',
    'Microtasks run before timers, so predict the order of mixed sync, promise and timer code.',
  ],
  recall: [
    {
      prompt: 'What is the difference between debounce and throttle?',
      answer: 'Debounce waits until calls stop for a period, then runs once. Throttle runs at most once per interval while calls keep coming.',
    },
    {
      prompt: 'Why use `Map.has` in memoize instead of checking the value?',
      answer: 'A function can legitimately return undefined or another falsy value, and `has` treats that cached result as a hit.',
    },
    {
      prompt: 'How does a concurrency-limited map keep results in input order?',
      answer: 'Each worker claims an index and writes its result at that index, so the output array matches the input regardless of finish order.',
    },
    {
      prompt: 'Does `Promise.race` with a timer cancel the slow operation?',
      answer: 'No. The work keeps running; real cancellation needs an AbortSignal that the operation honours.',
    },
  ],
  exercises: [
    {
      title: 'Implement once, with tests first',
      prompt:
        'Write `once(fn)`, which runs `fn` the first time and returns the same result on later calls. Before coding, list five test cases, including: preserving `this` and arguments, a function that returns undefined, a function that throws, and an async function. Then implement it and decide what you want to happen after a throw.',
      starter: {
        lang: 'ts',
        file: 'once.ts',
        code: `// Test cases first:
// 1.

export function once<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  // your code
}`,
      },
      hints: [
        'Use a flag for "has run", not a check on the stored result.',
        'Decide whether a thrown error should be remembered or allow a retry.',
        'For async functions, what does the first call return and what do later calls return?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'once.ts',
          code: `export function once<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let called = false;
  let result: R;
  return function (this: unknown, ...args: A): R {
    if (!called) {
      result = fn.apply(this, args);   // if this throws, called stays false so a later call may retry
      called = true;
    }
    return result;
  };
}
// Tests: returns first result on later calls; second call ignores new arguments; undefined result still runs once;
// this is preserved; a throwing fn retries on the next call; an async fn returns the same promise every time.`,
        },
      ],
      explanation:
        'A flag, not the result, records that the function ran, so undefined works. Setting the flag after the call lets a throw be retried, and for async functions the same promise is returned, which you should state as a decision.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A tested utility module containing the drills, written from memory, plus a one-page note of the edge cases and trade-offs you can explain.',
    minutes: 120,
    steps: [
      'Without looking at the examples, implement debounce (with cancel), throttle (leading and trailing), memoize (with resolver), curry and deepClone in TypeScript. Write at least four tests for each in Vitest, including `this`, cycles and fake timers.',
      'Implement timeout, retry with jittered backoff and mapLimit. Test ordering with tasks that finish in reverse order, and test that mapLimit never exceeds the limit.',
      'Write five predict-the-output snippets that mix console.log, setTimeout, promise then and async/await. Predict first, run them, and explain each result in a sentence.',
      'Time yourself on three drills using the routine (clarify, tests, simple version, edge cases, complexity) and write down where you lost time.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A debounced function is called ten times within 100ms, with a wait of 300ms. How many times does the real function run?',
      [
        'Once, after the calls stop',
        'Ten times, once per call',
        'Never, it needs a leading edge',
        'Twice, at start and end',
      ],
      0,
      'Each call resets the timer, so only the last call survives and the function runs once after 300ms of quiet.',
    ),
    q(
      undefined,
      'Why does the curry implementation compare against fn.length?',
      [
        'It tells how many arguments are expected',
        'It is the number of times fn was called',
        'It measures the size of the function body',
        'It holds the names of the parameters',
      ],
      0,
      'Function length is the number of declared parameters, so curry collects arguments until it has enough, then calls the function.',
    ),
    q(
      'Spot the bug',
      'Some memoized results are recomputed every time. What is the cause?',
      [
        'A cached falsy result is treated as missing',
        'The map is declared with const',
        'The wrapper uses rest parameters',
        'The function is exported',
      ],
      0,
      'Checking the stored value fails for 0, empty string or undefined. Use Map.has to detect a real cache hit.',
      `const cache = new Map();\nreturn (n) => {\n  if (cache.get(n)) return cache.get(n);   // 0 and '' are recomputed\n  const value = compute(n);\n  cache.set(n, value);\n  return value;\n};`,
    ),
    q(
      undefined,
      'What does this print? Promise.resolve().then(() => console.log("a")); setTimeout(() => console.log("b"), 0); console.log("c");',
      [
        'c, a, b',
        'a, b, c',
        'b, a, c',
        'c, b, a',
      ],
      0,
      'Synchronous code runs first (c), then microtasks such as promise callbacks (a), then timers (b).',
    ),
    q(
      'Which is better',
      'A retry helper is used for a payment request. What is the main concern?',
      [
        'Retries may charge more than once',
        'Backoff makes the code slower',
        'Promises cannot be retried',
        'Jitter changes the return type',
      ],
      0,
      'Retrying a non-idempotent action can repeat its side effect. Only retry idempotent operations or use idempotency keys.',
    ),
    q(
      undefined,
      'Why does mapLimit write results by index instead of pushing them?',
      [
        'Tasks finish in any order',
        'Arrays cannot grow while awaiting',
        'Push is slower than assignment',
        'Indices avoid garbage collection',
      ],
      0,
      'Workers finish at different times, so storing each result at its original index keeps the output order aligned with the input.',
    ),
  ],
};
