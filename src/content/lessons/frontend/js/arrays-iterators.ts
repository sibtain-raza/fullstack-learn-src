import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const arraysIterators: LessonSource = {
  id: 'js-arrays-iterators',
  title: 'Arrays, collections, iterators and generators',
  level: 'Intermediate',
  summary:
    'The array methods you will use every day and which of them change the array, destructuring and spread, when a Map or Set beats an object, and the iteration protocol that powers `for...of` and generators.',
  objectives: [
    'Transform data with `map`, `filter` and `reduce` without mutating the original array',
    'Choose between an object, a `Map` and a `Set` for a given job',
    'Explain the iteration protocol and write a small generator that produces values lazily',
  ],
  sections: [
    {
      heading: 'Transforming arrays without changing them',
      paragraphs: [
        'Most frontend code is data in, data out: a list arrives from an API and you reshape it for the screen. The array methods that take a callback express that directly. `map` returns a new array with each element transformed. `filter` returns a new array with the elements for which the callback returned truthy. `reduce` folds the array into a single value, which can be a number, an object or another array. `find` returns the first match or `undefined`, and `some` and `every` return a boolean. `flatMap` maps and flattens one level in one step.',
        'The key habit is knowing which methods **mutate** the array they are called on. `push`, `pop`, `shift`, `unshift`, `splice`, `sort` and `reverse` all change the original. `map`, `filter`, `slice`, `concat` and the spread syntax `[...items]` return new arrays. Newer engines also add non-mutating versions, `toSorted`, `toReversed`, `toSpliced` and `with`. The distinction matters in React, which decides whether state changed by comparing references: pushing onto the array you already hold keeps the same reference, so nothing re-renders.',
        'Two traps are worth memorising. `sort()` with no argument converts elements to strings and compares them, so `[10, 9, 1].sort()` gives `[1, 10, 9]`. Always pass a comparator for numbers: `(a, b) => a - b`. And `map` passes three arguments to its callback (the element, the index and the array), which is why `["1", "2", "3"].map(parseInt)` returns `[1, NaN, NaN]`: `parseInt` treats the index as a radix. Wrap it as `(s) => parseInt(s, 10)`.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'arrays.js',
          code: `const orders = [
  { id: 1, total: 40, status: 'paid' },
  { id: 2, total: 15, status: 'open' },
  { id: 3, total: 90, status: 'paid' },
];

const paidTotals = orders
  .filter((o) => o.status === 'paid')
  .map((o) => o.total);                       // [40, 90]

const revenue = paidTotals.reduce((sum, n) => sum + n, 0);   // 130

const byStatus = orders.reduce((groups, o) => {
  (groups[o.status] ??= []).push(o);
  return groups;
}, {});                                       // { paid: [...], open: [...] }

const sorted = [...orders].sort((a, b) => b.total - a.total);  // copy first, then sort
console.log(orders[0].id, sorted[0].id);     // 1 3  (the original is unchanged)`,
        },
      ],
    },
    {
      heading: 'Destructuring, spread and rest',
      paragraphs: [
        '**Destructuring** unpacks values from arrays and objects into variables in one line. `const [first, second] = list` reads by position and `const { name, age } = user` reads by property name. You can rename with `{ name: userName }`, provide defaults with `{ role = "guest" }`, and nest patterns. It is most common in function parameters and in React, where `const [count, setCount] = useState(0)` is array destructuring.',
        '**Spread** (`...`) expands an iterable or an object where a list of values is expected, and **rest** collects the remainder into an array or object. They look the same and do opposite jobs. `[...a, ...b]` joins two arrays, `{ ...user, role: "admin" }` copies an object with one property replaced, and `function log(first, ...others)` gathers the extra arguments. Remember that spread makes a **shallow** copy: nested objects are still shared with the original, which is the usual cause of "I copied it but changing the copy changed the original".',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'destructuring.js',
          code: `const user = { name: 'Noor', age: 29, address: { city: 'Lahore' } };

const { name, role = 'guest', address: { city } } = user;
console.log(name, role, city);          // Noor guest Lahore

const [head, ...tail] = [1, 2, 3, 4];
console.log(head, tail);                // 1 [2, 3, 4]

const updated = { ...user, age: 30 };   // new object, one field replaced
updated.address.city = 'Karachi';       // shallow copy: address is shared
console.log(user.address.city);         // 'Karachi'`,
        },
      ],
    },
    {
      heading: 'Map and Set',
      paragraphs: [
        'A plain object works as a dictionary but has limits. Its keys are strings or symbols, so an object key is turned into the text "[object Object]". It inherits properties from a prototype, so a key such as `"constructor"` can collide. And counting its entries means calling `Object.keys`. A **`Map`** stores key and value pairs with keys of any type, remembers insertion order, has a `size` property and has no inherited keys. Use a `Map` when keys are not known in advance, are not strings, or are added and removed often.',
        'A **`Set`** stores unique values, and checking membership with `has` is fast. The shortest way to remove duplicates from an array is `[...new Set(items)]`. Use an object with fixed, known fields for records, a `Map` for lookups by arbitrary key, and a `Set` for uniqueness and membership. `WeakMap` and `WeakSet` hold their keys weakly, so an entry does not stop its key from being garbage collected, which is useful for attaching data to objects without causing a leak.',
      ],
    },
    {
      heading: 'Iterators and generators',
      paragraphs: [
        'Many things in JavaScript can be looped with `for...of`: arrays, strings, `Map`, `Set`, and the results of `querySelectorAll`. What they share is the **iteration protocol**. An object is **iterable** if it has a method under the key `Symbol.iterator` that returns an **iterator**: an object with a `next()` method returning `{ value, done }`. `for...of`, spread, destructuring and `Array.from` all work by calling that method. This is also why `for...of` is the right loop for values and `for...in` is not: `for...in` loops over enumerable property **names**, including inherited ones, and on an array it gives the indexes as strings.',
        'A **generator** is a function written with `function*` that you can pause. Calling it does not run the body; it returns an iterator. Each time you call `next()`, the body runs until the next `yield`, hands out that value and pauses, remembering exactly where it was and what its local variables held. That makes it easy to write lazy sequences, ones that compute a value only when asked, including infinite ones, because nothing is computed ahead of time. You will meet generators directly less often than async functions, but async functions are built on the same idea of pausing and resuming.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'generators.js',
          code: `function* naturals() {
  let n = 1;
  while (true) yield n++;            // infinite, but only computed on demand
}

function* take(count, iterable) {
  let i = 0;
  for (const value of iterable) {
    if (i++ >= count) return;
    yield value;
  }
}

console.log([...take(3, naturals())]);   // [1, 2, 3]

const range = {
  from: 1, to: 3,
  [Symbol.iterator]() {
    let n = this.from; const end = this.to;
    return { next: () => (n <= end ? { value: n++, done: false } : { value: undefined, done: true }) };
  },
};
console.log([...range]);                  // [1, 2, 3]`,
        },
      ],
      walkthrough: {
        title: 'How `take(2, naturals())` runs',
        steps: [
          'Calling `naturals()` runs no code. It returns a paused generator object.',
          '`take(2, ...)` is also paused until something asks for its first value, which the spread does.',
          '`take` starts its `for...of`, which calls `next()` on the `naturals` generator. The body runs, hits `yield n++` and hands out 1, then pauses with `n` now 2.',
          '`take` receives 1, checks its counter and yields 1 to the spread.',
          'The spread asks again. `take` resumes, asks `naturals` for the next value, gets 2 and yields it.',
          'On the next resume, the counter reaches 2, so `take` returns. The generator reports `done: true`, the spread stops, and `naturals` is never asked for a third value.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Modern JavaScript Tutorial](https://javascript.info/) has chapters on arrays, array methods, iterables, Map and Set, destructuring and generators. The [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) lists every array method, and episode 19 of the [Namaste JavaScript playlist](https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP) covers `map`, `filter` and `reduce`. Check yourself against the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts), which includes higher-order functions and iterators.',
      ],
    },
  ],
  takeaways: [
    '`map`, `filter` and `reduce` return new values; `push`, `splice`, `sort` and `reverse` mutate.',
    '`sort()` without a comparator sorts as strings; pass `(a, b) => a - b` for numbers.',
    'Spread and `Object.assign` copy shallowly, so nested objects stay shared.',
    'Use a `Map` for arbitrary keys, a `Set` for uniqueness, and objects for records with fixed fields.',
    'Anything iterable works with `for...of`, spread and destructuring through `Symbol.iterator`.',
    'A generator pauses at `yield`, so it can produce values lazily, even infinitely.',
  ],
  recall: [
    {
      prompt: 'Which common array methods mutate the array?',
      answer: '`push`, `pop`, `shift`, `unshift`, `splice`, `sort` and `reverse`. The `map`, `filter`, `slice` and `concat` methods return new arrays.',
    },
    {
      prompt: 'Why does `["1", "2", "3"].map(parseInt)` give `[1, NaN, NaN]`?',
      answer: '`map` passes the index as a second argument, and `parseInt` reads it as a radix, so only the first element parses correctly.',
    },
    {
      prompt: 'What is the difference between `for...of` and `for...in`?',
      answer: '`for...of` loops over the values of an iterable. `for...in` loops over enumerable property names, including inherited ones.',
    },
    {
      prompt: 'What does `yield` do inside a generator?',
      answer: 'It hands out a value and pauses the function, which resumes from the same place and with the same local variables on the next call to `next()`.',
    },
  ],
  exercises: [
    {
      title: 'Group, copy safely and make a lazy sequence',
      prompt:
        'Write `groupBy(items, keyFn)` using `reduce`, returning an object of arrays. Fix `addItem` so it no longer mutates the array that is passed in. Then write a generator `evens()` that yields 0, 2, 4 and so on forever, and use a `take` helper to read the first five values.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `function groupBy(items, keyFn) {
  // your code
}

function addItem(list, item) {
  list.push(item);          // bug: mutates the caller's array
  return list;
}

function* evens() {
  // your code
}

console.log(groupBy(['apple', 'avocado', 'banana'], (s) => s[0]));
// { a: ['apple', 'avocado'], b: ['banana'] }`,
      },
      hints: [
        'For groupBy, the reduce accumulator is an object, and each step appends to the array at that key.',
        'Return a new array with spread instead of pushing onto the one you were given.',
        'A generator with an infinite loop is safe because it only runs when next() is called.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `function groupBy(items, keyFn) {
  return items.reduce((groups, item) => {
    const key = keyFn(item);
    (groups[key] ??= []).push(item);
    return groups;
  }, {});
}

