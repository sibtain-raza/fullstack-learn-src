import type { Project } from './projects';

/** Frontend capstones. Each one is built after the track named in `afterTrack`. */
export const frontendProjects: Omit<Project, 'path'>[] = [
  {
    id: 'fe-product',
    afterTrack: 'fe-next',
    kicker: 'Project 1',
    title: 'A product with Next.js',
    summary:
      'A small team knowledge base or booking tool with real data: server components with deliberate caching, a mutation flow with error handling, validation shared between client and server, and tests that run in CI.',
    hours: 20,
    outcomes: [
      'Choose static, dynamic or streamed rendering per route and defend it',
      'Cache and revalidate data, and explain what happens when it goes stale',
      'Build a mutation with optimistic UI, validation and a visible failure state',
      'Cover it with unit, component and end-to-end tests',
    ],
    steps: [
      {
        title: 'Scope it and set up the project',
        body: 'Pick one product idea and write the plan: the problem, three decisions with the options you reject, the metrics you will measure and what you will cut first. Create a Next.js app with **TypeScript strict**, ESLint with the accessibility rules, a formatter and a CI workflow that runs type check, lint and tests.',
        lessons: ['frontend-tooling', 'ts-config-tooling', 'interview-portfolio-capstones'],
        doneWhen: [
          'A `PLAN.md` lists decisions, options and what you will cut first',
          'CI is green on an empty app and fails when you break a type',
        ],
      },
      {
        title: 'Routes, rendering and data',
        body: 'Build the list and detail pages as **Server Components** that read from a database or a mock API through one data layer. Decide for each route whether it is static, dynamic or streamed with a loading state, and write the reason in the README. Validate every external response with a schema.',
        lessons: ['next-app-router', 'next-server-client', 'next-rendering-model', 'next-data-caching', 'data-api-clients'],
        doneWhen: [
          'Each route has a written rendering choice and reason',
          'A broken API response shows an error state and does not crash the page',
        ],
      },
      {
        title: 'Mutations, forms and auth',
        body: 'Add create and edit with a **server action or route handler**, validation with a schema shared by client and server, an optimistic update that rolls back on failure and cache revalidation after a change. Protect the edit routes with authentication and check authorisation on the server.',
        lessons: ['next-mutations', 'react-forms-lists', 'next-auth-deploy', 'prod-auth-frontend', 'prod-csrf-cors'],
        doneWhen: [
          'Submitting with the network offline shows an error and keeps the typed values',
          'A signed-out user cannot call the mutation directly, only through the UI',
        ],
      },
      {
        title: 'Accessibility, tests and quality',
        body: 'Run the whole app with the keyboard only and fix what you find. Add component tests with Testing Library queried by role, MSW for the network and two **Playwright** journeys (sign in then create, and an error path). Run axe in the end-to-end tests.',
        lessons: ['css-a11y-foundations', 'css-aria-components', 'fe-test-strategy', 'test-components', 'test-network-msw', 'test-e2e-playwright', 'test-ci-quality'],
        doneWhen: [
          'Every page works with the keyboard and has no axe violations',
          'The Playwright journeys run in CI and fail when you remove the feature',
        ],
      },
      {
        title: 'Deploy, observe and write it up',
        body: 'Deploy with preview environments, add error tracking with source maps and a security header set with a Content Security Policy. Record the measurements you planned and write a one-page case study with the decisions, results, one mistake and what you would do next.',
        lessons: ['prod-release', 'prod-observability', 'prod-xss-csp', 'next-assets-seo'],
        doneWhen: [
          'A pull request gets its own preview URL and a thrown error appears in the tracker',
          '`CASE-STUDY.md` has a results table whose numbers you can reproduce',
        ],
      },
    ],
  },
  {
    id: 'fe-perf-case',
    afterTrack: 'fe-perf',
    kicker: 'Project 2',
    title: 'A performance and accessibility case study',
    summary:
      'Take a slow, inaccessible site, measure it, and improve it in documented steps with before and after numbers. The artefact is the table and the reasoning, which proves you diagnose instead of guessing.',
    hours: 12,
    outcomes: [
      'Record a repeatable baseline for lab and field metrics',
      'Find the LCP element, the long tasks and the layout shifts with the Performance panel',
      'Fix one cause at a time and record the effect of each change',
      'Add a budget so the gains do not disappear',
    ],
    steps: [
      {
        title: 'Pick a site and measure the baseline',
        body: 'Choose an old project of yours or an open-source app. Record Lighthouse on a throttled mobile profile, the Performance panel trace for the main journey, bundle size and, if possible, field data. Write down the exact conditions so later numbers are comparable.',
        lessons: ['perf-web-vitals', 'browser-mental-model', 'perf-budgets-monitoring'],
        doneWhen: [
          'A table shows LCP, CLS, INP or TBT, transfer size and the conditions used',
          'You can name the LCP element and the three biggest tasks on the main thread',
        ],
      },
      {
        title: 'Fix loading: images, fonts and JavaScript',
        body: 'Change one thing at a time: size and format images with `srcset`, load fonts without blocking or shifting, split the bundle by route and remove unused dependencies. After each change, re-measure and record the number, including changes that did not help.',
        lessons: ['perf-loading', 'perf-javascript', 'next-assets-seo'],
        doneWhen: [
          'Each change has a before and after row with the method',
          'LCP and transferred bytes fell, and one attempted change is logged as not helping',
        ],
      },
      {
        title: 'Fix rendering and interaction',
        body: 'Find layout shifts and reserve space, remove long tasks with a trace, and fix a slow interaction by profiling and reducing work (memoisation, virtualisation or moving work off the main thread). Check memory for a leak after repeated navigation.',
        lessons: ['perf-rendering', 'react-performance', 'perf-memory', 'react-concurrent'],
        doneWhen: [
          'CLS is under 0.1 and the slowest interaction is faster in the trace',
          'Heap snapshots after twenty navigations show no growing detached nodes',
        ],
      },
      {
        title: 'Accessibility audit and fixes',
        body: 'Run axe and Lighthouse accessibility, then test with the keyboard and a screen reader. Fix labels, headings, focus order, colour contrast and any modal or menu that traps nobody. Add automated checks to CI so regressions are caught.',
        lessons: ['css-a11y-foundations', 'css-semantic-html', 'css-aria-components', 'css-a11y-review'],
        doneWhen: [
          'axe reports no serious violations on the main pages',
          'You can finish the main journey with the keyboard alone',
        ],
      },
      {
        title: 'Add a budget and write the case study',
        body: 'Set a performance budget in CI (bundle size and a Lighthouse threshold) and add real-user monitoring if you can. Write the case study with the baseline, each change with numbers, the decisions, the dead ends and what you would do next.',
        lessons: ['perf-budgets-monitoring', 'test-ci-quality', 'interview-portfolio-capstones'],
        doneWhen: [
          'CI fails when the bundle or Lighthouse score crosses the budget',
          'The write-up has a before and after table that a reader can verify',
        ],
      },
    ],
  },
  {
    id: 'fe-ai-feature',
    afterTrack: 'fe-ai',
    kicker: 'Project 3',
    title: 'An AI feature with evals',
    summary:
      'Add a model-powered feature to an app the way a production team would: a server route, streaming with Stop, validated output, safe rendering, an eval set with a score you improve, and a measured cost.',
    hours: 18,
    outcomes: [
      'Call a model only from the server with limits, typed errors and usage logging',
      'Stream a reply with Stop, retry and accessible states',
      'Validate structured output and render model text safely',
      'Measure quality with an eval set and improve the score',
    ],
    steps: [
      {
        title: 'Choose the task and the shape',
        body: 'Pick a task where checking is easier than creating, such as drafting a reply, classifying tickets or answering questions over documents. Decide between inline suggestion, command or chat and write down why, the autonomy level and what a person must confirm.',
        lessons: ['ai-llm-for-frontend', 'ai-ux-patterns'],
        doneWhen: [
          'A short note names the shape, the autonomy level and the confirmation points',
          'You can state the cheapest model you expect to be good enough, and why',
        ],
      },
      {
        title: 'Server route, streaming and states',
        body: 'Build a route handler that holds the key, authenticates, rate-limits, validates input and streams the reply. In the UI add idle, submitted, streaming and error states, Stop that aborts both sides and a retry that replaces the failed reply.',
        lessons: ['ai-streaming-chat-ui', 'js-promises-async', 'js-fetch-storage'],
        doneWhen: [
          'Pressing Stop halts generation on the server as well as the display',
          'The first token appears quickly on the deployed site, not only locally',
        ],
      },
      {
        title: 'Validated output and safe rendering',
        body: 'Ask for structured output, validate it with a schema plus business checks and return a result type with ok, refused, truncated, invalid and failed. Render markdown with no raw HTML, restricted links and blocked images, and add a Content Security Policy.',
        lessons: ['ai-evals-guardrails', 'ai-safe-output', 'prod-xss-csp'],
        doneWhen: [
          'A test file of hostile replies produces no script, no image request and no unsafe link',
          'Each failure state is visible in the UI and you triggered each one on purpose',
        ],
      },
      {
        title: 'Evals and guardrails',
        body: 'Write at least 30 cases covering common, edge and adversarial inputs, each with an expected result. Score them automatically, change the prompt or model, and keep a table of scores, latency and cost. Add input limits, a timeout, a manual fallback and logging of usage.',
        lessons: ['ai-evals-guardrails', 'ai-tools-rag-agents', 'ai-coding-workflow'],
        doneWhen: [
          'A script prints the pass rate overall and for the adversarial cases',
          'You can show a prompt or model change that raised the score, and its cost per successful task',
        ],
      },
      {
        title: 'Ship it and write it up',
        body: 'Deploy with usage and error monitoring, feedback buttons and a feature flag. Write the case study with the eval table, the failures you found, the cost per successful task and the controls that stop the worst case.',
        lessons: ['prod-observability', 'prod-release', 'interview-portfolio-capstones', 'interview-strategy'],
        doneWhen: [
          'You can turn the feature off with a flag and see failures and cost in a dashboard',
          '`CASE-STUDY.md` includes the eval table and the three controls that limit the worst case',
        ],
      },
    ],
  },
];
