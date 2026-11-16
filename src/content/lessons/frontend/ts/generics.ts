import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const generics: LessonSource = {
  id: 'ts-generics',
  title: 'Generics, keyof and utility types',
  level: 'Intermediate',
  summary:
    'How a type parameter links the input of a function to its output, how to constrain it, how `keyof`, `typeof` and indexed access derive types from values and other types, and which built-in utility types save you from rewriting shapes.',
  objectives: [
    'Write generic functions and types with constraints and defaults',
    'Derive types with `keyof`, `typeof`, indexed access and `as const`',
    'Use `Partial`, `Pick`, `Omit`, `Record`, `ReturnType` and `Awaited` instead of redefining types',
  ],
  sections: [
    {
      heading: 'A generic is a type that stays connected',
      paragraphs: [
        'Suppose you write a function that returns the first element of an array. Typed as `(items: any[]) => any`, it loses everything: the caller gets back `any` and the compiler stops helping. Typed with a **type parameter**, `function first<T>(items: T[]): T`, it keeps the connection. If you pass `string[]`, `T` is `string` and the result is a `string`. If you pass `number[]`, it is a `number`. `T` is a placeholder for a type that is decided each time the function is used, and the compiler almost always works it out from the arguments, so you rarely write it yourself.',
        'You already use generics. `Array<number>` and `number[]` are the same thing, `Promise<User>` is a promise that fulfils with a `User`, and `Map<string, number>` has two type parameters. In React, `useState<string>("")` and `useRef<HTMLInputElement>(null)` pass the type explicitly when it cannot be inferred. When you design a function or a type whose behaviour is the same for many types but whose inputs and outputs are related, a generic is the tool.',
        'Generic types follow the same idea. `interface ApiResponse<T> { data: T; error?: string }` describes any response, and `ApiResponse<User[]>` fixes it to a list of users. A parameter can have a **default**, `<T = string>`, used when none is given, and a type can have several parameters when two types are related, such as `<Key, Value>`.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'generics.ts',
          code: `function first<T>(items: T[]): T | undefined {
  return items[0];
}
const a = first([1, 2, 3]);          // a: number | undefined   (T inferred as number)
const b = first(['x', 'y']);         // b: string | undefined

interface ApiResponse<T> {
  data: T;
  error?: string;
}

async function getJson<T>(url: string): Promise<ApiResponse<T>> {
  const res = await fetch(url);
  return res.json() as Promise<ApiResponse<T>>;   // note: a cast, the shape is not checked
}

const users = await getJson<User[]>('/api/users');
users.data[0].name;                  // typed as string

function pair<A, B>(a: A, b: B): [A, B] { return [a, b]; }
const p = pair('id', 7);             // [string, number]`,
        },
      ],
    },
    {
      heading: 'Constraints: what a type parameter must be',
      paragraphs: [
        'An unconstrained `T` could be anything, so inside the function you can do almost nothing with it. `function longest<T>(a: T, b: T) { return a.length > b.length ? a : b }` fails because `T` might not have a `length`. A **constraint** with `extends` states a requirement: `function longest<T extends { length: number }>(a: T, b: T): T`. Now any string, array or object with a numeric `length` is accepted, and the result keeps its exact type instead of being widened to the constraint.',
        'The constraint `K extends keyof T` is the most useful one. The operator **`keyof T`** produces a union of the property names of `T`, so for `{ id: number; name: string }` it is `"id" | "name"`. An **indexed access type** `T[K]` is the type of the property `K` on `T`. Together they let you write a safe property getter whose return type depends on the key you pass, which is how libraries type things like `get(user, "name")`.',
        'Two more operators derive types from values. **`typeof`** in a type position gives the type of a value: `type Config = typeof defaultConfig` keeps the type in step with the object. And **`as const`** freezes a literal to its narrowest form, so `const roles = ["admin", "user"] as const` is a readonly tuple, and `(typeof roles)[number]` is the union `"admin" | "user"`. That gives you one source of truth for both the runtime list and the type.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'constraints.ts',
          code: `function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
longest('abc', 'de');                // ok, returns string
longest([1, 2], [3]);                // ok, returns number[]
longest(5, 10);                      // Error: number has no length

function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const user = { id: 1, name: 'Sana' };
const n = getProp(user, 'name');     // n: string
getProp(user, 'email');              // Error: '"email"' is not assignable to '"id" | "name"'

const roles = ['admin', 'editor', 'viewer'] as const;
type Role = (typeof roles)[number];  // 'admin' | 'editor' | 'viewer'

const defaults = { retries: 3, verbose: false };
type Options = typeof defaults;      // { retries: number; verbose: boolean }`,
        },
      ],
      walkthrough: {
        title: 'How the compiler checks `getProp(user, "name")`',
        steps: [
          'It looks at the first argument, `user`, and infers `T` as `{ id: number; name: string }`.',
          '`keyof T` is therefore `"id" | "name"`, which is the constraint the second type parameter must satisfy.',
          'The second argument is the literal `"name"`. The compiler infers `K` as `"name"` and checks it against the constraint, and it passes.',
          'The return type is `T[K]`, which resolves to `T["name"]`, which is `string`. So `n` is a `string`.',
          'For `getProp(user, "email")`, `K` would be `"email"`, which is not in `"id" | "name"`, so the call is rejected at compile time.',
          'All of this is erased in the output, which is just `obj[key]`.',
        ],
      },
    },
    {
      heading: 'Utility types you should know',
      paragraphs: [
        'TypeScript ships with generic helpers that transform an existing type, so you describe a shape once and derive the variants. `Partial<T>` makes every property optional, the right type for a patch or an update form. `Required<T>` does the opposite. `Readonly<T>` makes every property read-only. `Pick<T, "a" | "b">` keeps only the listed properties, and `Omit<T, "a">` removes them, which is how you build a "create" type from a stored one without its generated `id`.',
        '`Record<K, V>` describes an object whose keys are `K` and values are `V`: `Record<Role, string[]>` has a list for every role and the compiler complains if one is missing. `ReturnType<typeof fn>` extracts what a function returns, and `Awaited<T>` unwraps a promise, so `Awaited<ReturnType<typeof getUser>>` is the user type without writing it twice. Deriving types this way keeps them from drifting apart when something changes.',
        'Use generics where they relate types, and not before. A function with a type parameter that appears only once, such as `function log<T>(x: T): void`, gains nothing over a plain `unknown` parameter, and heavy generic signatures are hard to read. If a reader needs a minute to understand a type, a simpler design is usually better.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'utility.ts',
          code: `interface User {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

type UserPatch = Partial<User>;                          // every field optional
type NewUser = Omit<User, 'id'>;                         // id is generated by the server
type UserCard = Pick<User, 'name' | 'email'>;
type RoleLabels = Record<User['role'], string>;          // { admin: string; user: string }

const labels: RoleLabels = { admin: 'Administrator' };   // Error: property 'user' is missing

async function loadUser() { return { id: 1, name: 'Sana' }; }
type Loaded = Awaited<ReturnType<typeof loadUser>>;      // { id: number; name: string }`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The handbook has chapters on [generics](https://www.typescriptlang.org/docs/handbook/2/generics.html), [keyof](https://www.typescriptlang.org/docs/handbook/2/keyof-types.html), [creating types from types](https://www.typescriptlang.org/docs/handbook/2/types-from-types.html) and the [utility types](https://www.typescriptlang.org/docs/handbook/utility-types.html). Practise on the [type-challenges repository](https://github.com/type-challenges/type-challenges), starting with the easy set, and read the [TypeScript Deep Dive book](https://basarat.gitbook.io/typescript/) for a longer treatment.',
      ],
    },
  ],
  takeaways: [
    'A type parameter links inputs to outputs, and is usually inferred from the arguments.',
    'Constrain with `extends` to say what a type must be able to do.',
    '`keyof T` is the union of property names and `T[K]` is a property type; together they type safe getters.',
    '`typeof` and `as const` derive types from values, keeping one source of truth.',
    'Use `Partial`, `Pick`, `Omit`, `Record`, `ReturnType` and `Awaited` instead of redefining shapes.',
    'Add generics only when they relate types; otherwise they add noise.',
  ],
  recall: [
    {
      prompt: 'What does the type parameter in `function first<T>(items: T[]): T` achieve?',
      answer: 'It links the element type of the input to the return type, so the result is exactly the element type and not `any`.',
    },
    {
      prompt: 'What do `keyof T` and `T[K]` mean?',
      answer: '`keyof T` is the union of the property names of `T`. `T[K]` is the type of the property named `K` on `T`.',
    },
    {
      prompt: 'How do you get a union type from a list of values?',
      answer: 'Declare the array `as const` and use `(typeof list)[number]`.',
    },
    {
      prompt: 'Which utility type would you use for the body of an update request where every field is optional?',
      answer: '`Partial<T>`, which makes every property optional.',
    },
  ],
  exercises: [
    {
      title: 'Type a lookup helper and derive the shapes',
      prompt:
        'Write `pluck<T, K extends keyof T>(items: T[], key: K): T[K][]` that returns the values of one property from every item. Then define `CreateTodo`, `UpdateTodo` and `TodoSummary` from a `Todo` interface without repeating fields, and a `Record` that maps every `Priority` to a color string. Say which lines should be compile errors.',
      starter: {
        lang: 'typescript',
        file: 'exercise.ts',
        code: `interface Todo {
  id: number;
  title: string;
  done: boolean;
  priority: 'low' | 'high';
}

function pluck(items, key) { /* your code */ }

// type CreateTodo = ...
// type UpdateTodo = ...
// type TodoSummary = ...
// const colors: Record<...> = ...

const todos: Todo[] = [];
pluck(todos, 'title');      // string[]
pluck(todos, 'owner');      // should be an error`,
      },
      hints: [
        'Two type parameters: the item type and a key that must be one of its property names.',
        'The created todo has no id, and it should not need `done` either. Combine Omit with Partial or Pick.',
        'Record needs a key type: use Todo["priority"] so it stays in step.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'exercise.ts',
          code: `function pluck<T, K extends keyof T>(items: T[], key: K): T[K][] {
  return items.map((item) => item[key]);
}

type CreateTodo = Omit<Todo, 'id' | 'done'>;
type UpdateTodo = Partial<Omit<Todo, 'id'>>;
type TodoSummary = Pick<Todo, 'id' | 'title'>;
const colors: Record<Todo['priority'], string> = { low: 'gray', high: 'red' };

const titles = pluck(todos, 'title');   // string[]
pluck(todos, 'owner');                  // Error: '"owner"' is not assignable to keyof Todo
// removing 'high' from colors would be an error: property 'high' is missing`,
        },
      ],
      explanation:
        'The key constraint rejects unknown property names, the indexed access type gives the right return type, and each utility type derives a shape so that changing `Todo` updates all of them.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small typed helper library (pluck, groupBy and a typed fetch wrapper) with derived types, and a list of three places in your own code where a utility type removes duplicated shapes.',
    minutes: 35,
    steps: [
      'Write `pluck` and `groupBy<T, K extends keyof T>` with the right return types. Use them on a sample list and hover the results to confirm the inferred types.',
      'Write `fetchJson<T>(url): Promise<T>` and note in a comment why the generic is a promise about the data, not a check of it.',
      'Make a `roles` array `as const` and derive `Role`. Use it as the key of a `Record` and confirm that removing a key is a compile error.',
      'Find three types in a project of yours that repeat fields from another type, and replace them with `Pick`, `Omit` or `Partial`.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What is the type of `n`?',
      ['string', 'number', '"name"', 'string | number'],
      0,
      '`K` is inferred as the literal `"name"`, and the return type `T[K]` resolves to the type of the `name` property, which is `string`.',
      `function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {\n  return obj[key];\n}\nconst n = getProp({ id: 1, name: 'Sana' }, 'name');`,
    ),
    q(
      'Spot the bug',
      'The compiler reports an error inside this function. What is the cause?',
      [
        'T has no constraint, so length may not exist',
        'Arrays do not have a length property',
        'The return type must be a number',
        'Generics cannot be compared',
      ],
      0,
      'An unconstrained `T` could be a number, which has no `length`. Constrain it with `T extends { length: number }` to allow only values that have one.',
      `function longest<T>(a: T, b: T) {\n  return a.length >= b.length ? a : b;\n}`,
    ),
    q(
      undefined,
      'What is `Role` in this code?',
      [
        'A union of the three role names',
        'The plain string type for any text',
        'A tuple holding exactly three strings',
        'The number 3, the length of the list',
      ],
      0,
      '`as const` keeps the exact literals, and indexing the tuple type with `number` gives the union of its element types.',
      `const roles = ['admin', 'editor', 'viewer'] as const;\ntype Role = (typeof roles)[number];`,
    ),
    q(
      undefined,
      'You need the type of a user without its server-generated `id`. Which utility type fits?',
      ['Omit<User, "id">', 'Partial<User>', 'Required<User>', 'Readonly<Partial<User>>'],
      0,
      '`Omit` removes the listed keys. `Partial` would make every field optional, which is a different requirement.',
    ),
    q(
      'Which is better',
      'A function logs any value it receives and returns nothing. How should its parameter be typed?',
      [
        'unknown, with no generic',
        'A generic T that is used only once',
        'any',
        'never',
      ],
      0,
      'A type parameter that appears only once relates nothing, so a generic adds no value over `unknown`. `any` would switch checking off.',
    ),
    q(
      undefined,
      'What does `Awaited<ReturnType<typeof loadUser>>` give you?',
      [
        'The type loadUser resolves to',
        'The type of the loadUser function',
        'A Promise of the user',
        'The type never',
      ],
      0,
      '`ReturnType` extracts the promise the async function returns, and `Awaited` unwraps it, giving the type of the resolved value.',
    ),
  ],
};
