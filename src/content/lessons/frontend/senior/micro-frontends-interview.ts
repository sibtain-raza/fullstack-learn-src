import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const microFrontendsInterview: LessonSource = {
  id: 'senior-micro-frontends',
  title: 'Micro-frontends: the architecture questions and how to answer them',
  level: 'Advanced',
  summary:
    'When to split a frontend by team, the composition options, what the shell owns, shared dependencies and design systems, routing and data contracts, failure and rollback, security, and how to defend or reject the idea in a senior interview.',
  objectives: [
    'Decide whether micro-frontends solve a stated organisational problem, and say when a modular monolith is better',
    'Compare route, component, iframe, Web Component and server composition, and choose one for a scenario',
    'Describe ownership, contracts, failure handling, rollout and the metrics that would prove the split helped',
  ],
  sections: [
    {
      heading: 'An organisational tool with a technical cost',
      paragraphs: [
        'A **micro-frontend** is an independently deliverable slice of a user interface, usually owned by one team and composed with other slices into one product. Interviewers ask about them because they test architecture judgement: can you split ownership without producing a slower, less consistent and harder-to-debug product? Current interview guides stress that a good answer does not start and end with Module Federation. The architecture decision comes **before** the tool choice, and the strongest answers cover ownership boundaries, composition, shared dependencies, routing, the design system, observability, rollback and user experience.',
        'Start every answer with the **problem**. Micro-frontends solve a people problem: several teams contend in one codebase and release process, so deployments are coordinated, slow and risky. They do not solve a code-size problem, and a large codebase alone is not a reason. The common mistake that guides warn about is choosing micro-frontends because the app feels big, before trying cheaper fixes such as **module boundaries** in a monorepo, an enforced design system, better build tooling and clearer code ownership. State this restraint explicitly, because "when would you not use them" is one of the most common follow-ups, and it is a seniority test.',
        'Name the costs honestly. Runtime composition adds **network waterfalls** and a larger shell, duplicated dependencies can bloat the page, independent releases still need **contracts and a compatibility window**, debugging crosses repositories and deployments, and the user experience can fragment if each team makes its own choices about focus, modals and errors. The balance should be written in terms of measurable outcomes: deployment frequency, lead time, rollback rate, integration incidents, bundle cost and user metrics. If team autonomy improves but user experience worsens, the architecture is not yet a success.',
      ],
    },
    {
      heading: 'Composition, shell, contracts and failure',
      paragraphs: [
        'Know the **composition options** and the one trade-off of each. **Route-level composition** gives each domain a whole page or section, with the shell routing between them, which keeps coupling lowest and is usually the best start. **Component-level runtime composition** loads remote components into a host page (this is the Module Federation style), which allows finer sharing but increases coupling and runtime risk. **Iframes** give the strongest isolation of styles, scripts and origin, at the price of awkward sizing, routing, focus and accessibility. **Web Components** give a framework-neutral boundary using custom elements, with Shadow DOM for style isolation. **Server or edge composition** assembles HTML fragments before they reach the browser, which suits SEO-sensitive pages and shared content. Choose by isolation need, UX needs and team skills.',
        'Be clear about what the **shell** owns: the layout frame, global navigation, top-level routing, authentication and session hand-off, locale and feature flags, shared observability, error boundaries and the policy for loading remotes. It should not accumulate product logic, because a shell that grows domain rules becomes the new monolith. Shared state should be **rare and explicit**: session, locale, flags and design tokens may come from the shell, while domain data stays with the owning micro-frontend and its backend, often through a backend for frontend. If every remote needs to mutate the same client store, the boundary is probably in the wrong place.',
        '**Shared dependencies** need a written policy. Sharing one React instance saves bytes and avoids runtime conflicts but couples upgrade schedules. Isolating dependencies lets teams move independently and ships duplicates. Either way, measure the duplication and decide on purpose: version ranges, who owns the upgrade, and how the design system is released so that all remotes behave alike. A design system is also the main guard for **consistency and accessibility**, since each team re-implementing focus handling for dialogs and menus will diverge. Shared tokens, accessible primitives and cross-app smoke tests keep the product coherent.',
        '**Failure handling** is where many answers are weak. Separate a **remote that fails to load** (network error, bad deployment, wrong version) from a **remote that throws while rendering**. For the first, the shell shows a domain-specific fallback, logs the remote, version and route, and keeps navigation working. For the second, an error boundary around the remote keeps the rest of the page alive. For both, decide in advance who is paged, how rollback works (version the remotes, keep compatibility windows, use flags) and which layer owns the rollback: the remote, the shell, the CDN or the platform. **Security** follows the trust boundary: internal remotes can share a narrow auth contract, while less trusted or third-party UI should sit behind an iframe with sandboxing, a strict message protocol, CSP and a separate origin, and cross-app messages must be validated.',
        'Finally, talk about **migration**, because most real questions are about moving an existing app. Split by business domain (for example checkout, catalogue, account), not by arbitrary components. Move one route at a time behind a flag, keep the old route available, compare conversion, errors and performance, and define rollback before sending real traffic. Contract tests for APIs and events, smoke tests for shell integration, and monitoring of remote load failures replace the false comfort of "each team tests its own part".',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Remote.tsx',
          code: `import { Component, lazy, Suspense, type ReactNode } from 'react';

// Two different failures: the chunk cannot be fetched, or the remote throws while rendering.
class RemoteBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    // Log which remote, which route and which version, so the owning team is paged, not the shell team.
    console.error('remote_failed', { remote: this.props.name, route: location.pathname, message: error.message });
  }
  render() {
    return this.state.failed ? (
      <div role="alert">
        {this.props.name} is unavailable. The rest of the page still works.
        <button type="button" onClick={() => this.setState({ failed: false })}>Retry</button>
      </div>
    ) : (
      this.props.children
    );
  }
}

// The shell decides how to load a remote; the remote exposes one default component.
const Checkout = lazy(() => import('checkout/Page'));        // resolved at runtime by the federation or import-map setup

export function CheckoutRoute() {
  return (
    <RemoteBoundary name="checkout">
      <Suspense fallback={<p aria-busy="true">Loading checkout…</p>}>
        <Checkout />
      </Suspense>
    </RemoteBoundary>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'Answering "should we adopt micro-frontends?"',
        steps: [
          'Ask first: "How many teams touch the frontend, how often do releases collide, and what has already been tried?" You learn that four teams share one repository and release weekly with frequent rollbacks.',
          'Name the real problem: coordinated releases, not performance or code size. Say that out loud, because it decides everything after it.',
          'Offer the cheaper options first: module boundaries with lint rules, code owners, a design system with versioned releases and per-domain pipelines inside the monorepo. Estimate that they remove most of the contention.',
          'If that is not enough, propose route-level composition for the most independent domain, checkout. The shell keeps routing, auth, layout and telemetry; checkout owns its route, state, tests, monitoring and fallback.',
          'Describe the controls: a shared dependency policy, contract tests for the API and events, a failure boundary with a domain fallback, a flag to switch back to the old route and a measured comparison of conversion and speed.',
          'State what would make you stop: if lead time does not fall, incidents rise or the page gets slower, the split is reversed or reshaped. Success is measured, not assumed.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Independent deploys still need coordination',
        body: 'Shipping separately does not remove integration risk. Versioned contracts, compatibility windows, smoke tests and a named rollback owner are what make independence safe.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'GreatFrontEnd\'s [micro-frontends interview guide](https://www.greatfrontend.com/blog/micro-frontends-interview-questions) lists model answers and common weak answers, and the [webpack Module Federation docs](https://webpack.js.org/concepts/module-federation/), the [single-spa guide](https://single-spa.js.org/docs/microfrontends-concept/) and the [MDN import maps reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type/importmap) describe the implementation options. Practise by writing a migration plan for a retail dashboard split into catalogue, cart, checkout and account.',
      ],
    },
  ],
  takeaways: [
    'Micro-frontends are an organisational tool for team scaling; name the exact release or ownership problem first.',
    'Try module boundaries, a design system and better tooling before splitting.',
    'Know route, component, iframe, Web Component and server composition and one trade-off each.',
    'The shell owns routing, auth hand-off, layout, telemetry and loading policy, not product logic.',
    'Keep shared state rare, version contracts, and set a shared dependency policy.',
    'Separate load failure from render failure, plan rollback and ownership, and measure whether the split helped.',
  ],
  recall: [
    {
      prompt: 'What problem do micro-frontends actually solve?',
      answer: 'Team scaling: several teams blocked by one codebase and release process, not code size or performance.',
    },
    {
      prompt: 'What belongs in the shell?',
      answer: 'Layout frame, navigation and top-level routing, auth and session hand-off, locale and flags, observability, error boundaries and remote loading policy.',
    },
    {
      prompt: 'How do load failure and render failure differ?',
      answer: 'Load failure means the remote could not be fetched, so the shell shows a fallback and logs it; render failure means it threw, which an error boundary contains.',
    },
    {
      prompt: 'What metrics show a split helped?',
      answer: 'Deployment frequency, lead time, rollback and integration incident rates, bundle cost, user metrics and onboarding time.',
    },
  ],
  exercises: [
    {
      title: 'Design a migration',
      prompt:
        'A retail site is one React app owned by five teams. Releases are every two weeks and checkout bugs block the catalogue. Write a plan: what you try before micro-frontends, the first domain to split and why, composition choice, shell responsibilities, shared dependency and design system policy, failure handling, rollout and the metrics for success.',
      starter: {
        lang: 'text',
        file: 'plan.txt',
        code: `Problem statement:
Cheaper options first:
First domain to split and why:
Composition choice and why:
Shell owns / does not own:
Shared dependencies and design system:
Failure handling and rollback:
Rollout:
Success metrics and stop condition:`,
      },
      hints: [
        'Which domain has the clearest boundary and the highest release risk?',
        'What happens to the user if the remote fails?',
        'What would make you reverse the decision?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problem: coordinated two-week releases; a checkout bug blocks catalogue changes. Not a performance or size problem.
Cheaper first: module boundaries with lint rules, CODEOWNERS, per-domain CI jobs and deploy toggles, a versioned design system.
First split: checkout. Clear business boundary, high risk, a dedicated team, different release cadence.
Composition: route-level. Lowest coupling; no cross-team components embedded in the same page; SEO-sensitive catalogue stays server-rendered.
Shell owns: layout, navigation, routing, session and locale, flags, telemetry, remote loading and error boundaries. Not checkout rules or state.
Shared: one React version policy with a compatibility window; shared tokens and accessible primitives from the design system; typed events only for add-to-cart.
Failure: separate load failure from render failure; checkout fallback with a link to a plain form; page the checkout team; rollback by flag and remote version.
Rollout: route behind a flag, 5% then 25% then 100%; old route kept two weeks; contract tests and smoke tests in CI.
Success: lead time and deployment frequency up, rollbacks and cross-team incidents down, LCP and conversion not worse. Stop or reshape if conversion or LCP drops or incidents rise.`,
        },
      ],
      explanation:
        'The plan argues from a stated problem, tries cheaper options, picks the lowest-coupling composition, keeps the shell thin and defines rollback, rollout and a stop condition, which is what senior interviewers listen for.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small shell with two remotes (route-level), an error boundary that separates load and render failures, a flag-controlled rollout and a written decision record.',
    minutes: 180,
    steps: [
      'Build a shell app with navigation and two remote apps (catalogue and checkout) loaded at runtime, using Module Federation, import maps or a simple dynamic import of separately built bundles.',
      'Add the error boundary from the lesson. Simulate a missing remote file and a remote that throws, and confirm that the shell and navigation keep working with a clear fallback and a log entry.',
      'Define a shared dependency policy: share React, measure bundle sizes with and without sharing, and note the trade-off.',
      'Write a one-page decision record: the problem, the cheaper options you considered, the composition choice, the contracts, the rollback owner and the metrics. Say when you would reverse the decision.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the best first question when asked whether to adopt micro-frontends?',
      [
        'What team problem are we solving?',
        'Which bundler should we choose?',
        'How many components exist today?',
        'Which framework do the teams prefer?',
      ],
      0,
      'Micro-frontends are an organisational tool. The problem, such as release contention across teams, decides whether they are worth their cost.',
    ),
    q(
      undefined,
      'Which composition style gives the strongest isolation of styles and scripts?',
      [
        'An iframe',
        'A shared global store',
        'Route-level composition inside one bundle',
        'A shared CSS file for every team',
      ],
      0,
      'Iframes isolate scripts, styles and origin, at the cost of sizing, routing and accessibility complexity.',
    ),
    q(
      'Spot the bug',
      'A remote deployment is broken and the entire page goes blank. What is missing?',
      [
        'A boundary and fallback around the remote',
        'A larger shared bundle for every remote',
        'A second copy of the shell application',
        'A different font for the loading text',
      ],
      0,
      'A failed remote should not take down the shell. Wrap it in an error boundary and Suspense, show a domain-specific fallback and keep navigation working.',
      `const Checkout = lazy(() => import('checkout/Page'));\n\nexport const CheckoutRoute = () => <Checkout />;`,
    ),
    q(
      undefined,
      'A team says each micro-frontend can use any framework. What is the main risk?',
      [
        'Cost and inconsistent user experience',
        'Frameworks cannot run on the same page at all',
        'Browsers cap the number of frameworks per site',
        'The shell can no longer load any remote',
      ],
      0,
      'Freedom without constraints multiplies bundle cost and fragments focus, accessibility and design. Set limits on browser support, tokens and shared libraries.',
    ),
    q(
      'Which is better',
      'Many remotes need the same cart data. What is the healthiest approach?',
      [
        'One owner and a versioned contract',
        'A global store every remote can write',
        'A copy of the data in each remote',
        'A shared database table in the browser',
      ],
      0,
      'Shared state should be rare and explicit. A single source of truth with a versioned contract keeps independent deployment real.',
    ),
    q(
      undefined,
      'Which result would make you question a micro-frontend split?',
      [
        'Lead time unchanged and LCP worse',
        'More frequent independent releases',
        'Fewer cross-team merge conflicts',
        'A faster rollback of one domain',
      ],
      0,
      'If the benefits to delivery do not appear and the user experience gets slower, the cost outweighs the benefit and the design should change.',
    ),
  ],
};
