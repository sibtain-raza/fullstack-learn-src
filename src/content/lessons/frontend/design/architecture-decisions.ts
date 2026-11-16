import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designArchitectureDecisions: LessonSource = {
  id: 'design-architecture-decisions',
  title: 'Application architecture: modules, micro-frontends and migrations',
  level: 'Advanced',
  summary:
    'How to structure a large frontend so that many people can work on it, when a modular monolith is enough and when micro-frontends earn their cost, how to choose a rendering architecture, and how to migrate a legacy app one slice at a time.',
  objectives: [
    'Structure a codebase into modules with clear boundaries and enforced dependency rules',
    'Decide between a modular monolith and micro-frontends using team and deployment constraints',
    'Plan an incremental migration with the strangler pattern and record the decision in an ADR',
  ],
  sections: [
    {
      heading: 'Architecture is about people and change',
      paragraphs: [
        'The earlier case studies designed single features. At the scale of a whole product, the main forces are no longer technical in the narrow sense. They are **how many people work on the code, how often they ship, how independent they need to be, and how long the code must live**. A famous observation, **Conway\'s law**, says that a system\'s structure mirrors the communication structure of the organisation that builds it. A frontend with ten teams that must coordinate every release will be slow however clean its code is, and one split along team lines will tend to ship independently. So good architecture starts by asking about **teams, release cadence and ownership**, and only then about frameworks.',
        'Architecture also manages **change**. Frameworks, libraries and designs will be replaced several times in the life of a product, so the aim is not to pick the permanent right answer but to make the **next change cheap**: clear boundaries, few hidden dependencies, automated tests and the ability to replace one part without rewriting the rest. The cost of a design is the cost of changing it later, and the most expensive designs are the ones where everything knows about everything else.',
        'Start from a principle: **choose the simplest architecture that meets today\'s constraints, and keep the boundaries clean enough to evolve**. Most products need a well-organised single codebase for far longer than teams think, and splitting too early trades a code problem for a distributed-systems problem.',
      ],
    },
    {
      heading: 'The modular monolith',
      paragraphs: [
        'A **modular monolith** is one application, built and deployed as a unit, organised internally into **modules with strict boundaries**. Organise the code **by feature or domain** (`checkout`, `catalog`, `account`) and not by technical type (`components`, `hooks`, `utils` for the whole app). Each module owns its screens, components, state, API calls and tests, and exposes a **small public interface**, typically one `index.ts` that exports only what other modules may use. Other modules import from that entry point and never reach into its internals. Shared code lives in a few well-named packages: a design system, utilities, API clients and types.',
        'Boundaries decay unless they are **enforced by tooling**. Use lint rules that restrict imports (`eslint-plugin-boundaries`, `no-restricted-imports`, `dependency-cruiser`, or Nx module boundaries) so that `catalog` cannot import `checkout/internal/...`, and so that **dependencies point one way**: features may use shared libraries, shared libraries never import features, and features avoid depending on each other directly (they communicate through shared types, events or the URL). Circular dependencies are the clearest sign that boundaries are wrong, and a check in CI should fail on them.',
        'In a **monorepo** with workspaces, modules can become real packages with their own `package.json`, tests and owners, built and cached independently with Turborepo or Nx, which makes boundaries physical. Use **CODEOWNERS** so that each module has a responsible team. This gives most of the organisational benefits of splitting (clear ownership, parallel work, targeted tests) with none of the runtime complexity, and it keeps a single build, a single set of dependencies and a consistent user experience.',
      ],
      code: [
        {
          lang: 'text',
          file: 'structure',
          code: `apps/
  web/                     the deployable app: routing and composition only
packages/
  ui/                      design system (no business logic)
  api-client/              typed API client (generated from OpenAPI)
  utils/                   small shared helpers
features/
  catalog/
    index.ts               the ONLY public entry: exports <ProductList />, useProduct, types
    components/ hooks/ api/ state/ tests/   (private)
  checkout/
    index.ts
    ...
  account/
    index.ts
    ...
CODEOWNERS                 /features/checkout/  @shop/payments-team

// .eslintrc: dependencies point one way
// features may import from packages and from other features' index only
// packages must not import from features or apps
// import/no-cycle: error`,
        },
        {
          lang: 'js',
          file: 'eslint.config.js',
          code: `import boundaries from 'eslint-plugin-boundaries';

export default [{
  plugins: { boundaries },
  settings: {
    'boundaries/elements': [
      { type: 'app', pattern: 'apps/*' },
      { type: 'feature', pattern: 'features/*', capture: ['name'] },
      { type: 'package', pattern: 'packages/*' },
    ],
  },
  rules: {
    'boundaries/element-types': ['error', {
      default: 'disallow',
      rules: [
        { from: 'app', allow: ['feature', 'package'] },
        { from: 'feature', allow: ['package'] },          // features do not depend on each other directly
        { from: 'package', allow: ['package'] },          // shared code never imports features
      ],
    }],
    'boundaries/entry-point': ['error', { default: 'disallow', rules: [{ target: 'feature', allow: 'index.ts' }] }],
    'import/no-cycle': 'error',
  },
}];`,
        },
      ],
    },
    {
      heading: 'Micro-frontends: when and how',
      paragraphs: [
        '**Micro-frontends** extend the idea of microservices to the browser: a page is composed of parts that are **built, deployed and owned independently** by different teams, sometimes with different frameworks. The promise is **autonomous teams** that ship on their own schedule without coordinating a release, and a way to **migrate gradually** from a legacy framework. Composition can happen at **build time** (packages published and combined into one app, which is really a monolith with separate versions), at **runtime in the browser** (Module Federation, import maps, or web components load remote bundles on demand), at the **server or edge** (HTML fragments assembled before delivery), or with **iframes** (strong isolation, awkward integration).',
        'The costs are substantial and often underestimated. **Performance**: duplicated dependencies and extra requests increase bundle size and slow loading unless shared libraries are carefully managed. **Consistency**: separate teams drift apart in look and behaviour unless a design system and strict contracts hold them together. **Complexity**: routing, authentication, shared state, error handling and analytics must all cross boundaries, and versions of shared libraries must stay compatible at runtime. **Testing and debugging** become harder, since the real combination exists only in production-like environments. These costs buy independence, so they are worth paying only when that independence is truly needed.',
        'A practical test: consider micro-frontends when you have **many teams (roughly a dozen or more)** who are **blocked by shared releases**, when parts of the product are **genuinely independent** (a checkout and a marketing site), or when you must **embed legacy and new code together** during a long migration. For fewer than that, a modular monolith with CODEOWNERS and per-module tests gives most of the benefit at a fraction of the cost. If you do adopt them, keep the **shell small**, make the **contracts explicit** (events and typed props, not shared mutable state), share a **design system and a minimum of libraries**, and monitor performance per fragment.',
      ],
    },
    {
      heading: 'Choosing a rendering architecture, and migrating',
      paragraphs: [
        'The architecture also includes **how pages render**, and the options have different strengths. A **multi-page app (MPA)** with server-rendered HTML is simple, fast to first paint, great for content and SEO, and cheap to build, and with modern tools it can be enhanced with small amounts of JavaScript. A **single-page app (SPA)** suits highly interactive, authenticated tools with little SEO need, at the cost of a heavier first load. **Server-rendering with Server Components and streaming**, as in Next.js, combines fast first paint with rich interactivity and keeps data access on the server. **Islands architecture** (Astro and similar) ships static HTML with small interactive islands, which is ideal for content-heavy sites. Choose by **content type, interactivity, SEO needs, team skills and hosting constraints**, not by fashion, and mix where parts differ: a marketing site and a dashboard rarely need the same architecture.',
        'Most real work is not a greenfield design but a **migration**: an old AngularJS app, a jQuery site, a slow single-page app. Rewriting everything at once is the classic failure: it takes longer than planned, freezes features, and delivers nothing until the end. The safer approach is the **strangler fig pattern**. Put a **routing layer** in front of the old and new applications, build new features (and rewrite the most valuable or most painful pages) in the new stack, **route those URLs to the new code**, and let the old application shrink until it can be switched off. Keep the **user experience seamless** with shared authentication, a shared design system and a shared navigation shell, and migrate **by slice, not by layer**, so that each step ships value and can be rolled back.',
        '**Record the decisions.** For each significant choice, write an **architecture decision record**: the context and constraints, the options considered, the decision, and its consequences, including what would make you revisit it. Review decisions at a regular interval, since constraints change. State the **trade-offs** in each case: a modular monolith is simple and fast but needs discipline, micro-frontends buy autonomy and cost performance and complexity, a rewrite promises a clean slate and risks a long freeze, an incremental migration is slower to finish but delivers continuously.',
      ],
      walkthrough: {
        title: 'Migrating a legacy checkout to a new stack with the strangler pattern',
        steps: [
          'The company has an old server-rendered checkout and a new Next.js app for the catalogue. Both must feel like one site, and checkout is slow and hard to change.',
          'You put a routing layer (a reverse proxy or the framework\'s rewrites) in front, with a rule table that sends each URL to the old or the new application.',
          'You share authentication through one session cookie, and a shared header and footer from the design system, so users cannot tell which application serves the page.',
          'You rewrite the cart page first, behind a feature flag, and send 5 percent of traffic to it while watching errors and conversion, then ramp up.',
          'Over several months, you route the address, shipping and payment pages the same way, one slice at a time, each independently reversible.',
          'When no URLs point to the old checkout, you remove it, delete the routing rules and write an ADR recording what you learned.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Do not split before you must',
        body: 'Distributing a frontend across independently deployed pieces trades code problems for runtime and organisational ones. Exhaust the modular monolith first, and adopt micro-frontends only when team independence is a proven need.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read Martin Fowler\'s article on [micro frontends](https://martinfowler.com/articles/micro-frontends.html), his notes on [Conway\'s law](https://martinfowler.com/bliki/ConwaysLaw.html) and the [strangler fig application](https://martinfowler.com/bliki/StranglerFigApplication.html). Explore [Module Federation](https://module-federation.io/) and [Astro islands](https://docs.astro.build/en/concepts/islands/), and compare rendering options in [Rendering on the Web](https://web.dev/articles/rendering-on-the-web). For recording decisions use [architecture decision records](https://github.com/joelparkerhenderson/architecture-decision-record), and see the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook) for related cases.',
      ],
    },
  ],
  takeaways: [
    'Architecture follows teams, release cadence and ownership, and aims to make the next change cheap.',
    'A modular monolith organises code by feature, with a public entry point per module and one-way dependencies.',
    'Enforce boundaries with lint rules, no-cycle checks and CODEOWNERS, or they will decay.',
    'Micro-frontends buy team autonomy at the cost of performance, consistency and complexity, so use them for many independent teams or legacy coexistence.',
    'Choose MPA, SPA, server-rendered or islands by content, interactivity, SEO and team skills, and mix them per area.',
    'Migrate with the strangler pattern, slice by slice behind a routing layer, and record decisions in ADRs.',
  ],
  recall: [
    {
      prompt: 'What does Conway\'s law say, and why does it matter for frontend architecture?',
      answer: 'A system\'s structure mirrors the organisation\'s communication structure, so a codebase that needs cross-team coordination for every release will be slow, and architecture should reflect team boundaries.',
    },
    {
      prompt: 'How do you keep module boundaries from decaying?',
      answer: 'Enforce them with lint rules on imports, a public entry point per module, no-cycle checks in CI and code ownership, so violations fail the build.',
    },
    {
      prompt: 'Name two costs of micro-frontends.',
      answer: 'Performance (duplicated dependencies and extra requests) and consistency or complexity (routing, auth, shared state and version compatibility across fragments).',
    },
    {
      prompt: 'What is the strangler fig pattern?',
      answer: 'Route URLs to new code through a layer in front of the old app, migrating slice by slice until the old application can be removed.',
    },
  ],
  exercises: [
    {
      title: 'Choose and defend an architecture',
      prompt:
        'A retailer has 6 frontend developers in 2 teams, one shared repository, a 25-minute build and releases every two weeks because of coordination. Marketing wants a fast content site, and the shop is a complex authenticated app. Propose the architecture: code structure, whether to adopt micro-frontends, rendering choice per area, how to enforce boundaries, how to migrate from the old PHP templates, and write an ADR for the micro-frontend decision.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Facts: 6 developers in 2 teams; one repository; 25 min build; biweekly releases; PHP templates for most
pages; a React app for the account area; marketing content updated daily; SEO matters on product pages.`,
      },
      hints: [
        'Do six developers in two teams need independently deployed fragments?',
        'Which areas are content, and which are application?',
        'What gives the old and new code a seamless path during migration?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Structure: a modular monolith in a pnpm and Turborepo monorepo: apps/web, packages/ui, packages/api-client and features
(catalog, checkout, account) each with an index.ts entry, CODEOWNERS per feature, eslint boundaries and no-cycle checks.
Cached task graph and affected-only CI should cut the 25 minute build and allow more frequent releases with flags.

Micro-frontends: not now. Two teams do not justify the performance, consistency and runtime complexity. The slow
releases come from coordination and build time, which modularity, caching, flags and trunk-based development fix.

Rendering: product and marketing pages server-rendered or static with ISR for SEO and speed (Next.js, or an islands
approach for the content site); the account and checkout areas as server-rendered shells with interactive client parts.

Migration: strangler pattern. A proxy routes URLs between the PHP templates and the new app; shared session cookie and a
shared header and footer from the design system; migrate product pages first (SEO value), then cart and checkout behind
flags with a percentage rollout and rollback; remove PHP routes as they empty.

ADR: Context: 2 teams, 6 developers, slow releases. Options: micro-frontends; modular monolith. Decision: modular monolith.
Consequences: simpler runtime, one bundle and a consistent UX; requires discipline and lint enforcement. Revisit when there
are more than about 10 teams or parts that must deploy independently.`,
        },
      ],
      explanation:
        'The constraints point to a modular monolith: few teams, slow coordination, and a content and application mix. The strangler migration and the ADR record how and why, and when to reconsider.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A monorepo reorganised into feature modules with enforced boundaries and no cycles, ownership files, a measured CI speedup, and an ADR plus a strangler-style routing demo between two small apps.',
    minutes: 100,
    steps: [
      'Take a project and reorganise one area into `features/<name>` with an `index.ts` public entry. Add `eslint-plugin-boundaries` and `import/no-cycle`, then break a rule on purpose and read the failure.',
      'Turn the repository into a pnpm workspace with two packages and Turborepo. Measure the full CI build time, then the time with caching and affected-only runs, and record both numbers.',
      'Build two tiny apps (`legacy` and `next`) behind a reverse proxy or framework rewrites that route by URL, sharing a session cookie and a header component. Move one page at a time and show that users see no difference.',
      'Write an ADR for the decision to stay a modular monolith, listing options, consequences and the conditions under which you would adopt micro-frontends. Add CODEOWNERS entries for each feature.',
    ],
  },
  quiz: [
    q(
      undefined,
      'How should a modular monolith be organised?',
      [
        'By feature, with a public entry point per module',
        'By technical type across the entire app',
        'By file size, largest first',
        'By the author of each file',
      ],
      0,
      'Feature modules own everything for a domain and expose a small interface, which keeps changes local and ownership clear, unlike global folders of components and hooks.',
    ),
    q(
      undefined,
      'Which team situation best justifies micro-frontends?',
      [
        'Many teams blocked by shared releases',
        'Two developers on one product',
        'A single marketing page',
        'A prototype for a demo',
      ],
      0,
      'Independent deployment pays for its cost when many teams otherwise have to coordinate each release. With few teams, a modular monolith is simpler and faster.',
    ),
    q(
      'Spot the bug',
      'Module boundaries have eroded and features import each other\'s internals. What was missing?',
      [
        'Lint rules for entry points and direction',
        'A much bigger shared utilities folder',
        'More frequent standup meetings each week',
        'A faster build machine for the continuous build',
      ],
      0,
      'Conventions alone decay. Tooling that fails the build on forbidden imports and cycles keeps boundaries real.',
      `import { priceFor } from '../../checkout/internal/pricing';   // reaching into another feature`,
    ),
    q(
      undefined,
      'What is a main performance risk of micro-frontends?',
      [
        'Duplicated dependencies and extra requests',
        'Too few JavaScript bundles',
        'Lack of any network calls',
        'Faster initial rendering by default',
      ],
      0,
      'Independently built fragments often ship their own copies of libraries and need more requests, which increases weight and slows loading unless carefully managed.',
    ),
    q(
      'Spot the bug',
      'A full rewrite has been running for 18 months with no release, and features are frozen. What approach was missed?',
      [
        'Migrating step by step, strangler style',
        'A larger team to run the rewrite',
        'A stricter lint configuration file',
        'A change of colour palette across the site',
      ],
      0,
      'Routing slices to new code behind a layer in front ships value continuously and can be reversed. A big-bang rewrite delivers nothing until the very end and carries all the risk then.',
      `// plan: "freeze the old app, rewrite everything, switch on launch day"`,
    ),
    q(
      'Which is better',
      'A decision between a modular monolith and micro-frontends has been made. How should it be recorded?',
      [
        'An ADR with options and consequences',
        'A message posted in a team chat channel',
        'A comment left in a single source file',
        'A slide deck that is deleted afterwards',
      ],
      0,
      'A decision record keeps context and reasoning findable, and states when to reopen the question, instead of losing it in chat history or someone\'s memory.',
    ),
  ],
};
