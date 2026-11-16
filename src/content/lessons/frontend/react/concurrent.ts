import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const concurrent: LessonSource = {
  id: 'react-concurrent',
  title: 'Concurrent React: transitions, Suspense and the Fiber model',
  level: 'Advanced',
  summary:
    'How React can pause, interrupt and resume rendering, what `useTransition`, `useDeferredValue` and Suspense do with that ability, and the Fiber model that explains why a render can be abandoned without side effects.',
  objectives: [
    'Explain how interruptible rendering keeps the interface responsive and why render must be pure',
    'Use `useTransition` and `useDeferredValue` to mark updates as non-urgent',
    'Use Suspense boundaries for loading states, and describe the Fiber model at a conceptual level',
  ],
  sections: [
    {
      heading: 'Rendering that can be interrupted',
      paragraphs: [
        'In the event loop lesson you saw that everything on the page shares one thread, so a long task blocks clicks and typing. Classic React rendering was **synchronous**: once it started rendering an update, it ran to the end. A heavy update, such as filtering and re-rendering a large list on each keystroke, kept the browser busy, and the input felt sluggish. **Concurrent rendering** changes this. React can **start rendering an update, pause to handle something more urgent, and resume or even throw the work away**, so the interface stays responsive.',
        'This is possible because rendering is a **pure calculation**. Calling your component produces a description of the UI and changes nothing in the DOM, so React can abandon a half-finished render without any cleanup. Only the **commit** step touches the DOM, and that is not interruptible. It also explains why Strict Mode and the "render must be pure" rule matter: React may call your component several times, or call it and never commit the result. A component with side effects in its body would misbehave under exactly those conditions.',
        'The part you control is **priority**. Updates caused by direct interaction, such as typing, clicking and pressing a key, are **urgent**: the user expects an immediate response. Updates that merely follow from them, such as results of a search, the contents of a new tab, or a chart, can be **non-urgent**, and React is free to delay them or restart them if a newer, urgent update arrives. You tell React which is which with transitions and deferred values.',
      ],
    },
    {
      heading: 'useTransition and useDeferredValue',
      paragraphs: [
        '**`useTransition`** returns `[isPending, startTransition]`. Wrap a state update in `startTransition(() => setTab("posts"))` and React marks it non-urgent: urgent updates, such as the input the user is typing into, are handled first, and the transition renders in the background. If the user does something else in the meantime, React can interrupt the transition and start over with the latest state. `isPending` is true while it is in progress, so you can show a subtle indicator, such as dimmed results, instead of blocking. A transition also keeps the **old UI visible** instead of replacing it with a loading fallback, which avoids flashes.',
        '**`useDeferredValue(value)`** is the same idea when you receive a value instead of owning the setter: it returns a version of the value that **lags behind** the real one during urgent updates and catches up in the background. The classic use is a search box: the input is bound to the live `query`, while the expensive results list reads `deferredQuery`. Typing stays smooth because the list renders with the older value until React has time to render the new one. Compare the two as: use `startTransition` when you set the state, and `useDeferredValue` when you only receive the value, such as from props.',
        'Be realistic about what they do. They do **not make rendering faster**; they make it **interruptible and lower priority**, which improves responsiveness. If a component takes two seconds to render, the transition will still take two seconds in the background, though the input will not freeze. Reduce the work first with the structural fixes from the performance lesson, and use transitions for what remains. Also, state updates inside `startTransition` must be synchronous, and a controlled input\'s own state should never be put in a transition, because the input must update immediately.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'transition.tsx',
          code: `import { useDeferredValue, useState, useTransition } from 'react';

function Tabs() {
  const [tab, setTab] = useState<'home' | 'posts'>('home');
  const [isPending, startTransition] = useTransition();

  return (
    <>
      <button type="button" onClick={() => startTransition(() => setTab('posts'))}>
        Posts {isPending && '(loading...)'}
      </button>
      <div style={{ opacity: isPending ? 0.6 : 1 }}>
        {tab === 'home' ? <Home /> : <SlowPosts />}      {/* old UI stays visible while this renders */}
      </div>
    </>
  );
}

function Search({ items }: { items: string[] }) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);          // lags behind during typing
  const stale = query !== deferredQuery;

  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />   {/* always immediate */}
      <div style={{ opacity: stale ? 0.6 : 1 }}>
        <Results items={items} query={deferredQuery} />   {/* heavy list uses the deferred value */}
      </div>
    </>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'What happens while you type in the deferred search',
        steps: [
          'You type "r". The input\'s `onChange` updates `query` to "r", an urgent update, and the input shows "r" at once.',
          'React renders the component. `deferredQuery` still holds the old value, so `Results` is given the old query and React can reuse its previous output quickly.',
          'In the background, React starts a second, low-priority render of `Results` with the new deferred value "r".',
          'You type "e" before that background render has finished. React discards the unfinished render, because it is already outdated.',
          'The urgent update for "re" is handled first, so the input stays smooth. A new background render starts for "re".',
          'When you pause typing, the background render completes and is committed, and the list shows results for "re". The input never lagged.',
        ],
      },
    },
    {
      heading: 'Suspense: declarative loading states',
      paragraphs: [
        'Components that need data or code that has not arrived yet can **suspend**. A **`<Suspense fallback={...}>`** boundary shows its fallback while any component inside is not ready, and switches to the real content when everything is. This moves loading states out of each component, with its own `isLoading` flag, and into the layout, where you decide what to show and how granular it is. Wrapping a large region shows one spinner for all of it. Nesting boundaries gives a staged reveal: the shell first, then each section as it arrives.',
        'Several things can suspend: components loaded with `React.lazy`, data read through frameworks and libraries that support it (Next.js server components and TanStack Query\'s suspense mode), and a promise read with the `use` hook in React 19. Suspense integrates with transitions: if a state update causes new content to suspend, wrapping it in a transition keeps the **current content on screen** with `isPending` instead of flashing the fallback, which is nicer for navigation within an app. You can also place **error boundaries** around Suspense boundaries, so that a failed load shows an error with a retry, and a slow load shows a spinner.',
        'Suspense does not fetch anything itself. It is only the loading UI half of the story, and the data layer must cooperate. In practice you use it through a framework or a data library, and you will meet it again in the Next.js track, where it enables streaming the page to the browser in pieces.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'suspense.tsx',
          code: `import { lazy, Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

const Chart = lazy(() => import('./Chart'));          // loaded on first render, then cached

function Dashboard() {
  return (
    <main>
      <h1>Dashboard</h1>
      <ErrorBoundary fallback={<p role="alert">Could not load the chart.</p>}>
        <Suspense fallback={<p role="status">Loading chart...</p>}>
          <Chart />                                    {/* suspends until the chunk arrives */}
        </Suspense>
      </ErrorBoundary>
      <Suspense fallback={<p role="status">Loading activity...</p>}>
        <Activity />                                   {/* its own boundary: a staged reveal */}
      </Suspense>
    </main>
  );
}`,
        },
      ],
    },
    {
      heading: 'A conceptual model of Fiber',
      paragraphs: [
        'You do not need the source code to use any of this, but a picture of the machinery explains the behaviour. React represents the component tree as a tree of small work units called **fibers**, one for each component, element and DOM node. A fiber records the component, its props and state, and links to its parent, first child and next sibling. Rendering walks this tree one fiber at a time, calling components and working out what changed.',
        'Because the work is split into units, React can **yield between fibers**: after each one, it checks whether the browser needs the thread for something more urgent, and if so, it stops and picks up later. There are two copies of the tree: the one on screen and a **work-in-progress** copy being built. React builds the new tree off to the side, and only when it is complete does it **commit**, swapping it in and applying the minimal DOM changes in one go. Every update also has a **priority** (React calls them lanes): a click is high, a transition is low. A higher-priority update can interrupt lower-priority work, which is thrown away and restarted from the latest state.',
        'The takeaways for your code are practical. Rendering can be paused, repeated or discarded, so it must be pure. Effects and DOM changes happen only in the commit, once the render is accepted. And a changed `key` or component type means a different fiber, which is why it resets state. Deeper reading of the internals is optional: it is useful for interviews and debugging, but rarely needed for building features.',
      ],
      callout: {
        tone: 'tip',
        title: 'Transitions improve responsiveness, not speed',
        body: 'If the interface is slow because rendering is slow, reduce the work first (move state down, virtualise, memoise). A transition then keeps the input responsive while whatever work remains happens in the background.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs describe [`useTransition`](https://react.dev/reference/react/useTransition), [`useDeferredValue`](https://react.dev/reference/react/useDeferredValue), [`startTransition`](https://react.dev/reference/react/startTransition) and [`Suspense`](https://react.dev/reference/react/Suspense) with live examples. For the model, read the [React Fiber architecture notes](https://github.com/acdlite/react-fiber-architecture), the [render and commit guide](https://react.dev/learn/render-and-commit) and [Overreacted](https://overreacted.io/). The [patterns.dev React section](https://www.patterns.dev/react/) has loading and streaming patterns.',
      ],
    },
  ],
  takeaways: [
    'Concurrent rendering can pause, resume or discard a render, so render must be pure.',
    'Urgent updates (typing, clicks) are handled before non-urgent ones.',
    '`startTransition` marks an update you set as non-urgent and keeps the old UI visible.',
    '`useDeferredValue` gives a lagging copy of a value you receive, so heavy children render later.',
    'Suspense shows a fallback while a child is not ready and works with `lazy` and data libraries.',
    'Fiber splits rendering into small units with priorities; only commit touches the DOM.',
  ],
  recall: [
    {
      prompt: 'Why can React interrupt a render safely?',
      answer: 'Rendering is a pure calculation that changes nothing in the DOM. Only the commit step does, so an unfinished render can be thrown away without cleanup.',
    },
    {
      prompt: 'When would you use `useDeferredValue` instead of `useTransition`?',
      answer: 'When you only receive a value (from props, say) and do not own the state setter. Use `startTransition` when you control the update.',
    },
    {
      prompt: 'What does a Suspense boundary do?',
      answer: 'It shows its fallback while any component inside is not ready, such as a lazy component or data that is still loading, and shows the content when it is.',
    },
    {
      prompt: 'Do transitions make rendering faster?',
      answer: 'No. They make it interruptible and lower priority, so urgent interactions stay responsive while the heavy work runs in the background.',
    },
  ],
  exercises: [
    {
      title: 'Keep a heavy search responsive',
      prompt:
        'The component below freezes the input because every keystroke renders 20,000 results. Make typing smooth using `useDeferredValue`, show a dimmed state while results are stale, and then explain why putting the input\'s own `setQuery` inside `startTransition` would be wrong. Finally add a Suspense boundary and an error boundary around a lazily loaded chart.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Search({ items }: { items: string[] }) {
  const [query, setQuery] = useState('');
  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <Results items={items} query={query} />
    </>
  );
}

const Chart = lazy(() => import('./Chart'));
function Page() {
  return <Chart />;
}`,
      },
      hints: [
        'Which component should read the deferred value?',
        'A controlled input must reflect what the user types right away.',
        'The chart is a lazy component, so it suspends. What shows while it loads, and what shows if loading fails?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `function Search({ items }: { items: string[] }) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const stale = query !== deferredQuery;
  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <div style={{ opacity: stale ? 0.6 : 1 }}>
        <Results items={items} query={deferredQuery} />
      </div>
    </>
  );
}
// Putting setQuery itself in startTransition would be wrong: the transition could be delayed,
// so the input would not show the typed character at once. A controlled input is always urgent.

const Chart = lazy(() => import('./Chart'));
function Page() {
  return (
    <ErrorBoundary fallback={<p role="alert">Could not load the chart.</p>}>
      <Suspense fallback={<p role="status">Loading chart...</p>}>
        <Chart />
      </Suspense>
    </ErrorBoundary>
  );
}`,
        },
      ],
      explanation:
        'The deferred value lets the input update immediately while the heavy list renders later and can be abandoned if the user keeps typing. The boundaries give the chart a loading state and an error state.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A search page with 20,000 results that stutters, then stays responsive after using a deferred value, with Performance panel traces of both, and a tabbed view that uses a transition and Suspense.',
    minutes: 50,
    steps: [
      'Build a search box over a list of 20,000 strings, rendered fully. Throttle the CPU and record typing in the Performance panel. Note the long tasks that block input.',
      'Add `useDeferredValue` for the results, and record again. Compare the input latency, and note that total render work is the same but the input no longer freezes.',
      'Build a two-tab view where one tab renders slowly. Compare switching with a plain `setState` against `startTransition`, and show the `isPending` indicator keeping the old tab visible.',
      'Add a `lazy` chart behind `Suspense` and an error boundary. Throttle the network to see the fallback, and block the chunk in DevTools to see the error state.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is it safe for React to abandon a render halfway?',
      [
        'Rendering is pure and does not touch the DOM',
        'The browser saves the render for later',
        'Components have no state to lose',
        'Abandoned renders are committed anyway',
      ],
      0,
      'Only the commit step changes the DOM. Rendering just calls your functions and computes a description, so a discarded render leaves nothing behind.',
    ),
    q(
      undefined,
      'Which update is best marked with `startTransition`?',
      [
        'Switching to a tab that renders slowly',
        'Updating the text in a controlled input',
        'Setting a checkbox\'s checked state',
        'Updating the state of a modal that must open at once',
      ],
      0,
      'A tab change that renders a heavy view is non-urgent, so React can keep the old content responsive. Direct input updates must stay urgent.',
    ),
    q(
      'Spot the bug',
      'Typed characters appear late and the input feels laggy. What is wrong?',
      [
        'The input state update is inside a transition',
        'The input has no placeholder',
        'startTransition cannot take arrow functions',
        'isPending is read too early',
      ],
      0,
      'A controlled input must update immediately. Marking its own state update as a transition lets React delay it, so typed text is slow to appear.',
      `<input value={query} onChange={(e) => startTransition(() => setQuery(e.target.value))} />`,
    ),
    q(
      undefined,
      'What does `useDeferredValue(query)` return while the user keeps typing?',
      [
        'An older value that catches up later',
        'A promise for the next value',
        'The same value instantly',
        'A copy of the previous state setter',
      ],
      0,
      'It returns a lagging version of the value during urgent updates and updates it in a background render, so heavy children can lag while the input stays smooth.',
    ),
    q(
      undefined,
      'What does a `Suspense` boundary show while a lazy child component is loading?',
      [
        'Its fallback content',
        'Nothing at all',
        'The error boundary message',
        'The previous page',
      ],
      0,
      'Suspense displays the `fallback` prop while any child inside it is not ready, then swaps in the real content when everything has resolved.',
    ),
    q(
      'Which is better',
      'A render takes two seconds and freezes typing. What is the best first step?',
      [
        'Cut the render work, then defer the rest',
        'Wrap everything in a useTransition call',
        'Remove every piece of state from the page',
        'Add many more Suspense boundaries around it',
      ],
      0,
      'Transitions only make rendering interruptible, not faster. Cut the work first with structural fixes and virtualisation, then defer the remaining heavy part.',
    ),
  ],
};
