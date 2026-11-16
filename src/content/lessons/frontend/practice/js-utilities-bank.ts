import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const jsUtilitiesBank: LessonSource = {
  id: 'practice-js-utilities',
  title: 'Practice set 1: JavaScript utility functions',
  level: 'Advanced',
  summary:
    'Eight classic utility questions (flatten, deep equal, event emitter, LRU cache, pipe, groupBy and chunk, get by path, classNames), each with a starter, hints, a tested solution and the follow-ups interviewers ask. Meant to be timed and repeated.',
  objectives: [
    'Solve each problem from a blank file in under fifteen minutes, with test cases written first',
    'State the complexity and the edge cases of every solution without prompting',
    'Answer the usual follow-ups: cycles, mutation, large inputs, typing and what the standard library already offers',
  ],
  sections: [
    {
      heading: 'How to use this problem set',
      paragraphs: [
        'These questions are the ones that appear again and again in frontend interviews, because each takes about fifteen minutes and each exposes a specific skill: recursion, equality, a data structure, closures, string parsing. The value is not in reading the solutions. It is in **producing them yourself under time pressure**, then comparing. Use a strict routine. Read the problem, **ask the clarifying questions out loud** (what are the input types, what should happen on bad input, is mutation allowed), write **three or four test cases** in comments, set a **fifteen minute timer**, solve it, and only then open the hints and the solution.',
        'Treat each exercise as a loop of three passes. In pass one, **solve it any way that works**. In pass two, **read the solution** and note every difference: an edge case you missed, a simpler structure, a built-in you did not know. In pass three, **come back two days later and solve it again from a blank file**. A problem you can solve cold twice, a few days apart, is one you will solve calmly in an interview. Keep a log with the date, the time taken, and what you forgot, and spend your next session on the items with the most forgotten details.',
        'Know the platform, because naming it is part of a good answer. `Array.prototype.flat`, `structuredClone`, `Map` and `Set`, `Object.groupBy`, `Array.from` and `EventTarget` already exist in current browsers and runtimes. The interviewer asks you to write them to see that you understand how they work, and the best answer says "in production I would use the built-in, but here is how it behaves". Equally, know when a built-in is **not** enough: `structuredClone` cannot copy functions, `JSON.stringify` drops `undefined` and breaks on cycles, and `flat` has no depth-first generator form.',
        'For every solution, be ready to say three things: the **time and space complexity**, the **edge cases** you considered, and **how you would test it**. These three sentences turn a code dump into a senior answer. The follow-up questions are listed with each exercise, and the walkthrough below shows what a full spoken answer sounds like for one of them.',
      ],
      walkthrough: {
        title: 'A spoken answer for the LRU cache',
        steps: [
          'Clarify: "Capacity is a positive integer? `get` of a missing key returns undefined? Does `set` of an existing key count as a use? Should both operations be constant time?" The interviewer agrees to all four.',
          'Test cases in comments: capacity 2, set a, set b, get a, set c evicts b; setting an existing key refreshes it; capacity 1 evicts on every new key; get of a missing key returns undefined.',
          'Idea: a `Map` keeps insertion order, so the first key is the least recently used. To mark a key as used, delete it and set it again, which moves it to the end.',
          'Implement `get` (delete and re-set) and `set` (delete if present, evict the first key if full, then set). Say aloud that every operation is constant time on average.',
          'Walk the test cases by hand against the code, and catch that evicting must happen before inserting a new key, but not when the key already exists.',
          'Volunteer follow-ups: a doubly linked list plus a hash map is the textbook version and shows what `Map` does for you, a time-to-live needs timestamps, and a memory bound would count size and not entries.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Say the complexity every time',
        body: 'After every solution, state time and space complexity and the main edge case in one sentence each. It costs ten seconds and is the clearest sign of seniority in a coding round.',
      },
    },
    {
      heading: 'The edge-case checklist and the follow-up ladder',
      paragraphs: [
        'Most lost points in utility questions come from edge cases that were never mentioned, not from wrong algorithms. Run the same checklist on every problem before you call it finished. **Empty input**: an empty array, an empty string, no arguments. **Single element** and **duplicates**. **Invalid input**: a negative size, a non-function callback, `null` where an object is expected. **Mutation**: does the function change its argument, and should it? **Identity versus value**: are two equal objects the same object? **Special numbers**: `NaN`, `-0` and `Infinity`. **Size**: what happens with a million elements or a deeply nested structure, where recursion can overflow the stack?',
        'Interviewers usually follow a solution with a **ladder of extensions**, each a little harder. After you write `debounce` they ask for `cancel`, then `flush`, then a leading-edge option. After `deepEqual` they ask for cycles, then for Map and Set, then for typed arrays. After the LRU cache they ask for a time-to-live, then for a size limit in bytes, then for a thread-safe version. You do not need to have every extension memorised. You need to **say what you would change**, because naming the data structure or the flag that the extension needs shows that you understand the design: a WeakMap of seen pairs for cycles, a timestamp per entry for expiry, a running size total for the byte limit.',
        'Finally, practise **explaining while typing**. Say what each block is for, in plain words, before you write it: "this loop builds the output so that I never mutate the input", "I am deleting and re-inserting the key so that it moves to the end". Silence makes interviewers nervous, and narration lets them correct a wrong turn early. If you freeze, state the simplest brute-force approach and implement that; a working slow solution followed by an improvement is almost always better than a perfect idea that never reaches the editor.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'More of the same style live at [GreatFrontEnd JavaScript questions](https://www.greatfrontend.com/questions/formats/javascript) (some are paid), the free [front end interview handbook](https://www.frontendinterviewhandbook.com/) and the [33 JavaScript concepts](https://github.com/leonardomso/33-js-concepts) list. Use [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference) to check the behaviour of every built-in you mention.',
      ],
    },
  ],
  takeaways: [
    'Practise under a timer, with clarifying questions and test cases written before the code.',
    'Solve, compare, then solve again after two days; track what you forgot.',
    'Name the built-in and explain how it behaves, then show you can write it.',
    'For every answer, state complexity, edge cases and how you would test it.',
    'Prepare the standard follow-ups: cycles, mutation, large inputs, typing and TTL-style extensions.',
  ],
  recall: [
    {
      prompt: 'What is the three-pass routine for a practice problem?',
      answer: 'Solve it any way that works, read the solution and note every difference, then solve it again from a blank file two days later.',
    },
    {
      prompt: 'Which three things should every solution come with?',
      answer: 'Its time and space complexity, the edge cases considered and how you would test it.',
    },
    {
      prompt: 'How does a Map help build an LRU cache?',
      answer: 'It keeps insertion order, so the first key is the least recently used, and deleting and re-setting a key moves it to the most recent end.',
    },
    {
      prompt: 'Why can `JSON.stringify` not be used to deep clone or compare in general?',
      answer: 'It drops undefined and functions, turns dates into strings, ignores key order differences and throws on cycles.',
    },
  ],
  exercises: [
    {
      title: '1. flatten',
      prompt:
        'Write `flatten(input, depth = Infinity)` that flattens nested arrays up to `depth` levels without mutating the input. Test: `flatten([1,[2,[3,[4]]]])` gives `[1,2,3,4]`, `flatten([1,[2,[3]]], 1)` gives `[1,2,[3]]`. Follow-ups: very deep or very large arrays, holes, an iterative version.',
      starter: {
        lang: 'ts',
        file: 'flatten.ts',
        code: `export function flatten(input: unknown[], depth = Infinity): unknown[] {
  // your code
}`,
      },
      hints: [
        'Loop over the items; an item that is an array and has depth left is flattened, anything else is kept.',
        'Recurse with depth - 1.',
        'Pushing with spread can overflow the stack for huge arrays; a loop with a stack avoids it.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'flatten.ts',
          code: `export function flatten(input: unknown[], depth = Infinity): unknown[] {
  const out: unknown[] = [];
  for (const item of input) {
    if (Array.isArray(item) && depth > 0) {
      for (const inner of flatten(item, depth - 1)) out.push(inner);   // avoids spread limits on huge arrays
    } else {
      out.push(item);
    }
  }
  return out;
}`,
        },
      ],
      explanation:
        'Recursion mirrors the nesting, depth bounds it and a fresh output array means the input is never mutated. Time is linear in the total number of elements. The built-in `Array.prototype.flat(depth)` does this, and sparse-array holes are skipped by `flat` but kept here as items.',
    },
    {
      title: '2. deepEqual',
      prompt:
        'Write `deepEqual(a, b)` for primitives, arrays, plain objects and dates. `NaN` equals `NaN`, key order does not matter and different types are not equal. Follow-ups: cycles, Map and Set, symbol keys, `-0` versus `0`.',
      starter: {
        lang: 'ts',
        file: 'deepEqual.ts',
        code: `export function deepEqual(a: unknown, b: unknown): boolean {
  // your code
}`,
      },
      hints: [
        '`Object.is` handles primitives and NaN in one call.',
        'If either is not an object (or is null) and they were not identical, they differ.',
        'Compare prototypes, handle Date, then compare key counts and recurse over keys.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'deepEqual.ts',
          code: `export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;                        // same primitive or same reference; NaN equals NaN
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;   // array vs object, class vs plain
  if (a instanceof Date) return a.getTime() === (b as Date).getTime();
  const keysA = Reflect.ownKeys(a);
  const keysB = Reflect.ownKeys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      deepEqual((a as Record<PropertyKey, unknown>)[key], (b as Record<PropertyKey, unknown>)[key]),
  );
}`,
        },
      ],
      explanation:
        'Identity and NaN are settled first, then type and prototype, then key count and recursive comparison. It treats -0 and 0 as different because of `Object.is`, which you should mention as a decision. For cycles, pass a WeakMap of visited pairs; for Map and Set, compare entries.',
    },
    {
      title: '3. EventEmitter',
      prompt:
        'Implement an `EventEmitter` with `on(event, fn)` returning an unsubscribe function, `off`, `once` and `emit(event, ...args)`. A listener removed during an emit must not break the loop. Follow-ups: error in a listener, listener order, memory leaks, typing events.',
      starter: {
        lang: 'ts',
        file: 'emitter.ts',
        code: `type Listener = (...args: any[]) => void;

export class EventEmitter {
  // your code
}`,
      },
      hints: [
        'A Map from event name to a Set of listeners keeps add and remove cheap.',
        '`once` can wrap the listener in a function that removes itself first.',
        'Iterate over a copy of the listeners during emit.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'emitter.ts',
          code: `type Listener = (...args: any[]) => void;

export class EventEmitter {
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, fn: Listener): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return () => this.off(event, fn);
  }

  off(event: string, fn: Listener): void {
    this.listeners.get(event)?.delete(fn);
  }

  once(event: string, fn: Listener): () => void {
    const wrapper: Listener = (...args) => {
      this.off(event, wrapper);          // remove first so a re-entrant emit cannot call it twice
      fn(...args);
    };
    return this.on(event, wrapper);
  }

  emit(event: string, ...args: unknown[]): boolean {
    const current = this.listeners.get(event);
    if (!current || current.size === 0) return false;
    for (const fn of [...current]) fn(...args);   // copy: listeners may unsubscribe while we iterate
    return true;
  }
}`,
        },
      ],
      explanation:
        'A Set avoids duplicate registration and makes removal constant time, the returned cleanup function suits effects, and iterating over a copy makes removal during emit safe. A throwing listener stops the rest here; say whether you would catch per listener and rethrow later.',
    },
    {
      title: '4. LRU cache',
      prompt:
        'Implement `LRUCache<K, V>` with `get(key)` and `set(key, value)`, both constant time, evicting the least recently used entry when capacity is exceeded. Follow-ups: doubly linked list version, time-to-live, size by bytes.',
      starter: {
        lang: 'ts',
        file: 'lru.ts',
        code: `export class LRUCache<K, V> {
  constructor(private capacity: number) {}
  get(key: K): V | undefined {
    // your code
  }
  set(key: K, value: V): void {
    // your code
  }
}`,
      },
      hints: [
        'A Map iterates in insertion order.',
        'To mark a key as used, delete it and set it again.',
        'Evict `map.keys().next().value` when full and the key is new.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'lru.ts',
          code: `export class LRUCache<K, V> {
  private map = new Map<K, V>();

  constructor(private capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity must be a positive integer');
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value);              // now the most recently used
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    else if (this.map.size >= this.capacity) this.map.delete(this.map.keys().next().value as K);
    this.map.set(key, value);
  }
}`,
        },
      ],
      explanation:
        'Insertion order of a Map doubles as recency order, so get and set are constant time on average. Evict only for a new key, otherwise an update would remove an unrelated entry.',
    },
    {
      title: '5. pipe and compose',
      prompt:
        'Write `pipe(...fns)` that returns a function applying the functions left to right, and `compose(...fns)` right to left. With no functions it returns its input. Follow-ups: async functions, typing a chain of different types.',
      starter: {
        lang: 'ts',
        file: 'pipe.ts',
        code: `export const pipe = <T>(...fns: Array<(value: T) => T>) => (input: T): T => {
  // your code
};

export const compose = <T>(...fns: Array<(value: T) => T>) => (input: T): T => {
  // your code
};`,
      },
      hints: [
        '`reduce` threads the value through each function.',
        '`reduceRight` runs the list from the end.',
        'The initial value of the reduce is the input, which also handles an empty list.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'pipe.ts',
          code: `export const pipe =
  <T>(...fns: Array<(value: T) => T>) =>
  (input: T): T =>
    fns.reduce((acc, fn) => fn(acc), input);

export const compose =
  <T>(...fns: Array<(value: T) => T>) =>
  (input: T): T =>
    fns.reduceRight((acc, fn) => fn(acc), input);`,
        },
      ],
      explanation:
        'Reduce with the input as the starting accumulator makes the empty case free. For async steps use `await` inside an async reduce loop, and for mixed types, overloads or a typed tuple are needed.',
    },
    {
      title: '6. groupBy and chunk',
      prompt:
        'Write `groupBy(items, keyFn)` returning an object of arrays by key, and `chunk(items, size)` splitting an array into pieces of at most `size`. `chunk` must reject a size that is not a positive integer. Follow-ups: `Object.groupBy`, keys that are objects, last chunk shorter.',
      starter: {
        lang: 'ts',
        file: 'collections.ts',
        code: `export function groupBy<T, K extends PropertyKey>(items: T[], key: (item: T) => K): Record<K, T[]> {
  // your code
}

export function chunk<T>(items: T[], size: number): T[][] {
  // your code
}`,
      },
      hints: [
        'The nullish assignment `??=` creates the bucket on first use.',
        'chunk steps through the array by size and slices.',
        'Throw a RangeError for size below one or not an integer.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'collections.ts',
          code: `export function groupBy<T, K extends PropertyKey>(items: T[], key: (item: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of items) (out[key(item)] ??= []).push(item);
  return out;
}

export function chunk<T>(items: T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('size must be a positive integer');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}`,
        },
      ],
      explanation:
        'One pass and linear time for each. Validating the size avoids an infinite loop for zero. A Map is the right result when keys are not strings or symbols, and Object.groupBy gives the same result where available.',
    },
    {
      title: '7. get by path',
      prompt:
        'Write `get(obj, path, fallback)` that reads a nested value by a path like `"a.b[0].c"`, returning the fallback when any step is missing or the value is `undefined`. Follow-ups: keys containing dots, arrays of path segments, `set`.',
      starter: {
        lang: 'ts',
        file: 'get.ts',
        code: `export function get(obj: unknown, path: string, fallback?: unknown): unknown {
  // your code
}`,
      },
      hints: [
        'Turn brackets into dots, then split on dots and drop empty parts.',
        'Walk the parts; stop when the current value is null or undefined.',
        'A value of null found at the end is a real value; only undefined uses the fallback.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'get.ts',
          code: `export function get(obj: unknown, path: string, fallback?: unknown): unknown {
  const parts = path.replace(/\\[(\\w+)\\]/g, '.$1').split('.').filter(Boolean);
  let current: any = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}`,
        },
      ],
      explanation:
        'Normalising the path first keeps the walk simple. Checking for null or undefined before each step prevents a TypeError, and returning the fallback only for undefined preserves legitimate null and falsy values.',
    },
    {
      title: '8. classNames',
      prompt:
        'Write `classNames(...args)` accepting strings, numbers, arrays (nested) and objects whose truthy keys are included. Falsy values are ignored and the result is space-separated. Test: `classNames("a", {b: true, c: false}, ["d", ["e"]], null)` gives `"a b d e"`.',
      starter: {
        lang: 'ts',
        file: 'classNames.ts',
        code: `type Arg = string | number | false | null | undefined | Arg[] | Record<string, unknown>;

export function classNames(...args: Arg[]): string {
  // your code
}`,
      },
      hints: [
        'Skip any falsy argument first.',
        'Recurse into arrays and join the result if it is not empty.',
        'For objects, include a key when its value is truthy.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'classNames.ts',
          code: `type Arg = string | number | false | null | undefined | Arg[] | Record<string, unknown>;

export function classNames(...args: Arg[]): string {
  const out: string[] = [];
  for (const arg of args) {
    if (!arg) continue;
    if (typeof arg === 'string' || typeof arg === 'number') out.push(String(arg));
    else if (Array.isArray(arg)) {
      const inner = classNames(...arg);
      if (inner) out.push(inner);
    } else {
      for (const [key, value] of Object.entries(arg)) if (value) out.push(key);
    }
  }
  return out.join(' ');
}`,
        },
      ],
      explanation:
        'A single pass with recursion for arrays covers all cases. Joining at the end avoids stray spaces, and skipping empty inner results keeps nested empties out of the output. Say that zero is ignored as falsy, which matches the popular library.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'All eight problems solved from a blank file with tests, timed, and re-solved two days later, with a log of what you forgot.',
    minutes: 180,
    steps: [
      'Create a repository with Vitest. For each problem write three or four test cases first, then solve it against a fifteen minute timer, without looking at the solution.',
      'Compare with the solution, note every difference, and add a test for each edge case you missed.',
      'Two days later re-solve every problem cold. Record the time and anything you forgot in a table.',
      'Pick your three weakest and write the follow-up extensions: cycles in deepEqual, time-to-live in the LRU cache, and typed events in the emitter.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does a Map work well for an LRU cache?',
      [
        'It remembers insertion order',
        'It sorts the keys alphabetically on every insert',
        'It automatically limits its own size to a fixed capacity',
        'It copies values on every read for safety reasons',
      ],
      0,
      'Insertion order doubles as recency order, so the oldest key is first and re-inserting a key makes it the most recent.',
    ),
    q(
      undefined,
      'Which value must `deepEqual(NaN, NaN)` return, and why does Object.is help?',
      [
        'True, since Object.is treats them as the same',
        'False, since NaN is never equal to itself',
        'It throws a TypeError for numbers that are not valid',
        'Undefined, because the inputs are not objects at all',
      ],
      0,
      'Object.is treats NaN as equal to NaN, which matches the usual expectation for deep equality helpers.',
    ),
    q(
      'Spot the bug',
      'This emitter sometimes skips a listener. What is the cause?',
      [
        'It iterates the live set while listeners unsubscribe',
        'It stores listeners in a Map keyed by event',
        'It returns a boolean from emit',
        'It spreads args into each listener',
      ],
      0,
      'Removing items from a Set during iteration can skip entries. Iterate over a copy so that changes apply to the next emit.',
      `emit(event: string, ...args: unknown[]) {\n  for (const fn of this.listeners.get(event) ?? []) fn(...args);   // a once() listener removes itself here\n}`,
    ),
    q(
      undefined,
      'Why must `chunk` validate the size argument?',
      [
        'A zero size would loop forever',
        'Arrays cannot be sliced with positive numbers',
        'The size changes the order of the items',
        'Slice throws for sizes above two',
      ],
      0,
      'With a size of zero the loop index never advances, so it never ends. Reject sizes that are not positive integers.',
    ),
    q(
      'Which is better',
      'You are asked to implement flatten in an interview. What is the strongest answer?',
      [
        'Write it, then name Array.flat and its behaviour',
        'Say you would only ever use Array.flat',
        'Write it with JSON.stringify and a regular expression',
        'Refuse because built-ins already exist for it',
      ],
      0,
      'Show that you can write it and that you know the built-in and how it behaves. That combination shows understanding and good judgement.',
    ),
    q(
      undefined,
      'In `get(obj, path, fallback)`, when should the fallback be returned?',
      [
        'When the result is undefined',
        'Whenever the final value is falsy, including 0',
        'Whenever the final value is null or an empty string',
        'Only when the path string is empty',
      ],
      0,
      'Only a missing value is undefined. Zero, empty strings and null can be real values that callers expect to receive.',
    ),
  ],
};
