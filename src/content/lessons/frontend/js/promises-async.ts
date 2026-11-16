import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const promisesAsync: LessonSource = {
  id: 'js-promises-async',
  title: 'Promises and async/await',
  level: 'Intermediate',
  summary:
    'What a promise is, how chains pass values and errors along, when to run work in parallel with `Promise.all`, and how `async` and `await` make asynchronous code read like ordinary code without hiding its traps.',
  objectives: [
    'Describe the three promise states and trace values and errors through a `.then` chain',
    'Choose between `Promise.all`, `allSettled`, `race` and `any`',
    'Write async functions with correct error handling, parallelism and cancellation',
  ],
  sections: [
    {
      heading: 'A promise is a value that has not arrived yet',
      paragraphs: [
        'Before promises, asynchronous code used callbacks: you passed a function to be called when the work finished. That works until steps depend on each other, and then callbacks nest inside callbacks, errors must be handled at every level and the code drifts to the right. A **promise** is an object that represents a result that will exist later. You can hold it, pass it around and attach reactions to it, instead of passing your reactions in up front.',
        'A promise is in one of three states. It starts **pending**. It then becomes **fulfilled** with a value, or **rejected** with a reason (almost always an `Error`). It settles only once: after that its state and value never change. You react with `.then(onFulfilled)`, `.catch(onRejected)` and `.finally(onSettled)`. The reactions always run as microtasks, which is the ordering you saw in the event loop lesson.',
        'The feature that makes promises worth the trouble is **chaining**. Every `.then` returns a **new promise**. If its callback returns a plain value, the new promise fulfils with it. If it returns another promise, the chain waits for that one and uses its result. If the callback throws, the new promise rejects. A rejection skips every `.then` that follows until it reaches a `.catch`, and a `.catch` that returns normally turns the chain back to fulfilled. This is the same flow as `try` and `catch`, spread along a sequence of steps.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'chain.js',
          code: `fetch('/api/user/1')
  .then((res) => {
    if (!res.ok) throw new Error('HTTP ' + res.status);   // turns the chain into a rejection
    return res.json();                                    // returns a promise: the chain waits
  })
  .then((user) => user.name.toUpperCase())                // returns a plain value
  .then((name) => console.log(name))
  .catch((error) => console.error('failed:', error.message))   // any step above can land here
  .finally(() => hideSpinner());                           // runs either way`,
        },
      ],
      walkthrough: {
        title: 'How an error travels down a chain',
        steps: [
          '`Promise.resolve(1)` starts a chain already fulfilled with 1.',
          'The first `.then` receives 1, returns 2, and its promise fulfils with 2.',
          'The second `.then` receives 2 and throws an error. The promise it returned is rejected with that error.',
          'The third `.then` has only a success handler, so the rejection skips it. Its promise rejects with the same error.',
          'The `.catch` receives the error and returns normally, so the chain is fulfilled again with the value `undefined`.',
          'The last `.then` runs, because the chain is no longer rejected. This is why code after a `.catch` still runs.',
        ],
      },
    },
    {
      heading: 'Running several promises together',
      paragraphs: [
        'Promises start working the moment they are created, so independent requests can run **in parallel** if you start them all before waiting. Four helpers combine them. `Promise.all([...])` waits for every promise and fulfils with an array of results in the original order, but **rejects as soon as any one rejects**, which is called failing fast. `Promise.allSettled([...])` waits for all of them and never rejects, giving you an array that says which fulfilled and which rejected, which is right when partial results are acceptable.',
        '`Promise.race([...])` settles with whichever promise settles first, whether it fulfils or rejects, and `Promise.any([...])` fulfils with the first one that **fulfils**, rejecting only if all of them reject. `race` is the usual way to add a timeout to an operation, and `any` suits asking several mirrors for the same thing. Choose by what you want to happen when one of them fails.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'combinators.js',
          code: `const [user, orders, prefs] = await Promise.all([
  fetchJson('/api/user'),
  fetchJson('/api/orders'),
  fetchJson('/api/prefs'),
]);                                           // three requests at once, one wait

const results = await Promise.allSettled([a(), b(), c()]);
results.forEach((r) => {
  if (r.status === 'fulfilled') console.log(r.value);
  else console.warn(r.reason);                // a failure does not hide the others
});

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);`,
        },
      ],
    },
    {
      heading: 'async and await',
      paragraphs: [
        'An `async` function always returns a promise. `await` pauses the function until a promise settles and gives you its value, or throws its rejection so that `try` and `catch` work normally. The code reads top to bottom like synchronous code, and it is the same machinery as `.then` chains underneath: the part after an `await` is a microtask that continues when the promise settles. Nothing blocks the thread while you wait; other code runs in between.',
        'This convenience hides three common mistakes. **Forgetting `await`**: you get a promise object where you expected the value, and `if (promise)` is always true. **Awaiting in a loop** when the calls are independent: `for (const id of ids) await load(id)` runs them one after another, which takes the sum of their times, when `await Promise.all(ids.map(load))` would take only the longest. **Using `forEach` with `async`**: `forEach` ignores the promises its callback returns, so the code after the loop runs before the work is done. Use `for...of` to go in order or `Promise.all` with `map` to go in parallel.',
        'Errors need a destination. A rejected promise with no `catch` becomes an **unhandled rejection**, which the browser reports in the console, and your code carries on as if nothing went wrong. Handle errors where you can do something about them, usually at the boundary where you show the user a message, and let them propagate from the layers below.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'async.js',
          code: `async function loadProfile(id) {
  try {
    const res = await fetch('/api/users/' + id);
    if (!res.ok) throw new Error('HTTP ' + res.status);   // fetch does not reject on 404 or 500
    return await res.json();
  } catch (error) {
    showMessage('Could not load the profile');
    throw error;                                           // let callers know it failed
  }
}

// slow: runs one after another
for (const id of ids) await loadProfile(id);

// fast: starts them all, then waits
const profiles = await Promise.all(ids.map(loadProfile));

// bug: forEach does not wait for async callbacks
ids.forEach(async (id) => { await save(id); });
console.log('saved');                                      // prints before any save finishes`,
        },
      ],
    },
    {
      heading: 'Cancellation and stale responses',
      paragraphs: [
        'A promise cannot be cancelled once it is running, but the operation behind it can be told to stop. The standard tool is an **`AbortController`**: you pass its `signal` to `fetch`, and calling `abort()` makes the request stop and the promise reject with an `AbortError`. This matters in real interfaces. If a user types two searches quickly and the first response arrives second, you will show the wrong results unless you cancel the earlier request or ignore its answer.',
        'The pattern is to keep the controller from the previous request, abort it before starting a new one, and treat `AbortError` as expected, not as a failure to report. React effects use exactly this in their cleanup function. Add a timeout with `AbortSignal.timeout(ms)` or a `race`, and decide what the user sees when the request is slow, because an unbounded wait is a bug.',
      ],
      callout: {
        tone: 'warn',
        title: 'fetch only rejects on network failure',
        body: 'A response with status 404 or 500 still fulfils the promise. Always check `response.ok` (or the status) and throw yourself if it is false, otherwise error pages get parsed as data.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The promises and async/await chapters of the [Modern JavaScript Tutorial](https://javascript.info/promise-basics) are the best step-by-step introduction, and MDN has a guide to [using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises) and a reference for [AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController). The second season of the Namaste JavaScript course covers promises, `async`/`await` and the promise APIs, and the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) lists promises and async/await as checkpoints.',
      ],
    },
  ],
  takeaways: [
    'A promise is pending, then fulfilled or rejected, and it settles once.',
    'Every `.then` returns a new promise; throws and rejections skip to the next `.catch`.',
    '`Promise.all` fails fast, `allSettled` reports every outcome, `race` takes the first to settle and `any` the first to fulfil.',
    '`await` pauses only the async function, never the thread.',
    'Avoid awaiting independent calls in a loop, and never use `forEach` with `async` callbacks.',
    'Cancel stale requests with an `AbortController`, and check `response.ok` yourself.',
  ],
  recall: [
    {
      prompt: 'What are the three states of a promise?',
      answer: 'Pending, fulfilled with a value, or rejected with a reason. It settles only once.',
    },
    {
      prompt: 'What does `Promise.all` do when one promise rejects?',
      answer: 'It rejects immediately with that reason. Use `allSettled` when you want every outcome regardless of failures.',
    },
    {
      prompt: 'Why is `for (const id of ids) await load(id)` often slow?',
      answer: 'It runs the calls one after another, so total time is the sum. `Promise.all(ids.map(load))` runs them together.',
    },
    {
      prompt: 'Does `fetch` reject on a 404 or 500 response?',
      answer: 'No. It rejects only on network failure, so you must check `response.ok` and throw for error statuses.',
    },
  ],
  exercises: [
    {
      title: 'Write sleep, withTimeout and retry',
      prompt:
        'Implement `sleep(ms)`, `withTimeout(promise, ms)` that rejects with `Error("timeout")` if the promise is slower, and `retry(fn, times)` that calls an async function again after a failure, up to `times` attempts in total. Then fix `saveAll` so it runs the saves in parallel and only logs "done" when they have all finished.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `const sleep = (ms) => { /* your code */ };
const withTimeout = (promise, ms) => { /* your code */ };
async function retry(fn, times) { /* your code */ }

function saveAll(ids) {
  ids.forEach(async (id) => {
    await save(id);
  });
  console.log('done');            // bug: prints too early
}`,
      },
      hints: [
        'sleep is a promise that resolves from inside a setTimeout callback.',
        'For withTimeout, race the original promise against one that rejects after ms.',
        'For retry, loop with try and catch, and rethrow the last error if every attempt fails.',
        'For saveAll, make it async and await the result of Promise.all over a map.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);

async function retry(fn, times) {
  let lastError;
  for (let attempt = 1; attempt <= times; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function saveAll(ids) {
  await Promise.all(ids.map((id) => save(id)));
  console.log('done');
}`,
        },
      ],
      explanation:
        'Each helper is a small use of one idea: a promise settles once, and a combinator decides how several are joined. In saveAll, forEach threw away the promises, so nothing waited for them.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that loads data with correct error handling, in parallel, with cancellation of stale searches and a visible timeout.',
    minutes: 40,
    steps: [
      'Create `async.html` that fetches three public JSON endpoints in sequence, then in parallel with `Promise.all`. Show both timings with `console.time`.',
      'Make one of the three URLs return a 404. Show that `fetch` still fulfils, then add the `response.ok` check and handle the error with a message on the page.',
      'Build a search box that calls an API on input. Keep an `AbortController`, abort the previous request on each keystroke, and ignore `AbortError`. Throttle the network in DevTools and prove that old results never overwrite new ones.',
      'Add `withTimeout` so a request slower than two seconds shows a "taking too long" message with a Retry button that uses your `retry` helper.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this print?',
      ['boom then after', 'skipped then after', 'boom only', 'after only'],
      0,
      'The thrown error skips the next `.then` and reaches `.catch`, which prints `boom`. The catch returns normally, so the chain is fulfilled and the final `.then` prints `after`.',
      `Promise.resolve(1)\n  .then((x) => x + 1)\n  .then(() => { throw new Error('boom'); })\n  .then(() => console.log('skipped'))\n  .catch((e) => console.log(e.message))\n  .then(() => console.log('after'));`,
    ),
    q(
      'Predict the output',
      'What does this print?',
      ['err x', 'a c', '[a, x, c]', 'x only after a and c'],
      0,
      '`Promise.all` rejects as soon as one input rejects, so the `.then` is skipped and the `.catch` prints `err x`.',
      `Promise.all([Promise.resolve('a'), Promise.reject('x'), Promise.resolve('c')])\n  .then(console.log)\n  .catch((e) => console.log('err', e));`,
    ),
    q(
      'Predict the output',
      'What does the last line print?',
      ['object', 'number', 'undefined', '5'],
      0,
      'An `async` function always returns a promise, even when it returns a plain value. Without `await`, `v` is a promise, and `typeof` a promise is `object`.',
      `async function get() { return 5; }\nconst v = get();\nconsole.log(typeof v);`,
    ),
    q(
      'Spot the bug',
      'The message appears before any save has finished. What is the cause?',
      [
        'forEach ignores the promises the callback returns',
        'The save function cannot be awaited inside an arrow function',
        'Promises run only when printed',
        'The ids array must be frozen first',
      ],
      0,
      '`forEach` does not wait for its async callbacks, so execution moves on at once. Use `await Promise.all(ids.map(save))` or a `for...of` loop with `await`.',
      `ids.forEach(async (id) => {\n  await save(id);\n});\nconsole.log('all saved');`,
    ),
    q(
      undefined,
      'You want the results of three calls even if some of them fail. Which helper fits?',
      ['Promise.allSettled', 'Promise.all', 'Promise.race', 'Promise.any'],
      0,
      '`allSettled` waits for every promise and reports each outcome without rejecting. `all` would reject on the first failure and hide the others.',
    ),
    q(
      'Which is better',
      'Three requests do not depend on each other. Which is the fastest correct way to await them?',
      [
        'Promise.all over the three calls',
        'Await each one in turn',
        'Await them inside forEach',
        'Chain them with then, one by one',
      ],
      0,
      'Starting all three before waiting makes the total time roughly the slowest request. The sequential options take the sum of all three.',
    ),
  ],
};
