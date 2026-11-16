import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const renderModel: LessonSource = {
  id: 'react-render-model',
  title: 'How React renders: components, state snapshots and commits',
  level: 'Intermediate',
  summary:
    'The mental model behind every React bug: a component is a function that describes the UI for one snapshot of state, React calls it again when state changes, compares the result and updates only what differs.',
  objectives: [
    'Explain a component as a pure function from props and state to a description of the UI',
    'Describe the trigger, render and commit steps, and what causes a component to re-render',
    'Predict state updates using the snapshot model, and use `key` to preserve or reset state',
  ],
  sections: [
    {
      heading: 'The UI is a function of state',
      paragraphs: [
        'In the DOM lessons you changed the page by hand: find an element, change its text, add a class. React reverses that. You describe **what the screen should look like for the current data**, and React works out how to get there. A component is a function that takes **props** (inputs from its parent) and returns **JSX**, a description of the UI. When the data changes, you do not edit the page. You call the function again with the new data and React updates the page to match.',
        'JSX looks like HTML but is JavaScript. `<Button size="lg">Save</Button>` compiles to a call that creates a plain object, an **element**, saying "I want a Button with these props and this child". These objects are cheap descriptions, not DOM nodes. A component returns a tree of them, and React uses the tree to decide what real DOM nodes to create or change. Components are composed like HTML: a component can render other components, passing data down as props, and props are **read-only**. A component must never change its own props.',
        'Data that changes over time lives in **state**, created with `useState`. State belongs to one component instance and persists between renders, unlike a normal local variable, which is thrown away each time the function runs. Changing state through its setter tells React that the data changed and the UI may need to be updated. That is the whole loop: events change state, state changes cause renders, renders describe the UI.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Counter.tsx',
          code: `import { useState } from 'react';

function Counter({ step = 1 }: { step?: number }) {
  const [count, setCount] = useState(0);        // state: survives between renders

  return (
    <button type="button" onClick={() => setCount(count + step)}>
      Clicked {count} times
    </button>
  );
}

export default function App() {
  return (
    <>
      <Counter />            {/* each instance has its own state */}
      <Counter step={5} />
    </>
  );
}`,
        },
      ],
    },
    {
      heading: 'Trigger, render, commit',
      paragraphs: [
        'Updating the screen happens in three steps. A **trigger** starts it: the first render of the app, or a state update in a component. **Rendering** means React calls your component functions to find out what should be on screen. When a component\'s state changes, React calls that component again, and then calls every component it rendered, recursively, unless you opt out. **Committing** is the step that touches the DOM: React compares the new description with the previous one and applies only the **differences** to the real DOM, such as changing a text node or adding a list item. The browser then paints.',
        'Two consequences are worth stating plainly. **"Render" does not mean "the DOM changed".** A component can render without any change being committed, if the output is the same. Rendering is just calling your function, and it is usually fast. And **a parent re-rendering re-renders its children** by default, even if their props did not change. This is normal and rarely a problem, and the performance lesson covers when it is. What you must never do is assume your function runs exactly once.',
        'React remembers state by **position in the tree**. If the same component type appears at the same place in two consecutive renders, React keeps its state. If it moves or is replaced by a different type, the state is dropped. The `key` prop is how you override this: a changed key means "this is a different instance", so state resets, and a stable key on list items means "this is the same item even though it moved". Using `key={userId}` on a profile form is a clean way to reset it when the user changes.',
      ],
      walkthrough: {
        title: 'What happens when you click the counter button',
        steps: [
          'You click. The `onClick` handler calls `setCount(count + 1)` with `count` equal to 0, so it asks for 1. React does not change anything yet; it schedules a re-render.',
          'The trigger has fired. React calls `Counter` again. This time `useState(0)` returns the stored value, 1, not the initial 0.',
          'The function returns new JSX: a button whose text is "Clicked 1 times". This is a new description, still not a DOM change.',
          'React compares it with the previous description and finds that only the text content differs.',
          'The commit step updates that one text node in the real DOM. The button element itself is reused.',
          'The browser paints the new text. The other `Counter` on the page was not touched, because its state did not change.',
        ],
      },
    },
    {
      heading: 'State is a snapshot',
      paragraphs: [
        'The most confusing idea, and the most important, is that every render has its **own snapshot** of props and state. Inside one run of your component, `count` is a constant: it does not change when you call `setCount`. The setter only asks React for another render, in which `count` will have a new value. So an event handler always sees the values from the render that created it. This explains behaviours that surprise people: calling `setCount(count + 1)` three times in a row increases the count by one, not three, because all three calls read the same snapshot value 0 and each asks for 1.',
        'When the next value depends on the previous one, pass an **updater function**: `setCount((c) => c + 1)`. React queues the functions and applies them in order to the latest value, so three calls add three. Also treat state as **immutable**: never change an object or array in place. Create a copy with the change, as in `setItems([...items, newItem])` or `setUser({ ...user, name })`. React decides whether anything changed by comparing references, so mutating in place leaves the reference the same and React sees no change.',
        '**Rendering must be pure.** A component should behave like a math function: the same props and state always produce the same JSX, and it does not change anything outside itself while rendering, no modifying variables declared outside, no network calls, no writing to the DOM. Side effects belong in **event handlers** (in response to a user) or **effects** (to sync with the outside world), covered in a later lesson. React\'s Strict Mode in development calls your components twice on purpose, so an impure component, one that depends on something that changes between calls, shows up as a bug straight away.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'snapshot.tsx',
          code: `function Demo() {
  const [count, setCount] = useState(0);

  function addThree() {
    setCount(count + 1);          // asks for 0 + 1
    setCount(count + 1);          // still the snapshot value 0: asks for 0 + 1
    setCount(count + 1);          // again 1  -> the count ends up 1
  }

  function addThreeCorrectly() {
    setCount((c) => c + 1);       // updater: 0 -> 1
    setCount((c) => c + 1);       // 1 -> 2
    setCount((c) => c + 1);       // 2 -> 3
  }

  const [items, setItems] = useState<string[]>([]);
  function addBad(text: string) {
    items.push(text);             // mutates in place: same reference, React sees no change
    setItems(items);
  }
  function addGood(text: string) {
    setItems([...items, text]);   // a new array: React sees the change
  }
  return null;
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Never change variables outside the component while rendering',
        body: 'A component that increments a module-level counter, reads the current time, or calls Math.random during render returns different output for the same inputs. Strict Mode double-calls components to expose this. Move such work into an event handler or an effect.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official React tutorial is the best source for this model. Read [Render and commit](https://react.dev/learn/render-and-commit), [State as a component\'s memory](https://react.dev/learn/state-a-components-memory), [Keeping components pure](https://react.dev/learn/keeping-components-pure), [Updating objects in state](https://react.dev/learn/updating-objects-in-state) and [Thinking in React](https://react.dev/learn/thinking-in-react). Dan Abramov\'s [Overreacted blog](https://overreacted.io/) and Josh Comeau\'s [React articles](https://www.joshwcomeau.com/react/) go deeper on the mental model.',
      ],
    },
  ],
  takeaways: [
    'A component is a function from props and state to a description of the UI.',
    'Updating has three steps: trigger, render (call the function), commit (apply the differences).',
    'Rendering is not the same as the DOM changing, and a parent render re-renders children.',
    'Every render has its own snapshot; use an updater function when the new value depends on the old.',
    'Treat state as immutable and replace objects and arrays instead of changing them.',
    'Rendering must be pure; side effects go in handlers and effects. A changed `key` resets state.',
  ],
  recall: [
    {
      prompt: 'What are the three steps React takes to update the screen?',
      answer: 'Trigger (first render or a state update), render (call components to get the new description) and commit (apply the differences to the DOM).',
    },
    {
      prompt: 'Why does calling `setCount(count + 1)` three times add only one?',
      answer: 'All three calls read the same snapshot value of `count` from the current render. Use `setCount((c) => c + 1)` to chain updates.',
    },
    {
      prompt: 'Why must you not push onto a state array in place?',
      answer: 'React compares references. Mutating in place keeps the same reference, so it sees no change. Create a new array instead.',
    },
    {
      prompt: 'What does changing a component\'s `key` do?',
      answer: 'React treats it as a new instance, so its state is reset. A stable key on list items keeps state attached to the right item when the order changes.',
    },
  ],
  exercises: [
    {
      title: 'Predict, then fix the component',
      prompt:
        'Before running, say what the counter shows after one click on each button. Then fix `Cart` so that adding an item re-renders correctly, the total is not stored as separate state, and the form resets when the selected product changes.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Buttons() {
  const [n, setN] = useState(0);
  return (
    <>
      <button onClick={() => { setN(n + 1); setN(n + 1); setN(n + 1); }}>A</button>
      <button onClick={() => { setN((c) => c + 1); setN((c) => c + 1); setN((c) => c + 1); }}>B</button>
      <p>{n}</p>
    </>
  );
}

function Cart({ productId }: { productId: string }) {
  const [items, setItems] = useState<{ name: string; price: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [note, setNote] = useState('');

  function add(name: string, price: number) {
    items.push({ name, price });
    setItems(items);
    setTotal(total + price);
  }
  return <input value={note} onChange={(e) => setNote(e.target.value)} />;
}`,
      },
      hints: [
        'In A, what value of n do all three calls see? In B, what does each updater receive?',
        'The total can be calculated from the items every render, so it does not need state.',
        'A key on the form (or on the component using it) controls whether state resets.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// A adds 1 (all three calls read the snapshot 0). B adds 3 (the updater sees the latest value).

function Cart({ productId }: { productId: string }) {
  const [items, setItems] = useState<{ name: string; price: number }[]>([]);
  const total = items.reduce((sum, item) => sum + item.price, 0);   // derived, not state

  function add(name: string, price: number) {
    setItems([...items, { name, price }]);                          // new array
  }
  return (
    <>
      <p>Total: {total}</p>
      <NoteForm key={productId} />                                  {/* new product, fresh form */}
    </>
  );
}

function NoteForm() {
  const [note, setNote] = useState('');
  return <input value={note} onChange={(e) => setNote(e.target.value)} />;
}`,
        },
      ],
      explanation:
        'The first answer follows from the snapshot model. In Cart, replacing the array makes React see the change, the total is derived instead of duplicated, and the key resets the note state when the product changes.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small React app (Vite, TypeScript) that demonstrates the snapshot behaviour, immutable updates and key-based reset, with the React DevTools Profiler open to show which components rendered.',
    minutes: 40,
    steps: [
      'Create a Vite React and TypeScript project. Build the `Buttons` component from the exercise, click each button, and write down the results against your predictions.',
      'Build a cart that stores an array in state. First mutate it with `push` and observe that nothing updates, then fix it with spread. Remove the stored total and compute it during render.',
      'Add a form that keeps a note per product, then switch products. Show the stale note, then fix it with `key={productId}`.',
      'Install the React DevTools extension, record a Profiler session while clicking, and write down which components re-rendered for each action and why.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'After one click on the button, what does the paragraph show?',
      ['1', '3', '0', '2'],
      0,
      'Each call reads the snapshot value `n`, which is 0, and asks for 1, so React ends with 1. Updater functions such as `setN((c) => c + 1)` would chain and give 3.',
      `const [n, setN] = useState(0);\nfunction onClick() {\n  setN(n + 1);\n  setN(n + 1);\n  setN(n + 1);\n}\n// <p>{n}</p>`,
    ),
    q(
      undefined,
      'What does a state setter such as `setCount(5)` do to the `count` variable in the running function?',
      [
        'Nothing, because it schedules a new render',
        'It changes the variable at once',
        'It changes it after the function returns',
        'It changes it in every component',
      ],
      0,
      'Each render has its own snapshot, so `count` stays the same for the rest of that run. The new value appears in the next render that the setter schedules.',
    ),
    q(
      'Spot the bug',
      'Clicking Add does not update the list on screen. What is the cause?',
      [
        'The array is mutated, so its reference is unchanged',
        'The push method is not available on state arrays',
        'The useState hook is unable to hold any arrays',
        'The list items need to be wrapped in a fragment',
      ],
      0,
      'React compares references to detect change. Mutating the array with `push` keeps the same reference, so the update is ignored. Create a new array with spread.',
      `function add(text: string) {\n  items.push(text);\n  setItems(items);\n}`,
    ),
    q(
      undefined,
      'What happens when a parent component re-renders and its child receives the same props?',
      [
        'The child function is called again by default',
        'The child is skipped automatically',
        'The child state is reset',
        'The DOM is rebuilt from scratch',
      ],
      0,
      'By default React re-renders children when their parent renders. That is usually cheap, and `memo` is one way to skip it when it matters.',
    ),
    q(
      undefined,
      'You want a profile form to start fresh whenever the selected user changes. What is the cleanest approach?',
      [
        'Give the form a key equal to the user id',
        'Call setState inside render',
        'Reload the whole page',
        'Store the form in a global variable',
      ],
      0,
      'A changed key tells React this is a new component instance, so its state is discarded and initialised again. No effect or manual reset is needed.',
    ),
    q(
      'Which is better',
      'A cart total can be computed from the list of items. How should it be handled?',
      [
        'Calculate it during render from the items',
        'Keep it in a separate state variable',
        'Store it in localStorage',
        'Update it inside an effect',
      ],
      0,
      'A value derived from existing state should be calculated, not stored. Duplicated state can fall out of sync, while a calculation is always current.',
    ),
  ],
};
