import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const typesInference: LessonSource = {
  id: 'ts-types-inference',
  title: 'TypeScript basics: types, inference and unions',
  level: 'Intermediate',
  summary:
    'What TypeScript checks and what it does not, how much it works out for itself, and the everyday building blocks: unions, literal types, object shapes, `interface` versus `type`, and the strictness setting that makes it worth using.',
  objectives: [
    'Explain what the compiler checks at build time and why types disappear at runtime',
    'Let inference do the work and add annotations only where they help',
    'Model data with unions, literal types, optional properties, `interface` and `type`',
  ],
  sections: [
    {
      heading: 'Types are a build-time check',
      paragraphs: [
        'TypeScript is JavaScript with a layer of types on top. You describe what shape each value has, and a compiler checks that you use values consistently, before the code runs. Then it **erases** the types and outputs ordinary JavaScript. That erasure is the most important fact about the language: types exist only while you write and build. At runtime in the browser there are no types, so nothing stops a server from sending you a string where you declared a number.',
        'This tells you what the checker can and cannot do. It catches typos in property names, calling a function with the wrong arguments, forgetting that a value can be `undefined`, and the shape of a refactor you did halfway. It cannot check data that arrives from outside your program, such as an API response or a form, unless you validate it at runtime. We return to that boundary later in the track.',
        'In an era when a large share of code is generated, the checker is a fast, impartial reviewer. Many mistakes assistants make, such as calling a method that does not exist or passing arguments in the wrong order, show up as red underlines before you run anything. That is a good reason to keep strict checking turned on and to treat a type error as information, not an obstacle to silence.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'basics.ts',
          code: `let count: number = 0;              // explicit annotation
let title = 'Hello';                // inferred as string: no annotation needed

count = 'five';                     // Error: Type 'string' is not assignable to type 'number'
title.toUpperCas();                 // Error: Property 'toUpperCas' does not exist on type 'string'

function area(width: number, height: number): number {
  return width * height;
}
area(2, '3');                       // Error: Argument of type 'string' is not assignable...

// After compiling, all of this is plain JavaScript: the types are gone.`,
        },
      ],
    },
    {
      heading: 'Inference: write fewer types',
      paragraphs: [
        'TypeScript works out the type of most things by itself. `const n = 5` has type `5`, a single literal value, because a `const` cannot change, while `let n = 5` is a `number`. A function\'s return type is worked out from its body. Array methods flow types along: `[1, 2, 3].map((x) => x * 2)` knows `x` is a number and the result is `number[]`. You do not need to restate any of that.',
        'So where do you write types? On **function parameters**, because the compiler cannot know what a caller will pass. On **exported function return types** when you want the contract to be explicit and checked against the body. On variables that start empty, such as `const items: string[] = []`, because an empty array literal gives no clue. And on **data that crosses a boundary**. Writing a type everywhere else only adds noise, and a wrong annotation can hide a real error by telling the compiler something untrue.',
        'Avoid `any`. It switches the checker off for that value and everything it touches, and it spreads: a value derived from an `any` is usually `any` too. When you really do not know a type, use **`unknown`**, which accepts anything but forces you to check what the value is before you use it. You will see that in the narrowing lesson.',
      ],
    },
    {
      heading: 'Unions, literals and object shapes',
      paragraphs: [
        'A **union type**, written `A | B`, says a value is one of several types. `string | number` is either. A **literal type** is a single exact value, such as `"light"` or `42`. Combine them and you get a precise description that replaces an enum in most code: `type Theme = "light" | "dark"` allows only those two strings, and the compiler flags `"ligth"` as a typo. This is one of the most useful everyday features, because states in a UI are almost always a small fixed set of options.',
        'Objects are described by their shape. A property can be **optional** with a question mark (`nickname?: string`, meaning `string | undefined`) and **read-only** with `readonly`. You can write the shape with an `interface` or a `type` alias, and for plain objects they behave almost identically. Interfaces can be extended and merged across declarations, and type aliases can also name unions, tuples and anything else. A common rule is to use `interface` for object shapes that other code might extend and `type` for everything else, but being consistent matters more than the choice.',
        'The compiler also makes you handle absence. With `strictNullChecks`, part of the `strict` setting, `null` and `undefined` are not assignable to other types, so `user.nickname.length` is an error if `nickname` is optional. That one rule removes the most common runtime error in JavaScript, "cannot read properties of undefined".',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'shapes.ts',
          code: `type Theme = 'light' | 'dark';              // union of literals
type Id = string | number;

interface User {
  readonly id: Id;
  name: string;
  nickname?: string;                         // optional: string | undefined
  theme: Theme;
}

function label(user: User): string {
  return user.nickname.toUpperCase();        // Error: possibly 'undefined'
}

function labelSafe(user: User): string {
  return (user.nickname ?? user.name).toUpperCase();   // handled
}

const user: User = { id: 1, name: 'Sara', theme: 'dark' };
user.id = 2;                                 // Error: cannot assign to 'id' (readonly)
user.theme = 'blue';                         // Error: '"blue"' is not assignable to type 'Theme'`,
        },
      ],
      walkthrough: {
        title: 'What the compiler does with `labelSafe`',
        steps: [
          'It reads the `User` interface and records that `nickname` is `string | undefined`.',
          'In `label`, it sees `user.nickname.toUpperCase()`. A method call is not allowed on `undefined`, so it reports the error at that line.',
          'In `labelSafe`, the expression `user.nickname ?? user.name` is evaluated at the type level. The `??` removes `undefined` from the left side.',
          'The result type is `string`, so `.toUpperCase()` is allowed and the function is accepted.',
          'The compiler checks the return statement against the declared `string` return type, and it matches.',
          'It then erases all type syntax and writes JavaScript. The runtime code has no knowledge that any of this happened.',
        ],
      },
    },
    {
      heading: 'Strict mode and checking in your editor',
      paragraphs: [
        'The compiler\'s behaviour is controlled by `tsconfig.json`. Set `"strict": true`. It turns on a bundle of checks, including `strictNullChecks` and `noImplicitAny`, which stops the compiler from quietly giving up and treating unknown values as `any`. Projects that skip it get a fraction of the benefit. Adopt it from the first day, because adding it to a large codebase later is slow.',
        'You see errors in your editor as you type, and you run `tsc --noEmit` to check the whole project in a terminal or CI without writing files. Build tools such as Vite strip types without checking them for speed, so a type error will not stop the dev server. That is why the type check is a separate step you must run, as the tooling lesson said.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not silence errors you do not understand',
        body: 'Adding `as any`, `// @ts-ignore` or a non-null `!` makes the red line go away and the bug stay. Use them only when you can explain why the compiler is wrong, and leave a comment saying why.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official handbook chapter on [everyday types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html) covers all of this in detail, and the [`tsconfig` reference](https://www.typescriptlang.org/tsconfig) explains every option including `strict`. The [TypeScript Deep Dive book](https://basarat.gitbook.io/typescript/) is a free, longer treatment, and the [Zod documentation](https://zod.dev/) shows how to validate data at runtime and derive its type, which the later lessons use.',
      ],
    },
  ],
  takeaways: [
    'Types are checked at build time and erased, so runtime data still needs validation.',
    'Let inference work; annotate parameters, empty values, exported contracts and boundaries.',
    'Avoid `any`; use `unknown` when a type is genuinely not known.',
    'Unions of literal types model small fixed sets of states and catch typos.',
    'Optional properties are `T | undefined`, and strict null checks make you handle that.',
    'Turn on `strict`, and run `tsc --noEmit` as its own step.',
  ],
  recall: [
    {
      prompt: 'What happens to TypeScript types when the code is compiled?',
      answer: 'They are erased. The output is plain JavaScript, so types give no protection against bad data at runtime.',
    },
    {
      prompt: 'Where should you write type annotations, and where can you rely on inference?',
      answer: 'Annotate function parameters, empty initial values, exported contracts and data from outside. Let inference handle most local variables and return values.',
    },
    {
      prompt: 'Why prefer `unknown` to `any`?',
      answer: '`any` turns off checking and spreads. `unknown` accepts anything but forces you to check the value before using it.',
    },
    {
      prompt: 'What does `strictNullChecks` change?',
      answer: '`null` and `undefined` are no longer assignable to other types, so you must handle possible absence explicitly.',
    },
  ],
  exercises: [
    {
      title: 'Model a result and fix the unsafe code',
      prompt:
        'Define a `Status` type that allows only "idle", "loading", "success" and "error". Define an `interface Product` with a required id and name, an optional `discount` between 0 and 1 and a readonly `sku`. Then write `finalPrice(product, price)` that applies the discount only when present, and explain which compiler errors each of the broken lines at the bottom produces.',
      starter: {
        lang: 'typescript',
        file: 'exercise.ts',
        code: `// type Status = ...
// interface Product { ... }

function finalPrice(product: Product, price: number): number {
  // your code
}

const p: Product = { id: 1, name: 'Mug', sku: 'M-1' };
p.sku = 'M-2';                 // ?
const s: Status = 'done';      // ?
finalPrice(p, '12');           // ?`,
      },
      hints: [
        'A union of four string literals gives you a Status that rejects "done".',
        'An optional property is `discount?: number`. When it is missing it is undefined.',
        'Use `??` or a check so that you never multiply by undefined.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'exercise.ts',
          code: `type Status = 'idle' | 'loading' | 'success' | 'error';

interface Product {
  id: number;
  name: string;
  discount?: number;           // 0 to 1
  readonly sku: string;
}

function finalPrice(product: Product, price: number): number {
  return price * (1 - (product.discount ?? 0));
}

const p: Product = { id: 1, name: 'Mug', sku: 'M-1' };
p.sku = 'M-2';                 // Error: Cannot assign to 'sku' because it is a read-only property
const s: Status = 'done';      // Error: Type '"done"' is not assignable to type 'Status'
finalPrice(p, '12');           // Error: Argument of type 'string' is not assignable to parameter of type 'number'`,
        },
      ],
      explanation:
        'Literal unions catch invalid states, readonly protects a field, and the optional property forces you to decide what happens when it is absent. The three errors map to the three features.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small TypeScript project where strict checking catches deliberate mistakes, with tsc passing in CI and a model of one UI feature using literal unions.',
    minutes: 30,
    steps: [
      'In your Vite project from the tooling lesson, make sure `tsconfig.json` has `"strict": true`. Add a `typecheck` script that runs `tsc --noEmit` and confirm it passes.',
      'Write the `Status`, `Product` and `finalPrice` code from the exercise. Introduce each of the three errors in turn and read the exact compiler message.',
      'Model one real piece of UI state from a project of yours (a button, a form step or a request) with a union of literal types, and write a function that returns a label for each state.',
      'Take a block of code produced by an assistant, and run it through the compiler. List every error it reports and say which are real bugs.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What happens to type annotations when TypeScript is compiled?',
      [
        'They are removed from the output',
        'They are converted into runtime checks',
        'They are kept as comments in the bundle',
        'They are sent to the server',
      ],
      0,
      'Types exist only for the compiler and are erased in the JavaScript output. That is why data from outside still has to be validated at runtime.',
    ),
    q(
      'Predict the output',
      'What is the type of `x` after this line?',
      ['5', 'number', 'string', 'unknown'],
      0,
      'A `const` cannot change, so TypeScript infers the narrowest type, the literal `5`. With `let` the inferred type would be the wider `number`.',
      `const x = 5;`,
    ),
    q(
      'Spot the bug',
      'The compiler reports an error on the second line. What is it telling you?',
      [
        'nickname might be undefined',
        'toUpperCase is not a string method',
        'The user parameter is a number',
        'nickname must be a union',
      ],
      0,
      'An optional property has type `string | undefined`, and calling a method on `undefined` would throw at runtime. Provide a fallback with `??` or check first.',
      `function label(user: { name: string; nickname?: string }) {\n  return user.nickname.toUpperCase();\n}`,
    ),
    q(
      undefined,
      'You need a value that can only be "light" or "dark". Which type models that best?',
      [
        'A union of two string literals',
        'The string type',
        'The any type',
        'An object with two string properties',
      ],
      0,
      'A literal union accepts only those exact values and flags typos like "ligth". `string` accepts anything and `any` disables checking altogether.',
    ),
    q(
      'Which is better',
      'You receive a value of unknown shape and must use it safely. Which type is the best choice?',
      ['unknown', 'any', 'object (any non-primitive value)', 'never'],
      0,
      '`unknown` accepts any value but forces you to narrow it before use. `any` skips checking and spreads through the code that touches it.',
    ),
    q(
      undefined,
      'Why does a Vite dev server not stop on a type error?',
      [
        'It strips types without checking them',
        'Type errors are only ever warnings by law',
        'Vite does not support TypeScript',
        'The browser checks types at runtime',
      ],
      0,
      'Build tools remove types for speed and do not check them, so you run `tsc --noEmit` separately, locally and in CI, to catch type errors.',
    ),
  ],
};
