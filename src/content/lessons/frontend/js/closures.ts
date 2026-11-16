import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const closures: LessonSource = {
  id: 'js-closures',
  title: 'Closures: functions that remember',
  level: 'Intermediate',
  summary:
    'What a function keeps from the place it was written, why that gives you private state and function factories, and the loop, memory and stale-value traps that follow from it.',
  objectives: [
    'Explain a closure as a function plus a live reference to its surrounding variables',
    'Use closures for private state, factories and memoization',
    'Predict and fix the classic `var` in a loop with `setTimeout` bug',
  ],
  sections: [
    {
      heading: 'A function plus the place it was written',
      paragraphs: [
        'The previous lesson said scope is lexical: a function sees the variables around the spot where it is written. A **closure** is what you get when that function outlives the call that created those variables. The function carries a hidden link to its surrounding scope, so when it runs later it can still read and change those variables, even though the outer function has long since returned and its context was popped off the stack.',
        'Nothing special is needed to create one. Every function you write is a closure over the scope it was defined in. It only becomes noticeable when you return the inner function, pass it somewhere, or store it. The engine keeps the outer variables alive for as long as something can still reach them, and releases them when nothing can.',
        'The detail that trips people up is that a closure holds a **reference to the variables, not a copy of their values**. If the outer variable changes after the inner function was created, the inner function sees the new value. Two functions created in the same scope share the same variables, which is both what makes closures useful and what makes them surprising.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'counter.js',
          code: `function makeCounter() {
  let count = 0;                 // lives in makeCounter's scope

  return {
    increment() { count += 1; return count; },
    value() { return count; },
  };
}

const a = makeCounter();
const b = makeCounter();
a.increment();
a.increment();
b.increment();
console.log(a.value(), b.value());   // 2 1   (each call has its own count)
console.log(a.count);                // undefined (count is not reachable from outside)`,
        },
      ],
    },
    {
      heading: 'What closures are for',
      paragraphs: [
        'The first use is **private state**. In the counter above, `count` cannot be read or changed except through the two methods, because there is no property to reach. Before modules and private class fields existed, this was the standard way to hide data. It is still the simplest way to give a small piece of logic its own memory.',
        'The second is **function factories**: a function that returns a function configured by its arguments. `makeMultiplier(3)` returns a function that remembers `3`. The third is **callbacks that need context**. When you pass a function to `addEventListener`, `setTimeout` or a promise `then`, it runs later and still sees the variables from where you wrote it, which is how a click handler knows which item it belongs to.',
        'A fourth, very common, use is **memoization**: caching the result of an expensive function by its arguments. The cache is a variable inside the outer function, so it persists between calls without being global. You will see the same pattern in React hooks, where a function component re-runs on every render and what the handlers inside it remember is exactly what that render\'s variables held.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'factories.js',
          code: `const makeMultiplier = (factor) => (n) => n * factor;
const triple = makeMultiplier(3);
console.log(triple(5));          // 15

function memoize(fn) {
  const cache = new Map();       // private to this memoized function
  return (arg) => {
    if (!cache.has(arg)) cache.set(arg, fn(arg));
    return cache.get(arg);
  };
}

const slowSquare = (n) => { for (let i = 0; i < 1e8; i += 1); return n * n; };
const fastSquare = memoize(slowSquare);
fastSquare(9);                   // slow the first time
fastSquare(9);                   // instant, served from the cache`,
        },
      ],
    },
    {
      heading: 'The loop trap',
      paragraphs: [
        'This is the most famous closure bug. A loop starts three timers that each log the counter. With `var`, all three log `3`. The reason is that `var i` is function scoped, so there is exactly one `i` shared by the loop and by every callback. The callbacks run after the loop has finished, by which time `i` is `3`, and each closure reads that single shared variable.',
        'Changing `var` to `let` fixes it. A `let` declared in a `for` header gets a **fresh binding for each iteration**, so each callback closes over its own `i`, holding 0, 1 and 2. Before `let` existed, the workaround was an immediately invoked function that took `i` as a parameter, creating a new scope per iteration by hand. You will still meet that in older code, and recognising it as the same idea is useful.',
      ],
      walkthrough: {
        title: 'Why the var loop logs 3, 3, 3',
        steps: [
          'The loop declares `var i`. There is a single `i`, in the enclosing function\'s scope.',
          'Iteration 0 calls `setTimeout` with an arrow function. The function is stored for later and has not run. It holds a reference to `i`, not the value 0.',
          'Iterations 1 and 2 do the same, so there are three pending callbacks, all pointing at the same `i`.',
          'The loop increments `i` to 3 and stops. The synchronous code finishes and the call stack is empty.',
          'The timers fire. Each callback reads `i`, which is now 3, and logs it. The output is 3, 3, 3.',
          'With `let i`, each iteration creates a new `i` (0, then 1, then 2) and each callback captures its own, so the output is 0, 1, 2.',
        ],
      },
      code: [
        {
          lang: 'javascript',
          file: 'loop.js',
          code: `for (var i = 0; i < 3; i += 1) {
  setTimeout(() => console.log('var', i), 0);   // var 3, var 3, var 3
}

for (let j = 0; j < 3; j += 1) {
  setTimeout(() => console.log('let', j), 0);   // let 0, let 1, let 2
}`,
        },
      ],
    },
    {
      heading: 'The costs of remembering',
      paragraphs: [
        'Because a closure keeps its surrounding variables alive, it can keep more alive than you intended. A handler written inside a function that held a large array will retain that array for as long as the handler is registered. Event listeners that are never removed, timers that are never cleared and caches that only grow are the usual sources of memory leaks in the browser, and the Memory panel in DevTools will show them as growing retained size.',
        'Closures also explain **stale values**. A function that captured a variable keeps using whatever that variable held when the closure was created, if the variable was replaced rather than mutated. This is the root of a family of React bugs where a timer or an effect uses an old value of some state. When you meet one, the question to ask is the one from this lesson: which variables did this function close over, and which version of them?',
      ],
      callout: {
        tone: 'warn',
        title: 'Remove what you register',
        body: 'Every `addEventListener` should have a matching `removeEventListener` (or an `AbortController` signal), every `setInterval` a `clearInterval`. The closure keeps its whole environment alive until you do.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The closure chapter of the [Modern JavaScript Tutorial](https://javascript.info/) works through lexical environments in detail, and the [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) has a section on closures. The scope and closures book of [You Don\'t Know JS](https://github.com/getify/You-Dont-Know-JS) is the deepest treatment, and episodes 10 to 12 of the [Namaste JavaScript playlist](https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP) cover closures with the `setTimeout` interview question.',
      ],
    },
  ],
  takeaways: [
    'A closure is a function plus a live reference to the scope it was written in.',
    'It holds references to variables, not copies of their values.',
    'Use closures for private state, factories, callbacks with context and memoization.',
    '`var` in a loop shares one variable across callbacks; `let` creates one per iteration.',
    'Closures keep their environment alive, so unremoved listeners and growing caches leak memory.',
    'Stale values come from asking which version of a variable a function captured.',
  ],
  recall: [
    {
      prompt: 'What is a closure, in one sentence?',
      answer: 'A function together with a reference to the variables of the scope where it was defined, still usable after that scope has finished.',
    },
    {
      prompt: 'Does a closure copy the values of the outer variables?',
      answer: 'No. It keeps references, so later changes to those variables are visible to the function.',
    },
    {
      prompt: 'Why does a `var` loop with `setTimeout` log the same number three times?',
      answer: 'There is one function-scoped `var i` shared by all callbacks, and it has reached its final value by the time they run.',
    },
    {
      prompt: 'Name two ways closures cause memory leaks.',
      answer: 'Event listeners or timers that are never removed keep their environment alive, and caches that only grow keep every entry reachable.',
    },
  ],
  exercises: [
    {
      title: 'Write once() and a private stack',
      prompt:
        'Write a function `once(fn)` that returns a new function which calls `fn` the first time and afterwards returns the first result without calling `fn` again. Then write `createStack()` returning `push`, `pop` and `size`, where the array itself cannot be reached from outside. Finally explain what happens if `once` is used on a function that throws.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `function once(fn) {
  // your code
}

function createStack() {
  // your code
}

const init = once(() => { console.log('init'); return 42; });
console.log(init(), init());   // init, then 42 42`,
      },
      hints: [
        'You need a variable that outlives each call of the returned function. Where should it live?',
        'For once(), you need to remember two things: whether fn has been called, and what it returned.',
        'For the stack, keep the array in the outer function and expose only methods.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `function once(fn) {
  let called = false;
  let result;
  return function (...args) {
    if (!called) {
      called = true;
      result = fn.apply(this, args);
    }
    return result;
  };
}

