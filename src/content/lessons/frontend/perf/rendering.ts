import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const renderingPerf: LessonSource = {
  id: 'perf-rendering',
  title: 'Rendering performance: layout, paint, compositing and animation',
  level: 'Advanced',
  summary:
    'How the browser turns style changes into pixels, why some properties are cheap to animate and others are not, how to avoid layout thrashing and huge DOMs, and how to find rendering problems with the DevTools rendering tools.',
  objectives: [
    'Name the style, layout, paint and composite stages and which CSS properties trigger each',
    'Animate with `transform` and `opacity`, and use `content-visibility`, containment and virtualisation to cut work',
    'Diagnose jank with the Performance panel and the Rendering tools',
  ],
  sections: [
    {
      heading: 'The pixel pipeline and its budget',
      paragraphs: [
        'To keep animation and scrolling smooth, the browser must produce a new frame about **60 times per second**, or 120 on faster screens. That leaves roughly **16 milliseconds** for everything: your JavaScript, style calculation, layout, paint and compositing. If a frame takes longer, it is dropped, and the user sees a stutter called **jank**. The frame budget is shared, so a few milliseconds of your code leaves even less for the browser.',
        'Recall the stages from the first lesson. **Style** works out which rules apply to each element. **Layout** computes the size and position of every box, and is the most expensive stage because a change to one box can change many others. **Paint** fills in pixels for each element, in layers. **Composite** assembles the layers on the GPU, in the right order, and is cheap. A change begins at some stage and runs **every stage after it**: changing `width` triggers layout, then paint, then composite. Changing `background-color` skips layout, but paints and composites. Changing `transform` or `opacity` can skip both layout and paint and go straight to **composite**, which is the only work the GPU can do without the main thread.',
        'This produces a simple rule for animation: **animate `transform` and `opacity`**. Moving something with `left`, `top`, `width` or `margin` forces layout on every frame, while moving it with `transform: translate()` only recomposites a layer that already exists. A site such as CSS Triggers lists which stages each property touches, and the same rule applies to scrolling effects and hover transitions.',
      ],
      code: [
        {
          lang: 'css',
          file: 'animation.css',
          code: `/* Slow: animating layout properties re-runs layout and paint every frame */
.panel-slow { transition: left 300ms, width 300ms; }
.panel-slow.open { left: 0; width: 320px; }

/* Fast: transform and opacity are composited, usually on the GPU */
.panel {
  transform: translateX(-100%);
  opacity: 0;
  transition: transform 300ms ease, opacity 300ms ease;
}
.panel.open { transform: translateX(0); opacity: 1; }

/* will-change promotes an element to its own layer ahead of time. Use sparingly and remove it afterwards,
   because every extra layer costs memory */
.panel.animating { will-change: transform; }

@media (prefers-reduced-motion: reduce) {
  .panel { transition: none; }          /* respect users who ask for less motion */
}`,
        },
      ],
    },
    {
      heading: 'Layout thrashing and forced reflow',
      paragraphs: [
        'You saw layout thrashing in the DOM lesson, and it is the most common self-inflicted rendering bug. The browser normally **batches** style changes and recalculates layout once per frame. But if you **read** a layout value, such as `offsetHeight`, `getBoundingClientRect()` or `scrollTop`, right after **writing** a style, the browser must apply your change and compute layout **immediately** to give you an accurate answer. That is a **forced synchronous layout** (a forced reflow). Do it in a loop, write then read for each of 500 items, and you pay for 500 layouts in one frame.',
        'The cure is to **separate reads from writes**: do all the measuring first, then all the changing. Better still, avoid measuring: use CSS to do the layout (flexbox, grid, `position: sticky`), use `IntersectionObserver` and `ResizeObserver` instead of reading positions in a scroll handler, and in animation code do reads and writes in `requestAnimationFrame` callbacks, which line up with the frame. In the Performance panel, forced reflows show as purple Layout bars inside your JavaScript with a warning and a stack trace pointing at the read that caused them.',
        'Scroll and touch handlers deserve special care, since they can run many times per frame. Register them as **passive** (`{ passive: true }`) so the browser does not wait for your code before scrolling, **throttle** work to once per frame, and avoid doing layout reads in them.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'thrash.ts',
          code: `// Thrashing: each iteration writes, then reads, forcing layout every time
items.forEach((el) => {
  el.style.width = el.parentElement!.offsetWidth / 2 + 'px';   // read (forces layout) after the last write
});

// Batched: all reads, then all writes. One layout.
const widths = items.map((el) => el.parentElement!.offsetWidth / 2);   // reads
items.forEach((el, i) => { el.style.width = widths[i] + 'px'; });      // writes

// Scroll work: passive listener, once per frame, no layout reads inside
let ticking = false;
window.addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    progress.style.transform = 'scaleX(' + window.scrollY / document.body.scrollHeight + ')';
    ticking = false;
  });
}, { passive: true });

// Prefer an observer to measuring positions in a scroll handler
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) entry.target.classList.add('visible');
});
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));`,
        },
      ],
    },
    {
      heading: 'Doing less: containment, content-visibility and virtualisation',
      paragraphs: [
        'The cheapest rendering is the rendering you skip. **CSS containment** (`contain: layout paint style`, or the shorthand `contain: content`) tells the browser that an element\'s insides do not affect the outside, so a change inside only needs layout for that subtree and not the whole page. **`content-visibility: auto`** goes further: the browser **skips rendering** an element entirely while it is off-screen, and renders it when it nears the viewport. On a long page of independent sections, this can cut initial rendering time dramatically. Pair it with `contain-intrinsic-size` (for example `auto 500px`) so that the skipped element has a placeholder height, otherwise the scrollbar jumps as sections render.',
        'The **size of the DOM** matters too. Every node adds to style calculation, layout and memory, and large DOMs make every update slower and hurt INP. Lighthouse warns above roughly 1,400 nodes, and a very large table or feed can have tens of thousands. The structural answer is **virtualisation**: render only the rows in the viewport plus a small buffer and recycle them as the user scrolls, using a library such as TanStack Virtual. Combined with pagination and collapsed sections, it keeps the DOM small regardless of the data size.',
        'Images and media have their own rendering costs. Use `decoding="async"` so that image decoding does not block, give images explicit dimensions, and avoid very large images being scaled down by CSS, which wastes decode and paint time. Heavy effects, such as large `box-shadow` blurs, `filter` and `backdrop-filter` over big areas, are expensive to paint and composite on weak devices, so test them on a real phone.',
      ],
      code: [
        {
          lang: 'css',
          file: 'skip-work.css',
          code: `/* Skip rendering for sections that are off-screen, keeping a placeholder height */
.section {
  content-visibility: auto;
  contain-intrinsic-size: auto 600px;
}

/* A widget whose internals cannot affect the rest of the page */
.card { contain: content; }

/* A long list item with images: avoid layout shift and decode off the main thread */
.row img { width: 64px; height: 64px; }`,
        },
      ],
      walkthrough: {
        title: 'Finding and fixing a janky drawer animation',
        steps: [
          'Users report that opening the side drawer stutters on mid-range phones. You record a trace in the Performance panel with CPU 4x throttling.',
          'The frames track shows several dropped frames during the animation, and each frame has a long purple Layout bar.',
          'You inspect the CSS and find that the drawer animates `left` and `width`, so layout and paint run on every frame.',
          'You switch to `transform: translateX()` and `opacity`, and add `will-change: transform` only for the duration of the animation.',
          'You record again. Layout and paint bars disappear from the animation frames, only Composite remains, and no frames are dropped.',
          'You also turn on Paint Flashing in the Rendering tab and confirm that only the drawer repaints, not the whole page. You add a `prefers-reduced-motion` rule and ship.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Use the Rendering tab',
        body: 'In Chrome DevTools, open Rendering (from the More tools menu) and switch on Paint flashing, Layout Shift Regions and the frame rendering stats. Seeing what repaints as you interact is the quickest way to find what is doing needless work.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'web.dev covers [rendering performance](https://web.dev/articles/rendering-performance), [avoiding large, complex layouts and layout thrashing](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing), [compositor-only properties](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count), [content-visibility](https://web.dev/articles/content-visibility) and [DOM size and interactivity](https://web.dev/articles/dom-size-and-interactivity). Look up any property on [CSS Triggers](https://csstriggers.com/), read the MDN pages on [CSS containment](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment) and [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame), and learn the [DevTools Rendering tools](https://developer.chrome.com/docs/devtools/rendering).',
      ],
    },
  ],
  takeaways: [
    'A frame has about 16 ms; slower frames drop and appear as jank.',
    'Style changes run every stage after the one they start at: layout, then paint, then composite.',
    'Animate `transform` and `opacity`, which can skip layout and paint.',
    'Forced reflow comes from reading layout values after writing styles; batch reads before writes.',
    'Use passive, per-frame scroll handlers and observers instead of measuring in handlers.',
    'Use `content-visibility`, containment and virtualisation, and keep the DOM small.',
  ],
  recall: [
    {
      prompt: 'Which CSS properties are cheapest to animate, and why?',
      answer: '`transform` and `opacity`, because they can be handled at the composite stage on the GPU without layout or paint.',
    },
    {
      prompt: 'What causes a forced synchronous layout?',
      answer: 'Reading a layout value, such as `offsetHeight`, right after changing a style, which makes the browser compute layout immediately.',
    },
    {
      prompt: 'What does `content-visibility: auto` do?',
      answer: 'The browser skips rendering an element while it is off-screen and renders it when it nears the viewport, saving initial rendering work.',
    },
    {
      prompt: 'Why add `contain-intrinsic-size` with `content-visibility`?',
      answer: 'It gives skipped elements a placeholder size, so the scrollbar and layout do not jump when they are rendered.',
    },
  ],
  exercises: [
    {
      title: 'Fix a janky page',
      prompt:
        'The page below has a stuttering drawer, a laggy scroll effect, a 40,000-node list and sections that render slowly on load. List every rendering problem, and write the fixed CSS and JavaScript. Say which DevTools views you would use to confirm each fix.',
      starter: {
        lang: 'css',
        file: 'exercise.css',
        code: `.drawer { position: fixed; left: -320px; width: 320px; transition: left 300ms; }
.drawer.open { left: 0; }

/* script */
window.addEventListener('scroll', () => {
  document.querySelectorAll('.card').forEach((card) => {
    card.style.opacity = 1 - card.getBoundingClientRect().top / innerHeight;
  });
});

/* markup: 40,000 <li> rows rendered at once; 12 long <section> blocks of independent content */`,
      },
      hints: [
        'Which property is animated, and which stages does it trigger?',
        'What does the scroll handler read and write, and how often does it run?',
        'How many DOM nodes does the browser have to style and lay out?',
      ],
      solution: [
        {
          lang: 'css',
          file: 'fixed.css',
          code: `/* Drawer: animate transform, not left */
.drawer { position: fixed; left: 0; width: 320px; transform: translateX(-100%); transition: transform 300ms; }
.drawer.open { transform: translateX(0); }
@media (prefers-reduced-motion: reduce) { .drawer { transition: none; } }

/* Independent sections: skip off-screen rendering */
.section { content-visibility: auto; contain-intrinsic-size: auto 600px; }

/* script: no layout reads in a scroll handler. Use an observer, and a passive listener if one is needed */
const io = new IntersectionObserver((entries) => {
  for (const e of entries) (e.target as HTMLElement).style.opacity = e.isIntersecting ? '1' : '0';
});
document.querySelectorAll('.card').forEach((c) => io.observe(c));

/* List: virtualise it (for example with TanStack Virtual) so only the visible rows, plus a buffer,
   are in the DOM instead of 40,000 nodes. */

/* Confirm: Performance panel frames and Layout bars for the drawer; Rendering tab paint flashing and
   layout shift regions; the Layout events for the scroll effect; DOM node count in Lighthouse and
   the Elements panel for the list; rendering time at load for the sections. */`,
        },
      ],
      explanation:
        'The drawer moves to the compositor, the scroll effect stops forcing layout on every event, off-screen sections are skipped, and virtualisation shrinks the list to what is visible.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A deliberately janky page profiled with the Performance and Rendering panels, and fixed in four steps with recorded evidence for each.',
    minutes: 60,
    steps: [
      'Build a page with a side drawer animated by `left`, a scroll handler that reads `getBoundingClientRect` for 200 cards, a 20,000-row list and 12 long sections. Record a trace with CPU 4x throttling and count dropped frames and Layout bars.',
      'Fix the drawer with `transform` and `opacity`, then use Paint flashing to confirm what repaints. Compare the frame chart before and after.',
      'Replace the scroll handler with an `IntersectionObserver`, and show in the trace that forced layouts have disappeared. Add the `prefers-reduced-motion` rule.',
      'Add `content-visibility: auto` with `contain-intrinsic-size` to the sections, and virtualise the list. Record initial rendering time and DOM node count before and after.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which animation is cheapest for the browser?',
      [
        'Changing transform',
        'Changing width',
        'Changing margin-left',
        'Changing top',
      ],
      0,
      '`transform` (and `opacity`) can be composited without layout or paint, while width, margin and top force layout on every frame.',
    ),
    q(
      'Spot the bug',
      'Resizing 500 elements is very slow. What is the likely cause?',
      [
        'Reading offsetWidth after each write',
        'Looping over the elements with forEach',
        'Setting the width value in pixels',
        'Changing styles through element.style',
      ],
      0,
      'Reading a layout value after a write forces the browser to recalculate layout immediately, so the loop pays for layout 500 times. Batch reads before writes.',
      `els.forEach((el) => {\n  el.style.width = el.parentElement.offsetWidth / 2 + 'px';\n});`,
    ),
    q(
      undefined,
      'What does `content-visibility: auto` do?',
      [
        'Skips rendering of off-screen elements',
        'Hides elements from screen readers',
        'Preloads images in the element',
        'Disables scrolling inside it',
      ],
      0,
      'The browser does not lay out or paint the element while it is far from the viewport, which saves work on long pages, and renders it as it approaches.',
    ),
    q(
      undefined,
      'How long is the frame budget at 60 frames per second, roughly?',
      ['16 milliseconds', '100 milliseconds', '1 second', '2 milliseconds'],
      0,
      'One second divided by 60 is about 16.7 ms, shared between your script, style, layout, paint and compositing for each frame.',
    ),
    q(
      'Spot the bug',
      'Scrolling feels sticky on phones because the handler runs heavy code before the page can move. What helps?',
      [
        'Register the listener as passive',
        'Use a larger font size',
        'Add will-change to every element',
        'Remove the viewport meta tag',
      ],
      0,
      'A passive listener promises not to call `preventDefault`, so the browser can scroll immediately instead of waiting for your handler to finish.',
      `window.addEventListener('scroll', heavyHandler);`,
    ),
    q(
      'Which is better',
      'A page has a table with 40,000 rows. What reduces rendering cost the most?',
      [
        'Virtualising the rows',
        'Adding will-change to each row',
        'Giving each row a border',
        'Wrapping the table in a div',
      ],
      0,
      'Virtualisation keeps only visible rows in the DOM, so style, layout and memory costs no longer grow with the data. The other choices do not reduce the node count.',
    ),
  ],
};
