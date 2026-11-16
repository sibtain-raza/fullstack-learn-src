import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const narrowing: LessonSource = {
  id: 'ts-narrowing',
  title: 'Narrowing and discriminated unions',
  level: 'Intermediate',
  summary:
    'How the compiler learns more about a value as your code checks it, how to make impossible states unrepresentable with discriminated unions, and how to treat data of unknown shape safely.',
  objectives: [
    'Narrow a union with `typeof`, `in`, `instanceof`, equality and truthiness checks',
    'Model loading, error and success states as a discriminated union with an exhaustive `switch`',
    'Use `unknown`, type predicates and assertion functions instead of `any` and casts',
  ],
  sections: [
    {
      heading: 'The compiler follows your checks',
      paragraphs: [
        'A value typed `string | number` allows only what both types allow. To use a string method you must first prove it is a string, and TypeScript follows the proof. This is **narrowing**: inside a branch guarded by a check, the compiler treats the value as the more specific type. The checks it understands are the ones JavaScript already has. `typeof x === "string"` narrows primitives. A truthiness check removes `null` and `undefined`. `x === y` narrows to the types they share. `"swim" in animal` narrows to the members of a union that have that property, and `x instanceof Date` narrows to a class.',
        'Narrowing follows the flow of the code, which the compiler calls **control flow analysis**. After `if (typeof id === "string") return id.toUpperCase();`, the code below knows `id` is a `number`, because the string case has already returned. An early return that rejects the bad case is often neater than nesting, and the compiler keeps up with it.',
        'There are limits. Narrowing works on values the compiler can track, so it can be lost across a function call, a callback or an assignment to a property that might have changed. When that happens, copy the value into a `const` first, and check the copy. The effort pays off, because it replaces runtime surprises with errors on the exact line.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'narrowing.ts',
          code: `function format(id: string | number | null): string {
  if (id === null) return 'none';                  // null is gone below this line
  if (typeof id === 'string') return id.toUpperCase();   // string here
  return id.toFixed(0);                            // the only type left is number
}

interface Fish { swim(): void }
interface Bird { fly(): void }

function move(pet: Fish | Bird) {
  if ('swim' in pet) pet.swim();                   // narrowed to Fish
  else pet.fly();                                  // narrowed to Bird
}

function when(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;   // narrowed by class
}`,
        },
      ],
    },
    {
      heading: 'Discriminated unions: states that cannot be wrong',
      paragraphs: [
        'The most useful pattern for real applications is a **discriminated union**. Each member has a property with a distinct literal value, the **discriminant**, and the rest of its shape depends on it. A request is a good example: it is loading, or it failed with an error, or it succeeded with data, and those are mutually exclusive. Checking the discriminant narrows the whole object to one member.',
        'Compare this with the common alternative: `{ loading: boolean; error?: string; data?: User }`. That type allows `loading: true` together with data and an error, combinations that should be impossible, and every consumer has to remember which ones matter. The union makes the impossible states **unrepresentable**, so the compiler stops you from reading `data` while the request has failed. Many UI bugs are exactly this: showing stale data under an error banner.',
        'Add an **exhaustiveness check** to keep the code correct as the union grows. In the `default` branch of a `switch`, assign the value to a variable of type `never`. If you later add a new member and forget to handle it, the value is no longer `never` there and the compiler reports an error at that line. Every `switch` over a union then becomes a checklist that updates itself.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'state.ts',
          code: `type RequestState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: User[] };

function assertNever(value: never): never {
  throw new Error('Unhandled case: ' + JSON.stringify(value));
}

function render(state: RequestState): string {
  switch (state.status) {
    case 'idle':
      return 'Press search';
    case 'loading':
      return 'Loading...';
    case 'error':
      return 'Failed: ' + state.message;          // message exists only here
    case 'success':
      return state.data.length + ' results';      // data exists only here
    default:
      return assertNever(state);                  // error if a case is missing
  }
}

// state.data on a loading state is a compile error: the property does not exist`,
        },
      ],
      walkthrough: {
        title: 'What happens when you add a new state',
        steps: [
          'The union has four members, and `render` handles all four. In the `default` branch `state` has type `never`, so `assertNever(state)` compiles.',
          'You add `{ status: "refreshing"; data: User[] }` to the union for a reload that keeps old data on screen.',
          'The compiler re-checks `render`. In the `default` branch, `state` is now the refreshing member, not `never`.',
          'It reports an error on `assertNever(state)`: the argument of that type is not assignable to `never`.',
          'You add `case "refreshing"` and return a suitable string. The default branch narrows to `never` again and the error disappears.',
          'Every other `switch` over `RequestState` that uses the same pattern reports the same error, so no place is forgotten.',
        ],
      },
    },
    {
      heading: 'Custom guards, unknown and casts',
      paragraphs: [
        'Sometimes the check is more complex than a `typeof`. A **type predicate** lets you write a function whose return type, `value is User`, tells the compiler that a `true` result means the value has that type. An **assertion function** does the same by throwing: `asserts value is User` means that if the function returns, the value is a `User`. Use them to wrap a runtime check once and reuse it. They are only as honest as the code inside them, because the compiler trusts your claim.',
        'The safe way to handle data of unknown shape is `unknown`. A value typed `unknown` cannot be used at all until you narrow it, which makes it a good type for the result of `JSON.parse`, a caught error or a message from another window. Compare that with a cast, `value as User`, which only **tells** the compiler what to believe. A cast does not check anything, so a wrong one is a lie that causes an error far from its cause. Prefer narrowing and validation, and treat every `as` as something to justify.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'guards.ts',
          code: `interface User { id: number; name: string }

function isUser(value: unknown): value is User {
  return (
    typeof value === 'object' && value !== null &&
    typeof (value as { id?: unknown }).id === 'number' &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

function load(json: string): User {
  const parsed: unknown = JSON.parse(json);
  if (!isUser(parsed)) throw new Error('Not a user');
  return parsed;                         // narrowed to User by the predicate
}

try {
  riskyCall();
} catch (error) {                        // error is unknown with strict settings
  if (error instanceof Error) console.log(error.message);
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Validate at the edge, trust inside',
        body: 'Check data once where it enters your program (an API response, local storage, a form) with a guard or a schema library, and use plain types everywhere inside. That is cheaper and safer than casting at every use.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official [narrowing chapter](https://www.typescriptlang.org/docs/handbook/2/narrowing.html) of the handbook covers every kind of check, discriminated unions and exhaustiveness, and the [everyday types chapter](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html) covers unions and literals. For validating data from outside, read the [Zod documentation](https://zod.dev/), and use the [TypeScript Deep Dive book](https://basarat.gitbook.io/typescript/) as a longer reference.',
      ],
    },
  ],
  takeaways: [
    'Checks such as `typeof`, `in`, `instanceof`, equality and truthiness narrow a union inside the guarded branch.',
    'Control flow analysis lets an early return narrow the code that follows.',
    'A discriminated union has a literal property that picks the member and makes impossible states unrepresentable.',
    'An exhaustive `switch` with a `never` default makes the compiler list the cases you missed.',
    'Use `unknown` plus a type predicate or a schema instead of `any` and `as`.',
    'Validate once at the boundary; a cast checks nothing.',
  ],
  recall: [
    {
      prompt: 'What is a discriminated union?',
      answer: 'A union whose members each have a property with a distinct literal value, so checking that property narrows to one member and its specific fields.',
    },
    {
      prompt: 'How does the `never` check make a `switch` exhaustive?',
      answer: 'In the default branch the remaining value is assigned to `never`. If a union member is unhandled the value is not `never` and the compiler errors.',
    },
    {
      prompt: 'Why is `unknown` safer than `any`?',
      answer: 'You cannot use an `unknown` value until you narrow it, while `any` allows everything and disables checking.',
    },
    {
      prompt: 'What does a type cast with `as` actually do at runtime?',
      answer: 'Nothing. It only tells the compiler what to believe, so a wrong cast hides a bug instead of checking the value.',
    },
  ],
  exercises: [
    {
      title: 'Refactor flags into a union',
      prompt:
        'The component below tracks a request with three independent fields. Replace them with a discriminated union, update `render` to use an exhaustive `switch`, then add a `refreshing` state that keeps the old data, and confirm the compiler tells you where it is unhandled.',
      starter: {
        lang: 'typescript',
        file: 'exercise.ts',
        code: `interface State {
  loading: boolean;
  error?: string;
  data?: string[];
}

function render(state: State): string {
  if (state.loading) return 'Loading...';
  if (state.error) return 'Error: ' + state.error;
  return state.data!.join(', ');         // the ! hides a possible crash
}`,
      },
      hints: [
        'List the real states: not started, loading, failed with a message, loaded with data.',
        'Give each member a literal `status` and only the fields that state needs.',
        'Add `assertNever` in the default branch, then add the new state and watch the error.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'exercise.ts',
          code: `type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: string[] }
  | { status: 'refreshing'; data: string[] };     // added later

const assertNever = (value: never): never => {
  throw new Error('Unhandled: ' + JSON.stringify(value));
};

function render(state: State): string {
  switch (state.status) {
    case 'idle': return 'Press search';
    case 'loading': return 'Loading...';
    case 'error': return 'Error: ' + state.message;
    case 'success': return state.data.join(', ');
    case 'refreshing': return state.data.join(', ') + ' (updating)';
    default: return assertNever(state);
  }
}`,
        },
      ],
      explanation:
        'The union removes the non-null assertion because `data` exists exactly where it is guaranteed. Adding a state without handling it produces a compile error at the `assertNever` line.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small typed state machine for a search request, with an exhaustive render function, a guard for the API response and no non-null assertions.',
    minutes: 35,
    steps: [
      'In your TypeScript project, write the `RequestState` union and the `render` function from the lesson. Turn on `strict` and confirm there are no errors.',
      'Add a new state and read the compiler error from `assertNever`. Fix it by handling the case.',
      'Write a type predicate `isUser` and use it on the result of `fetch(...).then(r => r.json())`, typed as `unknown`. Feed it a wrong shape and confirm your code throws a clear error.',
      'Search your own code (or an assistant\'s) for `as` casts and non-null `!`. Replace two with narrowing, and note one you decide to keep, with a comment saying why.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Which line causes a compile error?',
      [
        'The line reading state.data when loading',
        'The line reading state.message in the error case',
        'The switch statement, because it has no default',
        'The status literal in the first type of the union',
      ],
      0,
      'In the `loading` branch the compiler has narrowed the union to the member without a `data` property, so reading it is an error.',
      `type S =\n  | { status: 'loading' }\n  | { status: 'error'; message: string };\nfunction f(state: S) {\n  switch (state.status) {\n    case 'loading': return state.data;\n    case 'error': return state.message;\n  }\n}`,
    ),
    q(
      undefined,
      'After this check returns, what type does `id` have on the next line?',
      ['number', 'string | number', 'string', 'never'],
      0,
      'The string case returns early, so control flow analysis removes `string` from the union for the code that follows.',
      `function f(id: string | number) {\n  if (typeof id === 'string') return id;\n  return id; // type here?\n}`,
    ),
    q(
      undefined,
      'What is the purpose of assigning the value to `never` in a switch default?',
      [
        'To make the compiler flag unhandled cases',
        'To stop the rest of the code from running',
        'To convert the leftover value into a string',
        'To speed up how the switch statement runs',
      ],
      0,
      'If a new union member is added and not handled, the value in the default branch is no longer `never`, so the assignment becomes a compile error.',
    ),
    q(
      'Spot the bug',
      'The code compiles, but sometimes crashes with "cannot read properties of undefined". What is the cause?',
      [
        'The ! hides a possibly missing value',
        'Arrays cannot be joined in TypeScript code',
        'The interface has to be declared as a class',
        'The error property is required on the type',
      ],
      0,
      'The `!` tells the compiler to trust that `data` exists, so the check is skipped. A discriminated union makes the compiler prove it instead.',
      `interface State { loading: boolean; error?: string; data?: string[] }\nfunction show(state: State) {\n  if (state.loading) return 'Loading';\n  return state.data!.join(', ');\n}`,
    ),
    q(
      undefined,
      'You parse JSON of unknown shape. Which type is the safest result type?',
      ['unknown', 'any', 'object (any non-primitive value)', 'User'],
      0,
      '`unknown` forces you to validate or narrow before use. Typing it as `User` or `any` simply trusts the data, which is not checked at runtime.',
    ),
    q(
      'Which is better',
      'A caught error needs its message logged. Which code is correct under strict settings?',
      [
        'Check error instanceof Error first',
        'Cast the error to any before use',
        'Read error.message directly always',
        'Delete the catch block entirely',
      ],
      0,
      'With strict settings a caught value is `unknown`. Checking `instanceof Error` narrows it so `message` is safe, while a cast or direct read just trusts it.',
    ),
  ],
};
