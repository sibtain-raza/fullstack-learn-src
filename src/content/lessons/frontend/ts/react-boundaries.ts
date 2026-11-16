import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const reactBoundaries: LessonSource = {
  id: 'ts-react-boundaries',
  title: 'TypeScript in React and at data boundaries',
  level: 'Intermediate',
  summary:
    'How to type components, events and hooks without ceremony, why a cast on an API response is a lie, and how a schema validates data once and gives you the type for free.',
  objectives: [
    'Type component props, children, events and common hooks',
    'Validate data from outside the program with a schema and derive its type with `z.infer`',
    'Review generated TypeScript for `any`, double casts, ignores and unchecked responses',
  ],
  sections: [
    {
      heading: 'Typing components, events and hooks',
      paragraphs: [
        'A function component is just a function whose parameter is its props, so you type it like any function: describe the props with an interface and annotate the parameter. Children are typed `React.ReactNode`, which covers elements, strings, numbers, fragments and `null`. You do not need `React.FC`, and most teams avoid it because it adds nothing a plain function does not already give you. Optional props use `?` and default values go in the destructuring.',
        'Event handlers have types named after the element: `React.ChangeEvent<HTMLInputElement>`, `React.MouseEvent<HTMLButtonElement>` and `React.FormEvent<HTMLFormElement>`. Usually you do not write them at all: when you pass an inline arrow function to `onChange`, the type of `event` is inferred from the element. You write them only when you extract a handler into its own function. Native element props are available as `React.ComponentProps<"button">`, which is how you build a button that accepts every normal button attribute plus a few of your own.',
        'Hooks need types when TypeScript cannot guess them. `useState("")` infers `string`, but `useState<User | null>(null)` needs the argument because `null` alone says nothing about the later value. `useRef<HTMLInputElement>(null)` gives a ref whose `current` is the element or `null`. Reducers and context follow the same rule: describe the state and the action once, preferably as a discriminated union of actions, and the compiler checks every `dispatch` call.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Button.tsx',
          code: `import { useRef, useState, type ComponentProps, type ReactNode } from 'react';

interface CardProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function Card({ title, subtitle = '', children }: CardProps) {
  return (
    <section>
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
      {children}
    </section>
  );
}

type ButtonProps = ComponentProps<'button'> & { variant?: 'primary' | 'ghost' };

export function Button({ variant = 'primary', ...rest }: ButtonProps) {
  return <button data-variant={variant} {...rest} />;
}

export function SearchBox() {
  const [query, setQuery] = useState('');                  // inferred as string
  const [user, setUser] = useState<User | null>(null);     // needs the argument
  const input = useRef<HTMLInputElement>(null);

  return (
    <input
      ref={input}
      value={query}
      onChange={(event) => setQuery(event.target.value)}   // event type is inferred
    />
  );
}`,
        },
      ],
    },
    {
      heading: 'The boundary: a cast is a lie',
      paragraphs: [
        'Everything you have typed so far is checked while you build. But the data your app handles comes from outside at runtime: API responses, `localStorage`, the URL, form input, `postMessage`, environment variables. The compiler cannot know their shape, and the usual way to make the error go away, `const user = (await res.json()) as User`, simply **tells** the compiler to believe you. If the server changes a field name or returns an error page, your code keeps running with a value that is not a `User`, and the failure appears somewhere else, far from the cause.',
        'The fix is to **validate at the boundary**. A schema library such as Zod lets you describe the shape once, check data against it at runtime, and derive the TypeScript type from the same description. Your types and your checks can then never disagree, because there is one definition. `schema.parse(data)` returns the typed value or throws a descriptive error, and `schema.safeParse(data)` returns an object with `success` and either `data` or `error`, which suits user input where failure is normal.',
        'After the boundary, everything inside is plainly typed and trusted, with no further checks needed. That is far cheaper and safer than casting at every use. Put the schema next to the code that fetches the data, name the types from it, and treat a parsing failure as a real error to log, because it means the contract with the server broke.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'schema.ts',
          code: `import { z } from 'zod';

const UserSchema = z.object({
  id: z.number().int(),
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['admin', 'user']),
  nickname: z.string().optional(),
});

type User = z.infer<typeof UserSchema>;     // derived: no second definition to keep in sync

async function getUser(id: number): Promise<User> {
  const res = await fetch('/api/users/' + id);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return UserSchema.parse(await res.json());   // throws a clear error if the shape is wrong
}

const result = UserSchema.safeParse(JSON.parse(localStorage.getItem('user') ?? 'null'));
if (result.success) {
  console.log(result.data.name);               // typed as string
} else {
  console.warn(result.error.issues);           // what was wrong, field by field
}`,
        },
      ],
      walkthrough: {
        title: 'What happens when the server renames a field',
        steps: [
          'The API used to return `{ "name": "Sana" }` and now returns `{ "fullName": "Sana" }`. Your frontend code is unchanged.',
          'With the cast version, `res.json() as User` compiles and runs. `user.name` is `undefined`, and the page shows a blank where the name should be, or crashes later on `user.name.toUpperCase()`.',
          'With the schema, `UserSchema.parse(await res.json())` runs at the boundary and finds that `name` is missing.',
          'It throws an error listing the exact field and what was expected, at the line that loaded the data.',
          'Your error handling shows a message and reports the failure, and nothing downstream sees a malformed user.',
          'You fix the schema in one place, and the derived `User` type updates everywhere.',
        ],
      },
    },
    {
      heading: 'Small tools and review habits',
      paragraphs: [
        'Two features help you keep types precise. The **`satisfies` operator** checks that a value matches a type without widening it: `const routes = { home: "/", about: "/about" } satisfies Record<string, string>` verifies the shape and still remembers the exact keys, so `routes.home` is a known property and `routes.contact` is an error. And `as const` keeps literals narrow, as in the generics lesson.',
        'When you review generated TypeScript, scan for the escape hatches: `any`, `as unknown as T` (a double cast that overrides the compiler completely), `// @ts-ignore` and `// @ts-nocheck`, and non-null assertions `!`. Each is a place where the code stops being checked, so each needs a reason. Look for unchecked responses, an `await res.json()` assigned straight to a type, and for `enum`s where a union of literals would do, because unions erase to nothing and work with narrowing. Asking the assistant for "no any, no casts, validate with a schema" in the brief prevents most of this before you see it.',
      ],
      callout: {
        tone: 'warn',
        title: 'Types are not validation',
        body: 'A type annotation on a `fetch` result does not check the response. If the data matters, parse it with a schema, or at least a type guard, at the point where it enters the program.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React documentation has a short guide to [using TypeScript](https://react.dev/learn/typescript), and the [React TypeScript cheatsheets](https://github.com/typescript-cheatsheets/react) cover props, hooks, events and patterns in more depth. Read the [Zod documentation](https://zod.dev/) for objects, unions, transforms and error handling, and the [handbook chapter on narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html) for the guards behind it.',
      ],
    },
  ],
  takeaways: [
    'Type props with an interface, children as `ReactNode`, and let inline event handlers infer their types.',
    'Use `useState<T | null>(null)` and `useRef<HTMLElement>(null)` where inference needs help.',
    'A cast on external data is a lie: the compiler stops checking and the bug moves.',
    'Validate at the boundary with a schema, and derive the type with `z.infer`.',
    '`satisfies` checks a value against a type without widening it.',
    'In review, hunt for `any`, double casts, ignores, non-null assertions and unchecked responses.',
  ],
  recall: [
    {
      prompt: 'Why is `(await res.json()) as User` risky?',
      answer: 'The cast does not check anything. If the shape differs, the code keeps running with wrong data and fails later, far from the cause.',
    },
    {
      prompt: 'What does `z.infer<typeof Schema>` give you?',
      answer: 'The TypeScript type derived from the schema, so the type and the runtime validation come from one definition.',
    },
    {
      prompt: 'What does the `satisfies` operator do?',
      answer: 'It checks that a value matches a type while keeping the value\'s more precise inferred type instead of widening it.',
    },
    {
      prompt: 'Name three escape hatches to look for when reviewing generated TypeScript.',
      answer: '`any`, a double cast such as `as unknown as T`, and `@ts-ignore` or non-null assertions.',
    },
  ],
  exercises: [
    {
      title: 'Replace the cast with a schema',
      prompt:
        'The helper below trusts the server. Rewrite it using a schema for a todo (id number, title string, done boolean), return the derived type, and make the caller show a friendly message for a validation failure, but a different one for a network failure. Then type a `TodoItem` component with props for the todo and an `onToggle` handler.',
      starter: {
        lang: 'typescript',
        file: 'exercise.ts',
        code: `interface Todo { id: number; title: string; done: boolean }

async function getTodos(): Promise<Todo[]> {
  const res = await fetch('/api/todos');
  return (await res.json()) as Todo[];     // trusts the server
}

function TodoItem(props) {
  return null;
}`,
      },
      hints: [
        'Define the object schema, then an array of it, and derive Todo with z.infer.',
        'Use safeParse in the caller if you want to branch, or catch ZodError from parse.',
        'The component needs a props interface with the todo and a function that takes an id.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'exercise.ts',
          code: `import { z } from 'zod';

const TodoSchema = z.object({
  id: z.number(),
  title: z.string(),
  done: z.boolean(),
});
type Todo = z.infer<typeof TodoSchema>;

async function getTodos(): Promise<Todo[]> {
  const res = await fetch('/api/todos');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return z.array(TodoSchema).parse(await res.json());
}

async function load() {
  try {
    return await getTodos();
  } catch (error) {
    if (error instanceof z.ZodError) showMessage('The server sent unexpected data');
    else showMessage('Could not reach the server');
    return [];
  }
}

interface TodoItemProps {
  todo: Todo;
  onToggle: (id: number) => void;
}
function TodoItem({ todo, onToggle }: TodoItemProps) {
  return <li onClick={() => onToggle(todo.id)}>{todo.title}</li>;
}`,
        },
      ],
      explanation:
        'Parsing at the boundary means the rest of the code can trust `Todo`. The two error branches reflect two different failures: the network, and a broken contract.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small typed app slice with a validated API call, a typed component and a log of escape hatches found and removed.',
    minutes: 40,
    steps: [
      'In your Vite and TypeScript project, add `zod`, define a schema for a public API response, and derive the type. Replace any `as` casts on `fetch` results with `parse`.',
      'Change the mock or the endpoint so that it returns one wrong field. Confirm the error is thrown at the boundary and your UI shows a friendly message, not a crash.',
      'Write a `Button` component with `ComponentProps<"button">` and a `variant` prop, and a `useReducer` with a discriminated union of actions. Check that a wrong action is a compile error.',
      'Search a codebase (yours or an assistant\'s) for `any`, `as unknown as`, `@ts-ignore` and `!`. Fix three, and keep one with a comment that explains why it is safe.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The server renames `name` to `fullName`. The page quietly shows a blank name. What is the root cause?',
      [
        'The cast does not check the response',
        'Interfaces cannot contain string properties',
        'JSON is not allowed to contain names',
        'The component was rendered twice by React',
      ],
      0,
      'The `as User` cast tells the compiler to trust the data, so the wrong shape goes unnoticed. A schema would have failed at the boundary with a clear error.',
      `interface User { id: number; name: string }\nconst user = (await res.json()) as User;\nconsole.log(user.name.toUpperCase());`,
    ),
    q(
      undefined,
      'What is `User` in this code?',
      [
        'A type derived from the schema',
        'A runtime function that parses input',
        'A second copy of the schema object',
        'The literal string "User" at runtime',
      ],
      0,
      '`z.infer` computes the TypeScript type from the schema, so one definition drives both the runtime check and the static type.',
      `const UserSchema = z.object({ id: z.number(), name: z.string() });\ntype User = z.infer<typeof UserSchema>;`,
    ),
    q(
      undefined,
      'Which type is best for the children prop of a component?',
      ['React.ReactNode', 'string', 'JSX.Element or JSX.Element[]', 'any'],
      0,
      '`ReactNode` accepts elements, strings, numbers, fragments and null, which is everything React can render. `JSX.Element` rejects text and null.',
    ),
    q(
      undefined,
      'What does `useState<User | null>(null)` need the type argument for?',
      [
        'Null alone does not reveal the later type',
        'useState cannot infer string values on its own',
        'Hooks must always be given a generic argument',
        'It marks the state as read-only for React',
      ],
      0,
      'A literal `null` is inferred as just `null`, so later `setUser(user)` would be an error. The argument states the full type.',
    ),
    q(
      'Which is better',
      'You want to check an object against a type but keep its exact keys. Which operator fits?',
      ['satisfies', 'as', 'The any type', 'enum'],
      0,
      '`satisfies` checks compatibility without widening, so known keys stay known. A plain annotation or `as` would lose or override that precision.',
    ),
    q(
      undefined,
      'Which of these is a warning sign when reviewing generated TypeScript?',
      [
        'A double cast through unknown',
        'A discriminated union of actions',
        'A const assertion on a short list',
        'A readonly property on an interface',
      ],
      0,
      '`as unknown as T` overrides the compiler completely, so any mistake behind it is unchecked. The other three are tools that make types more precise.',
    ),
  ],
};
