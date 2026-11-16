import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const frontendObservability: LessonSource = {
  id: 'prod-observability',
  title: 'Observability: error tracking, source maps and tracing',
  level: 'Advanced',
  summary:
    'How to find out that something is broken for real users, capture errors with enough context to fix them, make minified stack traces readable with source maps, follow a request from the browser to the backend, and do it all without leaking personal data or drowning in noise.',
  objectives: [
    'Capture unhandled errors and rejections with release, environment and breadcrumbs, and make traces readable with source maps',
    'Propagate trace context from the browser to the backend with OpenTelemetry',
    'Design privacy-safe, low-noise monitoring with sampling, scrubbing and actionable alerts',
  ],
  sections: [
    {
      heading: 'You cannot fix what you cannot see',
      paragraphs: [
        'In development you see errors in the console. In production, errors happen on **thousands of devices you do not own**, in browsers, networks and states you never tested, and **the user rarely reports them**: they close the tab. Without monitoring, the first sign of a broken checkout may be a drop in revenue days later. **Observability** is the ability to ask questions about what your system is doing in production and get answers, and for a frontend it comes from three kinds of signals: **errors** (what broke), **performance and behaviour data** (how it felt, covered in the performance track) and **traces** (how a single user action travelled through the frontend and the backend).',
        'The aim is not to collect everything. It is to answer a few questions quickly. **Is something broken, and for how many users?** **What broke, where, and since which release?** **What was the user doing when it happened?** **Is the backend or the frontend responsible?** A small, well-chosen setup that answers those beats a vast dashboard nobody reads, and it needs to be built **before** the incident, since you cannot add logging to the past.',
      ],
    },
    {
      heading: 'Capturing errors with context',
      paragraphs: [
        'The browser reports uncaught problems through two events: **`window.onerror`** (the `error` event) for uncaught exceptions and **`unhandledrejection`** for promises that rejected with no handler. An **error boundary** in React catches render errors and gives you a place to report them. An **error tracking service** such as Sentry hooks into all of these automatically, groups identical errors into **issues**, counts how many users are affected, and shows the stack trace. You can build the capture yourself, but the grouping, storage, alerting and source-map handling are the valuable parts, so most teams use a service or a self-hosted equivalent.',
        'An error alone is rarely enough. Attach **context**. The **release** (the commit or version) tells you which deploy introduced it, and lets you spot regressions. The **environment** separates production from staging. **Breadcrumbs**, a short trail of recent clicks, navigations, console messages and network calls, show what led to the error. **Tags** such as route, browser and feature flag state help you filter, and a **user identifier** (a stable but anonymous id, not an email) lets you count affected users and reproduce. Capture the **failed network request** and its status for API errors.',
        'Do not capture everything. A third-party script that fails shows up as the useless "Script error." when it is served from another origin without `crossorigin` and CORS headers, so either ignore that or fix the headers. Browser extensions and bots produce noise. **Filter** known benign errors (such as `ResizeObserver loop` warnings), **sample** high-volume events so that a spike does not exhaust your quota, and **deduplicate** by fingerprint. Noise teaches people to ignore alerts, which is worse than no alerts.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'monitoring.ts',
          code: `import * as Sentry from '@sentry/react';

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,                 // a public project key, not a secret
  release: process.env.NEXT_PUBLIC_RELEASE,                // the commit SHA: which deploy broke it
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0.1,                                   // sample 10% of performance traces
  ignoreErrors: ['ResizeObserver loop limit exceeded', /^Script error\\.?$/],
  beforeSend(event) {                                      // scrub personal data before it leaves the browser
    if (event.request?.url) event.request.url = event.request.url.replace(/token=[^&]+/, 'token=[redacted]');
    if (event.user) { delete event.user.email; delete event.user.ip_address; }
    return event;
  },
});

Sentry.setUser({ id: hashUserId(user.id) });               // anonymous, stable id
Sentry.setTag('plan', user.plan);

// The two global hooks are installed by the SDK; with your own code they would look like this
window.addEventListener('error', (e) => report(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => report(e.reason));

// React render errors
export const Boundary = Sentry.ErrorBoundary;               // <Boundary fallback={<p role="alert">Something went wrong</p>}>`,
        },
      ],
    },
    {
      heading: 'Source maps',
      paragraphs: [
        'Production JavaScript is **minified and bundled**, so a raw stack trace points to `main.3f9a.js:1:48213`, which is useless. A **source map** is a file that maps positions in the shipped code back to the original files, lines and function names. The error tracker uses it to show `CheckoutForm.tsx:42` and the real function names. Build tools produce them with a setting (`build.sourcemap` in Vite, `productionBrowserSourceMaps` in Next.js, `devtool` in webpack), and the tracker\'s plugin **uploads them with the release name**, so that each error is matched with the exact version of the map.',
        'Decide **who can read them**. A public source map hands anyone a readable copy of your frontend source, including comments and internal paths. Many teams generate maps in the build, **upload them privately to the tracker** and **do not deploy them** to the public server, or use **hidden source maps** (the bundle does not reference the map), so that only your tooling has access. The upload must happen in CI as part of every release, and the release identifier in the SDK must match the one used for the upload, or traces stay unreadable. Add a check that fails the build if the upload fails, since the problem otherwise shows up during the first incident.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'vite.config.ts',
          code: `import { defineConfig } from 'vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';

export default defineConfig({
  build: { sourcemap: 'hidden' },                         // generate maps, but do not reference them in the bundle
  plugins: [
    sentryVitePlugin({
      org: 'my-org',
      project: 'shop-web',
      authToken: process.env.SENTRY_AUTH_TOKEN,           // a CI secret, never in the repo or the bundle
      release: { name: process.env.GIT_SHA },             // must equal the release set in Sentry.init
      sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map'] },   // do not publish them
    }),
  ],
});`,
        },
      ],
      walkthrough: {
        title: 'From a production crash to a fix',
        steps: [
          'A user clicks Pay and nothing happens. The SDK captures an uncaught exception and sends it with the release SHA, the route and the last ten breadcrumbs.',
          'The tracker groups it with 212 identical events and opens one issue, showing that it first appeared in the release that went out an hour ago.',
          'An alert for a new, high-volume error in production reaches the on-call channel. The issue page shows a stack trace that source maps turned into `PaymentForm.tsx:87`.',
          'The breadcrumbs show that the user changed the currency, then submitted, and the failed network call returned an unexpected shape, so `total.toFixed` was called on undefined.',
          'You reproduce it locally, write a failing test, fix the handling of the missing field, and ship a new release.',
          'The issue is marked as resolved in that release. If it returns, the tracker reopens it as a regression and tells you which version brought it back.',
        ],
      },
    },
    {
      heading: 'Tracing across the stack, and privacy',
      paragraphs: [
        'Many failures live **between** frontend and backend: a click triggers three API calls, one of which is slow because of a database query. A **distributed trace** links them. **OpenTelemetry** is the vendor-neutral standard, and its JavaScript packages can instrument the browser: document load, user interactions and `fetch` calls, creating **spans** for each. The crucial piece is **trace context propagation**: the browser adds a **`traceparent`** header (a W3C standard) to its requests, the backend continues the same trace, and the tracing tool shows the whole path, from the click to the SQL query, in one timeline. That lets you tell at once whether to look at the frontend or the backend. Propagate only to **your own origins** (configure the allowed URLs), or you will send trace ids to third parties and may break their CORS rules.',
        'All of this collects data about people, so **privacy** is part of the design. Do not send **personal data** (emails, names, tokens, form contents, IP addresses) unless there is a clear need and a legal basis. **Scrub** URLs and request bodies, use anonymous ids, set short retention, and honour **consent** requirements in the regions you serve. If you use **session replay**, which records user sessions as video-like reconstructions, mask all inputs and sensitive text by default, block payment and account pages, and test the masking. Treat the monitoring data with the same care as production data, restrict access, and never put secrets in logs.',
        'Finally, make the signals **actionable**. Alert on **symptoms users feel**, such as a spike in error rate, a new high-volume issue after a release, or a failing checkout journey, not on every individual exception. Give each alert an owner and a short runbook. Define a few **service level objectives**, such as "99.5 percent of checkouts succeed" and track them. Review the top issues weekly, fix or silence each one deliberately, and keep the signal clean so that when the pager goes off, people believe it.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'tracing.ts',
          code: `import { WebTracerProvider } from '@opentelemetry/sdk-trace-web';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { FetchInstrumentation } from '@opentelemetry/instrumentation-fetch';
import { ZoneContextManager } from '@opentelemetry/context-zone';

const provider = new WebTracerProvider({
  spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: '/otel/v1/traces' }))],
});
provider.register({ contextManager: new ZoneContextManager() });

registerInstrumentations({
  instrumentations: [
    new FetchInstrumentation({
      // add the traceparent header only to our own API, never to third parties
      propagateTraceHeaderCorsUrls: [/^https:\\/\\/api\\.example\\.com\\//],
    }),
  ],
});
// The backend reads traceparent, continues the trace, and the tool shows click -> fetch -> handler -> database query.`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Monitoring tools can leak data',
        body: 'Error payloads, breadcrumbs, URLs and session replays can contain emails, tokens and form contents. Scrub them in `beforeSend`, mask inputs in replays, and restrict who can see the data, or the tool becomes your biggest privacy risk.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'See the [Sentry documentation](https://docs.sentry.io/), including its guide to [source maps](https://docs.sentry.io/platforms/javascript/sourcemaps/), and the Chrome guide to [source maps](https://developer.chrome.com/docs/devtools/javascript/source-maps). The [OpenTelemetry JavaScript docs](https://opentelemetry.io/docs/languages/js/) cover browser tracing, and the [W3C Trace Context](https://www.w3.org/TR/trace-context/) specification defines `traceparent`. MDN documents the [`error`](https://developer.mozilla.org/en-US/docs/Web/API/Window/error_event) and [`unhandledrejection`](https://developer.mozilla.org/en-US/docs/Web/API/Window/unhandledrejection_event) events, and the Google SRE book chapter on [monitoring distributed systems](https://sre.google/sre-book/monitoring-distributed-systems/) explains alerting on symptoms.',
      ],
    },
  ],
  takeaways: [
    'Users rarely report errors, so production needs automatic capture of uncaught errors and unhandled rejections.',
    'Attach release, environment, breadcrumbs, tags and an anonymous user id so that issues can be grouped and reproduced.',
    'Upload source maps privately in CI with the same release name, and do not publish them.',
    'Filter noise (third-party "Script error", extensions) and sample volume so that alerts stay trustworthy.',
    'OpenTelemetry with `traceparent` propagation links a click to the backend work it triggered.',
    'Scrub personal data, mask replays, alert on user-visible symptoms and give alerts an owner.',
  ],
  recall: [
    {
      prompt: 'Which two browser events report uncaught problems?',
      answer: 'The `error` event on window for uncaught exceptions, and `unhandledrejection` for promises that reject with no handler.',
    },
    {
      prompt: 'Why is the release identifier important in error tracking?',
      answer: 'It shows which deploy introduced an error, lets you spot regressions and matches each error with the correct source maps.',
    },
    {
      prompt: 'What is a source map for?',
      answer: 'It maps positions in minified production code back to original files, lines and function names, so stack traces are readable.',
    },
    {
      prompt: 'What does the traceparent header do?',
      answer: 'It carries the trace context from the browser to the backend, so spans on both sides join into one trace of a single user action.',
    },
  ],
  exercises: [
    {
      title: 'Design the monitoring for a shop',
      prompt:
        'Design monitoring for a Next.js shop: what you capture and with which context, how source maps are produced, uploaded and protected, how tracing is set up, what you scrub, which alerts you create and the ones you deliberately avoid. Then find the problems in the configuration below.',
      starter: {
        lang: 'text',
        file: 'config.txt',
        code: `Sentry.init({ dsn, tracesSampleRate: 1.0, sendDefaultPii: true });
Sentry.setUser({ id: user.id, email: user.email });
- Source maps are deployed to the public CDN next to the bundles, and nothing sets a release.
- Every uncaught exception pages the on-call engineer.
- Session replay records everything, including the card form.
- fetch instrumentation adds traceparent to every outgoing request, including analytics and payment providers.`,
      },
      hints: [
        'Which settings send personal data, and which sample everything?',
        'What happens to a trace that has no release or matching source map?',
        'Which alerts reflect user-visible symptoms, and which are just noise?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: sendDefaultPii and the user email send personal data (use a hashed id, scrub in beforeSend);
tracesSampleRate 1.0 is costly and noisy (sample, for example 0.1); public source maps expose the source code
(upload privately, delete after upload, use hidden maps); no release means errors cannot be matched to maps or
deploys; paging on every exception causes alert fatigue; replay of the card form captures sensitive data (mask
inputs, block checkout fields); traceparent to third parties leaks trace ids and may fail their CORS rules.

Design: capture error and unhandledrejection through the SDK plus an error boundary, with release (commit SHA),
environment, route and anonymous user id tags, breadcrumbs and failed request status. Build with hidden source
maps and upload them in CI with the same release name, failing the build if the upload fails. Add OpenTelemetry
fetch instrumentation with traceparent only to https://api.example.com. Scrub emails, tokens and form contents.
Sample traces at 10 percent. Alerts: a new issue with many users after a release, an error rate above a threshold,
and a failing checkout success rate. Avoid alerts on single exceptions, extension errors and known benign ones.
Review the top issues weekly and set an owner for each alert, with a runbook.`,
        },
      ],
      explanation:
        'The configuration leaks personal data and source code, cannot map errors to releases and floods people with alerts. The design captures context, protects privacy, links frontend and backend, and alerts only on symptoms.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'An app wired to an error tracker with releases, hidden source maps uploaded from CI, scrubbing in beforeSend, a traced fetch to a backend, and one real bug found and fixed from a production-style error report.',
    minutes: 75,
    steps: [
      'Create a free error tracker project and add its SDK to your app with release and environment set from CI. Throw a deliberate error in a button handler and a rejected promise, and confirm both arrive with breadcrumbs.',
      'Enable hidden source maps, add the upload plugin and a CI step, and confirm that the trace shows original file names and lines. Verify that the deployed site does not serve the `.map` files.',
      'Add `beforeSend` scrubbing for emails and tokens, set an anonymous user id, and mask inputs if you try session replay. Trigger an error with a token in the URL and confirm it is redacted.',
      'Add OpenTelemetry fetch instrumentation limited to your API, run a small backend that logs the `traceparent` header, and show one trace that joins the click and the server work. Create one alert and one runbook entry.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which event reports a promise that rejected with no handler?',
      ['unhandledrejection', 'DOMContentLoaded', 'beforeunload', 'visibilitychange'],
      0,
      'The window `unhandledrejection` event fires when a rejected promise has no handler attached, which error trackers hook to report such failures.',
    ),
    q(
      undefined,
      'Why must the release name match when uploading source maps?',
      [
        'The tracker pairs each error with its own map',
        'The browser refuses unnamed releases',
        'The CDN needs a release folder',
        'The bundle size depends on it',
      ],
      0,
      'Maps are specific to a build. Matching the release lets the tracker use the exact map for each error, so stack traces show the right original lines.',
    ),
    q(
      'Spot the bug',
      'Stack traces in the tracker point to main.3f9a.js:1:48213. What was missed?',
      [
        'Maps were not uploaded for this release',
        'The error boundary component was removed',
        'The page code runs in strict mode here',
        'The DSN value is a public project key',
      ],
      0,
      'Without the matching map, the tracker can only show minified positions. Upload maps in CI with the same release name as the SDK.',
      `Error: Cannot read properties of undefined\n    at main.3f9a.js:1:48213`,
    ),
    q(
      undefined,
      'Which alert is most useful for the on-call engineer?',
      [
        'A new high-volume error after a release',
        'Every single caught exception',
        'Each browser extension error',
        'Any console warning',
      ],
      0,
      'Alerts should reflect symptoms that users feel and that need action. Individual exceptions and extension noise cause alert fatigue.',
    ),
    q(
      'Spot the bug',
      'Customer emails appear in your error tracker. What is the likely cause?',
      [
        'PII is sent and nothing scrubs it',
        'The release name is much too long to fit',
        'The source maps have been marked as hidden',
        'Sampling has been set too low for events',
      ],
      0,
      'Sending default personal data, or an email in the user object, puts it into every event. Scrub in `beforeSend` and use an anonymous id.',
      `Sentry.init({ dsn, sendDefaultPii: true });\nSentry.setUser({ id: user.id, email: user.email });`,
    ),
    q(
      'Which is better',
      'Where should the traceparent header be added by fetch instrumentation?',
      [
        'Only to your own API origins',
        'To every outgoing request',
        'Only to image requests',
        'To no request at all',
      ],
      0,
      'Trace context should join your frontend and backend. Sending it to third parties leaks identifiers and can break their cross-origin rules.',
    ),
  ],
};
