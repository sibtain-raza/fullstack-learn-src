import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const formsLists: LessonSource = {
  id: 'react-forms-lists',
  title: 'Lists, keys and forms',
  level: 'Intermediate',
  summary:
    'Rendering collections correctly with stable keys, controlled and uncontrolled inputs, validation that is accessible, and the form actions and hooks that React 19 added for submitting data.',
  objectives: [
    'Render lists with stable keys and explain what goes wrong with index keys',
    'Choose between controlled and uncontrolled inputs and build a validated, accessible form',
    'Use form actions, `useActionState` and `useOptimistic` for submit and pending states',
  ],
  sections: [
    {
      heading: 'Rendering lists and the key prop',
      paragraphs: [
        'To render a collection, map the array to elements: `items.map((item) => <li key={item.id}>{item.name}</li>)`. The `key` is how React matches an element in the new render to the one from the previous render, so it can **keep state with the right item and move DOM nodes instead of rebuilding them** when the list changes. Without a stable key, React cannot tell whether an item was added, removed or reordered, and it falls back to matching by position.',
        'Matching by position is the source of the classic bug. If you use the array **index** as the key and the list is reordered, filtered or has an item inserted at the top, the keys no longer follow the items. State inside the rows, such as the text typed into an input or whether a row is expanded, **stays with the position**, not with the item, so the typed text appears next to the wrong item. The key must be **unique among siblings, stable across renders and tied to the item**: a database id, a slug, or an id generated when the item was created. Do not generate keys during render with `Math.random()` or `Date.now()`, since a different key each time forces React to remount every row on every render.',
        'Treat lists as derived data. Filtering and sorting should happen during render from the source array and the current filter state, not in state of their own, as in the state design lesson. Handle the empty state explicitly, since a list that quietly renders nothing looks broken. For very long lists, rendering all rows is the problem, and virtualisation, covered in the performance track, is the answer, not key tricks.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'list.tsx',
          code: `interface Todo { id: number; text: string; done: boolean }

function TodoList({ todos, filter }: { todos: Todo[]; filter: 'all' | 'open' }) {
  const visible = filter === 'open' ? todos.filter((t) => !t.done) : todos;   // derived, not state

  if (visible.length === 0) return <p>Nothing to do. Enjoy the quiet.</p>;    // explicit empty state

  return (
    <ul>
      {visible.map((todo) => (
        <li key={todo.id}>                         {/* stable id, not the index */}
          <input defaultValue={todo.text} />       {/* typed text now follows the todo */}
        </li>
      ))}
    </ul>
  );
}

// Bad: key={index}. After removing the first todo, the second todo's row
// reuses the first row's input, so the old typed text shows up under the wrong item.`,
        },
      ],
      walkthrough: {
        title: 'Why index keys break after a reorder',
        steps: [
          'The list renders three todos A, B and C with keys 0, 1 and 2. Each row has an input, and you type "draft" into the input of row B (key 1).',
          'You delete todo A. The array becomes B, C, and the new keys by index are 0 and 1.',
          'React compares the new keys with the old. Key 0 still exists, key 1 still exists and key 2 is gone, so React removes the last row.',
          'The row with key 0 is reused and now receives todo B\'s props. The row with key 1, the one that had your typed "draft", is reused and receives todo C\'s props.',
          'The text "draft" is now sitting next to todo C, although you typed it for B. The data moved but the state stayed behind.',
          'With `key={todo.id}`, React would have seen that the row for A was removed and kept the rows for B and C, along with their state.',
        ],
      },
    },
    {
      heading: 'Controlled and uncontrolled inputs',
      paragraphs: [
        'There are two ways to handle a form field. In a **controlled** input, React state is the source of truth: you pass `value={state}` and update the state in `onChange`. Every keystroke goes through your code, which lets you format, validate or disable things as the user types, and keeps the UI and the data in step. If you set `value` without an `onChange`, the field becomes read-only, and React warns you. An input that switches between controlled and uncontrolled, usually because the state starts as `undefined`, also triggers a warning, so initialise with an empty string.',
        'In an **uncontrolled** input, the DOM keeps the value and you read it when you need it, through a ref or, better for forms, through `FormData` on submit: `new FormData(event.currentTarget)`. You can set a starting value with `defaultValue`. Uncontrolled fields need less code and less re-rendering, and they are a good fit for simple forms where you only need the values at submit time. A practical rule: use **uncontrolled with FormData** by default, and make a field **controlled** when something else on the screen depends on its value as the user types, such as live validation, a character counter or a dependent field.',
        'For many fields, avoid one state variable and one handler per field. Give each input a `name`, keep one object in state, and write one handler that updates `{ ...form, [event.target.name]: value }`, using `event.target.checked` for checkboxes. For large or complex forms with many rules, a library such as React Hook Form reduces re-renders and boilerplate, and pairs well with a Zod schema for validation, so the same schema validates in the browser and on the server.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'form.tsx',
          code: `import { useState, type FormEvent } from 'react';
import { z } from 'zod';

const Schema = z.object({
  email: z.string().email('Enter an email like name@example.com'),
  age: z.coerce.number().int().min(18, 'You must be 18 or older'),
});

export function SignupForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));   // uncontrolled values
    const result = Schema.safeParse(data);
    if (!result.success) {
      const next: Record<string, string> = {};
      for (const issue of result.error.issues) next[String(issue.path[0])] = issue.message;
      setErrors(next);
      return;                                                              // keep what the user typed
    }
    setErrors({});
    save(result.data);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="email"
             aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'email-error' : undefined} />
      {errors.email && <p id="email-error">{errors.email}</p>}

      <label htmlFor="age">Age</label>
      <input id="age" name="age" type="number"
             aria-invalid={Boolean(errors.age)} aria-describedby={errors.age ? 'age-error' : undefined} />
      {errors.age && <p id="age-error">{errors.age}</p>}

      <button type="submit">Create account</button>
    </form>
  );
}`,
        },
      ],
    },
    {
      heading: 'Form actions, pending states and optimistic UI',
      paragraphs: [
        'React 19 added first-class support for submitting forms. You can pass a function to a form\'s **`action`** prop instead of `onSubmit`. React calls it with the `FormData`, resets uncontrolled fields after a successful submit, and treats the call as a **transition**, so the interface stays responsive while an async action runs. The action can be async, and the form can also be given a server function when you use a framework that supports it, which the Next.js track covers.',
        'Three hooks make the surrounding states easy. **`useActionState(action, initialState)`** returns the latest result of the action, such as validation errors or a success message, a wrapped action to pass to the form, and a **pending** flag, replacing the hand-written loading and error state. **`useFormStatus()`**, used in a component rendered **inside** the form, gives you `pending`, so a reusable submit button can disable itself without props. **`useOptimistic(state)`** shows the **expected** result immediately, such as a new comment appearing in the list, and automatically reverts to the real state if the action fails or finishes, which makes interfaces feel instant without manual rollback code.',
        'Whichever style you use, the same user-facing rules apply. Disable or ignore the button while a submit is pending to prevent a double submit, show a message when it fails and keep the typed data, announce success or errors to assistive technology with a live region, and validate again on the server, because browser validation can always be bypassed.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'actions.tsx',
          code: `import { useActionState, useOptimistic } from 'react';
import { useFormStatus } from 'react-dom';

type FormState = { message: string; ok: boolean };

async function addComment(prev: FormState, formData: FormData): Promise<FormState> {
  const text = String(formData.get('text') ?? '').trim();
  if (!text) return { message: 'Write something first', ok: false };
  const res = await fetch('/api/comments', { method: 'POST', body: JSON.stringify({ text }) });
  return res.ok ? { message: 'Posted', ok: true } : { message: 'Could not post, try again', ok: false };
}

function SubmitButton() {
  const { pending } = useFormStatus();                 // must be rendered inside the form
  return <button type="submit" disabled={pending}>{pending ? 'Posting...' : 'Post'}</button>;
}

export function Comments({ comments }: { comments: string[] }) {
  const [state, formAction] = useActionState(addComment, { message: '', ok: false });
  const [shown, addOptimistic] = useOptimistic(comments, (current, text: string) => [...current, text]);

  return (
    <>
      <ul>{shown.map((c) => <li key={c}>{c}</li>)}</ul>
      <form
        action={async (formData) => {
          addOptimistic(String(formData.get('text')));  // appears at once, reverts if the action fails
          await formAction(formData);
        }}
      >
        <label htmlFor="text">Comment</label>
        <input id="text" name="text" />
        <SubmitButton />
        <p role="status">{state.message}</p>
      </form>
    </>
  );
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Check what your React version supports',
        body: 'The form actions and their hooks are part of React 19. The older approach, an `onSubmit` handler with `preventDefault` and your own pending and error state, is still valid and you will see it in most existing code, so know both.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs explain [rendering lists](https://react.dev/learn/rendering-lists) and keys, [sharing state between components](https://react.dev/learn/sharing-state-between-components), the [`input` component](https://react.dev/reference/react-dom/components/input) with its controlled and uncontrolled forms, the [`form` component](https://react.dev/reference/react-dom/components/form) and the hooks [`useActionState`](https://react.dev/reference/react/useActionState) and [`useOptimistic`](https://react.dev/reference/react/useOptimistic). For larger forms see [React Hook Form](https://react-hook-form.com/), and for validation [Zod](https://zod.dev/).',
      ],
    },
  ],
  takeaways: [
    'Keys let React match items between renders; use a stable, unique id, never the index or a random value.',
    'Index keys leave state behind when items are inserted, removed or reordered.',
    'Derive filtered and sorted lists during render and show an explicit empty state.',
    'Use uncontrolled inputs with `FormData` by default; make a field controlled when the UI depends on it live.',
    'Associate errors with fields, validate again on the server, and keep the data when validation fails.',
    'React 19 form actions with `useActionState`, `useFormStatus` and `useOptimistic` replace hand-written pending and rollback code.',
  ],
  recall: [
    {
      prompt: 'What makes a good `key`?',
      answer: 'It is unique among siblings, stable across renders and tied to the item itself, such as a database id. It is not the index and not a random value generated during render.',
    },
    {
      prompt: 'What goes wrong with `key={index}` when you delete the first item?',
      answer: 'Keys no longer follow the items, so state in the rows, such as typed input, stays at its position and ends up attached to the wrong item.',
    },
    {
      prompt: 'When should an input be controlled?',
      answer: 'When something else on screen depends on its value while the user types, such as live validation or a counter. Otherwise uncontrolled with `FormData` is simpler.',
    },
    {
      prompt: 'What does `useOptimistic` do?',
      answer: 'It shows the expected result immediately while an action runs, and reverts to the real state if the action fails or completes.',
    },
  ],
  exercises: [
    {
      title: 'Fix the list and the form',
      prompt:
        'The component below has three bugs: keys, a controlled input with no handler, and a submit that clears the data when it fails. Find them, rewrite it, and add an empty state and an accessible error message.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Notes({ notes }: { notes: { id: number; text: string }[] }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setDraft('');
    const res = await fetch('/api/notes', { method: 'POST', body: draft });
    if (!res.ok) setError('Failed');
  }

  return (
    <>
      <ul>
        {notes.map((n, i) => (
          <li key={i}><input defaultValue={n.text} /></li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <input value={draft} />
        <button>Add</button>
        {error}
      </form>
    </>
  );
}`,
      },
      hints: [
        'What happens to the typed text in a row when a note above it is deleted?',
        'A value prop without an onChange handler makes the input read-only.',
        'Only clear the draft after the request succeeds.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `function Notes({ notes }: { notes: { id: number; text: string }[] }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/notes', { method: 'POST', body: draft });
    if (!res.ok) { setError('Could not save your note. Try again.'); return; }   // keep the draft
    setError('');
    setDraft('');                                                                 // clear on success only
  }

  return (
    <>
      {notes.length === 0 ? (
        <p>No notes yet.</p>
      ) : (
        <ul>
          {notes.map((n) => (
            <li key={n.id}><input defaultValue={n.text} aria-label={'Note ' + n.id} /></li>
          ))}
        </ul>
      )}
      <form onSubmit={submit}>
        <label htmlFor="draft">New note</label>
        <input id="draft" value={draft} onChange={(e) => setDraft(e.target.value)}
               aria-invalid={Boolean(error)} aria-describedby={error ? 'draft-error' : undefined} />
        <button type="submit">Add</button>
        {error && <p id="draft-error" role="alert">{error}</p>}
      </form>
    </>
  );
}`,
        },
      ],
      explanation:
        'The id key keeps typed text with the right note, the onChange handler makes the input controlled, and the draft is cleared only when saving succeeds. The error is linked to the field and announced.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A notes or comments app with a keyed list, an accessible validated form with Zod, a pending state and an optimistic update, plus a recorded demonstration of the index-key bug.',
    minutes: 50,
    steps: [
      'Render a list of rows that each contain an input. Use `key={index}`, type into the second row, delete the first and screenshot the stale text. Then switch to stable ids and repeat.',
      'Build a signup form with a Zod schema, errors linked with `aria-describedby`, `aria-invalid`, and a focused error summary after a failed submit. Verify with the keyboard.',
      'Add a fake API with a one-second delay that sometimes fails. Show a pending state, prevent a double submit, and keep the typed data when it fails.',
      'Add an optimistic comment with `useOptimistic` (or a manual version with `useState`) and confirm it rolls back when the fake API rejects.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'After deleting the first row, the typed text appears next to the wrong item. What is the cause?',
      [
        'The index is used as the key',
        'The list is rendered with map',
        'The input uses defaultValue',
        'The array is stored in state',
      ],
      0,
      'Index keys follow positions, not items, so state inside rows stays at its position when items shift. A stable id keeps state with the item.',
      `{items.map((item, i) => (\n  <li key={i}><input defaultValue={item.text} /></li>\n))}`,
    ),
    q(
      'Spot the bug',
      'The user cannot type into this field at all. What is the cause?',
      [
        'A value prop without an onChange handler',
        'The input has no id attribute',
        'The state starts as an empty string',
        'The form has no action',
      ],
      0,
      'Setting `value` makes the input controlled, and without an `onChange` that updates the state, React keeps showing the same value, so typing has no effect.',
      `const [name, setName] = useState('');\nreturn <input value={name} />;`,
    ),
    q(
      undefined,
      'Which is a good key for items that come from a database?',
      [
        'The record id',
        'The array index',
        'A random number made during render',
        'The current time',
      ],
      0,
      'A key must be stable and tied to the item. A record id never changes for the item, while an index or a random value breaks matching across renders.',
    ),
    q(
      undefined,
      'When is it most reasonable to make an input controlled?',
      [
        'When live validation depends on its value',
        'For every single field in every form, always',
        'Only for checkboxes and radio button groups',
        'Never at all, because the pattern is deprecated',
      ],
      0,
      'Controlled inputs are useful when something else must react to each keystroke. Simple forms read values from `FormData` on submit and need no state.',
    ),
    q(
      undefined,
      'What does `useOptimistic` do when the server call fails?',
      [
        'It reverts to the real state',
        'It keeps showing the optimistic value',
        'It reloads the page',
        'It retries forever',
      ],
      0,
      'The optimistic value is temporary. When the action finishes or fails, React goes back to the actual state, so no manual rollback code is needed.',
    ),
    q(
      'Which is better',
      'A submit request fails. What should the form do with what the user typed?',
      [
        'Keep it and show a clear error',
        'Clear it so they start over',
        'Replace it with example data',
        'Reload the page',
      ],
      0,
      'Losing typed data on failure is frustrating. Keep it, explain the problem in text linked to the field, and let the user retry.',
    ),
  ],
};
