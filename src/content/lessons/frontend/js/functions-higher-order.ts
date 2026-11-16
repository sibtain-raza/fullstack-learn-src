import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const functionsHigherOrder: LessonSource = {
  id: 'js-functions-higher-order',
  title: 'Functions as values: higher-order functions, currying and debounce',
  level: 'Intermediate',
  summary:
    'Functions are ordinary values you can pass, return and store. This lesson builds on closures to write the utilities you will use constantly: composition, partial application, debounce and throttle.',
  objectives: [
    'Write higher-order functions that take or return functions',
    'Apply partial application, currying and `pipe` to build small functions into larger ones',
    'Implement debounce and throttle and use them correctly in an event handler',
  ],
  sections: [
    {
      heading: 'Functions are first-class values',
      paragraphs: [
        'In JavaScript a function is a value like a number or a string. You can store it in a variable, put it in an array or an object, pass it as an argument, and return it from another function. That is what "first-class" means, and it is the reason callbacks, array methods like `map`, event handlers and React components all work the way they do. A function that takes a function as an argument, or returns one, is called a **higher-order function**.',
        'There are three ways to write a function, and they differ in small but important ways. A **declaration**, `function add(a, b) {}`, is hoisted completely and has its own `this`. A **function expression**, `const add = function (a, b) {}`, exists only after the assignment runs. An **arrow function**, `const add = (a, b) => a + b`, is shorter, has no `this` of its own (it uses the surrounding one, as the earlier lesson showed), has no `arguments` object, and cannot be used with `new`. For callbacks, arrows are the default. For methods that rely on `this`, use method syntax.',
        'Parameters are flexible. **Default values** are evaluated at call time, so `function f(list = [])` gives a fresh array each call, unlike the old Python habit of sharing one. **Rest parameters**, `...args`, collect extra arguments into a real array. And a function that always returns the same output for the same input and changes nothing outside itself is called **pure**. Pure functions are easy to test, safe to call twice and are what React expects from rendering, so prefer them and keep side effects, such as network calls and changes to the page, in clearly marked places.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'first-class.js',
          code: `const double = (n) => n * 2;
const ops = { double, negate: (n) => -n };       // functions stored in an object

function applyTwice(fn, value) {                  // higher-order: takes a function
  return fn(fn(value));
}
console.log(applyTwice(double, 3));               // 12

function multiplier(factor) {                     // higher-order: returns a function
  return (n) => n * factor;
}
console.log([1, 2, 3].map(multiplier(10)));       // [10, 20, 30]

function log(first, ...rest) {                    // rest collects the remaining arguments
  console.log(first, rest.length);
}
log('a', 'b', 'c');                               // a 2`,
        },
      ],
    },
    {
      heading: 'Partial application, currying and composition',
      paragraphs: [
        '**Partial application** fixes some arguments of a function now and leaves the rest for later. It is a direct use of closures: `multiplier(10)` above is a partially applied multiplication. **Currying** turns a function that takes several arguments into a chain of functions that each take one, so `add(1)(2)` replaces `add(1, 2)`. Currying is mostly useful because it makes partial application automatic: `const add5 = add(5)` is ready to be passed to `map`.',
        '**Composition** joins functions so the output of one feeds the next. A `pipe` helper runs functions left to right, which reads in the order the work happens: `pipe(trim, toLowerCase, slugify)(title)`. Small, pure functions combined this way are easier to read and test than one long function with several steps, and they are the style that array chains such as `.filter().map()` already follow.',
        'Do not over-apply these. A short arrow function, `(n) => add(5, n)`, is often clearer than a curried helper, and a deep chain of composed utilities can be harder to debug than three plain lines. Use them where they remove repetition, and write the plain version when they would only be clever.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'compose.js',
          code: `const add = (a) => (b) => a + b;          // curried
console.log(add(1)(2));                   // 3
const add5 = add(5);
console.log([1, 2, 3].map(add5));         // [6, 7, 8]

const pipe = (...fns) => (input) => fns.reduce((value, fn) => fn(value), input);

const slugify = pipe(
  (s) => s.trim(),
  (s) => s.toLowerCase(),
  (s) => s.replace(/\\s+/g, '-'),
);
console.log(slugify('  Hello Big World '));   // 'hello-big-world'`,
        },
      ],
    },
    {
      heading: 'Debounce and throttle',
      paragraphs: [
        'Some events fire far more often than you want to react to them: every keystroke in a search box, every pixel of a scroll or a window resize. Running a network request or a layout calculation on each one wastes work and can make the page feel slow. Two small higher-order functions solve this, and both are closures that keep a timer in a private variable.',
        '**Debounce** waits until the calls have stopped. Each new call cancels the pending timer and starts a new one, so the function runs once, after a quiet period. It is the right tool for "search as the user types" and for saving a draft after typing pauses. **Throttle** limits the rate: the function runs at most once every so many milliseconds while the events keep arriving. It is the right tool for scroll and resize handlers where you want regular updates, not one at the end.',
        'The most common bug is creating the debounced function inside the handler, so that every event makes a new one with its own timer and nothing is ever cancelled. The debounced function must be created **once**, outside the code that runs on each event, and the same instance must be called every time. In React this means keeping it in a ref or a memo, not recreating it on every render.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'debounce.js',
          code: `function debounce(fn, wait) {
  let timer;                                  // private to this debounced function
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

function throttle(fn, wait) {
  let last = 0;
  return function (...args) {
    const now = Date.now();
    if (now - last >= wait) {
      last = now;
      fn.apply(this, args);
    }
  };
}

const search = debounce((text) => console.log('search for', text), 300);
input.addEventListener('input', (e) => search(e.target.value));   // one instance, reused
window.addEventListener('scroll', throttle(updateProgressBar, 100));`,
        },
      ],
      walkthrough: {
        title: 'Typing "cat" into a debounced search box',
        steps: [
          'The debounced function is created once, with a 300 ms wait and its own `timer` variable.',
          'You type "c". The handler calls it. It clears the (empty) timer and starts a new 300 ms timer.',
          'You type "a" 100 ms later. The call clears the pending timer, so "c" will never be searched, and starts a new 300 ms timer.',
          'You type "t" 100 ms after that. Again the earlier timer is cancelled and a new one starts.',
          'You stop typing. 300 ms pass with no new call, so the timer fires and `fn` runs once with the latest text, "cat".',
          'Three keystrokes produced one request. If you had created a new debounced function on each keystroke, three timers would have fired.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The functions chapters of the [Modern JavaScript Tutorial](https://javascript.info/) cover function expressions, arrow functions, rest parameters, decorators and binding. The [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) has the reference, and [Namaste JavaScript episodes 13 to 19](https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP) cover first-class functions, callbacks and higher-order functions. Debounce and throttle are among the most common JavaScript interview tasks, so the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) is a good place to check you can write them from memory.',
      ],
    },
  ],
  takeaways: [
    'Functions are values: store them, pass them and return them.',
    'A higher-order function takes or returns a function; callbacks and `map` are the everyday cases.',
    'Prefer pure functions and keep side effects in clearly marked places.',
    'Partial application and currying use closures to fix some arguments now; `pipe` chains small functions.',
    'Debounce waits for calls to stop; throttle limits how often a function runs.',
    'Create the debounced function once, never inside the event handler.',
  ],
  recall: [
    {
      prompt: 'What makes a function higher-order?',
      answer: 'It takes one or more functions as arguments, returns a function, or both.',
    },
    {
      prompt: 'What is the difference between debounce and throttle?',
      answer: 'Debounce runs once after calls have stopped for a set time. Throttle runs at most once per interval while calls keep coming.',
    },
    {
      prompt: 'What is the difference between currying and partial application?',
      answer: 'Currying turns a multi-argument function into a chain of single-argument functions. Partial application fixes some arguments now and returns a function for the rest.',
    },
    {
      prompt: 'Why must a debounced function be created outside the event handler?',
      answer: 'It keeps its timer in a closure. Creating a new one per event gives each its own timer, so earlier calls are never cancelled.',
    },
  ],
  exercises: [
    {
      title: 'Write the utilities',
      prompt:
        'Implement `debounce(fn, wait)`, `throttle(fn, wait)`, `curry(fn)` (for a function with a fixed number of parameters) and `pipe(...fns)`. Then find the bug in the search handler below and fix it.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `function debounce(fn, wait) { /* your code */ }
function throttle(fn, wait) { /* your code */ }
function curry(fn) { /* your code */ }
function pipe(...fns) { /* your code */ }

// console.log(curry((a, b, c) => a + b + c)(1)(2)(3));   // 6
// console.log(pipe((n) => n + 1, (n) => n * 2)(3));      // 8

input.addEventListener('input', (e) => {
  const run = debounce(fetchResults, 300);   // bug
  run(e.target.value);
});`,
      },
      hints: [
        'Debounce and throttle each need one variable that survives between calls. Where does it live?',
        'curry can use fn.length to know how many arguments to collect before calling fn.',
        'In the handler, ask how many debounced functions exist after ten keystrokes.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `function debounce(fn, wait) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

function throttle(fn, wait) {
  let last = 0;
  return function (...args) {
    const now = Date.now();
    if (now - last >= wait) { last = now; fn.apply(this, args); }
  };
}

function curry(fn) {
  return function collect(...args) {
    return args.length >= fn.length
      ? fn.apply(this, args)
      : (...more) => collect.apply(this, [...args, ...more]);
  };
}

const pipe = (...fns) => (input) => fns.reduce((value, fn) => fn(value), input);

// Fix: create the debounced function once, outside the handler.
const run = debounce(fetchResults, 300);
input.addEventListener('input', (e) => run(e.target.value));`,
        },
      ],
      explanation:
        'Each of the utilities is a closure over one private variable. The bug is that the original creates a new debounced function, with a new timer, on every keystroke, so nothing is ever cancelled.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page with a search input and a scroll indicator where counters prove that debounce and throttle cut the number of calls.',
    minutes: 30,
    steps: [
      'Create `utils.html` with a text input and a counter showing how many times the handler runs. Type a ten-letter word quickly and note the count.',
      'Wrap the handler in your `debounce` with 300 ms and repeat. Then deliberately move the `debounce(...)` call inside the handler and watch the count return to ten.',
      'Add a tall page and a scroll handler that updates a progress bar. Count calls with and without `throttle`, and compare the smoothness at 100 ms and 500 ms.',
      'Write `pipe` and use it to build a `slugify` function from three small functions. Add two test strings and log the results.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this log?',
      ['3', '[Function]', 'NaN', 'undefined'],
      0,
      'The first call `add(1)` returns a function that remembers 1. Calling it with 2 returns 3. This is a curried function.',
      `const add = (a) => (b) => a + b;\nconsole.log(add(1)(2));`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['8', '7', '9', '6'],
      0,
      '`pipe` runs the functions left to right. First `3 + 1` gives 4, then `4 * 2` gives 8. Reversing the order would give 7.',
      `const pipe = (...fns) => (x) => fns.reduce((v, f) => f(v), x);\nconsole.log(pipe((n) => n + 1, (n) => n * 2)(3));`,
    ),
    q(
      undefined,
      'A search box should send one request after the user pauses typing. Which tool fits?',
      ['Debounce', 'Throttle', 'Currying', 'Memoization'],
      0,
      'Debounce waits until the events stop and then runs once. Throttle would still send requests at a steady rate while the user keeps typing.',
    ),
    q(
      undefined,
      'A scroll handler should update a progress bar steadily while scrolling. Which tool fits?',
      ['Throttle', 'Debounce', 'A global flag', 'A promise'],
      0,
      'Throttle runs the handler at most once per interval during the scroll, which gives regular updates. Debounce would wait until scrolling stopped.',
    ),
    q(
      'Spot the bug',
      'The user types ten letters and ten requests are sent. What is wrong?',
      [
        'A new debounce is created per keystroke',
        'Debounce only ever works with click events',
        'The wait time has to be given as an array',
        'The fetchResults function cannot be debounced',
      ],
      0,
      'Each keystroke builds a fresh debounced function with its own timer, so no timer ever cancels another. Create the debounced function once, outside the handler.',
      `input.addEventListener('input', (e) => {\n  const run = debounce(fetchResults, 300);\n  run(e.target.value);\n});`,
    ),
    q(
      'Which is better',
      'You write a short callback for an array method that does not use `this`. Which form is the usual choice?',
      ['An arrow function', 'A function declaration', 'A class method', 'A constructor function'],
      0,
      'Arrow functions are concise and inherit `this`, which suits short callbacks. Declarations are hoisted and bring their own `this`, which a callback rarely needs.',
    ),
  ],
};
