import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const effects: LessonSource = {
  id: 'react-effects',
  title: 'Effects: synchronising with the outside world',
  level: 'Intermediate',
  summary:
    'What `useEffect` is for and, as importantly, what it is not for: dependencies, cleanup, the double run in Strict Mode, race conditions in data fetching, and the many cases where you do not need an effect at all.',
  objectives: [
    'Write an effect with the correct dependencies and a cleanup function',
    'Fix a fetch effect that suffers from race conditions and stale responses',
    'Recognise code that does not need an effect and replace it with derived values, handlers or keys',
  ],
  sections: [
    {
      heading: 'What an effect is for',
      paragraphs: [
        'Rendering must be pure, so it cannot do anything that reaches outside the component. But real components often need to: open a WebSocket, start a timer, add a listener to `window`, call a browser API, send an analytics event. An **effect** is how a component **synchronises with something outside React**. You pass `useEffect` a function, and React runs it **after the component has been committed to the screen**, not during rendering.',
        'The mental model that works is synchronisation, not "lifecycle". Do not ask "what should happen when the component mounts?" Ask "what outside thing must stay in sync with this component\'s current values, and how do I start and stop that?" An effect describes how to **start** synchronising (the body) and how to **stop** (the optional function it returns, called cleanup). React runs the cleanup before the effect runs again with new values, and once more when the component is removed.',
        'Effects are for **external systems**: the DOM outside React\'s control, the network, timers, subscriptions, third-party widgets. They are not for reacting to user input (that is an event handler\'s job), for calculating values (do it during render), or for copying state around (derive it). Most effect bugs come from using one for something in those categories.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'effect.tsx',
          code: `import { useEffect, useState } from 'react';

function OnlineBadge() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);        // start synchronising
    window.addEventListener('offline', off);
    return () => {                                // stop: runs before the next effect and on unmount
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);                                         // nothing reactive is used, so run once

  return <span>{online ? 'Online' : 'Offline'}</span>;
}

function Clock({ intervalMs }: { intervalMs: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);               // without this, every change leaks a timer
  }, [intervalMs]);                               // re-sync when the interval changes
  return <time>{now.toLocaleTimeString()}</time>;
}`,
        },
      ],
    },
    {
      heading: 'Dependencies and cleanup',
      paragraphs: [
        'The second argument, the **dependency array**, tells React when to re-run the effect. After each render React compares the listed values with those from the previous render, and runs the cleanup and effect again only if one changed. The rule is simple and the linter enforces it: **list every reactive value the effect uses**, meaning every prop, state variable and anything derived from them. You do not choose the dependencies. They are a description of what the effect reads, and leaving one out is a bug, because the effect will keep using a stale value from an old render, the closure problem from the earlier lessons.',
        'Three forms exist. With **no array**, the effect runs after every render, which is rarely what you want. With **`[]`**, it runs once after the first render (and its cleanup on unmount), which is correct only if it uses no reactive values. With **`[a, b]`**, it re-runs when `a` or `b` changes. If the dependency list feels wrong, for example an object or function that changes on every render and causes an endless loop, the fix is not to delete the dependency but to restructure: move a function inside the effect, move constants outside the component, or derive a primitive value to depend on.',
        'In development, React\'s Strict Mode **mounts, unmounts and re-mounts** each component once, so the effect runs, cleans up and runs again. This is deliberate. It checks that your cleanup really undoes your setup, which matters because in production a component can be unmounted and remounted too, for example when it is hidden and shown. If your effect breaks when it runs twice, the cleanup is missing or incomplete, and the double run just found the bug early.',
      ],
    },
    {
      heading: 'Fetching data and race conditions',
      paragraphs: [
        'Fetching in an effect is the most common use and the most commonly wrong. The naive version has a race condition. A user types "a", then "ab". Two requests go out. If the response for "a" is slower and arrives **after** the response for "ab", the screen shows results for "a" while the box says "ab". Nothing is wrong with any single request: the problem is that the effect ignores that it has been superseded.',
        'The fix is cleanup. Give the effect a way to say "this run is now obsolete". The modern way is an **`AbortController`**: pass its signal to `fetch`, and abort in the cleanup, so the old request is cancelled and its promise rejects with an `AbortError` you ignore. A simpler way that works for any async code is a local `ignore` flag set to true in the cleanup, which the `then` callback checks before setting state. Either way, only the **latest** run is allowed to update state. Also handle loading and error states, using a `status` rather than separate booleans.',
        'Be honest about the cost: robust fetching also needs caching, de-duplication, retries, refetching on focus and invalidation. Writing all of that in effects is a lot of fragile code, and it is the reason most applications use a data library such as TanStack Query, or the data features of a framework, covered in the data and Next.js tracks. Know how the effect version works, so that you can recognise its problems, and avoid hand-writing it for anything serious.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'search.tsx',
          code: `type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; results: string[] };

function Search({ query }: { query: string }) {
  const [state, setState] = useState<State>({ status: 'idle' });

  useEffect(() => {
    if (!query) { setState({ status: 'idle' }); return; }
    const controller = new AbortController();
    setState({ status: 'loading' });

    fetch('/api/search?q=' + encodeURIComponent(query), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json() as Promise<string[]>;
      })
      .then((results) => setState({ status: 'success', results }))
      .catch((error) => {
        if (error.name === 'AbortError') return;                 // superseded: ignore
        setState({ status: 'error', message: error.message });
      });

    return () => controller.abort();                              // cancel the stale request
  }, [query]);

  if (state.status === 'loading') return <p>Searching...</p>;
  if (state.status === 'error') return <p role="alert">{state.message}</p>;
  if (state.status === 'success') return <ul>{state.results.map((r) => <li key={r}>{r}</li>)}</ul>;
  return null;
}`,
        },
      ],
      walkthrough: {
        title: 'How cleanup prevents the stale-response bug',
        steps: [
          'The user types "a". The effect for query "a" runs. It creates controller A and starts a request.',
          'The user types "b" before the first response arrives. The query is now "ab" and the component re-renders.',
          'React runs the cleanup from the previous effect first. It calls `controller A.abort()`, so request "a" is cancelled and rejects with an AbortError.',
          'The `catch` sees the AbortError and returns without touching state, so the stale request cannot overwrite anything.',
          'React then runs the effect for "ab", with a new controller B and a new request.',
          'Only the response for "ab" reaches `setState`, so the results always match the current query, whatever order the network delivers them in.',
        ],
      },
    },
    {
      heading: 'You might not need an effect',
      paragraphs: [
        'The React documentation has a whole page on this, because it is the most useful advice about effects. Before you write one, check for these replacements. **Derived values**: if you are using an effect to set state from props or other state, calculate it during render instead. **Resetting state when a prop changes**: give the component a `key`. **Responding to a user action**: put the logic in the event handler, where you know what the user did. Posting a form is a handler job, not an effect that watches a state flag. **Chains of effects**, where one effect sets state that triggers another, are a sign that the logic belongs in one handler or one reducer.',
        '**Subscriptions to external stores**, such as a browser API or a global store, are better done with `useSyncExternalStore`, which handles the subtle timing problems, and **shared data fetching** is better done with a library. What remains for effects is real synchronisation: connecting to a chat room, controlling a non-React widget such as a map, setting the document title, logging a page view. If you can describe your effect as "keep X in sync with Y", it belongs. If you describe it as "when X changes, do Y", suspect a handler or a derived value.',
      ],
      callout: {
        tone: 'tip',
        title: 'The linter is part of the language',
        body: 'Enable the `react-hooks/exhaustive-deps` rule and treat its warnings as errors. A missing dependency is almost always a real stale-closure bug, and silencing it with a comment hides the bug. Fix the structure of the effect instead.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read these pages from the React docs in order: [Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects), [Lifecycle of Reactive Effects](https://react.dev/learn/lifecycle-of-reactive-effects) and [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect). The [useSyncExternalStore reference](https://react.dev/reference/react/useSyncExternalStore) covers subscriptions, and [Overreacted](https://overreacted.io/) has a long essay on the mental model of effects. The [fetch lesson](https://developer.mozilla.org/en-US/docs/Web/API/AbortController) on `AbortController` explains cancellation.',
      ],
    },
  ],
  takeaways: [
    'An effect synchronises a component with an external system; it runs after commit.',
    'The body starts synchronising, and the returned cleanup stops it.',
    'List every reactive value the effect reads; the linter enforces it.',
    'Strict Mode runs setup, cleanup and setup again in development to check your cleanup.',
    'For fetches, cancel or ignore superseded requests so only the latest run updates state.',
    'Derived values, handlers and keys replace most effects; prefer a data library for real fetching.',
  ],
  recall: [
    {
      prompt: 'What is an effect for, and what is it not for?',
      answer: 'It is for synchronising with external systems such as timers, the network and subscriptions. It is not for handling user events or calculating values.',
    },
    {
      prompt: 'What does an empty dependency array mean, and when is it correct?',
      answer: 'The effect runs once after mount. It is correct only when the effect uses no props, state or values derived from them.',
    },
    {
      prompt: 'Why does Strict Mode run effects twice in development?',
      answer: 'To check that the cleanup fully undoes the setup, since components can be unmounted and remounted in real use too.',
    },
    {
      prompt: 'How do you avoid a stale response overwriting a newer one?',
      answer: 'Abort the previous request in the cleanup (or use an ignore flag) so only the latest effect run can set state.',
    },
  ],
  exercises: [
    {
      title: 'Fix the effects',
      prompt:
        'The component below has four problems: a missing dependency, a missing cleanup, a race condition, and an effect that should not exist. Find them and rewrite the component. Then say which of the four the linter would have caught.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Profile({ userId, firstName, lastName }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [fullName, setFullName] = useState('');
  const [width, setWidth] = useState(window.innerWidth);

  useEffect(() => {
    setFullName(firstName + ' ' + lastName);
  }, [firstName, lastName]);

  useEffect(() => {
    window.addEventListener('resize', () => setWidth(window.innerWidth));
  }, []);

  useEffect(() => {
    fetch('/api/users/' + userId)
      .then((r) => r.json())
      .then(setUser);
  }, []);

  return <h1>{fullName} ({width}px)</h1>;
}`,
      },
      hints: [
        'Which of the three effects is just calculating a value from props?',
        'What does the resize effect leave behind when the component unmounts?',
        'What happens to the user data when userId changes, and what if two requests overlap?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `function Profile({ userId, firstName, lastName }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [width, setWidth] = useState(window.innerWidth);

  const fullName = firstName + ' ' + lastName;          // derived: no state, no effect

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);   // cleanup added
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/users/' + userId, { signal: controller.signal })
      .then((r) => r.json())
      .then(setUser)
      .catch((e) => { if (e.name !== 'AbortError') console.error(e); });
    return () => controller.abort();                    // no race: stale requests are cancelled
  }, [userId]);                                          // userId was missing

  return <h1>{fullName} ({width}px)</h1>;
}
// The linter catches the missing dependency (userId). It cannot see the missing cleanup,
// the race condition or that the first effect should not exist; those need your judgement.`,
        },
      ],
      explanation:
        'The full name is derived, the listener is cleaned up, the fetch depends on userId and cancels stale requests. The linter only flags the dependency, so the other three need understanding of effects.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A search component that fetches correctly, with a deliberate race condition reproduced under throttling and then fixed, plus a list of three effects removed from an existing component.',
    minutes: 45,
    steps: [
      'Build a search box that fetches on every keystroke with a naive effect. In DevTools, throttle the network and add an artificial delay to short queries so that an older response arrives last. Record the wrong result on screen.',
      'Fix it with an `AbortController` in the cleanup, then repeat the experiment and confirm the results always match the query. Add loading and error states as a `status` union.',
      'Turn on Strict Mode and watch the effect log its setup and cleanup twice. Remove the cleanup on purpose and show the duplicate listeners or timers it leaves.',
      'Take a component of yours (or an assistant-generated one), list every effect, and for each decide whether it is a derived value, a handler or true synchronisation. Remove at least three.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does an effect\'s cleanup function do?',
      [
        'Stops the synchronisation before the next run',
        'Runs only once, on the very first render',
        'Runs before the component function renders',
        'Deletes all the state held by the component',
      ],
      0,
      'React calls the cleanup before re-running the effect with new values and when the component is removed, so it should undo what the effect set up.',
    ),
    q(
      'Spot the bug',
      'The data never refreshes when the userId prop changes. What is the cause?',
      [
        'userId is missing from the dependency array',
        'fetch cannot run inside an effect',
        'The state setter is the wrong function',
        'Effects only run on unmount',
      ],
      0,
      'The effect reads `userId` but is listed with an empty array, so it runs only once with the first value. Any value the effect reads must be a dependency.',
      `useEffect(() => {\n  fetch('/api/users/' + userId).then((r) => r.json()).then(setUser);\n}, []);`,
    ),
    q(
      'Spot the bug',
      'After typing quickly, the results sometimes belong to an earlier search. What is the cause?',
      [
        'Older responses can arrive late and overwrite newer ones',
        'The browser caches every response forever',
        'The state is initialised with an empty array',
        'The query is longer than the URL limit',
      ],
      0,
      'Without a cleanup that cancels or ignores superseded requests, a slow older response can call `setState` after a newer one. Abort the old request in the cleanup.',
      `useEffect(() => {\n  fetch('/api/search?q=' + query).then((r) => r.json()).then(setResults);\n}, [query]);`,
    ),
    q(
      undefined,
      'Why does Strict Mode run each effect twice in development?',
      [
        'To verify that cleanup undoes the setup',
        'To make the app run slower on purpose',
        'Because every effect is written twice',
        'To clear the browser cache',
      ],
      0,
      'A component can be unmounted and mounted again in practice. Running setup, cleanup and setup again exposes effects whose cleanup is missing or wrong.',
    ),
    q(
      'Which is better',
      'A full name is made from `firstName` and `lastName` props. How should you produce it?',
      [
        'Compute it during render',
        'Set it in state from an effect',
        'Store it in localStorage',
        'Fetch it from a server',
      ],
      0,
      'A value derived from props needs no state and no effect. Calculating it inline means it can never be stale or lag one render behind.',
    ),
    q(
      'Which is better',
      'A form must POST data when the user presses Submit. Where should that logic go?',
      [
        'In the submit event handler',
        'In an effect that watches a flag',
        'In the component body',
        'In a cleanup function',
      ],
      0,
      'Sending data in response to a user action belongs in the event handler, where you know exactly what the user did. An effect watching a flag is an indirect, error-prone version.',
    ),
  ],
};
