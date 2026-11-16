import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const frontendTooling: LessonSource = {
  id: 'frontend-tooling',
  title: 'The toolchain: Node, packages, Vite, linting and Git',
  level: 'Intermediate',
  summary:
    'What each tool in a modern frontend project is for, what the files it creates mean, and the few places where a wrong default quietly leaks a secret or breaks a build.',
  objectives: [
    'Read a package.json and lockfile and explain what each part controls',
    'Explain what a dev server and a bundler each do, and why Vite uses both',
    'Keep secrets out of the browser bundle and run lint, format and type checks as separate gates',
  ],
  sections: [
    {
      heading: 'Node runs your tools, not your page',
      paragraphs: [
        'A frontend project is a pile of source files that the browser cannot run as written: TypeScript, JSX, and modules that import packages by name. Something has to turn that into plain files a browser understands, and that something is a set of command line tools written in JavaScript. **Node.js** is the runtime that executes them. Your page never runs on Node; your build does.',
        'The project is described by `package.json`. It names the packages the project needs under `dependencies` and `devDependencies`, and it holds `scripts`, short names for commands you run often, such as `dev`, `build` and `test`. The split between the two dependency lists is about intent. Anything the shipped app imports at runtime, such as React, is a dependency. Tools that only exist during development, such as ESLint or the TypeScript compiler, are dev dependencies. A bundler removes unused code either way, so the real purpose of the split is to tell the next person what each package is for.',
        'Versions in `package.json` are ranges. `^1.4.2` means "any 1.x.y at or above 1.4.2", and `~1.4.2` means "any 1.4.y at or above 1.4.2". Ranges are convenient and they are also why two machines can install different code. The **lockfile** (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`) fixes that: it records the exact version and checksum of every package, including the ones your packages depend on. You commit it, and CI installs from it, so every machine builds the same tree.',
      ],
      code: [
        {
          lang: 'json',
          file: 'package.json',
          code: `{
  "name": "shop-ui",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "lint": "eslint .",
    "format": "prettier --check .",
    "test": "vitest run"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.0",
    "eslint": "^9.0.0",
    "prettier": "^3.3.0",
    "typescript": "^5.6.0",
    "vite": "^6.0.0",
    "vitest": "^3.0.0"
  }
}`,
        },
      ],
    },
    {
      heading: 'Package managers and what node_modules really is',
      paragraphs: [
        'npm, pnpm and Yarn all read the same `package.json` and fill a `node_modules` folder. They differ in how. npm copies packages into a flat folder, which is simple and also lets your code import a package you never declared, because it happens to be installed as someone else\'s dependency. These "phantom dependencies" work on your machine and fail in a clean install. pnpm keeps one copy of each package in a shared store and links it in, and only the packages you declared are visible to your code, so that mistake fails immediately instead of in production.',
        'Whichever you use, three habits matter more than the choice. Commit the lockfile. Install in CI with the strict command (`pnpm install --frozen-lockfile`, `npm ci`) that fails if the lockfile and `package.json` disagree, instead of quietly changing the lockfile. And treat `node_modules` as disposable: never edit it, never commit it, and if something odd happens, delete it and install again.',
        'A dependency is also code you did not write that runs with the same power as yours. Before adding one, ask whether the browser or a few lines can do the job, whether the package is maintained, and how much it adds to the bundle. Assistants add packages freely, and each one is a decision you now own.',
      ],
    },
    {
      heading: 'A dev server and a bundler do different jobs',
      paragraphs: [
        'While you work, you want a change to appear in the browser within a moment. While shipping, you want a small, fast set of files. These are different problems and [Vite](https://vite.dev/guide/) solves them with two different mechanisms. In development it serves your source files to the browser as native ES modules and transforms each file only when it is requested, so starting is fast regardless of project size. When you edit a file, hot module replacement swaps just that module in the running page and keeps your state. For production, `vite build` hands the project to a bundler (Rollup) that joins modules into a few hashed files, removes code nothing imports (tree shaking), and splits code you load on demand.',
        'The consequence is that the dev server and the production build are not the same program. A bug that appears only in the built app, such as a missing environment variable or code that ran only because modules loaded in a certain order, is normal. It is why you run `vite build` and `vite preview` before you trust a change.',
        'Environment variables show the most dangerous detail. Vite replaces `import.meta.env.VITE_*` values in your code with literal text when it builds. That means every variable whose name starts with `VITE_` is written into the JavaScript your users download. Anything without the prefix stays on your machine. A secret does not belong in the browser at all, prefix or not: call your own server and keep the key there.',
      ],
      callout: {
        tone: 'warn',
        title: 'Everything in the bundle is public',
        body: 'A `VITE_` variable, a key hard-coded in a component and a "hidden" admin route are all readable by anyone who opens the Sources panel. Treat the client as an untrusted place and keep real secrets on a server.',
      },
    },
    {
      heading: 'Three checks that catch different mistakes',
      paragraphs: [
        'Three tools are often lumped together as "linting", and they answer different questions. **Prettier** formats code, so arguments about spacing end. **ESLint** finds likely bugs and risky patterns, such as a hook called conditionally, an unused variable or an effect with a missing dependency. **The TypeScript compiler** (`tsc --noEmit`) checks that values are used consistently with their types. Passing one tells you nothing about the others, so run all three, locally and in CI, and make a failing one block the merge.',
        'These gates matter more as more code is written by tools. A generated diff compiles in the author\'s head and sometimes nowhere else. Type errors, lint rules and a failing build are cheap, impartial reviewers that never get tired, and they catch the invented function or the wrong argument before you spend attention on it.',
        'Git belongs in the same loop. Commit small, in steps that each build and pass the checks, so a bad step can be reverted on its own. Read `git diff` before every commit, including diffs you did not type. If you do not understand a change well enough to explain it in the commit message, you are not ready to commit it.',
      ],
      walkthrough: {
        title: 'What happens from `pnpm install` to a shipped build',
        steps: [
          '`pnpm install` reads `package.json` and the lockfile, downloads the exact versions listed, and links them into `node_modules`.',
          '`pnpm dev` starts the Vite dev server. The browser requests `index.html`, which names your entry module, and each import is transformed and served on demand.',
          'You edit a component. Vite sends a hot update for that one module, and the page updates without a reload.',
          'Before committing, `pnpm lint`, `pnpm format` and `pnpm exec tsc --noEmit` each run. Any failure stops the commit.',
          'CI installs with the frozen lockfile and runs the same three checks plus the tests, then `pnpm build` produces hashed files in `dist`.',
          '`pnpm preview` serves `dist` locally, so you test the real bundle, not the dev server, before deploying it.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Keep the [Vite guide](https://vite.dev/guide/) open for configuration and environment variables, the [pnpm motivation page](https://pnpm.io/motivation) for how the store and links work, the [ESLint getting started guide](https://eslint.org/docs/latest/use/getting-started) for rules, and the [Pro Git book](https://git-scm.com/book/en/v2) for the Git model. The [roadmap.sh frontend map](https://roadmap.sh/frontend) shows where these tools sit among the rest of the stack.',
      ],
    },
  ],
  takeaways: [
    'Node runs the build tools; the browser runs the built files.',
    '`package.json` holds ranges and scripts; the lockfile pins exact versions, and you commit it.',
    'Install in CI with the frozen-lockfile command so a mismatch fails loudly.',
    'The dev server serves modules on demand; the production build bundles and tree-shakes, so test the build.',
    'Any `VITE_` variable ends up in the downloaded JavaScript, so secrets never go there.',
    'Prettier formats, ESLint finds risky patterns, `tsc` checks types: run all three.',
  ],
  recall: [
    {
      prompt: 'What problem does a lockfile solve?',
      answer: 'Version ranges in package.json can resolve to different code on different machines. The lockfile records exact versions and checksums so every install builds the same tree.',
    },
    {
      prompt: 'Why can the dev server and the production build behave differently?',
      answer: 'The dev server serves unbundled modules on demand. The production build bundles, tree-shakes and replaces environment variables, so some bugs appear only in the built app.',
    },
    {
      prompt: 'What is the rule for secrets and Vite environment variables?',
      answer: 'Variables prefixed with VITE_ are written into the browser bundle and are public. Secrets stay on a server and the client calls that server.',
    },
    {
      prompt: 'What does each of Prettier, ESLint and `tsc` check?',
      answer: 'Prettier checks formatting, ESLint checks for likely bugs and risky patterns, and tsc checks that values match their types.',
    },
  ],
  exercises: [
    {
      title: 'Audit a project setup',
      prompt:
        'A teammate (or an assistant) set up the project below. List every problem you can find with the setup, and say what you would change. Think about secrets, reproducible installs, and which checks run.',
      starter: {
        lang: 'text',
        file: 'setup.txt',
        code: `.env (committed to git):
  VITE_API_URL=https://api.example.com
  VITE_PAYMENTS_SECRET_KEY=sk_live_51H...

package.json scripts:
  "build": "vite build"

CI job:
  - npm install
  - npm run build

.gitignore:
  dist
  (package-lock.json is listed here too)`,
      },
      hints: [
        'Which of those values would a visitor be able to read in the browser?',
        'What does `npm install` do if the lockfile and package.json disagree?',
        'Which of the three checks (format, lint, types) does CI actually run?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'audit.txt',
          code: `1. VITE_PAYMENTS_SECRET_KEY is bundled into the client JS, so the live secret is public.
   Remove it, rotate the key (it is in git history), and call a server that holds the key.
2. .env with a real secret is committed. Commit .env.example with fake values, and gitignore .env.
3. package-lock.json is ignored, so installs are not reproducible. Commit it.
4. CI uses npm install, which may rewrite the lockfile. Use npm ci so a mismatch fails.
5. CI runs only the build. Add lint, format check, tsc --noEmit and tests as separate steps.
6. The build script does not type-check. Use "tsc --noEmit && vite build".`,
        },
      ],
      explanation:
        'Every item follows from one idea: the build must be reproducible and verified, and nothing in the browser bundle can be secret.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A fresh Vite and TypeScript project with lint, format and type checks wired as scripts, a committed lockfile, and one deliberate mistake that each check catches.',
    minutes: 30,
    steps: [
      'Create the project with `pnpm create vite shop-ui --template react-ts`, then `cd shop-ui && pnpm install`. Run `pnpm dev` and edit the page to see hot replacement keep a counter value.',
      'Add scripts for `lint`, `format` (Prettier with `--check`) and `typecheck` (`tsc --noEmit`). Run all three until they pass, then commit, including the lockfile.',
      'Break one thing for each check: an unused variable (ESLint), a badly indented block (Prettier), and a string passed where a number is expected (tsc). Confirm each check fails and the others do not.',
      'Add `VITE_TEST_VALUE=hello` to a `.env` file, print it in a component, run `pnpm build`, and find the literal text `hello` inside `dist/assets`. Write one sentence about what that means for secrets.',
      'Run `pnpm preview` and confirm the built app behaves like the dev server. Note one difference you can see in the Network panel.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is the lockfile committed to the repository?',
      [
        'So every install uses the same exact versions',
        'So node_modules can safely be deleted for good',
        'So that package scripts run noticeably faster',
        'So that the build can skip type checking'
      ],
      0,
      'Ranges such as `^1.4.2` can resolve differently over time or per machine. The lockfile pins exact versions and checksums, so CI and every teammate build the same dependency tree.',
    ),
    q(
      undefined,
      'Which versions does the range `^2.3.1` accept?',
      ['2.3.1 up to, not including, 3.0.0', 'Only 2.3.1', '2.3.1 up to, not including, 2.4.0', 'Any 2.x or 3.x version'],
      0,
      'The caret allows changes that do not bump the leftmost non-zero part, so any 2.x.y at or above 2.3.1 matches. The tilde would stop at 2.4.0 instead.',
    ),
    q(
      'Predict the output',
      'Vite builds this file with a `.env` containing `API_KEY=abc` and `VITE_API_URL=/api`. What do the two lines log in the built app?',
      ['undefined, then /api', 'abc, then /api', '/api, then undefined', 'undefined, then undefined'],
      0,
      'Only variables with the `VITE_` prefix are exposed to client code. `API_KEY` is not, so it is `undefined`, while `VITE_API_URL` is replaced with its value at build time.',
      `console.log(import.meta.env.API_KEY);\nconsole.log(import.meta.env.VITE_API_URL);`,
    ),
    q(
      undefined,
      'Which CI command should install dependencies?',
      ['`pnpm install --frozen-lockfile`', '`pnpm update --latest`', '`pnpm install --force --no-lockfile`', '`pnpm add --save-dev`'],
      0,
      'The frozen-lockfile install fails when the lockfile and `package.json` disagree, so CI never silently changes versions. The other commands change what is installed.',
    ),
    q(
      'Spot the bug',
      'A developer adds this to a `.env` file for the checkout page. What is wrong?',
      [
        'The secret is bundled into the public JavaScript',
        'Environment variables cannot hold keys',
        'The variable name must be lowercase',
        'It will only work in production builds',
      ],
      0,
      'Anything prefixed `VITE_` is inlined into the browser bundle, so the live key is readable by every visitor. Keep the key on a server and have the page call that server.',
      `VITE_STRIPE_SECRET_KEY=sk_live_abc123`,
    ),
    q(
      'Which is better',
      'You want a pull request to be blocked when a hook is called conditionally. Which check catches that?',
      ['ESLint with the hooks rules', 'Prettier, the formatter', 'The Vite dev server on save', 'Reading a git diff quickly'],
      0,
      'Calling a hook conditionally is a pattern bug that a lint rule detects. Prettier only changes formatting, and neither the dev server nor `git diff` analyses code.',
    ),
  ],
};
