import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const budgetsMonitoring: LessonSource = {
  id: 'perf-budgets-monitoring',
  title: 'A performance workflow: profiling, budgets and monitoring',
  level: 'Advanced',
  summary:
    'How to run performance work as a loop instead of a one-off cleanup: profile with the Performance panel, set budgets that CI enforces, collect field data continuously, and avoid the common traps of testing on the wrong device or chasing a score.',
  objectives: [
    'Record and read a Performance panel trace for a slow load and a slow interaction',
    'Set a performance budget and enforce it on pull requests with Lighthouse CI',
    'Instrument a page with the User Timing API and real-user monitoring, and set alerts on regressions',
  ],
  sections: [
    {
      heading: 'The loop: measure, explain, change, verify',
      paragraphs: [
        'Performance improves by a loop, not by a checklist. **Measure** to find which metric fails, for whom and on which pages, using field data. **Explain** by reproducing it in the lab and finding the cause in a trace: what was the main thread doing, which request was late, which element shifted. **Change** one thing that addresses that cause. **Verify** in the lab that the number moved, then in the field after release. Skipping a step produces the familiar failures: optimising something that was not the bottleneck, changing five things at once and not knowing which helped, or shipping a "fix" that no real user ever sees.',
        'Choose conditions carefully. Your laptop on office Wi-Fi is the best case your users will ever have. Test with **CPU throttling** (4x or 6x slowdown) and a **throttled network** (Fast 4G or Slow 4G) in DevTools, in an **incognito window** so extensions do not interfere, on a **production build**, and when you can, on a real mid-range Android phone over USB debugging. Repeat measurements, because lab numbers vary from run to run, and compare the median, not the best result.',
        'Do not chase a Lighthouse score. It is a useful lab summary, but a score of 100 on a fast machine says little about your slowest users, and it can be gamed by deferring work that real people notice. The goals are **good field Core Web Vitals** and a fast-feeling product. Use scores to spot problems and track trends, and judge success by field data and by whether the key tasks are quick.',
      ],
    },
    {
      heading: 'Reading a Performance panel trace',
      paragraphs: [
        'The **Performance panel** records everything the browser does for a period. Start a recording (with reload for a page load, or just record while you perform an interaction), then read it in layers. The **screenshots and Web Vitals markers** at the top show when LCP, FCP and layout shifts happened. The **Network track** shows when requests started and finished. The **Frames** track shows dropped frames. The **Interactions** track lists each click or keypress with its INP phases. And the **Main thread** flame chart shows the call stack over time, where the width of a bar is its duration.',
        'Look for patterns. **Long tasks** are marked with a red triangle, and the bottom-up and call-tree tabs summarise which functions took the most self time. **Purple Layout bars** inside script mean forced reflow. A big green bar at load is painting. A wall of yellow is scripting, and its callers tell you which library or component to blame. For an interaction, find the click in the Interactions track and read its three phases: a long **input delay** means the thread was already busy, long **processing** means your handler is slow, and long **presentation delay** means rendering was expensive.',
        'Use the supporting tools alongside it. **Lighthouse** gives a quick lab audit with suggestions and is a good first pass. The **Performance monitor** shows live heap, nodes and listeners. The **Coverage** tab shows unused code. And newer data sources such as the **Long Animation Frames API** report which scripts caused slow frames, even from real users, which closes much of the gap between a lab trace and a field problem.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'timing.ts',
          code: `// Name the work you care about so it appears in traces and in your analytics
performance.mark('search:start');
const results = await runSearch(query);
performance.mark('search:end');
const measure = performance.measure('search', 'search:start', 'search:end');   // shows in the Timings track
navigator.sendBeacon('/analytics/timing', JSON.stringify({ name: 'search', ms: Math.round(measure.duration) }));

// Report slow animation frames from real users, with the scripts responsible
new PerformanceObserver((list) => {
  for (const entry of list.getEntries() as any[]) {
    if (entry.duration > 100) {
      console.warn('Slow frame', Math.round(entry.duration), 'ms', entry.scripts?.map((s: any) => s.sourceURL));
    }
  }
}).observe({ type: 'long-animation-frame', buffered: true });

// The server can add its own timing, visible in the Network panel Timing tab:
// Server-Timing: db;dur=53, render;dur=21`,
        },
      ],
    },
    {
      heading: 'Budgets and CI',
      paragraphs: [
        'A **performance budget** is a limit that the team agrees on and tooling enforces, so that speed does not erode a little with each feature. Budgets can be on **quantities**, such as total JavaScript at 200 KB compressed, images at 500 KB, or a maximum number of requests, and on **timings**, such as LCP under 2.5 seconds and total blocking time under 200 milliseconds in a lab run. Start by measuring your current state and set the budget slightly better than today, and tighten it over time. A budget without enforcement is a wish.',
        '**Lighthouse CI** runs Lighthouse on every pull request, against a preview build or a local server, and fails the check when an **assertion** is broken. It runs the test several times and takes the median to reduce noise, can compare against the main branch, and stores reports so reviewers can open them. You can also add a **bundle size check** (such as `size-limit`) that fails if the JavaScript grows beyond its limit, which catches the "one innocent import" problem before it is merged.',
        'Be realistic about CI noise. Shared runners are slow and variable, so assert on stable measures (bytes, requests, TBT and layout shift) more strictly than on timings that fluctuate, set tolerances, and treat a failure as a prompt to investigate. The point is to make a regression visible in the pull request where it was introduced, when the cause is one diff, rather than weeks later when a field metric has quietly turned red.',
      ],
      code: [
        {
          lang: 'json',
          file: 'lighthouserc.json',
          code: `{
  "ci": {
    "collect": {
      "startServerCommand": "npm run start",
      "url": ["http://localhost:3000/", "http://localhost:3000/products"],
      "numberOfRuns": 5
    },
    "assert": {
      "assertions": {
        "largest-contentful-paint": ["error", { "maxNumericValue": 2500 }],
        "cumulative-layout-shift": ["error", { "maxNumericValue": 0.1 }],
        "total-blocking-time": ["warn", { "maxNumericValue": 300 }],
        "resource-summary:script:size": ["error", { "maxNumericValue": 204800 }],
        "uses-responsive-images": "warn"
      }
    },
    "upload": { "target": "temporary-public-storage" }
  }
}`,
        },
        {
          lang: 'json',
          file: 'package.json (size-limit)',
          code: `{
  "scripts": { "size": "size-limit" },
  "size-limit": [
    { "path": ".next/static/chunks/main-*.js", "limit": "120 kB" },
    { "path": ".next/static/chunks/pages/index-*.js", "limit": "60 kB" }
  ]
}`,
        },
      ],
      walkthrough: {
        title: 'A regression caught in a pull request',
        steps: [
          'A developer adds a charting library to the home page. The change looks harmless: three lines and an import.',
          'The pull request triggers CI. The size check reports that the main bundle grew from 112 KB to 190 KB, over its 120 KB limit, and the check fails.',
          'Lighthouse CI also reports total blocking time rising from 140 ms to 520 ms, above the budget, and links the report.',
          'The developer opens the report and the bundle analyser and sees the chart library is in the first-load chunk, though the chart sits below the fold behind a tab.',
          'They change the import to a dynamic import that loads when the tab is opened, and the first-load bundle returns to 114 KB.',
          'The checks pass, the reviewer approves, and the regression never reached users. Without the budget it would have shown up weeks later as a worse field LCP.',
        ],
      },
    },
    {
      heading: 'Monitoring in production',
      paragraphs: [
        'Lab tests cannot cover every device, network and behaviour, so keep watching **field data**. Send the Core Web Vitals from the `web-vitals` library, with attribution, and your own **User Timing** measures, to an analytics store, and break them down by **page, device type, country and connection**, looking at the **75th percentile**. A dashboard that shows the trend for each metric, with a marker for each deploy, lets you connect a change to its cause.',
        'Add **alerts**: a message when the 75th percentile of a metric crosses its threshold, or worsens by a set percentage compared with last week. Combine it with **synthetic monitoring**, a scripted test that loads key pages every few minutes from a few regions, to catch outages and gross regressions between real-user samples. Track errors alongside performance, because a slow page is often a failing one, and the next lesson track covers error tracking.',
        'Finally, make it a habit and a shared duty. Put a performance check in the **definition of done**, review the dashboard in a regular meeting, keep a short log of changes and their measured effects, and make the budgets visible to everyone. Third-party scripts deserve special attention: they change without your deploy, so field monitoring is often the only way to see that a new tag slowed the site.',
      ],
      callout: {
        tone: 'tip',
        title: 'Measure the change, not the feeling',
        body: 'Write the metric, the page, the conditions and the number before and after each change, in the pull request. If you cannot show a measured improvement, you cannot tell whether the change helped, and the next person cannot tell whether it is safe to remove.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the Chrome docs for the [Performance panel reference](https://developer.chrome.com/docs/devtools/performance/reference), [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview) and the [Long Animation Frames API](https://developer.chrome.com/docs/web-platform/long-animation-frames). web.dev has [Performance budgets 101](https://web.dev/articles/performance-budgets-101) and an article on why [lab and field data differ](https://web.dev/articles/lab-and-field-data-differences). Set up [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci), use the [User Timing API](https://developer.mozilla.org/en-US/docs/Web/API/Performance/mark) and the [Server-Timing header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Server-Timing), and collect field data with the [web-vitals library](https://github.com/GoogleChrome/web-vitals).',
      ],
    },
  ],
  takeaways: [
    'Performance work is a loop: measure in the field, explain in the lab, change one thing, verify.',
    'Test with CPU and network throttling, in incognito, on a production build and ideally a real phone.',
    'Read a trace in layers: markers, network, frames, interactions and the main-thread flame chart.',
    'Budgets on bytes and timings only work when CI enforces them, for example with Lighthouse CI and size-limit.',
    'Assert strictly on stable measures such as bytes and layout shift, and loosely on noisy timings.',
    'Monitor field metrics by page and device at the 75th percentile, with deploy markers and alerts.',
  ],
  recall: [
    {
      prompt: 'What are the four steps of the performance loop?',
      answer: 'Measure which metric fails, explain the cause with a trace, change one thing, and verify the result in the lab and then in the field.',
    },
    {
      prompt: 'Why throttle CPU and network when testing?',
      answer: 'Your development machine is much faster than most users\' devices, so throttling shows problems that real users on mid-range phones actually experience.',
    },
    {
      prompt: 'What does a performance budget need to be effective?',
      answer: 'Agreed limits on quantities or timings, and enforcement in CI so that a regression fails the pull request that caused it.',
    },
    {
      prompt: 'Why monitor the 75th percentile in the field?',
      answer: 'It is the level at which Core Web Vitals are judged, and it reflects the slower quarter of visits that an average would hide.',
    },
  ],
  exercises: [
    {
      title: 'Design the guardrails for a team',
      prompt:
        'Your team ships a Next.js shop. Write the performance budget (at least five limits with numbers), the CI checks that enforce it and what they should do on failure, the field metrics and alerts you would add, and a short pull-request template section that records measurements. Then explain how you would investigate a field LCP that suddenly worsens by 800 ms.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Context: product pages with a hero image, a recommendations widget, three third-party scripts,
mobile traffic is 70 percent, current field LCP p75 is 2.6 s and INP p75 is 240 ms.

Write: budget, CI checks, field metrics and alerts, PR template, and an investigation plan.`,
      },
      hints: [
        'Choose limits that are slightly better than today, then tighten them.',
        'Which checks are stable enough to fail the build, and which should only warn?',
        'For an LCP regression, which question comes first: what changed, or for whom?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Budget: first-load JavaScript 150 KB compressed; total images on the product page 400 KB; LCP 2.5 s (lab, throttled);
  TBT 200 ms; CLS 0.1; at most 2 third-party origins before load.

CI: size-limit on the main and product chunks (fail on exceed). Lighthouse CI on / and /products/sample with 5 runs and
  median: fail on LCP, CLS and script bytes; warn on TBT (noisy). Upload the reports and link them in the PR.

Field: send LCP, INP, CLS with attribution and a custom "add-to-cart" timing to analytics. Dashboard by page, device and
  country at p75, with deploy markers. Alerts: p75 LCP above 2.5 s, or 15 percent worse than last week, for 2 days.

PR template: "Performance: pages affected; metric, conditions, before and after; bundle size change; trace attached."

Investigating an LCP that worsened by 800 ms: check the deploy markers and what shipped; segment by device, country and
  connection to see who is affected; use the attribution data to see the LCP element and its sub-parts (TTFB, load delay,
  duration, render delay); reproduce in the lab with throttling; fix the cause; verify in the lab and then in the field.`,
        },
      ],
      explanation:
        'The budget starts near today\'s numbers, strict checks use stable measures, field monitoring is segmented with alerts, and the investigation moves from what changed to who is affected to why.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A project with Lighthouse CI and a bundle size limit wired into a GitHub Actions workflow, a deliberate regression caught by the checks, and a trace-based explanation of the fix.',
    minutes: 70,
    steps: [
      'Record a Performance panel trace of your project loading with 4x CPU and Slow 4G throttling in incognito. Annotate the LCP marker, the longest task and the biggest request, and write down the three biggest opportunities.',
      'Add `size-limit` and a `lighthouserc.json` with the budgets from the lesson, and a GitHub Actions workflow that builds the app and runs both. Confirm that the workflow passes on the main branch.',
      'Create a branch that adds a heavy dependency to the first-load bundle. Open a pull request, watch the checks fail, and read the reports. Fix it with a dynamic import and watch the checks pass.',
      'Add `performance.mark` and `measure` around one user action, send it with `sendBeacon`, and add the `web-vitals` library. Describe in a short note which alert you would set on each and why.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the first step in the performance loop?',
      [
        'Measure, using field data where possible',
        'Rewrite the biggest component',
        'Add memoisation everywhere',
        'Compress every image twice',
      ],
      0,
      'Start by finding out which metric fails, for whom and on which pages. Changing things before measuring risks fixing something that was not the problem.',
    ),
    q(
      'Spot the bug',
      'A page scores 98 in your Lighthouse run, but users on mid-range phones complain it is slow. What is the likely cause?',
      [
        'You tested on a fast machine without throttling',
        'Lighthouse always overstates by exactly two points',
        'The page was served over HTTPS',
        'The score was run in incognito mode',
      ],
      0,
      'A fast laptop and network hide problems that slower devices expose. Throttle the CPU and network, and check field data for real users.',
      `// Lab run: MacBook Pro, office Wi-Fi, no throttling, Lighthouse score 98`,
    ),
    q(
      undefined,
      'Which CI measure is stable enough to fail a build strictly?',
      [
        'JavaScript bundle size in bytes',
        'A single run LCP timing on a shared runner',
        'The time of day the build ran',
        'The number of developers on the team',
      ],
      0,
      'Byte sizes are deterministic. Timings on shared CI machines are noisy, so they are better as warnings or medians of several runs.',
    ),
    q(
      undefined,
      'What does a purple Layout bar inside a JavaScript task in a trace usually indicate?',
      [
        'A forced synchronous layout',
        'A finished network request',
        'A garbage collection run',
        'A cached font',
      ],
      0,
      'Layout work nested inside script means your code read a layout value after a write, so the browser had to recompute layout immediately.',
    ),
    q(
      'Which is better',
      'You want to know which scripts cause slow frames for real users. What can report it?',
      [
        'The Long Animation Frames API',
        'A static bundle report',
        'The robots.txt file',
        'A CSS media query',
      ],
      0,
      'Long Animation Frames entries include the scripts responsible for slow frames, and can be collected from real visits, closing the gap between lab traces and field problems.',
    ),
    q(
      'Which is better',
      'A field LCP worsened by 800 ms yesterday. What should you check first?',
      [
        'What was deployed, and who is affected',
        'Whether the company logo has grown larger',
        'The text color used for the main headings',
        'How many separate pages the sitemap lists',
      ],
      0,
      'Deploy markers and segmentation by device, country and connection narrow the cause quickly, and the attribution data then points to the LCP element and its sub-part.',
    ),
  ],
};
