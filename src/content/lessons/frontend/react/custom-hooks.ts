import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const customHooks: LessonSource = {
  id: 'react-custom-hooks',
  title: 'Custom hooks, refs and external stores',
  level: 'Intermediate',
  summary:
    'Why hooks have rules, how to extract reusable logic into your own hooks, what `useRef` is for, and how `useSyncExternalStore` connects a component to data that lives outside React.',
  objectives: [
    'State the rules of hooks and explain why they exist',
    'Write custom hooks that share logic, not state, with a clear and small interface',
    'Use `useRef` correctly and subscribe to an external store with `useSyncExternalStore`',
  ],
  sections: [
    {
      heading: 'Why hooks have rules',
      paragraphs: [
        'Hooks such as `useState` and `useEffect` give a function component memory. React has no names to go by: when your component calls `useState` twice, React tells the two calls apart **only by the order in which they happen**, storing each result in a list attached to that component. That is the reason for the two rules. **Call hooks only at the top level**, never inside conditions, loops or nested functions, because a call that is sometimes skipped shifts every later hook onto the wrong slot. And **call hooks only from React functions**, components and other hooks, so React knows which component\'s list to use.',
        'The linter rule `react-hooks/rules-of-hooks` enforces both, and the usual cause of a violation is an early return placed before a hook. If a condition decides whether you need a hook, put the condition **inside** the hook, or split the work into two components, one of which calls the hook only when needed. These rules are not a style preference. Breaking them produces state attached to the wrong variable, which is one of the hardest bugs to read.',
      ],
    },
    {
      heading: 'Custom hooks share logic, not state',
      paragraphs: [
        'When two components need the same combination of state and effects, copying it is wrong and a shared component is often too much. A **custom hook** is the answer: an ordinary function whose name starts with `use` and which calls other hooks. It is how you extract and name a piece of behaviour: `useOnlineStatus`, `useLocalStorage`, `useDebounce`, `useMediaQuery`. The name matters, because the `use` prefix is what tells the linter to apply the rules of hooks inside it.',
        'The crucial detail is that a custom hook shares **logic**, not **state**. Every component that calls `useLocalStorage("theme")` gets its **own** independent state, the same as if the code had been written inline. Two components do not see each other\'s values unless they read the same external source, such as `localStorage` itself or a store. If you want shared state, lift it up or use context or a store. If you want shared behaviour, write a hook.',
        'Keep hooks **small and honest**. Return what callers need in a simple shape: a tuple like `useState` when there is a value and a setter, an object when there are several values. Take arguments for what varies. Do not extract a hook for a single line, and do not wrap lifecycle in a hook named after when it runs, such as `useMount`, because it hides the dependencies. A good hook has a name that describes what it provides, not when it runs, and you can test it in isolation with the `renderHook` helper from Testing Library.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'hooks.ts',
          code: `import { useEffect, useState } from 'react';

export function useDebounce<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;                                  // corrupt data or storage disabled
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // quota or privacy mode: the value just will not persist
    }
  }, [key, value]);

  return [value, setValue] as const;
}

// In a component:
// const [theme, setTheme] = useLocalStorage('theme', 'light');
// const search = useDebounce(query, 300);`,
        },
      ],
    },
    {
      heading: 'useRef: a box React does not watch',
      paragraphs: [
        '`useRef(initial)` returns an object `{ current: initial }` that **stays the same object across renders** and, unlike state, **changing `current` does not cause a re-render**. That makes it the right place for two kinds of value. The first is a **DOM element**: pass the ref to an element\'s `ref` attribute and React sets `current` to the node after it commits, so you can call `input.current.focus()` or measure it. The second is **any value that must persist between renders but does not affect the screen**: a timer id, a previous value, an `AbortController`, a flag like "has this already run".',
        'The rule is that **you should not read or write `ref.current` during rendering**, except to set it up on first use. Rendering must be pure, and a ref is a mutable box. Read and write refs inside event handlers and effects. If a value affects what is displayed, it belongs in state, since a change to a ref will not update the screen. Related is `useId`, which generates a stable unique id for linking a `label` to an `input` without clashing across the page or between server and client.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'refs.tsx',
          code: `import { useEffect, useId, useRef, useState } from 'react';

function SearchField() {
  const inputRef = useRef<HTMLInputElement>(null);     // DOM element, null until committed
  const id = useId();                                  // unique, stable, SSR-safe

  useEffect(() => {
    inputRef.current?.focus();                         // read refs in effects and handlers
  }, []);

  return (
    <>
      <label htmlFor={id}>Search</label>
      <input id={id} ref={inputRef} />
    </>
  );
}

function Stopwatch() {
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);   // persists, does not re-render

  function start() {
    if (timer.current !== null) return;
    timer.current = setInterval(() => setElapsed((n) => n + 1), 1000);
  }
  function stop() {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }
  useEffect(() => stop, []);                           // clean up on unmount
  return <button type="button" onClick={start}>Start ({elapsed}s)</button>;
}`,
        },
      ],
    },
    {
      heading: 'Subscribing to external stores',
      paragraphs: [
        'Some data does not live in React at all: the browser\'s online status, the window size, `matchMedia`, a global store, the URL. Reading such a value during render, and re-rendering when it changes, is easy to get subtly wrong, particularly with concurrent rendering, where a render can pause and the external value can change in the middle, so that different parts of the screen show different values. This is called **tearing**. **`useSyncExternalStore`** is React\'s tool for it, and libraries like Redux and Zustand use it under the hood.',
        'You give it two functions. **`subscribe(callback)`** registers `callback` with the external source and returns an unsubscribe function. **`getSnapshot()`** returns the current value, and it must return the **same value** (the same reference) if nothing changed, or React will loop forever. Whenever the source calls the callback, React calls `getSnapshot` again and re-renders if the result differs. A third function, `getServerSnapshot`, supplies a value during server rendering. Wrapped in a custom hook, a browser feature becomes a one-line dependency of any component.',
      ],
      walkthrough: {
        title: 'How useSyncExternalStore keeps a component in step',
        steps: [
          'A component calls `useOnlineStatus()`, which calls `useSyncExternalStore(subscribe, getSnapshot)`.',
          'During rendering, React calls `getSnapshot()` and reads `navigator.onLine`, say `true`, and renders with that value.',
          'After committing, React calls `subscribe`, which adds `online` and `offline` listeners to `window` and remembers the returned unsubscribe function.',
          'The user\'s network drops. The browser fires `offline`, and the listener calls the callback React supplied.',
          'React calls `getSnapshot()` again. It now returns `false`, which differs from the stored `true`, so the component re-renders with `false`.',
          'When the component unmounts, React calls the unsubscribe function, which removes the listeners, so nothing leaks.',
        ],
      },
      code: [
        {
          lang: 'tsx',
          file: 'useOnlineStatus.ts',
          code: `import { useSyncExternalStore } from 'react';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

const getSnapshot = () => navigator.onLine;            // a primitive: stable when unchanged
const getServerSnapshot = () => true;                  // there is no navigator on the server

export function useOnlineStatus() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// A tiny store you can subscribe to the same way
let count = 0;
const listeners = new Set<() => void>();
export const counterStore = {
  subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); },
  getSnapshot: () => count,
  increment() { count += 1; listeners.forEach((l) => l()); },
};`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'getSnapshot must be stable',
        body: 'If `getSnapshot` returns a new object or array each call, such as `() => ({ width: window.innerWidth })`, React sees a change on every check and loops. Return a primitive, or cache the object and replace it only when the data changes.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs cover this in [Reusing logic with custom hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) and the [useSyncExternalStore reference](https://react.dev/reference/react/useSyncExternalStore). The [React TypeScript guide](https://react.dev/learn/typescript) shows how to type hooks and refs, and the [React TypeScript cheatsheets](https://github.com/typescript-cheatsheets/react) have patterns for generic hooks. [Overreacted](https://overreacted.io/) explains why hooks work the way they do.',
      ],
    },
  ],
  takeaways: [
    'React matches hooks by call order, so call them at the top level and only from components or hooks.',
    'A custom hook is a function starting with `use` that shares logic, not state.',
    'Every call of a custom hook creates its own independent state.',
    '`useRef` holds a mutable value or DOM node without causing renders; do not read it during render.',
    '`useId` gives stable unique ids for label and input pairs.',
    '`useSyncExternalStore(subscribe, getSnapshot)` reads external data safely; `getSnapshot` must be stable.',
  ],
  recall: [
    {
      prompt: 'Why must hooks be called in the same order every render?',
      answer: 'React identifies each hook call by its position in the call order for that component, so skipping one shifts the rest onto the wrong state.',
    },
    {
      prompt: 'Do two components that call the same custom hook share state?',
      answer: 'No. Each call has its own state. The hook shares logic. Shared state needs lifting, context or an external store.',
    },
    {
      prompt: 'What are the two main uses of `useRef`?',
      answer: 'Holding a DOM element reference, and holding a value that persists between renders without triggering a re-render, such as a timer id.',
    },
    {
      prompt: 'What must `getSnapshot` do for `useSyncExternalStore` to work?',
      answer: 'Return the same value (the same reference) while the underlying data has not changed, otherwise React loops.',
    },
  ],
  exercises: [
    {
      title: 'Write three hooks',
      prompt:
        'Write `useMediaQuery(query)` using `useSyncExternalStore` and `window.matchMedia`, `usePrevious(value)` using a ref and an effect, and `useToggle(initial)` that returns the value and a stable toggle function. Then find the rules-of-hooks violation in the component at the bottom and fix it.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function useMediaQuery(query: string): boolean { /* your code */ return false; }
function usePrevious<T>(value: T): T | undefined { /* your code */ return undefined; }
function useToggle(initial = false) { /* your code */ }

function Panel({ user }: { user: User | null }) {
  if (!user) return <p>Sign in</p>;
  const [open, setOpen] = useState(false);       // problem
  return <button onClick={() => setOpen(!open)}>{user.name}</button>;
}`,
      },
      hints: [
        'matchMedia returns a MediaQueryList you can add and remove a change listener on.',
        'usePrevious stores the value in a ref after render, so the next render can read the old one.',
        'A stable toggle function can use the updater form of the setter and useCallback.',
        'The early return in Panel happens before a hook call on some renders.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((callback: () => void) => {
    const mql = window.matchMedia(query);
    mql.addEventListener('change', callback);
    return () => mql.removeEventListener('change', callback);
  }, [query]);
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,         // a boolean: stable when unchanged
    () => false,                                    // server value
  );
}

function usePrevious<T>(value: T): T | undefined {
  const ref = useRef<T | undefined>(undefined);
  useEffect(() => { ref.current = value; });        // runs after render, so render sees the old value
  return ref.current;
}

function useToggle(initial = false) {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn((v) => !v), []);
  return [on, toggle] as const;
}

function Panel({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false);          // hook first, always called
  if (!user) return <p>Sign in</p>;                 // early return after all hooks
  return <button onClick={() => setOpen(!open)}>{user.name}</button>;
}`,
        },
      ],
      explanation:
        'The early return skipped a hook on some renders, which breaks the call order. Moving the hook above the return fixes it. The three new hooks each use one idea: a subscription, a ref written after render, and a stable updater.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small hooks library (useDebounce, useLocalStorage, useOnlineStatus, useMediaQuery) used in a demo app, with tests for two hooks and a proof that components using one hook have independent state.',
    minutes: 45,
    steps: [
      'Create the four hooks in a `hooks` folder with TypeScript types. Use them in a demo page: a debounced search, a theme saved in localStorage, an offline banner and a layout that changes at a media query.',
      'Show that two components calling `useLocalStorage("count")` have separate state in memory, even though they share a storage key. Then make them stay in sync by reading from the `storage` event with `useSyncExternalStore`.',
      'Break the rules of hooks on purpose with an early return before a hook. Read the lint error and the runtime behaviour, then fix it.',
      'Write tests for `useDebounce` and `useToggle` with `renderHook` from Testing Library, using fake timers for the debounce.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'React warns about hooks and state appears on the wrong variable after signing out. What is the cause?',
      [
        'A hook sits after a conditional early return',
        'The useState hook cannot hold a boolean value',
        'The button element needs a type attribute set',
        'The user prop has to be declared as a string',
      ],
      0,
      'Hooks are matched by call order. A return before the hook skips it on some renders, which shifts later hooks onto the wrong slots. Move all hooks above any early return.',
      `function Panel({ user }) {\n  if (!user) return <p>Sign in</p>;\n  const [open, setOpen] = useState(false);\n  return <button>{user.name}</button>;\n}`,
    ),
    q(
      undefined,
      'Two components both call `useLocalStorage("theme")`. How is their state related?',
      [
        'Each has its own independent state',
        'They share one state automatically',
        'The second overwrites the first on every render',
        'They share state only when mounted together',
      ],
      0,
      'A custom hook shares logic, not state. Each call creates its own state, and they only agree if they both read from the same external source.',
    ),
    q(
      undefined,
      'You change `ref.current` inside an event handler. What happens on screen?',
      [
        'Nothing is re-rendered',
        'The component re-renders at once',
        'Every child re-renders',
        'The page reloads',
      ],
      0,
      'Changing a ref does not notify React. A value that must change what is displayed belongs in state instead.',
    ),
    q(
      'Spot the bug',
      'The component freezes the browser with an endless render loop. What is wrong with this snapshot function?',
      [
        'It returns a new object each time it is called',
        'It reads the window size',
        'It is declared with an arrow function',
        'It has no server snapshot',
      ],
      0,
      'React compares successive snapshots and a fresh object always differs, so it keeps re-rendering. Return a primitive or a cached value that changes only when the data does.',
      `const getSnapshot = () => ({ width: window.innerWidth });\nconst size = useSyncExternalStore(subscribe, getSnapshot);`,
    ),
    q(
      undefined,
      'What is the purpose of the `use` prefix in a custom hook name?',
      [
        'It tells the linter to apply the hook rules',
        'It makes the function run noticeably faster',
        'It registers the hook globally with React',
        'It is a naming rule required by the browser',
      ],
      0,
      'The prefix is a convention that tools rely on. The linter checks hook rules inside functions that start with `use`, and in components.',
    ),
    q(
      'Which is better',
      'You need a timer id that must survive re-renders but never affects the displayed output. Where should it live?',
      [
        'In a ref',
        'In state',
        'In a module-level variable',
        'In a prop',
      ],
      0,
      'A ref persists across renders without causing new ones. State would cause pointless re-renders, and a module variable would be shared by every instance.',
    ),
  ],
};
