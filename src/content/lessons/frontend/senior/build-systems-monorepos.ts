import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const buildSystemsMonorepos: LessonSource = {
  id: 'senior-build-systems',
  title: 'Build systems, monorepos and CI at scale',
  level: 'Advanced',
  summary:
    'What senior interviews ask about the toolchain: how bundlers work and differ, tree shaking and the sideEffects flag, bundle analysis, monorepo structure with workspaces, affected-only and cached CI with Turborepo or Nx, dependency policy and keeping builds fast as a team grows.',
  objectives: [
    'Explain what a bundler does, how dev and production builds differ, and how Vite, webpack and Rollup-family tools relate',
    'Describe tree shaking, code splitting and the sideEffects flag, and diagnose a bloated bundle with an analyser',
    'Design a monorepo CI pipeline with workspaces, affected-only runs, remote caching and a dependency policy',
  ],
  sections: [
    {
      heading: 'What a bundler does, and how the tools differ',
      paragraphs: [
        'Senior interviews probe whether you have **actually used the build tooling**, not just configured it once. Start with what a bundler does: it starts at your entry files, follows every `import`, builds a **module graph**, transforms each module (TypeScript, JSX, CSS, assets), and emits **chunks** the browser can load. Around that core sit features that matter at scale: **code splitting** at dynamic `import()` boundaries, **tree shaking** to drop unused exports, **minification**, content-hashed file names for long-term caching, source maps and a dev server with hot module replacement.',
        'Know the main differences. **webpack** bundles everything up front even in development, is extremely configurable and has the largest plugin ecosystem, and its **Module Federation** feature is the usual route to micro-frontends. **Vite** serves source files on demand over native ES modules in development, so the dev server starts fast regardless of app size, and builds for production separately. Historically Vite used esbuild for dependency pre-bundling and Rollup for production, and **Vite 8 moved to Rolldown**, a Rust-based bundler designed to be compatible with the Rollup plugin API, for both. **esbuild**, **SWC** and **Oxc** are fast Rust or Go tools used as compilers and minifiers, and **Turbopack** is the Rust bundler in the Next.js toolchain. In an interview, say what each is **for**, and avoid rankings that you cannot back with a measurement from your own project.',
        'The conceptual point to make is the difference between **development and production builds**. Development favours speed of feedback: unbundled modules, on-demand transforms and hot replacement. Production favours output quality: bundling, splitting, minification, hashing and tree shaking. Many "works on my machine" bugs come from the gap between the two, such as code that relies on module evaluation order, environment variables inlined differently, or a dependency published only as CommonJS. Say that you test the **production build** in CI and in preview deployments, not only the dev server.',
      ],
    },
    {
      heading: 'Bundle size: tree shaking, splitting and analysis',
      paragraphs: [
        '**Tree shaking** removes exports that nothing imports, but it only works when the bundler can prove that removal is safe. That requires **ES module syntax** (static `import` and `export`, not `require`), and for libraries a package that tells the bundler its files have **no side effects** on import, through `"sideEffects": false` in `package.json` or a list of the few files that do. Common reasons tree shaking fails: importing from a barrel file that re-exports everything with side effects, a dependency shipped as CommonJS, code with top-level side effects such as registering globals, and importing a whole library object (`import _ from "lodash"`) instead of a single function.',
        '**Code splitting** cuts the bundle at dynamic `import()` points so that routes and rarely used features load on demand. Splitting by route is the safe default, and a shared chunk strategy stops the same library from landing in several chunks. The senior habit is to **measure first**: run a bundle analyser (a treemap of what is in each chunk), look for the largest dependencies and duplicates, and ask for each one whether it can be removed, replaced with the platform (`Intl`, `fetch`, `structuredClone`) or loaded later. Interviewers often ask "how do you reduce the bundle size?" and want that sequence, not a list of buzzwords. Set a **bundle budget in CI** so that regressions fail the build.',
        'Add **dependency hygiene** to the answer. Check the cost of a package before adding it (its size and its own dependencies), prefer maintained libraries with ES module builds, avoid duplicate versions of the same package (lockfile and dedupe tools reveal them), and review dependency updates with the same care as code, because a package install can run arbitrary scripts. Pinning versions with a lockfile and using `npm ci` or the equivalent in CI makes builds reproducible.',
      ],
    },
    {
      heading: 'Monorepos and CI that stay fast',
      paragraphs: [
        'A **monorepo** keeps several packages and apps in one repository: an app or two, a design system, shared utilities, configuration packages. The benefits are atomic changes across packages, one place for tooling and lint rules, and easy code sharing. The costs appear at scale: installs and CI get slower, ownership gets blurry and everything can depend on everything. The basic mechanism is **workspaces** (npm, pnpm and Yarn all support them), which link local packages together, and pnpm\'s strict, content-addressed store avoids phantom dependencies and saves disk space. On top of that you add a **task runner** such as **Turborepo** or **Nx**.',
        'These runners build a **graph** of packages and tasks, then do three things that make CI fast. **Affected-only runs** compute which packages changed (and which depend on them) from the git diff and run tasks only for those. **Caching** stores task outputs keyed by a hash of the inputs (source files, dependencies, environment, task configuration), so an unchanged package restores its build and test results instead of re-running them. **Remote caching** shares that cache across CI runs and developers, so the first person or job to build something pays for everyone. Parallel execution follows the graph, and Nx can also distribute tasks across machines. The details that matter in an interview are **cache-key accuracy** (list every real input, or you get stale results or constant misses) and keeping tasks **deterministic**.',
        'Structure matters as much as tooling. Enforce **module boundaries** with lint rules (for example, apps may import packages but packages may not import apps, and a feature may not reach into another feature\'s internals), use **code owners** so every package has a team, version internal packages deliberately, and keep a **dependency policy** that states which framework and library versions are allowed and who upgrades them. Pair that with a CI pipeline that installs once with a cache, runs type check, lint, unit tests and build in parallel, runs end-to-end tests only for affected apps, and publishes preview deployments. Track **CI time, cache hit rate and flaky test rate** as metrics, because slow, flaky CI quietly taxes every engineer every day.',
      ],
      code: [
        {
          lang: 'json',
          file: 'turbo.json',
          code: `{
  "$schema": "https://turborepo.dev/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "inputs": ["src/**", "package.json", "tsconfig.json"],
      "outputs": ["dist/**", ".next/**"]
    },
    "test": {
      "dependsOn": ["build"],
      "inputs": ["src/**", "test/**"],
      "outputs": ["coverage/**"]
    },
    "lint": {},
    "typecheck": { "dependsOn": ["^build"] }
  }
}

// In CI, run only what the change affects and reuse cached results:
//   turbo run build test lint typecheck --affected
// A remote cache (hosted or self-hosted) shares task results across CI runs and developers.`,
        },
      ],
      walkthrough: {
        title: 'Cutting a slow CI from 28 minutes to 9',
        steps: [
          'Measure first. The pipeline runs install, lint, type check, unit tests, build and end-to-end tests for every package on every pull request. Install takes 4 minutes, tests 11 and end-to-end 8.',
          'Cache dependency installs keyed by the lockfile, and switch to the package manager\'s frozen-lockfile install. Install drops to 40 seconds.',
          'Introduce a task runner with a dependency graph and run only affected packages for a pull request. A change to one app now skips the other three apps and unrelated packages.',
          'Add remote caching. Unchanged packages restore their build and test results from the cache, so a typical pull request re-runs only what it touched.',
          'Run lint, type check and unit tests in parallel, and run end-to-end tests only for affected apps, sharded across runners. The slowest flaky tests are quarantined and tracked.',
          'The pipeline now takes 9 minutes at the median. You add alerts on cache hit rate and median CI time, so that the gain does not quietly erode as the repository grows.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Cache keys decide whether caching helps',
        body: 'A task cache is only correct if its key includes every real input. Missing inputs give stale results; unnecessary ones give constant misses. Declare inputs and outputs explicitly and check hit rate.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the [Vite 8 announcement](https://vite.dev/blog/announcing-vite8-beta) for the Rolldown change, the [Turborepo guide to constructing CI](https://turborepo.dev/docs/crafting-your-repository/constructing-ci), the [Nx comparison with Turborepo](https://nx.dev/docs/guides/adopting-nx/nx-vs-turborepo) and the [webpack tree shaking guide](https://webpack.js.org/guides/tree-shaking/). Run a bundle analyser on one of your own projects and write down the three biggest wins.',
      ],
    },
  ],
  takeaways: [
    'A bundler builds a module graph, transforms modules and emits chunks, with splitting, shaking, minification and hashing.',
    'Know what Vite, webpack, Rollup-family tools, esbuild, SWC and Turbopack are for; test the production build, not only dev.',
    'Tree shaking needs ES modules and a side-effect-free package; barrels and CommonJS often defeat it.',
    'Reduce bundles by measuring first with an analyser, then removing, replacing with the platform or deferring.',
    'Monorepos use workspaces plus a runner that does affected-only runs, caching and remote caching.',
    'Enforce module boundaries and a dependency policy, and track CI time, cache hit rate and flakiness.',
  ],
  recall: [
    {
      prompt: 'What are the main steps a bundler performs?',
      answer: 'Start at entries, follow imports to build a module graph, transform each module, and emit chunks with splitting, tree shaking, minification and hashed names.',
    },
    {
      prompt: 'Why does tree shaking sometimes fail?',
      answer: 'Because of CommonJS modules, barrel files with side effects, packages without a sideEffects declaration, or importing a whole library object.',
    },
    {
      prompt: 'How do task runners speed up monorepo CI?',
      answer: 'They run only affected packages, cache task outputs by an input hash and share that cache remotely, running independent tasks in parallel.',
    },
    {
      prompt: 'What makes a task cache correct?',
      answer: 'A cache key that covers every real input, with deterministic tasks, so there are neither stale results nor constant misses.',
    },
  ],
  exercises: [
    {
      title: 'Diagnose and fix a slow pipeline and a heavy bundle',
      prompt:
        'A monorepo with three apps and a design system has a 30 minute CI, and the main app ships 1.8 MB of JavaScript with a charting library, a date library and a whole utility library in the first chunk. Write the investigation steps in order, the five changes you would make, how you would prove each helped and the guardrails to add.',
      starter: {
        lang: 'text',
        file: 'plan.txt',
        code: `Measure first:
Bundle changes (5):
CI changes (5):
Proof for each:
Guardrails:`,
      },
      hints: [
        'What does an analyser tell you before you change anything?',
        'Which CI steps can be skipped for a change that touches one package?',
        'How will you stop the gains from eroding?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Measure first: bundle analyser treemap per chunk; Lighthouse on a throttled phone; CI timing per step and cache hit rate.
Bundle: replace the date library with Intl; import single utility functions or use the platform; load the chart library on interaction or route; add sideEffects false to internal packages and avoid barrel re-exports; remove duplicate dependency versions with dedupe.
CI: frozen-lockfile install with a cache; affected-only runs with the task graph; remote cache for build and test; parallel lint, typecheck and unit tests; shard end-to-end tests and run them only for affected apps.
Proof: record the analyser sizes, LCP and CI median before and after each change; keep a table with the method.
Guardrails: bundle budget that fails CI; alert on cache hit rate and median CI time; lint rules for module boundaries; a dependency policy with an owner for upgrades.`,
        },
      ],
      explanation:
        'The answer measures before changing, targets the biggest bundle costs and the slowest CI steps, proves each change with numbers and adds budgets and alerts so that the improvement persists.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small pnpm workspace with an app, a design-system package and shared config, affected-only cached CI tasks, a bundle budget and a before and after report.',
    minutes: 180,
    steps: [
      'Create a pnpm workspace with an app and two packages. Add Turborepo or Nx, define build, test, lint and typecheck tasks with explicit inputs and outputs, and run them twice to see local cache hits.',
      'Add a deliberate bundle problem (import a whole utility library and a heavy chart library on the home page). Run an analyser, then fix it by importing single functions, deferring the chart and checking the sideEffects field.',
      'Write a CI workflow that installs with a lockfile cache and runs affected tasks. Change only one package and confirm that the others are skipped or restored from cache.',
      'Add a bundle size budget that fails the build, plus a lint rule that forbids the app from importing another app. Write the before and after numbers in a short report.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does tree shaking require to work reliably?',
      [
        'ES modules and side-effect-free code',
        'CommonJS modules in every package',
        'A larger minification setting',
        'A separate bundle for every file',
      ],
      0,
      'Static import and export let the bundler prove that an export is unused, and a sideEffects declaration lets it drop whole files safely.',
    ),
    q(
      undefined,
      'How does a task runner make monorepo CI faster?',
      [
        'Runs affected tasks and restores cached results',
        'Runs every task for every package each time',
        'Skips the type check and the lint step',
        'Builds each package on a separate branch',
      ],
      0,
      'The graph identifies affected packages and the cache restores outputs for unchanged ones, so work scales with the change, not the repository.',
    ),
    q(
      'Spot the bug',
      'The bundle contains the entire utility library although only one function is used. What is the cause?',
      [
        'The whole library object is imported',
        'The function is named with camel case',
        'The file uses ES module exports',
        'The import is inside a function',
      ],
      0,
      'Importing the default object pulls in the library as a whole and defeats tree shaking. Import the single function or a per-method package.',
      `import _ from 'lodash';\n\nexport const unique = (items: string[]) => _.uniq(items);`,
    ),
    q(
      undefined,
      'A cached build keeps returning stale output after a config file changed. What is likely wrong?',
      [
        'The config file is not in the cache key',
        'The cache is stored on a remote server',
        'The task depends on another package',
        'The build output directory is too large',
      ],
      0,
      'A cache is only correct if its key includes every real input. Add the config file to the declared inputs.',
    ),
    q(
      'Which is better',
      'What is the best first step when asked to shrink a large bundle?',
      [
        'Run an analyser and measure',
        'Enable more minification options',
        'Rewrite the app in another framework',
        'Remove all third-party code at once',
      ],
      0,
      'Measurement shows which dependencies and chunks matter, so each change targets real cost and can be proved afterwards.',
    ),
    q(
      undefined,
      'Which metric would you alert on to protect a fast CI over time?',
      [
        'Median CI time and cache hit rate',
        'The number of files in the repository',
        'The length of commit messages',
        'The number of open browser tabs',
      ],
      0,
      'CI time and cache hit rate show erosion early. Flaky test rate is another useful signal.',
    ),
  ],
};
