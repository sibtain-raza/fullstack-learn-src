import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const reactPerformance: LessonSource = {
  id: 'react-performance',
  title: 'React performance: measure, restructure, then memoise',
  level: 'Advanced',
  summary:
    'How to find real rendering problems with the Profiler, the structural fixes that remove most of them for free, when `memo`, `useMemo` and `useCallback` actually help, and what the React Compiler changes.',
  objectives: [
    'Profile a slow interaction and identify what rendered and why',
    'Apply structural fixes (move state down, lift content up) before reaching for memoisation',
    'Use `memo`, `useMemo`, `useCallback`, `lazy` and virtualisation where they pay off, and explain what the React Compiler does',
  ],
  sections: [
    {
      heading: 'Measure before you change anything',
      paragraphs: [
        'React is fast by default, and most components never need tuning. Re-rendering a component means calling a function and comparing some objects, which takes microseconds. Performance problems show up when you render **thousands of elements**, run **expensive calculations** in render, or **render far more than necessary** because a high-up state change re-renders a large subtree on every keystroke. The first rule of performance work is to find out which of these you actually have.',
        'The tool is the **React DevTools Profiler**. Record an interaction, such as typing in a field, and it shows every component that rendered, how long each took and, with "record why each component rendered" enabled, the reason: props changed, state changed, parent rendered. The "highlight updates when components render" option draws a flash around each component that renders, which makes a state held too high in the tree obvious. Combine it with the browser Performance panel, which shows whether the time went into scripting, layout or paint, since not every slow interaction is a React problem.',
        'Test in a **production build** with throttled CPU, as development mode is much slower because of the extra checks. And be disciplined: change one thing, measure again, keep it only if it helped. Memoising everything "just in case" adds complexity and memory use and often makes no measurable difference.',
      ],
    },
    {
      heading: 'Structural fixes first',
      paragraphs: [
        'The cheapest and best fixes change **where** things live, not how they are cached. **Move state down.** If a piece of state is only used by one small component, such as the text of a search box, keep it in that component instead of in a parent that renders a big table. Then typing re-renders only the search box. **Lift content up** (the composition idea from the last lesson): a component that holds fast-changing state can receive its heavy, unchanging parts as `children`. When the state changes, the wrapper re-renders but the `children` elements were created by the parent that did not re-render, so React reuses them.',
        'The other structural fixes: do **less work in render**, so calculate cheap derived values inline but avoid sorting or filtering a huge array on every render when only the filter changes, and **avoid defining components inside other components**. A component declared inside another is a brand new function on every render, so React treats it as a different type and remounts it, losing its state and DOM. Declare components at the top level of the module. Make sure list items have **stable keys**, and **render fewer things**: paginate, collapse hidden sections, or virtualise.',
        'For long lists, **virtualisation** (windowing) renders only the rows visible in the viewport plus a small buffer, regardless of the list length. A library such as TanStack Virtual does the measuring and positioning, so a list of ten thousand rows costs about as much as twenty. It is the single biggest win for big tables and feeds, and no amount of memoisation will match it.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'structure.tsx',
          code: `// Slow: typing re-renders the whole table, because the state lives in the parent
function Page() {
  const [query, setQuery] = useState('');
  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <HugeTable />                                  {/* re-renders on every keystroke */}
    </>
  );
}

// Fast: move the state down so only the input re-renders
function SearchBox() {
  const [query, setQuery] = useState('');
  return <input value={query} onChange={(e) => setQuery(e.target.value)} />;
}
function PageFast() {
  return <><SearchBox /><HugeTable /></>;
}

// Or lift the content up: the table is created by a parent that does not re-render
function Searchable({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState('');
  return <><input value={query} onChange={(e) => setQuery(e.target.value)} />{children}</>;
}
// <Searchable><HugeTable /></Searchable>

// Bug: a component defined inside another remounts on every render and loses its state
function Parent() {
  function Row() { return <input />; }               // new component type each render
  return <Row />;
}`,
        },
      ],
    },
    {
      heading: 'memo, useMemo and useCallback',
      paragraphs: [
        'When structure is not enough, memoisation lets React **skip work**. **`memo(Component)`** wraps a component so that it re-renders only when its props have changed, compared **shallowly**, value by value. **`useMemo(fn, deps)`** caches the result of a calculation until its dependencies change. **`useCallback(fn, deps)`** caches a function so that its identity stays the same, which is the same as `useMemo(() => fn, deps)`. They are all about **reference equality**.',
        'That last point is why they are often useless when used alone. `memo` compares props by reference: if the parent passes an inline object, array or arrow function, `style={{ color }}`, `items={[a, b]}` or `onClick={() => ...}`, then every render creates a new one, the props always "changed", and `memo` skips nothing. Memoising a child only pays off when **all** its props are stable: primitives, or objects and callbacks stabilised with `useMemo` and `useCallback`. A `useCallback` for a function passed to a plain, un-memoised child does nothing at all.',
        'Use them where there is a **measured** problem: an expensive child that re-renders for no reason, a calculation that takes milliseconds, or a value used in another hook\'s dependency array that would otherwise change every render. Do not use them for cheap work. Each one costs memory and comparison time, and clutters the code. The **React Compiler**, a build-time tool, changes the picture: it analyses your components and inserts equivalent memoisation automatically, wherever it is safe, so you write plain code. If your project uses it, you rarely write these by hand, though understanding them still matters for reading code and for the cases the compiler skips.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'memo.tsx',
          code: `import { memo, useCallback, useMemo, useState } from 'react';

const Row = memo(function Row({ item, onSelect }: { item: Item; onSelect: (id: number) => void }) {
  return <li onClick={() => onSelect(item.id)}>{item.name}</li>;
});

function List({ items }: { items: Item[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState('');

  const visible = useMemo(                              // an expensive calculation, cached
    () => items.filter((i) => i.name.toLowerCase().includes(filter.toLowerCase())),
    [items, filter],
  );

  const onSelect = useCallback((id: number) => setSelected(id), []);   // stable identity for memo(Row)

  return (
    <>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} />
      <ul>
        {visible.map((item) => <Row key={item.id} item={item} onSelect={onSelect} />)}
      </ul>
      <p>Selected: {selected}</p>
    </>
  );
}
// Without useCallback, a new onSelect each render would defeat memo(Row) completely.`,
        },
      ],
      walkthrough: {
        title: 'Finding and fixing a laggy filter box',
        steps: [
          'Typing in the filter box feels slow with 5,000 rows. You open the Profiler, record typing three letters, and see every row component render on each keystroke.',
          'The reason column says "parent rendered". The filter state lives in `List`, so every keystroke re-renders the whole list.',
          'You try the structural fix first: nothing else reads the filter, but the filtered list needs it, so state cannot move down. You note that.',
          'You wrap `Row` in `memo` and stabilise `onSelect` with `useCallback`. Rows whose item did not change now skip rendering.',
          'You record again. The number of rows rendered per keystroke drops from 5,000 to the few that appear or disappear, and the interaction feels instant.',
          'For real lists in the tens of thousands you would go further and virtualise, so only the visible rows exist at all.',
        ],
      },
    },
    {
      heading: 'Loading less code, and keeping the page responsive',
      paragraphs: [
        'Render cost is only part of performance. The other part is how much JavaScript you ship and how long it blocks the main thread. **`React.lazy`** with `Suspense` splits a component into its own chunk that loads on first use, ideal for routes, modals and heavy widgets such as charts or editors: `const Chart = lazy(() => import("./Chart"))`, rendered inside `<Suspense fallback={<Spinner />}>`. Frameworks do this per route for you.',
        'When an interaction triggers a heavy render that you cannot reduce, mark it as **not urgent** so typing stays smooth. `useTransition` and `useDeferredValue`, covered in the next lesson, tell React to keep the input responsive and render the expensive update in the background, interruptibly. Reach for these after measuring and after the cheaper structural fixes.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not memoise by default',
        body: 'Wrapping everything in `memo`, `useMemo` and `useCallback` makes code harder to read and often changes nothing, because one unstable prop defeats it. Profile, find the specific component or calculation that is slow, and fix that. If your project uses the React Compiler, write plain code and let it do the memoisation.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs cover [`memo`](https://react.dev/reference/react/memo), [`useMemo`](https://react.dev/reference/react/useMemo), [`useCallback`](https://react.dev/reference/react/useCallback), [`lazy`](https://react.dev/reference/react/lazy), the [Profiler](https://react.dev/reference/react/Profiler), [React Developer Tools](https://react.dev/learn/react-developer-tools) and the [React Compiler](https://react.dev/learn/react-compiler). [TanStack Virtual](https://tanstack.com/virtual/latest) is the usual choice for virtualised lists, and [patterns.dev](https://www.patterns.dev/react/) has performance patterns. The browser-performance track returns to measuring with the Performance panel.',
      ],
    },
  ],
  takeaways: [
    'Measure with the React Profiler and a production build before changing anything.',
    'Move state down and lift content up: structural fixes beat caching.',
    'Never define a component inside another component.',
    '`memo` only helps when every prop is stable; inline objects and functions defeat it.',
    '`useMemo` and `useCallback` cache values and functions by reference, and are for measured problems.',
    'Virtualise long lists, lazy-load heavy components, and let the React Compiler memoise where it is used.',
  ],
  recall: [
    {
      prompt: 'Name two structural fixes that reduce renders without memoisation.',
      answer: 'Move state down into the component that uses it, and lift content up by passing heavy parts as `children` so they are not recreated.',
    },
    {
      prompt: 'Why can `memo` fail to skip a render?',
      answer: 'It compares props shallowly by reference, so an inline object, array or function passed from the parent is new on every render and always counts as changed.',
    },
    {
      prompt: 'What is wrong with declaring a component inside another component?',
      answer: 'It is a new function, so a new component type, on every render. React remounts it each time and loses its state and DOM.',
    },
    {
      prompt: 'What is the best fix for a list of tens of thousands of rows?',
      answer: 'Virtualise it so that only the visible rows are rendered, using a library such as TanStack Virtual.',
    },
  ],
  exercises: [
    {
      title: 'Speed up a slow dashboard',
      prompt:
        'The dashboard below re-renders everything on each keystroke. List what is wrong and fix it in order of preference: structural fixes first, then memoisation only where needed. Say what you would measure to confirm each fix.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Dashboard({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number | null>(null);

  function Cell({ value }: { value: string }) {
    return <td>{value}</td>;
  }

  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <table>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id} style={{ color: r.id === selected ? 'red' : 'black' }}
                onClick={() => setSelected(r.id)}>
              <Cell value={r.name} />
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}`,
      },
      hints: [
        'Does the table depend on the query at all? Where could the state live instead?',
        'What happens to `Cell` on every render?',
        'The sort runs on every keystroke. What does it depend on?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// 1. The query is not used by the table, so move it into its own component (state down).
function SearchBox() {
  const [query, setQuery] = useState('');
  return <input value={query} onChange={(e) => setQuery(e.target.value)} />;
}

// 2. Cell is declared at module level, not inside Dashboard, so it keeps its identity.
function Cell({ value }: { value: string }) { return <td>{value}</td>; }

// 3. Sorting depends only on rows, so cache it.
// 4. Memoise the row so unchanged rows are skipped, with a stable onSelect.
const DataRow = memo(function DataRow({ row, selected, onSelect }: {
  row: Row; selected: boolean; onSelect: (id: number) => void;
}) {
  return (
    <tr style={{ color: selected ? 'red' : 'black' }} onClick={() => onSelect(row.id)}>
      <Cell value={row.name} />
    </tr>
  );
});

function Dashboard({ rows }: { rows: Row[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const sorted = useMemo(() => [...rows].sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const onSelect = useCallback((id: number) => setSelected(id), []);
  return (
    <>
      <SearchBox />
      <table>
        <tbody>
          {sorted.map((r) => (
            <DataRow key={r.id} row={r} selected={r.id === selected} onSelect={onSelect} />
          ))}
        </tbody>
      </table>
    </>
  );
}
// Measure: record typing in the Profiler (rows should no longer render) and selecting a row
// (only two rows should render). For thousands of rows, add virtualisation.`,
        },
      ],
      explanation:
        'Moving the query state removes the table from the keystroke path entirely, the module-level Cell stops remounting, and the cached sort plus a memoised row limits the work when selection changes. Each step is confirmed with the Profiler.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A deliberately slow list app profiled before and after each fix, with a table of render counts and times, and a final virtualised version.',
    minutes: 55,
    steps: [
      'Build a page with a search box and a table of 5,000 rows, with the query state in the parent. Run a production build, throttle the CPU 4x, and record typing in the Profiler. Note the number of components rendered per keystroke.',
      'Apply the fixes one at a time: move state down, hoist the inner component, cache the sort, memoise the row with a stable callback. After each, record again and write the numbers in a table.',
      'Break `memo` on purpose by passing an inline object as a prop and show in the Profiler that rows render again. Fix it with `useMemo`.',
      'Replace the table body with a virtualised list using TanStack Virtual with 50,000 rows and compare scripting time. Add `React.lazy` for a heavy chart component and confirm it loads as a separate file in the Network panel.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should you do before adding `memo` or `useMemo` to improve performance?',
      [
        'Profile to find the real problem',
        'Wrap every component in memo',
        'Move all state into context',
        'Disable Strict Mode permanently',
      ],
      0,
      'Memoisation adds cost and complexity and only helps specific cases. Measure first so you fix a real, confirmed bottleneck.',
    ),
    q(
      'Spot the bug',
      'Typing in the field re-renders the whole table. What is the simplest structural fix?',
      [
        'Move the query state into the search component',
        'Wrap the table in useCallback',
        'Add a key to the input',
        'Store the query in a global variable',
      ],
      0,
      'The table does not use the query, so keeping that state inside the search box means typing re-renders only the box, with no memoisation needed.',
      `function Page() {\n  const [query, setQuery] = useState('');\n  return (\n    <>\n      <input value={query} onChange={(e) => setQuery(e.target.value)} />\n      <HugeTable />\n    </>\n  );\n}`,
    ),
    q(
      'Spot the bug',
      'The row component is wrapped in `memo` but still re-renders every time. What is the likely cause?',
      [
        'An inline function prop is new on every render',
        'memo only works on class components',
        'The rows have no keys at all',
        'Props must be passed as strings',
      ],
      0,
      '`memo` compares props shallowly by reference. A new arrow function each render counts as a changed prop, so it never skips. Stabilise it with `useCallback`.',
      `<Row item={item} onSelect={(id) => setSelected(id)} />`,
    ),
    q(
      undefined,
      'Why is it a bug to declare a component inside another component?',
      [
        'It is a new type each render, so it remounts',
        'An inner component cannot receive any props',
        'An inner component is not allowed to use hooks',
        'It is only ever slower in development builds',
      ],
      0,
      'A function created during render is a different component type each time, so React unmounts and mounts it again, losing its state and DOM.',
    ),
    q(
      undefined,
      'Which approach handles a list of 50,000 rows best?',
      [
        'Virtualisation rendering only the visible rows',
        'Wrapping every single row in memo by hand',
        'Adding useCallback to the click handler only',
        'Putting the whole list into a shared context',
      ],
      0,
      'Virtualisation renders only the rows in view, so cost does not grow with list length. Memoisation still creates and compares thousands of elements.',
    ),
    q(
      'Which is better',
      'Your project uses the React Compiler. How should you write components?',
      [
        'Plain code, letting the compiler memoise it',
        'Wrap everything in memo and useMemo by hand',
        'Avoid using state in every component',
        'Replace all hooks with class components',
      ],
      0,
      'The compiler inserts equivalent memoisation automatically where it is safe, so you can keep components simple and add manual caching only for cases it cannot handle.',
    ),
  ],
};