function createStack() {
  const items = [];
  return {
    push(item) { items.push(item); },
    pop() { return items.pop(); },
    size() { return items.length; },
  };
}

// If fn throws, called is already true, so later calls return undefined
// and the failure is never retried. Set called = true only after fn succeeds
// if you want a retry.`,
        },
      ],
      explanation:
        'Both solutions rely on variables in the outer function that persist between calls. The throw case shows why the order of the assignments inside a closure matters.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small page that proves the loop bug and its fix, a working memoize, and a heap snapshot showing what a forgotten listener keeps alive.',
    minutes: 35,
    steps: [
      'Create `closures.html` and reproduce the `var` and `let` loops. Write one sentence for each saying which variable the callbacks share.',
      'Implement `memoize` and time a slow function with `console.time` before and after the first call. Then call it with an object argument and note why a `Map` keyed by an object behaves differently from a string key.',
      'Add a button whose click handler closes over a large array (`new Array(1e6).fill(0)`). Add and remove the listener, taking a heap snapshot in the Memory panel each time.',
      'Find the array in the snapshot while the listener is attached, and confirm it is gone after you remove the listener and run garbage collection from the panel.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this code log?',
      ['2 1', '1 1', '2 2', '1 2'],
      0,
      'Each call of `makeCounter` creates its own `count`. `a` was incremented twice and `b` once, and the two counters do not share state.',
      `function makeCounter() {\n  let n = 0;\n  return () => ++n;\n}\nconst a = makeCounter();\nconst b = makeCounter();\na(); a();\nb();\nconsole.log(a(), b());`,
    ),
    q(
      'Predict the output',
      'What is logged after the timers fire?',
      ['3 3 3', '0 1 2', '2 2 2', '0 0 0'],
      0,
      'One function-scoped `i` is shared by all three callbacks. It is 3 when the loop ends, which happens before any timer runs.',
      `for (var i = 0; i < 3; i += 1) {\n  setTimeout(() => console.log(i), 0);\n}`,
    ),
    q(
      'Predict the output',
      'Only the keyword in the loop header changes. What is logged now?',
      ['0 1 2', '3 3 3', '2 2 2', 'Nothing is logged'],
      0,
      'A `let` in a `for` header creates a new binding for each iteration, so each callback closes over its own value of the counter.',
      `for (let i = 0; i < 3; i += 1) {\n  setTimeout(() => console.log(i), 0);\n}`,
    ),
    q(
      undefined,
      'What does a closure capture from the outer scope?',
      [
        'Live references to the variables',
        'A frozen copy of each value',
        'Only the variables of the global scope',
        'Only the function parameters',
      ],
      0,
      'Closures see later changes because they hold references. A copy would not reflect updates, which is not how JavaScript scopes work.',
    ),
    q(
      'Spot the bug',
      'A developer adds this handler and later notices memory growing as users open and close panels. What is the likely cause?',
      [
        'The listener is never removed and keeps `rows` alive',
        'Arrow functions cannot be garbage collected',
        '`const` variables are never freed',
        'The panel element was created twice',
      ],
      0,
      'The click handler closes over `rows`, so as long as the listener is registered the large array stays reachable. Removing the listener lets it be collected.',
      `function openPanel(panel) {\n  const rows = loadHugeTable();\n  panel.addEventListener('click', () => render(rows));\n}`,
    ),
    q(
      'Which is better',
      'You need a counter that other code cannot modify directly. Which approach fits best?',
      [
        'A factory function holding the count in a closure',
        'A global variable with a naming convention',
        'A property on the window object',
        'A comment asking people not to edit it',
      ],
      0,
      'Closure variables are not reachable from outside, so the only way to change the count is through the functions you expose. A convention does not enforce anything.',
    ),
  ],
};
