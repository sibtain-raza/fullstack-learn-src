import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const releaseEngineering: LessonSource = {
  id: 'prod-release',
  title: 'Shipping safely: previews, feature flags, rollouts and monorepos',
  level: 'Advanced',
  summary:
    'How to get changes to users quickly without breaking them: preview deployments, building once and promoting, feature flags and gradual rollouts, instant rollback, handling version skew between old pages and new servers, and organising several packages in a monorepo.',
  objectives: [
    'Explain build-once, configure-per-environment and use preview deployments for review',
    'Use feature flags and progressive rollouts, with a plan for their removal',
    'Handle rollback and deployment skew, and describe how a monorepo with workspaces and caching is organised',
  ],
  sections: [
    {
      heading: 'Small, frequent, reversible',
      paragraphs: [
        'The safest way to ship is not to ship rarely and carefully but to ship **small changes often**, each of which is easy to understand and **easy to undo**. A deployment that contains one change is simple to diagnose when something breaks. One that contains two months of work is a gamble. Teams that practise this, often with **trunk-based development** (short-lived branches merged to the main branch several times a day), combine it with strong automated gates, which the previous track covered, and with the release techniques in this lesson, which separate **deploying code** from **releasing a feature**.',
        'Start with a clear model of **environments**. Local development, a shared **staging** environment, and **production** should be built from the same code and configured by **environment variables**, never by editing code per environment, which is the twelve-factor rule on config. Build the artifact **once** and promote that same build through the environments, rather than rebuilding for each, so what you tested is exactly what runs in production. Remember that frontend variables embedded at build time (`NEXT_PUBLIC_`, `VITE_`) are baked into the bundle, so a "build once" pipeline for a client app needs runtime configuration, for example a small config endpoint or a script that injects values at start-up, for anything that differs between environments.',
        'Give every pull request a **preview deployment**: a unique URL where the change runs on production-like infrastructure. Reviewers, designers and testers can try it without checking out the branch, and your E2E, accessibility and Lighthouse checks can run against it. Protect previews with authentication if they show private data, and point them at a staging backend, never at production data.',
      ],
    },
    {
      heading: 'Feature flags',
      paragraphs: [
        'A **feature flag** is a switch in code that turns a feature on or off without a deployment: `if (flags.newCheckout) ...`. It lets you merge unfinished work safely behind a flag that is off, **release to a few users first**, run **A/B experiments**, and, most valuably, **turn a broken feature off in seconds** without redeploying, which makes it the fastest rollback you have. Flags come from a service (LaunchDarkly, Unleash, GrowthBook, PostHog and others, with the vendor-neutral **OpenFeature** API in front) or from a simple config you control.',
        'A **progressive rollout** raises exposure in steps: the team itself, then 1 percent of users, then 10, 50 and 100, watching **error rate, Core Web Vitals and business metrics** at each step and stopping at the first sign of trouble. Pick users by a **stable hash of their id**, so that a person sees the same variant every time, and keep the flag decision consistent between server and client to avoid a **flash** of the old interface. Evaluating flags on the server, and sending the result to the page, also avoids exposing the names of unreleased features in your public bundle.',
        'Flags carry a hidden cost: **every flag doubles the states your code can be in**, and old flags rot. Treat them as **temporary**. Give each one an owner, a purpose and an **expiry**, remove the flag and the dead branch once it is fully rolled out, and track the count, since dozens of forgotten flags make behaviour impossible to reason about and tests impossible to complete. Distinguish **release flags** (short-lived), **experiment flags** (for the duration of a test), **ops flags** (kill switches, long-lived on purpose) and **permission flags** (entitlements), because they have different lifecycles. And remember a flag in the browser is not a security control: anyone can inspect and change client-side flag values.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'flags.ts',
          code: `import 'server-only';
import { createHash } from 'node:crypto';

type Flag = { enabled: boolean; rolloutPercent: number; killSwitch?: boolean };
const flags: Record<string, Flag> = {
  'new-checkout': { enabled: true, rolloutPercent: 10 },       // 10% of users
};

// A stable bucket from 0 to 99 for a user and a flag: the same user always gets the same answer
function bucket(userId: string, flag: string) {
  const digest = createHash('sha256').update(flag + ':' + userId).digest();
  return digest.readUInt32BE(0) % 100;
}

export function isEnabled(flag: string, userId: string): boolean {
  const config = flags[flag];
  if (!config || config.killSwitch || !config.enabled) return false;   // the kill switch wins
  return bucket(userId, flag) < config.rolloutPercent;
}

// app/checkout/page.tsx (a Server Component): decide on the server, so there is no flash and no leaked flag name
// const useNew = isEnabled('new-checkout', user.id);
// return useNew ? <NewCheckout /> : <OldCheckout />;`,
        },
      ],
      walkthrough: {
        title: 'Rolling out a new checkout to everyone',
        steps: [
          'The new checkout is merged to main behind a flag that is off. It is deployed to production with no visible change, which tests the build and the deploy.',
          'You turn the flag on for employees only. They use it for real for a day, and you fix two bugs, each shipped as a small deployment.',
          'You raise the rollout to 1 percent. A dashboard compares checkout success and error rate for the flag-on and flag-off groups.',
          'At 10 percent the on-group shows a slightly lower success rate. You flip the kill switch, the old checkout returns within seconds, and you investigate without any user impact beyond the sample.',
          'You fix the cause, redeploy, and repeat the ramp to 10, 50 and 100 percent while watching the same metrics.',
          'At 100 percent for a week, you delete the flag and the old checkout in one small pull request, so the code is simple again.',
        ],
      },
    },
    {
      heading: 'Deploy strategies, rollback and version skew',
      paragraphs: [
        'There are several ways to put a new version in front of users. **Rolling**: instances are replaced gradually. **Blue-green**: you run the new version (green) next to the old (blue), test it, and switch traffic over in one step, which makes rollback a switch back. **Canary**: you send a small share of real traffic to the new version first and widen it as metrics stay healthy. Frontend hosting platforms make this easy with **immutable deployments**: every build gets its own URL and is never modified, and production is just an **alias** that points at one of them, so **rolling back is re-pointing the alias** to the previous build, in seconds, with no rebuild. Practise it, so it is a routine action in an incident and not a first-time experiment.',
        'Rollback only works if what you deploy is **compatible with what is already running**. The database and APIs are shared, so change them with the **expand and contract** pattern: first add the new column or endpoint in a backward-compatible way, deploy code that uses it, and only later remove the old one, so that the old and the new version of the app both work during the transition and a rollback does not hit a missing field.',
        'A frontend-specific hazard is **version skew**. Users have **old pages open** (a tab left open for days) that talk to a **new server**, and a page fetches hashed chunks that no longer exist on the server after a deploy, causing `ChunkLoadError` or a failed dynamic import. Defend against it: keep old assets available for a while after a deploy, serve API changes backward-compatibly, handle chunk load failures by **reloading the page once**, show a "new version available" prompt, and use the deployment skew protection that hosting platforms and frameworks offer. Monitor error rates per **release** after each deploy and be ready to roll back automatically if they spike.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'chunk-errors.ts',
          code: `// A page opened before a deploy may ask for a chunk that no longer exists
window.addEventListener('error', (event) => {
  const message = String((event as ErrorEvent).message ?? '');
  const isChunkError = /Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module/i.test(message);
  if (isChunkError && !sessionStorage.getItem('reloaded-for-chunk')) {
    sessionStorage.setItem('reloaded-for-chunk', '1');     // reload once, never loop
    location.reload();
  }
});
window.addEventListener('unhandledrejection', (event) => {
  const message = String(event.reason?.message ?? event.reason ?? '');
  if (/dynamically imported module|ChunkLoadError/i.test(message) && !sessionStorage.getItem('reloaded-for-chunk')) {
    sessionStorage.setItem('reloaded-for-chunk', '1');
    location.reload();
  }
});`,
        },
      ],
    },
    {
      heading: 'Monorepos in brief',
      paragraphs: [
        'As a product grows, you may have a web app, an admin app, a shared UI library, a design-token package and shared types. A **monorepo** keeps them in **one repository**, so a change that spans several packages is a single pull request, shared code is imported directly with no publishing step, and versions cannot drift apart. **Workspaces** in pnpm (or npm and Yarn) link the local packages together: a package depends on another with the **`workspace:*`** protocol, and the package manager symlinks it. pnpm\'s strict `node_modules` also stops **phantom dependencies**, where code imports a package it never declared and works only because another package happened to install it.',
        'Monorepo **build tools** such as **Turborepo** (or Nx) make it fast. You describe the **task graph** (a package\'s `build` depends on its dependencies\' `build`, written `dependsOn: ["^build"]`), and the tool runs tasks in the right order, in parallel, and **caches the outputs by a hash of the inputs**, so an unchanged package is not rebuilt. With a **remote cache**, your teammates and CI reuse each other\'s results, and CI can run only the tasks **affected** by a change. The costs are real: more tooling, a larger repository, and the need for clear ownership and lint rules for boundaries. Adopt a monorepo when you have shared code and several apps, not for a single app.',
      ],
      code: [
        {
          lang: 'json',
          file: 'turbo.json',
          code: `{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],                 // build my dependencies first
      "inputs": ["src/**", "package.json", "tsconfig.json"],
      "outputs": [".next/**", "dist/**"]       // cached by a hash of the inputs
    },
    "test": { "dependsOn": ["^build"], "outputs": [] },
    "lint": { "outputs": [] },
    "dev": { "cache": false, "persistent": true }
  }
}

# pnpm-workspace.yaml
# packages: ['apps/*', 'packages/*']

# apps/web/package.json
# "dependencies": { "@acme/ui": "workspace:*", "@acme/tokens": "workspace:*" }

# CI: only what changed since main
# pnpm turbo run build test lint --filter="...[origin/main]"`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Practise the rollback',
        body: 'Roll back a staging deployment during a quiet hour, timing it end to end, and write the steps in a runbook. When production is on fire is a poor moment to learn where the button is.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Martin Fowler\'s article on [feature toggles](https://martinfowler.com/articles/feature-toggles.html) describes the types and costs of flags, and [OpenFeature](https://openfeature.dev/) is a vendor-neutral API for them. Read about [trunk-based development](https://trunkbaseddevelopment.com/), [blue-green deployment](https://martinfowler.com/bliki/BlueGreenDeployment.html), [canary releases](https://martinfowler.com/bliki/CanaryRelease.html), the twelve-factor rule on [config](https://12factor.net/config) and the SRE chapter on [postmortem culture](https://sre.google/sre-book/postmortem-culture/). For monorepos see [pnpm workspaces](https://pnpm.io/workspaces) and the [Turborepo docs](https://turbo.build/repo/docs).',
      ],
    },
  ],
  takeaways: [
    'Ship small changes often, with automated gates, and make every change easy to undo.',
    'Build once, promote the same build, configure per environment, and give every pull request a preview deployment.',
    'Feature flags separate deploy from release and give instant rollback; give each flag an owner and an expiry.',
    'Roll out progressively by a stable hash of the user, watching error rate, vitals and business metrics.',
    'Immutable deployments make rollback an alias change; use expand and contract for compatible database and API changes.',
    'Handle version skew with chunk-error reloads and prompts, and use workspaces and cached task graphs for monorepos.',
  ],
  recall: [
    {
      prompt: 'What does it mean to separate deploying from releasing?',
      answer: 'Code reaches production behind a flag that is off, and the feature is turned on later, gradually, so shipping code and exposing users are independent decisions.',
    },
    {
      prompt: 'Why use a stable hash of the user id for a percentage rollout?',
      answer: 'The same user always lands in the same bucket, so their experience is consistent and the groups stay comparable as the percentage rises.',
    },
    {
      prompt: 'What makes rollback fast on platforms with immutable deployments?',
      answer: 'Each build keeps its own URL, and production is an alias, so rolling back is pointing the alias at the previous build, without rebuilding.',
    },
    {
      prompt: 'What causes a ChunkLoadError after a deploy?',
      answer: 'A page opened before the deploy requests a hashed chunk that no longer exists on the new server. Reload once, or keep old assets available.',
    },
  ],
  exercises: [
    {
      title: 'Plan the release of a risky change',
      prompt:
        'You are replacing the product search with a new engine and a new UI. Write the release plan: the flag types and their expiry, the rollout stages with metrics and stop conditions, the backend and API compatibility steps, how you would roll back at each stage, and how you would handle users with the old page open. Then list what you would clean up afterwards.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Current: /search page calls GET /api/search?q= (old engine).
New: a new engine (POST /api/search/v2) and a new React UI with filters.
Constraints: 2 million monthly users, a database schema change adds a "synonyms" table, mobile apps still call the old endpoint.
Write the plan.`,
      },
      hints: [
        'What must stay available for the mobile apps and old tabs?',
        'Which metrics tell you the new search is worse, and at what point do you stop?',
        'Which things have to be removed when the rollout is done?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Flags: a release flag "search-v2" (server-evaluated, stable hash) with an owner and a removal date; an ops kill switch
"search-v2-kill" that stays; optionally an experiment flag for A/B comparison against the old search.

Compatibility (expand and contract): add the synonyms table and the v2 endpoint without touching the old one; keep
GET /api/search working for the mobile apps and old tabs; backfill and verify data; deploy code that can use v2 while the
flag is off. Remove the old endpoint only after mobile traffic to it is gone.

Rollout: 1) employees; 2) 1 percent; 3) 10; 4) 50; 5) 100, each held for a day. Compare flag-on and flag-off: search
result click-through, zero-result rate, search latency p75, error rate, INP and conversions. Stop and flip the kill
switch if error rate or latency worsen beyond a set threshold, or conversions drop. Preview deployments and E2E for the
new UI run before each stage.

Rollback: at any stage flip the kill switch (seconds); for a code problem re-point the production alias to the previous
immutable build. Do not roll the database back, since the expansion is backward compatible.

Old tabs: keep previous chunks available for a while, reload once on a chunk load error, show a "new version" prompt,
and keep the old API stable. Monitor errors by release.

Cleanup: delete the release flag and the old UI code, drop the old endpoint and unused tables, update tests and docs,
and write a short retrospective of the metrics and what you would do differently.`,
        },
      ],
      explanation:
        'The plan decouples the deploy from the release, ramps exposure while watching metrics with a clear stop rule, keeps old clients working through expand and contract, offers two quick rollbacks and finishes by removing the flag and old code.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A deployed app with preview deployments, a server-evaluated feature flag with a percentage rollout and kill switch, a practised alias rollback, chunk-error handling, and a small two-package monorepo with a cached build.',
    minutes: 80,
    steps: [
      'Deploy your project to a host that creates preview deployments for pull requests. Open a PR, find its preview URL, and run an accessibility or Lighthouse check against it in CI.',
      'Implement the flag module from the lesson with a stable-hash rollout and a kill switch, evaluate it in a Server Component, and show two different users getting different but stable results. Flip the kill switch and observe the effect without redeploying.',
      'Deploy two builds, then roll back by re-pointing the production alias to the earlier build. Time it. Add the chunk-error reload handler and reproduce a skew error by keeping a tab open across a deploy.',
      'Create a pnpm workspace with `apps/web` and `packages/ui`, depend on it with `workspace:*`, add `turbo.json`, and run `turbo build` twice to see the second run served from cache. Write a short runbook for flags, rollback and incidents.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the main benefit of deploying code behind a flag that is off?',
      [
        'Deploying and releasing become separate steps',
        'The disabled code actually runs a lot faster',
        'The flag removes the need for any testing',
        'The final bundle always becomes much smaller',
      ],
      0,
      'You can merge and deploy unfinished work safely, then turn it on for a few users first, and turn it off in seconds if something goes wrong.',
    ),
    q(
      undefined,
      'Why hash the user id for a percentage rollout?',
      [
        'Each user gets the same answer each time',
        'It encrypts the stored user data in transit',
        'It makes the whole rollout run much faster',
        'It hides the flag name from the browser',
      ],
      0,
      'A stable bucket per user and flag keeps experiences consistent and groups comparable, which a random choice on each request would not.',
    ),
    q(
      'Spot the bug',
      'After a deploy, some users with old tabs open see a broken page and a failed dynamic import. What is the cause?',
      [
        'Old pages request chunks that are now gone',
        'The new build was created using too many flags',
        'The preview deployment was deleted by the team',
        'The monorepo cache had been enabled on that build',
      ],
      0,
      'Hashed chunks from the previous build disappear after a deploy, so a page loaded earlier fails when it requests one. Reload once, or keep old assets for a while.',
      `Uncaught (in promise) TypeError: Failed to fetch dynamically imported module: /assets/Chart.a83b11.js`,
    ),
    q(
      undefined,
      'What makes rolling back fast with immutable deployments?',
      [
        'Production is an alias, pointed at an older build',
        'The old build is first rebuilt from its source',
        'Every user must clear their own browser cache',
        'The database has to be restored from a backup',
      ],
      0,
      'Each build keeps its own URL and is never changed. Re-pointing the production alias to a previous build restores it in seconds, with no rebuild.',
    ),
    q(
      'Spot the bug',
      'A team has 60 old flags and nobody knows which are safe to delete. What practice was missed?',
      [
        'Giving each flag an owner and an expiry',
        'Using a hash for the percentage',
        'Deploying with a preview URL',
        'Using a kill switch',
      ],
      0,
      'Flags are meant to be temporary. An owner and a removal date, plus cleaning up the dead branch after rollout, prevent a pile of unreadable conditions.',
      `if (flags.a) { if (flags.b && !flags.c) { /* nobody remembers why */ } }`,
    ),
    q(
      'Which is better',
      'A database column must be renamed while the old app version still runs. What is the safe approach?',
      [
        'Expand first, migrate code, then contract later',
        'Rename it in one step during the deploy',
        'Drop it and add a new one at once',
        'Roll back the database after each deploy',
      ],
      0,
      'Adding the new column first keeps the old and the new code working during the transition, so a rollback never meets a missing field. The old column goes only later.',
    ),
  ],
};
