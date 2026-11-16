import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const stateDesign: LessonSource = {
  id: 'react-state-design',
  title: 'Designing state: structure, lifting and reducers',
  level: 'Intermediate',
  summary:
    'Most React complexity is state in the wrong shape. This lesson covers how to decide what is state, how to structure it so it cannot contradict itself, where to keep it, and when to move from `useState` to `useReducer`.',
  objectives: [
    'Decide what should be state and what should be derived during render',
    'Structure state to avoid contradictions, duplication and deep nesting',
    'Lift state up to a shared parent and use a reducer with a typed action union',
  ],
  sections: [
    {
      heading: 'What counts as state',
      paragraphs: [
        'Before you write `useState`, ask whether the value should be state at all. State is data that **changes over time** and that **cannot be worked out from anything else**. A value you can calculate from props or other state is not state, it is a calculation: the total of a cart, a filtered list, a full name made from first and last name. Storing it as state creates a second copy that you must keep in sync, and sooner or later it drifts. Compute it during render, and use `useMemo` only if the calculation is genuinely slow.',
        'A short test: does the value come from the parent as a prop? Then it is not your state. Does it stay the same over time? Then it is a constant. Can you compute it from other state or props? Then derive it. Whatever is left is state. A very common smell is an effect that copies a prop into state, or one that recalculates a value after another value changes. Both are derived data in disguise, and the fix is to delete the state and the effect and compute the value inline.',
        'The setup of `useState` has one detail worth knowing: the initial value is used **only on the first render**, but an expression such as `useState(readFromStorage())` still runs on every render, throwing the result away. Pass a function, `useState(() => readFromStorage())`, a **lazy initializer**, and React calls it once.',
      ],
    },
    {
      heading: 'Structuring state',
      paragraphs: [
        'Good state is shaped so that it cannot say something impossible. Four principles help. **Group related state** that always changes together into one object or reducer instead of several variables. **Avoid contradictions**: two booleans such as `isLoading` and `isError` allow four combinations when only some make sense. A single `status` of `"idle" | "loading" | "error" | "success"`, the discriminated union from the TypeScript track, allows exactly the real ones. **Avoid redundancy**: do not store both a list and its length, or both an object and its id. And **avoid duplication**: if the same object is in a list and also in a "selected" variable, editing one leaves the other stale. Store the selected **id** and look the object up.',
        'Avoid **deeply nested** state. Updating `state.user.address.city` immutably means copying every level on the way down, which is verbose and easy to get wrong. Flatten it: keep a map from id to item, and keep lists of ids. This is called normalising, and it makes updating one item a single spread. Libraries such as Immer let you write updates that look like mutations and produce immutable results, and are worth using when nesting is unavoidable.',
        'The update patterns are always the same. To **add** to an array, spread: `[...items, item]`. To **remove**, `filter`. To **change one item**, `map`, returning a new object for the matching item and the original for the others. For an **object**, spread and override: `{ ...user, name }`. For a **nested** change, spread each level. Because each of these returns a new reference where something changed and keeps the old reference where nothing did, React and `memo` can cheaply tell what is different.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'structure.tsx',
          code: `// Contradictory: four combinations, only three make sense
const [isLoading, setIsLoading] = useState(false);
const [isError, setIsError] = useState(false);

// Better: one status, impossible states cannot be represented
type Status = 'idle' | 'loading' | 'error' | 'success';
const [status, setStatus] = useState<Status>('idle');

// Duplicated: editing the todo in the list leaves "selected" stale
const [todos, setTodos] = useState<Todo[]>([]);
const [selected, setSelected] = useState<Todo | null>(null);

// Better: keep the id, derive the object
const [selectedId, setSelectedId] = useState<number | null>(null);
const selected = todos.find((t) => t.id === selectedId) ?? null;

// Immutable updates
setTodos([...todos, newTodo]);                                   // add
setTodos(todos.filter((t) => t.id !== id));                      // remove
setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));   // change one`,
        },
      ],
    },
    {
      heading: 'Lifting state up',
      paragraphs: [
        'When two components need the same changing data, the state cannot live in either of them. Move it to their **closest common parent**, and pass the value down as a prop together with a function to change it. This is **lifting state up**, and it keeps a **single source of truth**: one place owns the data, and everything else displays it or asks it to change. A search box and a results list, two inputs that must stay in sync, or an accordion where opening one panel closes the others, all follow the same pattern.',
        'A component that displays a value and reports changes through props, with no state of its own, is called **controlled**. It is predictable and easy to test, and it is how you should build form inputs: the value comes from state and `onChange` updates it. The cost is **prop drilling**, passing props through components that do not use them. A few levels are fine. When it grows, the next lessons cover composition and context as the tools to reduce it. Resist moving state higher than it needs to go: state that only one component uses should stay in it, so that the rest of the tree does not re-render when it changes.',
      ],
    },
    {
      heading: 'Reducers for complex updates',
      paragraphs: [
        'When one component\'s state has many fields and many ways to change, handlers scatter updates across the file and become hard to reason about. **`useReducer`** gathers all the logic in one pure function: `(state, action) => newState`. The component calls `dispatch({ type: "added", todo })`, and the reducer decides what the new state is. That gives you one place to read every transition, makes updates easy to test without rendering, and pairs well with TypeScript: describe the actions as a **discriminated union**, and the compiler checks each `case` and every `dispatch` call.',
        'Choose between them by how many transitions there are. `useState` is right for a value or two with simple updates. A reducer fits state that several events touch in related ways, such as a cart, a multi-step form or a wizard. A reducer must be **pure**: it returns a new state and never mutates the old one, does not call APIs and does not use random values or the current time. Side effects stay in handlers and effects, and the results are dispatched as actions.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'reducer.tsx',
          code: `import { useReducer } from 'react';

interface Todo { id: number; text: string; done: boolean }

type Action =
  | { type: 'added'; text: string }
  | { type: 'toggled'; id: number }
  | { type: 'removed'; id: number };

function reducer(state: Todo[], action: Action): Todo[] {
  switch (action.type) {
    case 'added':
      return [...state, { id: Date.now(), text: action.text, done: false }];   // note: impure in real code; pass the id in the action
    case 'toggled':
      return state.map((t) => (t.id === action.id ? { ...t, done: !t.done } : t));
    case 'removed':
      return state.filter((t) => t.id !== action.id);
  }
}

export function Todos() {
  const [todos, dispatch] = useReducer(reducer, []);
  return (
    <ul>
      {todos.map((t) => (
        <li key={t.id}>
          <label>
            <input type="checkbox" checked={t.done} onChange={() => dispatch({ type: 'toggled', id: t.id })} />
            {t.text}
          </label>
          <button type="button" onClick={() => dispatch({ type: 'removed', id: t.id })}>Delete</button>
        </li>
      ))}
    </ul>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'What happens when a todo is toggled',
        steps: [
          'The user clicks a checkbox. The `onChange` handler calls `dispatch({ type: "toggled", id: 3 })`. It does not decide anything itself.',
          'React calls the reducer with the current state and that action. The `switch` matches `"toggled"`.',
          'The reducer maps over the todos and returns a new array. Todo 3 is a new object with `done` flipped, and the others are the same objects as before.',
          'React stores the new state and schedules a render, since the reference changed.',
          'The component re-runs, reads the new `todos` and renders the list, with the checkbox now checked.',
          'Because the reducer is pure, the same state and action always give the same result, so you can test it with plain function calls and no UI.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Keep reducers pure',
        body: 'Generating an id with `Date.now()` or `crypto.randomUUID()` inside the reducer makes it impure, and Strict Mode will expose that by calling it twice. Create the id in the event handler and include it in the action.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs cover this in depth: [Choosing the state structure](https://react.dev/learn/choosing-the-state-structure), [Updating objects in state](https://react.dev/learn/updating-objects-in-state), and [Thinking in React](https://react.dev/learn/thinking-in-react), which walks through deciding what is state. For the reducer pattern and its typing, read the [React TypeScript cheatsheets](https://github.com/typescript-cheatsheets/react), and for explanations of the model, see the [Overreacted blog](https://overreacted.io/).',
      ],
    },
  ],
  takeaways: [
    'State is data that changes and cannot be computed from anything else; derive the rest during render.',
    'Use a lazy initializer, `useState(() => ...)`, for expensive initial values.',
    'Group related state, avoid contradictions with a status union, and store ids instead of duplicated objects.',
    'Flatten nested state, and use spread, `filter` and `map` for immutable updates.',
    'Lift state to the closest common parent and keep a single source of truth.',
    'Use a pure `useReducer` with a typed action union when many events change related state.',
  ],
  recall: [
    {
      prompt: 'How do you decide whether a value should be state?',
      answer: 'It must change over time, not come from props, and not be computable from other state. Otherwise calculate it during render.',
    },
    {
      prompt: 'Why replace `isLoading` and `isError` with a single `status`?',
      answer: 'Two booleans allow contradictory combinations. A status union allows only the real states, which the compiler can also check.',
    },
    {
      prompt: 'What does lifting state up mean?',
      answer: 'Moving state to the closest common parent of the components that need it and passing the value and a setter down as props.',
    },
    {
      prompt: 'When is a reducer a better fit than `useState`?',
      answer: 'When many events change related state, so the transitions are better collected in one pure function that is easy to read and test.',
    },
  ],
  exercises: [
    {
      title: 'Refactor a messy component',
      prompt:
        'The component below stores too much. Remove the redundant state, replace the booleans with a status, store the selected id instead of the object, and convert the list updates to a reducer with a typed action union. Make sure the reducer is pure.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Inbox() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [count, setCount] = useState(0);
  const [unread, setUnread] = useState(0);
  const [selected, setSelected] = useState<Msg | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  function markRead(id: number) {
    const m = messages.find((x) => x.id === id)!;
    m.read = true;
    setMessages(messages);
    setUnread(unread - 1);
  }
  return null;
}`,
      },
      hints: [
        'Which values can be computed from the messages array?',
        'The selected message can be looked up by id each render.',
        'The reducer needs the id in the action, and must return a new array and new objects.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `interface Msg { id: number; text: string; read: boolean }
type Status = 'idle' | 'loading' | 'error' | 'success';

type Action =
  | { type: 'loaded'; messages: Msg[] }
  | { type: 'markedRead'; id: number };

function reducer(state: Msg[], action: Action): Msg[] {
  switch (action.type) {
    case 'loaded':
      return action.messages;
    case 'markedRead':
      return state.map((m) => (m.id === action.id ? { ...m, read: true } : m));
  }
}

function Inbox() {
  const [messages, dispatch] = useReducer(reducer, []);
  const [status, setStatus] = useState<Status>('idle');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const count = messages.length;                                  // derived
  const unread = messages.filter((m) => !m.read).length;          // derived
  const selected = messages.find((m) => m.id === selectedId) ?? null;   // derived
  return null;
}`,
        },
      ],
      explanation:
        'Count, unread and the selected message are derived from the list, so they cannot go stale. One status replaces two booleans, and the pure reducer returns new objects instead of mutating a message.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small inbox or todo app whose state is structured correctly, with a pure reducer covered by a few plain unit tests and no derived state stored anywhere.',
    minutes: 45,
    steps: [
      'Build a todo or inbox app with add, toggle, remove and a filter. Start by writing it carelessly with separate state for the count and the filtered list, and watch them drift out of sync after a quick sequence of actions.',
      'Refactor: delete the derived state, replace the booleans with a status union, store a selected id and look the item up.',
      'Move the list updates into a typed reducer. Write four small tests of the reducer with plain function calls, with no rendering.',
      'Add a second component that needs the filter, lift the filter state to the parent, and draw a small diagram of which component owns which state.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A cart total can be calculated from the items. Where should it live?',
      [
        'Computed during render',
        'In its own useState',
        'In an effect that sets state',
        'In a global variable',
      ],
      0,
      'A value derivable from existing state should be calculated, so it is always current. A separate copy can fall out of sync.',
    ),
    q(
      'Spot the bug',
      'After editing a todo in the list, the detail panel still shows the old text. What is the cause?',
      [
        'The selected object duplicates the list item',
        'Todos cannot be edited in a React app at all',
        'The list is being updated with the map method',
        'The detail panel has been given no key prop',
      ],
      0,
      'The selected state holds its own copy of the object, which the list update does not touch. Store the selected id and find the item in the list on each render.',
      `const [todos, setTodos] = useState<Todo[]>([]);\nconst [selected, setSelected] = useState<Todo | null>(null);\n// edit: setTodos(todos.map((t) => (t.id === id ? { ...t, text } : t)));`,
    ),
    q(
      undefined,
      'Two sibling components must show the same changing value. Where should the state go?',
      [
        'In their closest common parent',
        'Duplicated in both siblings',
        'In a module-level variable',
        'In the browser address bar only',
      ],
      0,
      'Lifting state to the closest common parent gives a single source of truth, which is passed down with a function to update it.',
    ),
    q(
      undefined,
      'Which reducer line breaks the rule that reducers must be pure?',
      [
        'Calling crypto.randomUUID() inside the case',
        'Returning a new array from filter',
        'Spreading the old state into a new object',
        'Switching on the action type',
      ],
      0,
      'A reducer must give the same output for the same input. A random or time-based value changes between calls, which Strict Mode exposes by calling it twice.',
    ),
    q(
      'Which is better',
      'You have an object `user` in state and want to change only its name. Which update is correct?',
      [
        'setUser({ ...user, name })',
        'user.name = name; setUser(user)',
        'setUser(user.name = name)',
        'delete user.name',
      ],
      0,
      'Spreading creates a new object with the change, so the reference differs and React sees an update. Mutating keeps the same reference.',
    ),
    q(
      'Predict the output',
      'How many times does `expensive()` run across ten renders of this component?',
      ['Once', 'Ten times', 'Never', 'Twice per render'],
      0,
      'A lazy initializer function is called only on the first render. Passing `expensive()` directly would call it on every render and discard the result.',
      `const [data, setData] = useState(() => expensive());`,
    ),
  ],
};