function addItem(list, item) {
  return [...list, item];
}

function* evens() {
  let n = 0;
  while (true) {
    yield n;
    n += 2;
  }
}

function* take(count, iterable) {
  let i = 0;
  for (const value of iterable) {
    if (i++ >= count) return;
    yield value;
  }
}
console.log([...take(5, evens())]);   // [0, 2, 4, 6, 8]`,
        },
      ],
      explanation:
        'The reducer mutates only its own accumulator, which is safe, while `addItem` must not touch its argument. The generator stays lazy, so an infinite loop is fine.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that renders a filtered, sorted and grouped list from sample data, with a generator-powered pager, and a React-style state update that never mutates.',
    minutes: 35,
    steps: [
      'Create `arrays.html` with a list of 20 sample orders. Render only the paid ones sorted by total descending, using `filter`, `map` and a copied `sort`. Confirm the original array is unchanged.',
      'Add `groupBy` with `reduce` and render the groups with a count, using a `Map` instead of an object for one version and compare the output order and keys.',
      'Write a generator `pages(items, size)` that yields one page at a time, and wire a Next button to call `next()`. Disable the button when `done` is true.',
      'Keep the list in a variable and write `addItem`, `removeItem` and `updateItem` helpers that return new arrays. Log `before === after` for each to prove the reference changes.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this log?',
      ['[1, 10, 9]', '[1, 9, 10]', '[10, 9, 1]', '[9, 10, 1]'],
      0,
      'Without a comparator, `sort` converts elements to strings and compares them, so `"1"` comes before `"10"`, which comes before `"9"`.',
      `console.log([10, 9, 1].sort());`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['[1, NaN, NaN]', '[1, 2, 3]', '[NaN, NaN, NaN]', '[0, 1, 2]'],
      0,
      '`map` calls `parseInt(value, index, array)`, so the index is read as a radix. Radix 1 is invalid, and radix 2 cannot read the digit 3, so two results are `NaN`.',
      `console.log(['1', '2', '3'].map(parseInt));`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['3', '4', '2', '1'],
      0,
      'A `Set` keeps unique values by strict equality. The number 1 and the string "1" are different, so the set holds 1, "1" and 2.',
      `console.log(new Set([1, '1', 1, 2]).size);`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['[1, 2]', '[1, 2, 3]', '[3]', '[]'],
      0,
      'Spread keeps only the yielded values. The value after `return` is reported with `done: true` and is ignored by spread and `for...of`.',
      `function* g() { yield 1; yield 2; return 3; }\nconsole.log([...g()]);`,
    ),
    q(
      'Spot the bug',
      'After clicking Add, the component does not re-render even though the list changed. What is the cause?',
      [
        'push mutated the array, so the reference is unchanged',
        'Arrays cannot be stored in state',
        'The spread syntax is missing from setTodos',
        'The list needs to be a Set',
      ],
      0,
      'React compares references to detect a change. `push` mutates the same array and returns the same reference, so no update is seen. Create a new array with spread.',
      `function add(todo) {\n  todos.push(todo);\n  setTodos(todos);\n}`,
    ),
    q(
      undefined,
      'Which loop gives you the values of an array in order?',
      ['`for...of`', '`for...in`', '`while (key in array)`', '`Object.keys`'],
      0,
      '`for...of` uses the iteration protocol and yields values. `for...in` yields property names as strings, including inherited ones.',
    ),
  ],
};
