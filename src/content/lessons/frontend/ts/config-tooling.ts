import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const configTooling: LessonSource = {
  id: 'ts-config-tooling',
  title: 'tsconfig, declaration files and reading compiler errors',
  level: 'Intermediate',
  summary:
    'The tsconfig options that matter in a frontend project, how type declarations for plain JavaScript packages work, how to adopt strictness gradually, and a method for reading long compiler errors without panic.',
  objectives: [
    'Set the tsconfig options that a Vite or Next.js project needs and explain what each does',
    'Explain `@types` packages, `.d.ts` files and `declare module`, and use `import type`',
    'Read a multi-line compiler error from the bottom up and fix its cause',
  ],
  sections: [
    {
      heading: 'The options worth knowing',
      paragraphs: [
        '`tsconfig.json` has more than a hundred options, but a frontend project depends on a handful, and the template from your framework sets most of them. It is worth knowing what they do so that you can change them on purpose. **`strict`** turns on the family of strict checks, including `strictNullChecks` and `noImplicitAny`, and should always be `true`. **`target`** is the JavaScript version to emit, and for an app built by Vite or Next.js it is a modern one such as `ES2022`, because the bundler handles older browsers separately.',
        '**`module`** and **`moduleResolution`** decide how imports are found. For code that goes through a bundler, `"moduleResolution": "bundler"` matches how Vite and webpack resolve imports (including extensionless paths and package `exports`), and is the usual choice now. **`jsx`** says how JSX is compiled, typically `"react-jsx"`. **`noEmit`** tells the compiler to check only, because the bundler does the output. **`isolatedModules`** makes the compiler flag code that a tool compiling one file at a time (esbuild, SWC, Babel) cannot handle, such as re-exporting a type without marking it. **`skipLibCheck`** skips checking `.d.ts` files in `node_modules`, which speeds builds and avoids errors that are not yours.',
        'Two stricter options are worth turning on in a new project. **`noUncheckedIndexedAccess`** makes `array[i]` and `record[key]` return `T | undefined`, which is honest, since the item may not exist, and catches real bugs at the price of some extra checks. **`noImplicitReturns`** and **`noFallthroughCasesInSwitch`** catch functions that forget to return in one branch and cases that fall through by accident. Together with `strict`, they remove most of the quiet ways that wrong code compiles.',
      ],
      code: [
        {
          lang: 'json',
          file: 'tsconfig.json',
          code: `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "noEmit": true,
    "isolatedModules": true,
    "skipLibCheck": true,

    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,

    "baseUrl": ".",
    "paths": { "@/*": ["src/*"] }
  },
  "include": ["src"]
}`,
        },
      ],
    },
    {
      heading: 'Types for code written in JavaScript',
      paragraphs: [
        'Most npm packages are written in JavaScript or ship their own types. If a package includes types, they are used automatically. If not, the community often publishes them separately as **`@types/name`** packages, which you install as a dev dependency (`pnpm add -D @types/lodash`). They contain **declaration files**, with the extension `.d.ts`, which describe the shape of the code without containing any of it. When a package has neither, the compiler reports that it "could not find a declaration file", and the quick fix is a short declaration of your own.',
        'You write one with **`declare module`**. A file such as `types.d.ts` containing `declare module "legacy-lib" { export function parse(text: string): number }` tells the compiler the shape of that package, so you can use it with checking. For assets, the same trick covers imports like `import logo from "./logo.svg"`. And you can **augment** existing types: adding a property to `Window` or to the environment variables type lets the compiler know about things that your build or a script adds.',
        '**`import type`** and `export type` mark an import as types-only, so it is removed entirely from the output. With `verbatimModuleSyntax` or `isolatedModules` enabled, you need it when you import a type, because a tool that compiles one file at a time cannot tell whether a name is a type or a value. The rule of thumb is simple: if you only use it as a type, write `import type { User } from "./types"`.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'types.d.ts',
          code: `// A package with no types of its own
declare module 'legacy-lib' {
  export function parse(text: string): number;
}

// Import a non-code asset
declare module '*.svg' {
  const url: string;
  export default url;
}

// Tell the compiler about a global added by a script
interface Window {
  analytics?: { track(event: string): void };
}

// In a component file
import type { User } from './types';          // erased from the output
import { formatName } from './format';       // a real import`,
        },
      ],
    },
    {
      heading: 'Adopting strictness in an existing codebase',
      paragraphs: [
        'You will often inherit a JavaScript or loosely typed project. Converting it in one go is slow and risky. A gradual path works better. Start by adding TypeScript with `allowJs`, so old files keep working. Turn on `checkJs` for a few files with a `// @ts-check` comment at the top, so the compiler type-checks plain JavaScript using inference and JSDoc. Convert files one at a time starting at the leaves, the modules that import nothing of yours, so each converted file has typed dependencies.',
        'Increase strictness in steps too. Begin with `strict` off and fix the worst errors, then turn on `noImplicitAny`, then `strictNullChecks`, which is usually the largest wave, and finally the rest of `strict`. Tools can list which files have the most errors so that you choose where to start. During the transition, a `// @ts-expect-error` comment is better than `@ts-ignore`, because it fails when the error disappears, so a stale suppression cannot stay behind forever.',
      ],
    },
    {
      heading: 'Reading a long compiler error',
      paragraphs: [
        'Compiler errors can run to twenty lines and look hostile, especially with generics. There is a method that makes them readable. **Read from the bottom up.** The error is a chain: the first line is the top-level mismatch ("Type A is not assignable to type B") and each indented line below explains why, one level deeper, and the **last line is the real cause**, such as "Property `id` is missing" or "Type `string` is not assignable to type `number`". Fix that line, and the others usually vanish.',
        'Then ask three questions. Which two types are being compared, and where did each come from? Hover over the names in your editor to see them. Is the mismatch about a missing property, a wrong type or a possibly undefined value? And is the compiler wrong, or is the code? Almost always it is the code, so resist reaching for a cast. If you are stuck, reduce it: copy the failing lines into a small file with the types spelled out, and the cause usually becomes clear.',
      ],
      walkthrough: {
        title: 'Reading an error from the bottom up',
        steps: [
          'You pass `{ id: 1, title: "Mug", price: "9" }` to a function that expects `Product`, and the compiler prints a five-line message.',
          'The first line says the argument is not assignable to the parameter type `Product`. That is only the headline.',
          'The next lines say that the types of property `price` are incompatible.',
          'The last line says `Type "string" is not assignable to type "number"`. This is the cause.',
          'You fix the data by passing `9`, or change the field that produced the string with `Number(...)`. The whole error disappears.',
          'If you had added `as Product` at the first line, the error would be gone but `price` would still be a string at runtime.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Let the editor do the first pass',
        body: 'Hover for the exact types, use "Go to type definition" to see where a type comes from, and run the project-wide `tsc --noEmit` to find errors the editor has not opened yet. The editor and CI should agree.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [`tsconfig` reference](https://www.typescriptlang.org/tsconfig) lists every option with examples, and the handbook explains [everyday types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html), including `import type`. The [React TypeScript cheatsheets](https://github.com/typescript-cheatsheets/react) have migration advice, and the [Effective TypeScript site](https://effectivetypescript.com/) accompanies a book with detailed guidance on configuration and style.',
      ],
    },
  ],
  takeaways: [
    'Set `strict`, a modern `target`, `moduleResolution: "bundler"` and `noEmit` for bundled apps.',
    '`noUncheckedIndexedAccess` makes indexing honest by adding `undefined` to the result.',
    '`@types/*` packages and `.d.ts` files describe JavaScript code; `declare module` fills the gaps.',
    'Use `import type` for type-only imports; it is erased from the output.',
    'Migrate gradually: `allowJs`, `// @ts-check`, leaf modules first, strictness in steps.',
    'Read compiler errors from the bottom: the last line is the cause.',
  ],
  recall: [
    {
      prompt: 'What does `noEmit` do and why is it used with a bundler?',
      answer: 'It makes the compiler only check types, not write files. The bundler produces the output, so `tsc` is used purely as a checker.',
    },
    {
      prompt: 'What is a `.d.ts` file?',
      answer: 'A declaration file that describes the types of code written elsewhere, without containing any implementation.',
    },
    {
      prompt: 'Why use `// @ts-expect-error` instead of `// @ts-ignore`?',
      answer: 'It reports an error if the line no longer has one, so stale suppressions cannot linger.',
    },
    {
      prompt: 'Where do you look first in a long compiler error?',
      answer: 'At the last line. The earlier lines are the headline and each explains one level deeper, and the last gives the actual cause.',
    },
  ],
  exercises: [
    {
      title: 'Configure, declare and read',
      prompt:
        'You are starting a Vite and React project. Write the `compilerOptions` you would set and justify each in one phrase. Then write the declaration that lets you `import data from "legacy-lib"` safely, and say what the compiler is complaining about in the error message below and how to fix it.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Error:
Argument of type '{ id: number; items: { sku: string; qty: string }[] }'
is not assignable to parameter of type 'Order'.
  Types of property 'items' are incompatible.
    Type '{ sku: string; qty: string }[]' is not assignable to type 'OrderItem[]'.
      Type '{ sku: string; qty: string }' is not assignable to type 'OrderItem'.
        Types of property 'qty' are incompatible.
          Type 'string' is not assignable to type 'number'.`,
      },
      hints: [
        'Think about what each of strict, noEmit, moduleResolution, jsx, isolatedModules and skipLibCheck is for.',
        'A declare module block names the package and lists its exports with types.',
        'Start at the last line of the error. Which property, and which two types?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Options:
  strict: true                       all strict checks, including null checks
  noUncheckedIndexedAccess: true     indexing may return undefined
  target: ES2022                     modern output, the bundler handles old browsers
  moduleResolution: bundler          matches how Vite resolves imports
  jsx: react-jsx                     compile JSX without importing React
  noEmit: true                       the bundler writes the output
  isolatedModules: true              required by esbuild-style single-file compilation
  skipLibCheck: true                 faster, and ignores errors in node_modules types

Declaration (types.d.ts):
  declare module 'legacy-lib' {
    const data: { version: string; rules: string[] };
    export default data;
  }

Error: the cause is the last line. An item's qty is a string but OrderItem needs a number.
Fix where the data is produced: qty: Number(input.qty). Do not cast to Order.`,
        },
      ],
      explanation:
        'Each option has a specific job, a declaration gives untyped code a checked shape, and the error is solved by reading from the last line and fixing the data at its source.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A tightened tsconfig on a real project, a declaration for an untyped package, and a short log of the errors it surfaced and how each was fixed.',
    minutes: 35,
    steps: [
      'Open the `tsconfig.json` of your project and compare it with the example in the lesson. Write down each difference and decide whether to adopt it.',
      'Turn on `noUncheckedIndexedAccess` and run `tsc --noEmit`. Count the errors, fix five of them by narrowing, and note one that revealed a real bug.',
      'Install a small untyped package, then add a `declare module` for it in `types.d.ts` and use it with checking.',
      'Take any three long compiler errors you have seen, or deliberately create them, and write the real cause from the last line of each, with the fix.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does a Vite project usually set `noEmit` to true in tsconfig?',
      [
        'The bundler produces the output',
        'TypeScript cannot write files',
        'It makes strict mode even stronger and safer',
        'It removes type errors',
      ],
      0,
      'The bundler compiles and writes the code, so `tsc` is used only to check types. `noEmit` stops it from writing duplicate JavaScript files.',
    ),
    q(
      'Predict the output',
      'With `noUncheckedIndexedAccess` enabled, what is the type of `first`?',
      ['string | undefined', 'string', 'number', 'never'],
      0,
      'Indexing an array may reach a position that does not exist, so with this option the result includes `undefined` and you must handle it.',
      `const names: string[] = ['Sana', 'Bilal'];\nconst first = names[0];`,
    ),
    q(
      undefined,
      'Where do you look first in this error message?',
      [
        'The last line, which states the real cause',
        'The first line, which is only a short headline',
        'The middle line, which is always wrong',
        'The file name at the top',
      ],
      0,
      'The nested lines drill down through the mismatch, and the final line gives the specific property or type that does not fit. Fix that and the others disappear.',
      `Type '{ id: number; price: string }' is not assignable to type 'Product'.\n  Types of property 'price' are incompatible.\n    Type 'string' is not assignable to type 'number'.`,
    ),
    q(
      undefined,
      'A package has no types and no `@types` package. What is a quick, safe way to use it?',
      [
        'Write a declare module block for it',
        'Cast every import to any',
        'Turn off strict mode',
        'Copy its code into your own project folder',
      ],
      0,
      'A `declare module` declaration gives the compiler the shape of the package, so you keep checking. Casting or disabling strict mode removes it.',
    ),
    q(
      'Which is better',
      'You import only an interface from another file. Which import is correct with isolated modules?',
      [
        'import type { User } from "./types"',
        'import { User } from "./types"',
        'require("./types")',
        'import * as User',
      ],
      0,
      '`import type` marks the import as types-only, so a tool that compiles one file at a time knows to erase it. A normal import of a type can fail under isolated modules.',
    ),
    q(
      'Which is better',
      'You are suppressing one known error during a migration. Which comment is best?',
      [
        '// @ts-expect-error with a reason',
        '// @ts-ignore',
        '// @ts-nocheck at the top of the file',
        'Casting the value to any',
      ],
      0,
      '`@ts-expect-error` fails when the error goes away, so the suppression cannot go stale. `@ts-ignore` and `@ts-nocheck` stay silent forever.',
    ),
  ],
};
