import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const advancedTypes: LessonSource = {
  id: 'ts-advanced-types',
  title: 'Mapped, conditional and template literal types',
  level: 'Advanced',
  summary:
    'The type-level tools that library authors use: mapped types, conditional types with `infer`, and template literal types. The goal is to read library types with confidence and write a small helper when it pays off, not to build type-level programs.',
  objectives: [
    'Read and write a mapped type, including modifiers and key remapping',
    'Explain conditional types, distribution over unions and `infer`',
    'Recognise when a type-level solution is worth its complexity',
  ],
  sections: [
    {
      heading: 'Mapped types transform every property',
      paragraphs: [
        'A **mapped type** builds a new object type from an existing one by looping over its keys. The syntax is `{ [K in keyof T]: ... }`: for every key `K` of `T`, create a property whose type you choose. The utility types from the last lesson are written this way. `Partial<T>` is `{ [K in keyof T]?: T[K] }`, and `Readonly<T>` is `{ readonly [K in keyof T]: T[K] }`. Once you see that, the built-in helpers stop being magic and you can write your own variants.',
        'The loop can change the **modifiers** of each property. A `?` adds optionality and a `-?` removes it, and `readonly` and `-readonly` do the same for mutability, so `Required<T>` is `{ [K in keyof T]-?: T[K] }`. It can also change the key itself with **key remapping**, `as`, which can rename, filter or build keys from strings. That is how a type like "a getter for every property" is expressed.',
        'You will use mapped types most often for things like a form-errors object that has an optional message for each field of a form type, or a set of handlers with one per event name. In both cases the benefit is the same: change the source type once and every derived type follows.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'mapped.ts',
          code: `interface Form {
  name: string;
  age: number;
  subscribed: boolean;
}

type Errors<T> = { [K in keyof T]?: string };          // optional message per field
const errors: Errors<Form> = { age: 'Must be a number' };

type Nullable<T> = { [K in keyof T]: T[K] | null };    // every field may be null

type Getters<T> = {
  [K in keyof T as \`get\${Capitalize<string & K>}\`]: () => T[K];
};
type FormGetters = Getters<Form>;
// { getName: () => string; getAge: () => number; getSubscribed: () => boolean }

type Mutable<T> = { -readonly [K in keyof T]: T[K] };   // removes readonly from every field`,
        },
      ],
    },
    {
      heading: 'Conditional types and infer',
      paragraphs: [
        'A **conditional type** chooses between two types with a test: `T extends U ? X : Y`. It reads like a ternary at the type level, and the test is "is `T` assignable to `U`". `type IsString<T> = T extends string ? true : false` gives `true` for `string` and `false` for `number`. On their own they look like toys, but they let a type depend on another type, which is how functions with overloaded behaviour are described.',
        'Conditional types are **distributive** over unions. Applied to a union, `T extends U ? X : Y` is evaluated for each member separately and the results are joined, so `ToArray<string | number>` becomes `string[] | number[]` and not `(string | number)[]`. This is usually what you want, and wrapping both sides in square brackets, `[T] extends [U]`, turns it off when it is not.',
        'The keyword **`infer`** declares a type variable inside the test, to be filled in with whatever matched. `T extends Promise<infer R> ? R : T` means "if `T` is a promise, give me what it resolves to". That is exactly how `Awaited`, `ReturnType` and `Parameters` are built: `ReturnType<F>` is `F extends (...args: any[]) => infer R ? R : never`. When you meet an unfamiliar type in a library, read each `extends` as a question and each `infer` as a variable that captures the answer.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'conditional.ts',
          code: `type IsString<T> = T extends string ? true : false;
type A = IsString<string>;               // true
type B = IsString<number>;               // false

type ToArray<T> = T extends unknown ? T[] : never;
type C = ToArray<string | number>;       // string[] | number[]   (distributes over the union)

type Unwrap<T> = T extends Promise<infer R> ? R : T;
type D = Unwrap<Promise<User>>;          // User
type E = Unwrap<number>;                 // number

type ElementOf<T> = T extends readonly (infer U)[] ? U : never;
type F = ElementOf<string[]>;            // string

type MyReturn<F> = F extends (...args: any[]) => infer R ? R : never;
type G = MyReturn<() => { id: number }>; // { id: number }`,
        },
      ],
      walkthrough: {
        title: 'How `Unwrap<Promise<User>>` is evaluated',
        steps: [
          'The compiler substitutes `T = Promise<User>` into `T extends Promise<infer R> ? R : T`.',
          'It tries to match `Promise<User>` against the pattern `Promise<infer R>` and sees that they line up.',
          'To make them line up, it captures `R` as `User`, the type inside the promise.',
          'Because the match succeeded, the true branch is taken, and the result is `R`, which is `User`.',
          'For `Unwrap<number>`, the match against `Promise<...>` fails, so the false branch gives `T`, which is `number`.',
          'Nothing of this exists at runtime. It is evaluated while the program is being checked, and erased.',
        ],
      },
    },
    {
      heading: 'Template literal types',
      paragraphs: [
        '**Template literal types** build string types with the same backtick syntax as template strings. `type Event = \\`on${Capitalize<"click" | "focus">}\\`` gives `"onClick" | "onFocus"`. Combined with unions, they produce every combination: `\\`${Size}-${Color}\\`` with three sizes and four colors is a union of twelve strings, each checked at compile time. This is how libraries type CSS class helpers, route paths and event names so that a typo is a compile error.',
        'Four built-in helpers change the case of a string type: `Uppercase`, `Lowercase`, `Capitalize` and `Uncapitalize`. They are the reason the getters example from earlier was written the way it was. Used together with mapped types and key remapping, they let you derive a whole family of names from one list.',
      ],
    },
    {
      heading: 'How far to go',
      paragraphs: [
        'Type-level code is powerful and costly. Complex conditional types give error messages that are hard to read, slow the compiler and are hard for teammates to change. A good rule: **write advanced types in a library or a shared utility, test them, and expose a simple signature**. Product code should use them, not define them. If you cannot explain a type to a colleague in two minutes, replace it with a simpler design, an explicit overload or a runtime check.',
        'What you do need is the ability to **read** them. When a library function shows a hundred-character type in a tooltip, break it into its mapped, conditional and `infer` parts, and look at what a call returns by hovering the result. The same skill helps with generated code: assistants love to produce intricate generic types, and the right response is often to ask for the plain version.',
      ],
      callout: {
        tone: 'tip',
        title: 'Test your types',
        body: 'Write a few lines that assert the result: `const x: Expect<Equal<Unwrap<Promise<number>>, number>> = true`. Or use `// @ts-expect-error` above a line that must fail. Type-level code without tests breaks silently when someone edits it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The handbook covers [mapped types](https://www.typescriptlang.org/docs/handbook/2/mapped-types.html), [conditional types](https://www.typescriptlang.org/docs/handbook/2/conditional-types.html) and [creating types from types](https://www.typescriptlang.org/docs/handbook/2/types-from-types.html), including template literal types. The best practice is the [type-challenges repository](https://github.com/type-challenges/type-challenges): do the easy and medium sets, and read the solutions. The [React TypeScript cheatsheets](https://github.com/typescript-cheatsheets/react) show these tools used on real component types.',
      ],
    },
  ],
  takeaways: [
    'A mapped type loops over keys: `{ [K in keyof T]: ... }`, with `?`, `-?`, `readonly` and `as` to adjust it.',
    'A conditional type is a type-level ternary: `T extends U ? X : Y`.',
    'Conditional types distribute over unions unless you wrap the sides in brackets.',
    '`infer` captures a type from a pattern; it powers `ReturnType`, `Awaited` and `Parameters`.',
    'Template literal types build string unions and are checked at compile time.',
    'Read advanced types often, write them rarely, and test the ones you write.',
  ],
  recall: [
    {
      prompt: 'How is `Partial<T>` written as a mapped type?',
      answer: '`{ [K in keyof T]?: T[K] }`: it loops over every key and adds an optional modifier.',
    },
    {
      prompt: 'What does `infer` do in a conditional type?',
      answer: 'It declares a type variable that captures part of the matched type, for example the resolved value in `Promise<infer R>`.',
    },
    {
      prompt: 'What does distribution over a union mean?',
      answer: 'A conditional type applied to a union is evaluated for each member separately and the results are combined.',
    },
    {
      prompt: 'Where should advanced type-level code live?',
      answer: 'In a tested shared utility or library with a simple public signature, not scattered through product code.',
    },
  ],
  exercises: [
    {
      title: 'Write four small utility types',
      prompt:
        'Write `Nullable<T>` (every field may be null), `Getters<T>` (a `getX` function for every field X), `ElementOf<T>` (the item type of an array) and `PromiseValue<T>` (the type a promise resolves to, or `T` if it is not a promise). Then say what each of the sample types evaluates to.',
      starter: {
        lang: 'typescript',
        file: 'exercise.ts',
        code: `type Nullable<T> = unknown;
type Getters<T> = unknown;
type ElementOf<T> = unknown;
type PromiseValue<T> = unknown;

interface Point { x: number; y: number }

type A = Nullable<Point>;
type B = Getters<Point>;
type C = ElementOf<Point[]>;
type D = PromiseValue<Promise<string>>;
type E = PromiseValue<boolean>;`,
      },
      hints: [
        'Nullable is a mapped type over keyof T with the union `| null` on each property type.',
        'For Getters, remap the key with `as` and use `Capitalize` on the key name.',
        'ElementOf and PromiseValue use conditional types with infer.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'exercise.ts',
          code: `type Nullable<T> = { [K in keyof T]: T[K] | null };
type Getters<T> = { [K in keyof T as \`get\${Capitalize<string & K>}\`]: () => T[K] };
type ElementOf<T> = T extends readonly (infer U)[] ? U : never;
type PromiseValue<T> = T extends Promise<infer R> ? R : T;

type A = Nullable<Point>;                // { x: number | null; y: number | null }
type B = Getters<Point>;                 // { getX: () => number; getY: () => number }
type C = ElementOf<Point[]>;             // Point
type D = PromiseValue<Promise<string>>;  // string
type E = PromiseValue<boolean>;          // boolean`,
        },
      ],
      explanation:
        'Each is one of the three tools: a mapped type, a remapped key, and a conditional type with `infer`. Together they show how the standard utility types are built.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A written reading of three types from a library you use, a small tested utility module, and a note on one place where you would simplify a type.',
    minutes: 40,
    steps: [
      'Open the type definitions of a library you use (for example TanStack Query or React Hook Form) in your editor. Pick three types, and explain each in plain words: what it takes, what it produces, and which of mapped, conditional or `infer` it uses.',
      'Write the four utilities from the exercise in `types.ts`, and add test lines using `// @ts-expect-error` and assignments that prove each result.',
      'Hover the type of three calls in the library to see what it infers. Write down one case where the tooltip is confusing and how you would simplify the signature.',
      'Ask an assistant for a complex generic type for something in your code, then ask for the simplest alternative. Compare the two and decide which you would merge.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What is the type of `B`?',
      ['{ a?: number; b?: string }', '{ a: number | undefined; b: string }', 'number | string', '{ a: string; b: string }'],
      0,
      'The mapped type loops over the keys and adds `?` to each property, which is exactly how `Partial` is defined.',
      `type Opt<T> = { [K in keyof T]?: T[K] };\ntype B = Opt<{ a: number; b: string }>;`,
    ),
    q(
      'Predict the output',
      'What is the type of `R`?',
      ['User', 'Promise<User>', 'unknown', 'never'],
      0,
      '`infer R` captures the type inside the promise because the match succeeds, so the true branch returns `User`.',
      `type Unwrap<T> = T extends Promise<infer R> ? R : T;\ntype R = Unwrap<Promise<User>>;`,
    ),
    q(
      'Predict the output',
      'What is the type of `C`?',
      ['string[] | number[]', '(string | number)[]', 'string | number', 'never'],
      0,
      'A conditional type is distributive, so each member of the union is processed separately and the results are joined.',
      `type ToArray<T> = T extends unknown ? T[] : never;\ntype C = ToArray<string | number>;`,
    ),
    q(
      undefined,
      'What does `-?` do in a mapped type modifier?',
      [
        'Removes the optional flag from each property',
        'Makes each property read-only',
        'Removes null from each type',
        'Deletes the property from the type',
      ],
      0,
      'The minus sign removes a modifier. `-?` strips optionality, which is how `Required<T>` is written, and `-readonly` strips read-only.',
    ),
    q(
      undefined,
      'Which type is the union "onClick" | "onFocus"?',
      [
        'A template literal over a union',
        'A mapped type that loops over keyof',
        'A conditional type that uses infer',
        'A generic type with a default argument',
      ],
      0,
      'Template literal types combine string literals with unions, and `Capitalize` changes the case, so a prefix plus a capitalised event name builds each key.',
      `type E = \`on\${Capitalize<'click' | 'focus'>}\`;`,
    ),
    q(
      'Which is better',
      'A teammate cannot follow a five-level conditional type in product code. What is the best fix?',
      [
        'Simplify it behind a clear signature',
        'Add several more comments to the types',
        'Replace all the types with any instead',
        'Make the compiler ignore that whole file',
      ],
      0,
      'Complex types are best kept in a tested utility with a simple signature. Silencing the compiler with `any` removes the checking the types were meant to provide.',
    ),
  ],
};
