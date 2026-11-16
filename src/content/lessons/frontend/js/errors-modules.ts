import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const errorsModules: LessonSource = {
  id: 'js-errors-modules',
  title: 'Errors and modules',
  level: 'Intermediate',
  summary:
    'How to throw, catch and wrap errors so failures stay visible and useful, and how ES modules split a program into files with their own scope, live bindings and code that loads on demand.',
  objectives: [
    'Throw and catch errors correctly, including custom errors and the cause of a failure',
    'Explain module scope, named and default exports, live bindings and the single evaluation of a module',
    'Use dynamic `import()` to load code on demand and know why static imports allow tree shaking',
  ],
  sections: [
    {
      heading: 'Errors are values you throw',
      paragraphs: [
        'When something goes wrong, JavaScript **throws** an error. Execution stops at that point and unwinds the call stack until some `try...catch` handles it. If nothing does, the error reaches the top and is reported in the console, and for an uncaught exception in a page, the rest of that task is abandoned. The built-in error types tell you what kind of problem it is: `TypeError` for using a value the wrong way (calling `undefined`), `ReferenceError` for a name that does not exist, `RangeError` for a number out of range and `SyntaxError` for code that cannot be parsed.',
        'You can throw anything, but you should **only throw `Error` objects**. An `Error` carries a `message` and a `stack`, the list of calls that led to the failure, which is what you need when debugging. Throwing a string gives you neither. A `try` block runs the code that may fail, `catch (error)` receives what was thrown, and `finally` runs afterwards whether or not an error occurred, which is the right place to release a resource or hide a spinner.',
        'Catching has one rule above the others: **do not swallow errors**. An empty `catch {}` turns a visible failure into a silent wrong result that appears somewhere else later. Catch an error only when you can do something useful: show a message, retry, fall back to a default. Otherwise let it propagate. When you catch an error you cannot handle, rethrow it, and when you wrap one in a clearer error, pass the original as the `cause` so the trail is not lost.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'errors.js',
          code: `class ValidationError extends Error {
  constructor(field, message) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

function parseAge(text) {
  const age = Number(text);
  if (Number.isNaN(age)) throw new ValidationError('age', 'Age must be a number');
  return age;
}

try {
  parseAge('abc');
} catch (error) {
  if (error instanceof ValidationError) {
    console.log('Fix field:', error.field);            // handle what we expect
  } else {
    throw error;                                       // rethrow what we do not understand
  }
} finally {
  console.log('always runs');
}

async function loadConfig() {
  try {
    return JSON.parse(await readFile('config.json'));
  } catch (error) {
    throw new Error('Could not load config', { cause: error });   // keep the original
  }
}`,
        },
      ],
    },
    {
      heading: 'Errors in async code and at the top level',
      paragraphs: [
        'Inside an `async` function, a rejected `await` throws, so ordinary `try...catch` works. What does not work is wrapping a callback-based API in `try`: an error thrown later inside a `setTimeout` callback happens on a different turn of the event loop, after the `try` has already finished, so the `catch` never sees it. Promises and `await` exist partly to fix this.',
        'For errors nobody handled, the browser gives you two last-resort hooks: `window.addEventListener("error", ...)` for uncaught exceptions and `window.addEventListener("unhandledrejection", ...)` for rejected promises with no handler. Real applications use them to send the error to a tracking service, which you will set up in the production track. They are for reporting, not for recovery. In React, an **error boundary** plays the same role for rendering errors, showing a fallback instead of a blank page.',
      ],
    },
    {
      heading: 'Modules: files with their own scope',
      paragraphs: [
        'Old scripts shared one global scope, so two files declaring the same name collided. **ES modules** fix this. Each file is its own scope: nothing it declares is visible outside unless it is exported. A file uses `export` to expose values and `import` to take values from other files. A **named export** (`export const x`, imported as `import { x }`) must be imported by its exact name, which tools can check. A **default export** (`export default`) is imported under any name you choose, which is more flexible and also easier to get wrong. Most style guides prefer named exports.',
        'Three properties of modules surprise people. Imports are **live bindings**, not copies: if the exporting module changes an exported `let`, importers see the new value, though they cannot assign to it. A module is **evaluated once**, the first time it is imported, and every other import receives the same instance, so a module is a natural singleton for shared state. And modules always run in strict mode, with `this` at the top level being `undefined`. In a page you load an entry module with `<script type="module">`, which is deferred by default.',
        'There are two module systems in the wild. **ES modules** (`import` and `export`) are the standard and what browsers and modern tools use. **CommonJS** (`require` and `module.exports`) is the older Node format, still common in packages. Bundlers like Vite understand both, but `import` and `export` are **static**: the tool can read the dependencies without running the code, which is what allows **tree shaking**, removing exports nothing uses. A dynamic `require` or a barrel file that re-exports everything can defeat that.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'modules.js',
          code: `// math.js
export const PI = 3.14159;
export function area(r) { return PI * r * r; }
export default function describe() { return 'math helpers'; }

// counter.js: a module evaluates once, so state is shared
export let count = 0;
export function increment() { count += 1; }

// app.js
import describe, { PI, area } from './math.js';
import { count, increment } from './counter.js';

increment();
console.log(count);                // 1: a live binding, not a copy
// count = 5;                      // TypeError: imports are read-only

// Load heavy code only when needed (code splitting):
button.addEventListener('click', async () => {
  const { renderChart } = await import('./chart.js');   // fetched on first click
  renderChart(data);
});`,
        },
      ],
      walkthrough: {
        title: 'How the browser loads a module graph',
        steps: [
          'The HTML names an entry file with `<script type="module" src="app.js">`. The browser fetches it without blocking the parser.',
          'It parses `app.js`, reads its static `import` statements and fetches each imported file, then their imports, until the whole graph is known.',
          'It links the modules, connecting every import to the matching export as a live binding.',
          'It evaluates the modules once each, dependencies first, so a module that imports another runs after it.',
          'Later imports of an already loaded module reuse the same instance, which is why shared state works.',
          'A dynamic `import("./chart.js")` runs later: it fetches, links and evaluates that module on demand and returns a promise for its exports.',
        ],
      },
    },
    {
      heading: 'Loading code on demand',
      paragraphs: [
        'A large app should not send all its code on the first visit. **Code splitting** puts rarely used parts, such as an admin screen, a charting library or a rich-text editor, in separate files that load when needed. A dynamic `import()` is the tool, and bundlers turn each one into a separate file automatically. Frameworks wrap this up: `React.lazy` and Next.js dynamic imports are `import()` with a loading state.',
        'Use it where the user can wait a moment and the code is large: a route, a modal, a heavy visualisation. Do not split everything, because each file is another request and splitting small pieces often costs more than it saves. Measure with a bundle analyser before and after, which you will do in the performance track.',
      ],
      callout: {
        tone: 'tip',
        title: 'Circular imports',
        body: 'If `a.js` imports `b.js` and `b.js` imports `a.js`, one of them runs before the other is finished, and may see an export that is not initialised yet. Move the shared code into a third module that neither imports back.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [error handling chapter](https://javascript.info/try-catch) and the [modules chapters](https://javascript.info/modules-intro) of the Modern JavaScript Tutorial are thorough, and MDN has a [guide to JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) and a reference for [`Error` causes](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/cause). The web.dev article on [code splitting](https://web.dev/articles/reduce-javascript-payloads-with-code-splitting) shows the effect on real pages.',
      ],
    },
  ],
  takeaways: [
    'Throw only `Error` objects, so you keep a message and a stack.',
    'Catch an error only if you can handle it; never swallow one, and rethrow what you do not understand.',
    'Pass the original error as `cause` when you wrap it.',
    'Each module is its own scope; only exports are visible, and imports are live, read-only bindings.',
    'A module is evaluated once, so it works as a singleton.',
    'Static imports enable tree shaking; dynamic `import()` loads code on demand.',
  ],
  recall: [
    {
      prompt: 'Why should you only throw Error objects?',
      answer: 'They carry a message and a stack trace. A thrown string or number has no stack, which makes debugging much harder.',
    },
    {
      prompt: 'What does `finally` do?',
      answer: 'It runs after the `try` and `catch` blocks whether or not an error was thrown, which makes it the place to clean up.',
    },
    {
      prompt: 'What does it mean that module imports are live bindings?',
      answer: 'An import refers to the exporting module\'s variable, so changes made there are visible to importers, who cannot assign to it.',
    },
    {
      prompt: 'What enables tree shaking?',
      answer: 'Static `import` and `export` statements let a bundler know the dependencies without running the code and remove exports nobody uses.',
    },
  ],
  exercises: [
    {
      title: 'Handle errors and split a module',
      prompt:
        'Write `fetchJson(url)` that throws an `HttpError` (with a `status`) for a non-OK response and wraps network failures in a new `Error` with a `cause`. Then write a caller that shows a different message for 404, other HTTP errors and network failures, and rethrows anything else. Finally, move a heavy `renderChart` function into its own module and load it with a dynamic import on button click.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `class HttpError extends Error { /* your code */ }

async function fetchJson(url) { /* your code */ }

async function showUser(id) {
  try {
    const user = await fetchJson('/api/users/' + id);
    render(user);
  } catch (error) {
    /* your code */
  }
}

button.addEventListener('click', () => { /* load chart.js lazily */ });`,
      },
      hints: [
        'fetch rejects only when the network fails, so catch that and wrap it, and check response.ok yourself.',
        'In the caller, test with instanceof and look at error.status.',
        'A dynamic import returns a promise of the module namespace; destructure the function you need.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

async function fetchJson(url) {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error('Network failure for ' + url, { cause: error });
  }
  if (!response.ok) throw new HttpError(response.status, 'HTTP ' + response.status);
  return response.json();
}

async function showUser(id) {
  try {
    render(await fetchJson('/api/users/' + id));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) showMessage('User not found');
    else if (error instanceof HttpError) showMessage('Server problem, try again');
    else if (error.cause) showMessage('You seem to be offline');
    else throw error;
  }
}

button.addEventListener('click', async () => {
  const { renderChart } = await import('./chart.js');
  renderChart(data);
});`,
        },
      ],
      explanation:
        'Each failure type gets its own handling, and anything unexpected is rethrown so it stays visible. The dynamic import keeps the chart code out of the first load.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small multi-file project that shows module scope, a shared singleton, a lazily loaded chunk in the Network panel, and an error path that reports the right message for each failure.',
    minutes: 35,
    steps: [
      'Create `index.html` with `<script type="module" src="main.js">` and two imported files. Show that a variable declared in one file is not visible in the other, and that two imports of the same module share one instance.',
      'Add a `counter.js` with `export let count` and an `increment` function, and prove importers see the updated value but cannot assign to it.',
      'Move a large function into `chart.js` and load it with `import()` on a click. Open the Network panel and confirm the file is fetched only after the click.',
      'Build `fetchJson` with the `HttpError` class. Trigger a 404, a 500 and an offline error (use the DevTools Offline setting) and check that each shows its own message.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this log?',
      ['2', '1', 'undefined', 'TypeError'],
      0,
      'Imports are live bindings. `increment` changed the exported variable inside `counter.js` and the importing module sees the current value, 2.',
      `// counter.js\nexport let count = 0;\nexport function increment() { count += 1; }\n\n// app.js\nimport { count, increment } from './counter.js';\nincrement();\nincrement();\nconsole.log(count);`,
    ),
    q(
      'Predict the output',
      'What does this print?',
      ['try, finally', 'try, catch, finally', 'catch, finally', 'try only'],
      0,
      'No error is thrown, so `catch` is skipped. `finally` runs after the `try` block whether or not anything failed.',
      `try {\n  console.log('try');\n} catch (e) {\n  console.log('catch');\n} finally {\n  console.log('finally');\n}`,
    ),
    q(
      undefined,
      'Why should you throw `new Error("...")` instead of a plain string?',
      [
        'An Error has a stack trace and a message',
        'Strings cannot be thrown at all',
        'A string stops the program for good',
        'Errors run faster than strings do',
      ],
      0,
      'An `Error` records the stack of calls that led to the failure, which is the key information when debugging. A thrown string has none.',
    ),
    q(
      'Spot the bug',
      'A failed save is never noticed by the team. What is the problem?',
      [
        'The empty catch swallows the error silently',
        'JSON cannot be sent with fetch',
        'The try block must be at the top',
        'Async functions cannot use try',
      ],
      0,
      'An empty `catch` hides the failure, so the app carries on as if the save worked. Handle the error, show a message or rethrow it.',
      `async function save(data) {\n  try {\n    await fetch('/api/save', { method: 'POST', body: JSON.stringify(data) });\n  } catch (e) {}\n}`,
    ),
    q(
      undefined,
      'A heavy charting library is needed only on one screen. How do you keep it out of the first load?',
      [
        'Load it with a dynamic import() when needed',
        'Import it first in the entry file',
        'Copy it into every module',
        'Use a global script tag',
      ],
      0,
      '`import()` fetches the module on demand and returns a promise, and bundlers place it in its own chunk. A static import at the top is part of the first load.',
    ),
    q(
      undefined,
      'What happens if two files both import the same module?',
      [
        'They share one instance, evaluated once',
        'Each gets its own fresh copy',
        'The second import throws an error',
        'The module runs twice in order',
      ],
      0,
      'A module is evaluated once, the first time it is imported, and every importer gets the same instance. That is why a module can hold shared state.',
    ),
  ],
};
