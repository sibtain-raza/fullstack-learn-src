import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const hooksStatePatterns: LessonSource = {
  id: 'patterns-hooks-state',
  title: 'Hook and state patterns: reducers, external stores, optimistic updates',
  level: 'Advanced',
  summary:
    'The patterns for organising state and logic in React: custom hooks as the unit of reuse, reducers for state machines, external stores with useSyncExternalStore, context for stable values, and optimistic updates with rollback.',
  objectives: [
    'Design a custom hook with a small, stable return value and cleanup, and test it in isolation',
    'Use a reducer to make state transitions explicit, and subscribe to an external store with useSyncExternalStore',
    'Implement an optimistic update that rolls back on failure without losing user input',
  ],
  sections: [
    {
      heading: 'Hooks as the unit of reuse',
      paragraphs: [
        'A **custom hook** is a function whose name starts with `use` and that calls other hooks. It is how React shares **stateful logic** (not state itself): each component that calls the hook gets its own copy of the state. Good hooks are named for what they provide (`useOrders`, `useOnlineStatus`, `useDebouncedValue`), return a **small, predictable shape** (a value and a few actions, in an object or a tuple) and **clean up after themselves** with the effect cleanup function so that listeners, timers and requests do not outlive the component.',
        'The design rules are simple and easy to break. Keep a hook **focused** on one concern, and compose bigger hooks from smaller ones. Keep its **inputs and outputs stable**: if it returns a new object on every render, every consumer that puts that object in a dependency array will re-run its effects, so memoise functions with `useCallback` only when identity matters. Do not hide side effects the caller would not expect, and do not make a hook that is **just a way to share a `useEffect`** with no logic of its own. And remember that a hook is not a place to hide a global: if two components need the **same** state, lift it or use a store, because calling a hook twice creates two independent states.',
        'Hooks are easy to test in isolation with a tiny test component or `renderHook` from Testing Library, which is one of their advantages over logic buried in components. Name test cases by behaviour ("returns the latest value after the delay", "unsubscribes on unmount") and cover the cleanup path, since leaks live there.',
      ],
    },
    {
      heading: 'Reducers, stores and context',
      paragraphs: [
        'When state has several fields that change together, or transitions follow rules, `useState` calls scatter the logic across handlers. A **reducer** gathers it: you describe **what happened** as an action (`{ type: "submitted" }`) and a pure function `(state, action) => state` decides the next state. The benefits are that every transition is in one place, impossible combinations can be ruled out by modelling the status as a union (`idle | loading | success | error`) rather than several booleans, and the logic is testable without React. This is the same idea as the state machine lesson, scaled down. Use `useReducer` locally, and combine it with context when many components need to dispatch.',
        'Some state lives **outside React**: a browser API (online status, media queries), a global store, a WebSocket client, a router. React offers **`useSyncExternalStore(subscribe, getSnapshot)`** for this. It reads the current value in a way that stays consistent during concurrent rendering (no "tearing" where parts of the UI show different versions), and re-renders when the store notifies. The rules: `subscribe` registers a listener and returns an unsubscribe function, and `getSnapshot` must return a **cached, referentially stable** value when nothing changed, or React will loop. Most state libraries (Zustand, Redux, Jotai) are built on this hook or the same contract, so understanding it explains what they do.',
        '**Context** passes a value down without prop drilling, but it is a **dependency injection** tool and not a state manager: every consumer re-renders when the context value changes. Use it for values that change rarely (theme, current user, locale, a store instance) and keep fast-changing state in a store that components select from. If you must put changing state in context, split it into separate contexts (state and dispatch, or by concern), and memoise the value object so that it only changes when its contents do.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'hooks.ts',
          code: `import { useCallback, useReducer, useSyncExternalStore } from 'react';

// 1. Reducer: impossible states are unrepresentable, and every transition lives in one function.
type State =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'error'; message: string };
type Action = { type: 'submit' } | { type: 'success' } | { type: 'failure'; message: string } | { type: 'reset' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'submit': return state.status === 'saving' ? state : { status: 'saving' };   // ignore a double submit
    case 'success': return { status: 'saved' };
    case 'failure': return { status: 'error', message: action.message };
    case 'reset': return { status: 'idle' };
  }
}
export const useSaveStatus = () => useReducer(reducer, { status: 'idle' } as State);

// 2. External store: subscribe returns the cleanup, getSnapshot returns a stable primitive.
function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}
export function useOnlineStatus() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);   // third argument: value during server render
}

// 3. Optimistic update with rollback.
type Todo = { id: string; title: string; done: boolean };

export function useToggleTodo(todos: Todo[], setTodos: (next: Todo[]) => void, save: (id: string, done: boolean) => Promise<void>) {
  return useCallback(
    async (id: string) => {
      const previous = todos;
      const target = todos.find((t) => t.id === id);
      if (!target) return;
      setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));   // show the result immediately
      try {
        await save(id, !target.done);
      } catch {
        setTodos(previous);                                                       // roll back, and tell the user
        throw new Error('Could not save. Your change was undone.');
      }
    },
    [todos, setTodos, save],
  );
}`,
        },
      ],
    },
    {
      heading: 'Optimistic updates and keeping state honest',
      paragraphs: [
        'An **optimistic update** shows the expected result immediately and confirms with the server afterwards, which makes an interface feel instant. The pattern has four parts: **snapshot** the current state, **apply** the change locally, **send** the request, and on failure **roll back** to the snapshot and tell the user, keeping what they typed so that they can retry. Add rules for the awkward cases: a second change to the same item while the first is in flight (queue it, or cancel and replay), a response that arrives out of order (compare with a version or request id), and a server that returns a corrected value (replace the local guess with the server\'s).',
        'Use optimism where the **failure rate is low and the cost of a wrong guess is small** (toggling a to-do, liking a post, reordering a list). Avoid it where the result depends on server logic or the action is irreversible or financial: show a pending state and wait. Data libraries such as TanStack Query and React\'s `useOptimistic` implement the mechanics (cache snapshots, rollback in `onError`, refetch in `onSettled`), so prefer them to hand-rolled code in a real app, and keep this pattern in mind to understand what they are doing.',
        'The wider principle is to keep **one source of truth** for each piece of state and **derive** the rest. Server data belongs in a server-state cache, URL state belongs in the URL (so it can be shared and bookmarked), form state belongs to the form until submitted, and only what is truly local belongs in `useState`. Copying props or server data into state "to edit it" creates two truths that drift apart. Before adding state, ask whether it can be computed from what you already have.',
      ],
      walkthrough: {
        title: 'Making a to-do toggle feel instant and stay correct',
        steps: [
          'The toggle waits for the server, so each click has a visible half-second delay. You decide it qualifies for optimism: failures are rare and an undone toggle is harmless.',
          'You snapshot the list, flip the item locally and send the request. The checkbox responds immediately and the request runs in the background.',
          'To test failure, you block the network in DevTools. The save rejects, the list returns to the snapshot, and a message says that the change was undone.',
          'A fast double click now sends two requests. You ignore a toggle for an item that already has a request in flight, so that the server and screen cannot disagree.',
          'Responses can arrive in a different order than the requests. You tag each with a version and ignore any response older than the latest local change.',
          'In the real app you replace the hand-written version with the data library\'s optimistic mutation and keep these cases as tests, so the behaviour is fixed whichever implementation runs.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Model status as one value',
        body: 'A union such as idle, saving, saved or error cannot hold impossible combinations, while separate loading and error booleans can say both at once. A reducer keeps every transition in one place.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read patterns.dev on the [hooks pattern](https://www.patterns.dev/react/hooks-pattern/), and the React docs on [reusing logic with custom hooks](https://react.dev/learn/reusing-logic-with-custom-hooks), [extracting state logic into a reducer](https://react.dev/learn/extracting-state-logic-into-a-reducer), [passing data deeply with context](https://react.dev/learn/passing-data-deeply-with-context) and [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore).',
      ],
    },
  ],
  takeaways: [
    'A custom hook shares stateful logic, not state; each caller gets its own copy.',
    'Keep hooks focused, stable in what they return, and responsible for their own cleanup.',
    'Reducers centralise transitions and let a status union rule out impossible states.',
    'useSyncExternalStore reads outside state consistently; getSnapshot must return a stable value.',
    'Context suits rarely changing values; fast-changing state belongs in a store with selectors.',
    'Optimistic updates need snapshot, apply, send and rollback, plus rules for races and ordering.',
  ],
  recall: [
    {
      prompt: 'Does calling the same custom hook in two components share their state?',
      answer: 'No. Each call creates independent state; shared state must be lifted, put in context or kept in a store.',
    },
    {
      prompt: 'Why model status as a union instead of several booleans?',
      answer: 'A union cannot represent impossible combinations such as loading and error at once, and a reducer keeps transitions explicit.',
    },
    {
      prompt: 'What must getSnapshot return in useSyncExternalStore?',
      answer: 'A cached, referentially stable value when nothing changed, or React may re-render in a loop.',
    },
    {
      prompt: 'When should you avoid an optimistic update?',
      answer: 'When the result depends on server logic or the action is irreversible or financial; show a pending state and wait.',
    },
  ],
  exercises: [
    {
      title: 'Refactor boolean state into a reducer',
      prompt:
        'A form uses isLoading, isSuccess and errorMessage in three useState calls and sometimes shows a spinner and an error together. Define the status union and the actions, write the reducer, and list four transitions plus one that must be ignored.',
      starter: {
        lang: 'ts',
        file: 'formState.ts',
        code: `// Before: const [isLoading, setIsLoading] = useState(false);
//         const [isSuccess, setIsSuccess] = useState(false);
//         const [error, setError] = useState('');

type State = /* your union */;
type Action = /* your actions */;

function reducer(state: State, action: Action): State {
  // your code
}`,
      },
      hints: [
        'Which states can never be true at the same time?',
        'What should happen if submit is dispatched while saving?',
        'Which action clears an old error when the user starts again?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'formState.ts',
          code: `type State =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'error'; message: string };
type Action = { type: 'submit' } | { type: 'success' } | { type: 'failure'; message: string } | { type: 'edit' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'submit': return state.status === 'saving' ? state : { status: 'saving' };   // ignored while saving
    case 'success': return state.status === 'saving' ? { status: 'saved' } : state;
    case 'failure': return state.status === 'saving' ? { status: 'error', message: action.message } : state;
    case 'edit': return state.status === 'saving' ? state : { status: 'idle' };       // clears an old error or success
  }
}`,
        },
      ],
      explanation:
        'One status value replaces three booleans, so a spinner and an error cannot appear together. Each action is only valid from the right state, and a repeated submit during saving is ignored.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A to-do list with a status reducer, an online-status hook built on useSyncExternalStore and an optimistic toggle with rollback, all covered by tests.',
    minutes: 120,
    steps: [
      'Build `useOnlineStatus` with useSyncExternalStore and test that it updates on the online and offline events and unsubscribes on unmount.',
      'Write a save-status reducer and test every transition, including an ignored double submit. Use it in a form and prove a spinner and an error never show together.',
      'Implement an optimistic toggle with snapshot and rollback against a fake API that fails on demand. Test success, failure, a double click and an out-of-order response.',
      'Rewrite the optimistic toggle with a data library mutation, keep the same tests passing, and write down what the library handles for you.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two components call the same custom hook. What do they share?',
      [
        'The logic, not the state',
        'The same state object by reference',
        'Nothing at all, not even the code',
        'Every effect and every timer in it',
      ],
      0,
      'Each call gets its own state. A hook shares logic; to share state use lifting, context or a store.',
    ),
    q(
      undefined,
      'Why does a reducer help with a form that has loading, success and error?',
      [
        'Transitions live in one place',
        'It removes the need for any state',
        'It makes the component render once only',
        'It sends the data to the server directly',
      ],
      0,
      'Modelling status as one value with explicit transitions prevents impossible combinations and makes the logic testable.',
    ),
    q(
      'Spot the bug',
      'This component re-renders in a loop. What is wrong?',
      [
        'getSnapshot returns a new object each time',
        'subscribe returns an unsubscribe function',
        'The store has only one listener registered',
        'The hook is called at the top level',
      ],
      0,
      'getSnapshot must return a stable cached value when nothing changed. A fresh object each call looks like a change every time.',
      `const state = useSyncExternalStore(subscribe, () => ({ online: navigator.onLine }));`,
    ),
    q(
      undefined,
      'A like button toggle fails on the server. What must an optimistic update do?',
      [
        'Roll back and tell the user',
        'Keep the new value and hide the error',
        'Reload the whole page without any message',
        'Retry forever until the request succeeds',
      ],
      0,
      'The local guess was wrong, so restore the snapshot and explain, keeping the user\'s input where possible.',
    ),
    q(
      'Which is better',
      'Which action should not be updated optimistically?',
      [
        'Submitting a payment',
        'Toggling a to-do item',
        'Liking a post',
        'Reordering a playlist',
      ],
      0,
      'Payments depend on server logic and are hard to undo, so show a pending state and wait for confirmation.',
    ),
    q(
      undefined,
      'Why is context a poor store for fast-changing state?',
      [
        'Every consumer re-renders on change',
        'Context cannot hold objects at all',
        'Context only works in class components',
        'Context values are always read-only',
      ],
      0,
      'All consumers re-render when the value changes. Use context for rarely changing values and a store with selectors for hot state.',
    ),
  ],
};
