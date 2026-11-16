import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const webVitals: LessonSource = {
  id: 'perf-web-vitals',
  title: 'Core Web Vitals: LCP, INP and CLS',
  level: 'Intermediate',
  summary:
    'What the three Core Web Vitals measure, the thresholds that count as good, the difference between lab and field data, and how to diagnose and fix each metric with DevTools and real-user monitoring.',
  objectives: [
    'Define LCP, INP and CLS, and state the thresholds and the percentile they are judged at',
    'Explain lab versus field data and choose the right tool for each question',
    'Break a poor metric into its parts and name the usual fix for each part',
  ],
  sections: [
    {
      heading: 'Measuring what users feel',
      paragraphs: [
        'Performance work fails when it chases numbers that do not matter to people, such as total bundle size or a server response time in isolation. The **Core Web Vitals** are three metrics chosen because they track what users actually experience: how fast the main content appears, how quickly the page responds when they interact, and how stable the layout is while they read. They are also used by Google as a search ranking signal, which is a business reason to care, but the stronger reason is that slow and janky pages lose users.',
        '**Largest Contentful Paint (LCP)** is the time until the largest image or block of text in the viewport is rendered, a good proxy for "the page looks loaded". **Interaction to Next Paint (INP)** measures responsiveness: for every click, tap or key press during the visit, how long until the next frame is painted, and it reports roughly the worst one. It replaced the older First Input Delay in March 2024. **Cumulative Layout Shift (CLS)** adds up unexpected movement of visible content, such as a button jumping just as you tap it because an image or ad loaded above it.',
        'The thresholds are the same everywhere. **Good** is LCP at 2.5 seconds or less, INP at 200 milliseconds or less and CLS at 0.1 or less. **Poor** starts at above 4 seconds, above 500 milliseconds and above 0.25. A page passes when the **75th percentile** of real visits is in the good range, which means that three out of four users get that experience, so the slow tail matters, and an average hides it. Supporting metrics such as Time to First Byte (TTFB) and First Contentful Paint (FCP) help diagnose, though they are not part of the core set.',
      ],
    },
    {
      heading: 'Lab data and field data',
      paragraphs: [
        'There are two ways to measure, and mixing them up causes bad decisions. **Lab data** comes from a controlled test, one device, one network and one run: Lighthouse and the DevTools Performance panel. It is repeatable and shows **why** something is slow, so it is the tool for debugging and for catching regressions in CI. But it is one simulated visit, and it cannot measure INP properly, since nobody clicks during a Lighthouse run.',
        '**Field data**, also called real-user monitoring (RUM), is collected from actual visitors on their own devices and networks. It shows **what is really happening**, including slow phones and bad connections that you do not own. Google publishes it as the **Chrome User Experience Report (CrUX)**, which powers PageSpeed Insights and Search Console, and you can collect your own with the **`web-vitals`** JavaScript library, sending each metric to your analytics. Field data tells you **whether** you have a problem and for whom, and lab data helps you find the cause.',
        'A sensible workflow uses both. Check field data to see which metrics and which pages fail and on what devices. Reproduce the problem in the lab with throttled CPU and network, find the cause in the Performance panel, fix it, and confirm in the lab. Then watch the field data over the following weeks, because it is a 28-day rolling window and changes slowly. Expect a gap between your fast laptop and your users\' mid-range phones.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'vitals.ts',
          code: `import { onCLS, onINP, onLCP } from 'web-vitals/attribution';

function send(metric: { name: string; value: number; rating: string; attribution: unknown }) {
  const body = JSON.stringify({
    name: metric.name,
    value: Math.round(metric.name === 'CLS' ? metric.value * 1000 : metric.value),
    rating: metric.rating,                              // 'good' | 'needs-improvement' | 'poor'
    page: location.pathname,
    attribution: metric.attribution,                    // what element or interaction caused it
  });
  navigator.sendBeacon('/analytics/vitals', body);      // survives the page being closed
}

onLCP(send);
onINP(send);
onCLS(send);`,
        },
      ],
    },
    {
      heading: 'Diagnosing LCP, INP and CLS',
      paragraphs: [
        'Each metric breaks into parts, and the biggest part tells you where to look. **LCP** has four: **time to first byte** (the server and network), **resource load delay** (the time before the browser starts fetching the LCP resource, often because it was discovered late), **resource load duration** (the download itself) and **element render delay** (time between loading and painting, often caused by blocking CSS or JavaScript). The usual fixes: speed up the server or use a CDN, make the LCP image discoverable in the HTML with a `fetchpriority="high"` hint instead of loading it from JavaScript or CSS, send a smaller properly sized image in a modern format, and remove render-blocking resources.',
        '**INP** also has three phases for each interaction: **input delay** (the main thread was busy when the user clicked), **processing time** (your event handlers) and **presentation delay** (rendering and painting the result). Fixes follow: break up long tasks so the thread is free, do less work inside handlers and defer non-urgent work, avoid forcing layout in handlers, and reduce the size of the DOM and the rendering cost of the update. In React, that means the structural fixes and transitions from the earlier lessons, and often removing third-party scripts that occupy the main thread.',
        '**CLS** comes from content that **changes size or position after it has rendered**. The common causes are images and videos without dimensions, ads and embeds that load late, web fonts that swap with different metrics, and content injected above existing content. The fixes are mostly reserving space: set `width` and `height` (or `aspect-ratio`), reserve a slot for ads and embeds with a fixed `min-height`, use `font-display` with a metric-matched fallback, and insert dynamic content below the fold or in response to user action, not above what is being read. Animations should use `transform`, which does not shift layout.',
      ],
      walkthrough: {
        title: 'Fixing a poor LCP of 4.1 seconds',
        steps: [
          'Field data shows the product page has a 75th percentile LCP of 4.1 seconds on mobile. You reproduce it in DevTools with 4x CPU and Slow 4G throttling.',
          'The Performance panel names the LCP element: the hero image. The LCP breakdown shows most of the time is "resource load delay", about 1.8 seconds.',
          'The cause: the hero is set as a CSS `background-image`, so the browser only finds it after downloading and parsing the stylesheet.',
          'You change it to an `<img>` in the HTML with `fetchpriority="high"` and correct `width` and `height`, so the preload scanner finds it immediately.',
          'The download duration is still long, so you serve a properly sized AVIF version with `srcset`, cutting the file from 900 KB to 140 KB.',
          'In the lab, LCP drops to 2.1 seconds. You ship it, add the `web-vitals` library, and watch the field data over the next weeks to confirm the real-user improvement.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Optimise the 75th percentile, not your laptop',
        body: 'Throttle the CPU and network in DevTools, test on a real mid-range phone when you can, and look at the slowest quarter of visits in field data. A site that is fast on your machine can still fail for a third of its users.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The web.dev guides cover [Web Vitals](https://web.dev/articles/vitals), [LCP](https://web.dev/articles/lcp) and [how to optimise it](https://web.dev/articles/optimize-lcp), [INP](https://web.dev/articles/inp) and [how to optimise it](https://web.dev/articles/optimize-inp), and [CLS](https://web.dev/articles/cls) with [its fixes](https://web.dev/articles/optimize-cls). Collect real data with the [web-vitals library](https://github.com/GoogleChrome/web-vitals), explore field data in [PageSpeed Insights](https://pagespeed.web.dev/) and read about the [Chrome UX Report](https://developer.chrome.com/docs/crux). The [Performance panel docs](https://developer.chrome.com/docs/devtools/performance) show how to record and read a trace.',
      ],
    },
  ],
  takeaways: [
    'Core Web Vitals are LCP (loading), INP (responsiveness) and CLS (visual stability).',
    'Good thresholds are LCP at 2.5 s or less, INP at 200 ms or less and CLS at 0.1 or less, judged at the 75th percentile.',
    'Lab data explains causes and catches regressions; field data shows what real users experience.',
    'INP replaced FID in 2024 and cannot be measured by a plain Lighthouse run.',
    'Break each metric into parts: LCP into four, INP into three, and CLS into its sources.',
    'Reserve space, make the LCP resource discoverable, keep the main thread free, and verify in the field.',
  ],
  recall: [
    {
      prompt: 'What are the good thresholds for LCP, INP and CLS?',
      answer: 'LCP at 2.5 seconds or less, INP at 200 milliseconds or less and CLS at 0.1 or less, at the 75th percentile of visits.',
    },
    {
      prompt: 'What is the difference between lab and field data?',
      answer: 'Lab data is a controlled, repeatable test that helps find causes. Field data comes from real visitors and shows what users actually experience.',
    },
    {
      prompt: 'Name the four parts of LCP.',
      answer: 'Time to first byte, resource load delay, resource load duration and element render delay.',
    },
    {
      prompt: 'What usually causes layout shift, and what is the general fix?',
      answer: 'Content that changes size or position after render, such as images without dimensions, late ads and font swaps. Reserve space for it in advance.',
    },
  ],
  exercises: [
    {
      title: 'Diagnose three failing pages',
      prompt:
        'For each report below, name the metric, the likely cause from its breakdown, and the fix, then say whether lab or field data would best confirm it. Finally write the `web-vitals` call that reports INP with attribution.',
      starter: {
        lang: 'text',
        file: 'reports.txt',
        code: `Page A: LCP 4.6 s. Breakdown: TTFB 0.4 s, load delay 2.2 s, load duration 1.4 s, render delay 0.6 s.
        LCP element is a hero image set with CSS background-image.
Page B: INP 640 ms. Breakdown for the worst click: input delay 380 ms, processing 180 ms, presentation 80 ms.
        A third-party chat script runs a 400 ms task at load.
Page C: CLS 0.32. The shifting elements are a banner injected at the top after 1.5 s and images with no width or height.`,
      },
      hints: [
        'Which sub-part of each metric is the largest?',
        'What blocks the main thread before a click can be handled?',
        'Which of the shifts can be avoided by reserving space, and which by moving where content is inserted?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Page A (LCP): load delay dominates. The hero is a CSS background so it is discovered late. Use an <img> in the HTML
  with fetchpriority="high", correct dimensions, a properly sized modern format. Confirm in the lab (DevTools LCP breakdown),
  then watch field LCP.
Page B (INP): input delay dominates, caused by a long task from a third-party script. Load it later (lazyOnload), break up
  or remove the task, and keep handlers light. Field data shows which interactions are slow; the lab trace shows the cause.
Page C (CLS): late banner plus images without size. Reserve a fixed slot for the banner or insert it without moving content
  that is already visible, and add width and height (or aspect-ratio) to images. Confirm in the lab and in field CLS.

import { onINP } from 'web-vitals/attribution';
onINP((metric) => navigator.sendBeacon('/analytics/vitals', JSON.stringify({
  name: metric.name, value: metric.value, rating: metric.rating, attribution: metric.attribution,
})));`,
        },
      ],
      explanation:
        'In each case the biggest sub-part points to the cause: late discovery, a blocked main thread and unreserved space. The same fixes follow from the breakdowns, and lab or field data confirm them.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page measured before and after fixes for each Core Web Vital, with the Performance panel breakdowns, a real web-vitals beacon, and a short report of numbers.',
    minutes: 60,
    steps: [
      'Create a page with a CSS-background hero, images with no dimensions, a late-injected banner and a script that blocks the thread for 400 ms. Run Lighthouse and record LCP, CLS and total blocking time with CPU 4x throttling.',
      'Record a trace in the Performance panel, open the LCP breakdown and write down the four parts. Fix the hero (img, `fetchpriority`, size) and re-measure.',
      'Fix the CLS: add dimensions and reserve space for the banner. Compare the Layout Shifts track before and after.',
      'Add the `web-vitals` library with attribution and send metrics to a local endpoint. Click around with the slow script in place and read the INP attribution, then defer the script and record the change.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which metric replaced First Input Delay as a Core Web Vital in 2024?',
      ['INP', 'TTFB', 'FCP', 'TBT'],
      0,
      'Interaction to Next Paint measures the responsiveness of all interactions in a visit, where FID looked only at the delay of the first one.',
    ),
    q(
      undefined,
      'A page passes when which share of real visits is in the good range?',
      ['75 percent, the 75th percentile', 'The average of all visits', 'The single fastest visit', 'Exactly 50 percent'],
      0,
      'The 75th percentile means three of four visits meet the threshold, so the slow tail counts and an average cannot hide it.',
    ),
    q(
      'Spot the bug',
      'LCP is slow because the browser discovers the hero image late. What is the likely cause?',
      [
        'It is a CSS background image',
        'It has width and height set',
        'It is served as AVIF',
        'It has an alt attribute',
      ],
      0,
      'A background image is found only after the stylesheet is downloaded and parsed. An `img` in the HTML is discovered right away by the preload scanner.',
      `.hero { background-image: url('/hero.jpg'); }`,
    ),
    q(
      undefined,
      'Which tool can reliably measure INP on real users?',
      ['The web-vitals library in the field', 'A single Lighthouse run', 'View source', 'A screenshot comparison'],
      0,
      'INP depends on real interactions, which a lab run does not perform. Field collection with the library captures them from actual visitors.',
    ),
    q(
      'Spot the bug',
      'The page shifts and users tap the wrong button after the banner appears. What is the fix?',
      [
        'Reserve space for the banner in advance',
        'Make the banner load faster only',
        'Use a larger font in the banner',
        'Hide the banner from screen readers',
      ],
      0,
      'Shift comes from content moving after it rendered. Reserving the banner\'s slot, or inserting it where it does not move visible content, removes the shift.',
      `setTimeout(() => document.body.prepend(banner), 1500);`,
    ),
    q(
      'Which is better',
      'You want to find out whether real users on slow phones have a problem. Which data answers it?',
      ['Field data', 'A lab run on your laptop', 'The bundle size report', 'The server logs only'],
      0,
      'Field data comes from actual visits on real devices and networks, including slow ones. Lab runs show causes but only for the one setup you test.',
    ),
  ],
};
