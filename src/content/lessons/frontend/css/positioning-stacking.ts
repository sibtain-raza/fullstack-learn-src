import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const positioningStacking: LessonSource = {
  id: 'css-positioning-stacking',
  title: 'Positioning, stacking contexts, overflow and pseudo-elements',
  level: 'Intermediate',
  summary:
    'How `position` takes an element out of or keeps it in normal flow, what a containing block is, why `z-index: 9999` sometimes does nothing (stacking contexts), why `position: sticky` silently fails, how `overflow` clips, and what `::before` and `::after` really are.',
  objectives: [
    'Choose between `relative`, `absolute`, `fixed` and `sticky`, and name the containing block each one uses',
    'Explain what creates a stacking context and use that to debug a `z-index` that has no effect',
    'Diagnose a sticky element that does not stick and a dropdown that is clipped by `overflow`',
    'Use `::before` and `::after` for decoration without hiding real content from users',
  ],
  sections: [
    {
      heading: 'Normal flow and the five position values',
      paragraphs: [
        'Every element starts in **normal flow**: block boxes stack vertically, inline content runs along a line, and each box takes up space that pushes its neighbours. The `position` property decides whether an element stays in that flow. The default, **`static`**, means it does, and `top`, `left` and `z-index` are ignored. The other four values all make the element **positioned**, which unlocks the `inset` properties (`top`, `right`, `bottom`, `left`, or the shorthand `inset`).',
        '**`relative`** keeps the element in flow, so its original space is preserved, then shifts it visually by the offsets. Its main use is not shifting but becoming a **reference point** for absolute children. **`absolute`** removes the element from flow, so siblings close up as if it were not there, and places it relative to its **containing block**: the padding box of the nearest ancestor that is positioned (anything other than `static`). If there is none, it falls back to the initial containing block, which is roughly the first screen of the page. **`fixed`** is placed relative to the **viewport** and stays put when the page scrolls. **`sticky`** is a hybrid: the element behaves as `relative` until its scroll container has scrolled far enough that it would cross a threshold (`top: 0`), and then it sticks there, but never leaves the bounds of its parent.',
        'The classic pairing is a `position: relative` card with a `position: absolute` badge in the corner: `inset: 0 0 auto auto` or `top: 0.5rem; right: 0.5rem`. Because the badge is out of flow it needs no room in the card, and because the card is positioned, `right` means "from the card\'s right edge" rather than "from the page\'s right edge". When an absolutely positioned element lands somewhere unexpected, the cause is almost always a missing `position: relative` on the ancestor you meant.',
        'One trap catches many people: **`fixed` and `absolute` do not always use the viewport or the positioned ancestor you expect.** If any ancestor has a `transform`, `filter`, `perspective` or `contain: paint`, it becomes the containing block for its fixed and absolute descendants. A `position: fixed` modal inside a card that has `transform: translateY(0)` is then fixed to the card, not the screen. The usual cure is to render overlays at the end of `<body>`, which is what React portals do, or to use the native top layer, covered below.',
      ],
      code: [
        {
          lang: 'css',
          file: 'position.css',
          code: `.card {
  position: relative;            /* reference point for the badge; no visual change */
}
.card .badge {
  position: absolute;            /* out of flow: takes no space in the card */
  inset: 0.5rem 0.5rem auto auto; /* top right bottom left: top-right corner */
}

.site-header {
  position: sticky;              /* stays in flow, then sticks... */
  top: 0;                        /* ...once it reaches the top edge. A threshold is required. */
}

.toast {
  position: fixed;               /* relative to the viewport, ignores page scroll */
  inset: auto 1rem 1rem auto;    /* bottom-right of the screen */
}`,
        },
      ],
    },
    {
      heading: 'Stacking contexts: why z-index does nothing',
      paragraphs: [
        'When positioned elements overlap, the browser must decide which paints on top. The tool is **`z-index`**, but it does not work as a single global number line. Elements are grouped into **stacking contexts**: self-contained layers whose children are ordered relative to each other and then painted as one unit. A `z-index` only competes with the other elements **inside the same stacking context**. A child with `z-index: 9999` inside a context that is painted behind another context can never appear above that context\'s contents.',
        'The root element creates the first context. A new one is created by an element that is positioned with a `z-index` other than `auto`; by anything with `position: fixed` or `position: sticky`; by a flex or grid item with a `z-index` other than `auto` (even though it is not positioned); and by many properties that have nothing to do with layering: `opacity` below 1, `transform`, `filter`, `backdrop-filter`, `perspective`, `clip-path`, `mask`, `mix-blend-mode`, `isolation: isolate`, `will-change` naming one of those properties, and `contain: layout` or `paint`. That list is why a harmless-looking `transform: translateZ(0)` added for performance can suddenly trap a dropdown under the page header.',
        'Inside one context the paint order is fixed: the context\'s own background and border first, then children with a **negative** `z-index`, then normal-flow block content, then floats, then inline content, then positioned children with `z-index: auto` or `0` in source order, and finally children with a **positive** `z-index`, lowest to highest. Two positioned siblings with the same `z-index` are ordered by their position in the HTML, with the later one on top, which is why simply moving an element later in the markup often fixes a stacking bug without any number at all.',
        'The professional response to stacking bugs is a policy, not bigger numbers. Define a small named scale as design tokens (`--z-dropdown: 10; --z-sticky: 20; --z-modal: 30; --z-toast: 40`), and use **`isolation: isolate`** on a component\'s root to deliberately create a context. That way its internal `z-index` values (a `1` for a badge, a `2` for a hover overlay) cannot leak out and fight with the rest of the page. For overlays, prefer the browser\'s **top layer**: a `<dialog>` opened with `showModal()` and an element with the `popover` attribute render above everything else on the page regardless of `z-index` or ancestors, and they also handle focus, `Esc` and the backdrop.',
      ],
      walkthrough: {
        title: 'Why a dropdown with z-index: 9999 stays hidden behind the next section',
        steps: [
          'The page has a `<header>` and a `<main>`. The header contains a menu button and an absolutely positioned dropdown with `z-index: 9999`.',
          'The header has `transform: translateY(0)`, added for a slide-in animation. A transform creates a new **stacking context** with the header as its root.',
          'The dropdown\'s `z-index: 9999` now only ranks it against other items **inside the header**. It is the top item in that small context, so inside the header it is correct.',
          'The header context itself is ranked in the root context. `<main>` has `position: relative; z-index: 1`, and the header has no `z-index` (auto), so main paints above the header, and everything in the header, including the dropdown.',
          'The dropdown, which hangs below the header, therefore disappears behind the top of `<main>`. Raising its number changes nothing, because the number is never compared with main.',
          'Fix: either give the header `position: relative; z-index: 2` so the whole header context sits above main, or remove the transform that created the context, or render the dropdown with `popover` so it moves to the top layer. In DevTools you can confirm the cause by selecting the dropdown and walking up its ancestors to find the first one that creates a context.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Debugging a z-index bug',
        body: 'Do not raise the number. Walk up from the hidden element and look at each ancestor for `transform`, `opacity`, `filter`, `position` with a `z-index`, or `isolation`. The first one found is the context that traps it. The "Computed" tab in DevTools shows each ancestor\'s final values, which makes this quick.',
      },
    },
    {
      heading: 'Sticky and overflow: when things get clipped or refuse to stick',
      paragraphs: [
        '**`overflow`** controls what happens when content is bigger than its box. `visible` (the default) lets it spill out; `hidden` clips it; `scroll` always shows scrollbars; `auto` shows them only if needed; `clip` clips without creating a scroll container. Two side effects matter. An element with any `overflow` other than `visible` becomes a **scroll container**, and it clips its absolutely positioned descendants, so a dropdown or tooltip inside such a card is cut off at the card\'s edge. And if you set `overflow-x: hidden` while leaving `overflow-y` as `visible`, the browser computes the `y` value to `auto`, so you get a stray vertical scrollbar.',
        'Both effects explain why **`position: sticky` fails** so often. A sticky element sticks relative to its **nearest ancestor scroll container**, so if any ancestor between it and the page has `overflow: hidden`, `auto` or `scroll`, the element tries to stick inside that box, which usually never scrolls, and appears not to work. The other common causes are a missing threshold (`top: 0` is required), a parent that is exactly as tall as the sticky element (it can only move within its parent, so there is nowhere to go), and an ancestor with a `height` that clips the flow. The remedy is to find the ancestor with `overflow` and either remove it or use `overflow: clip`, which clips without becoming a scroll container.',
        'Clipping also hits tooltips and menus. Do not fight it with huge offsets: move the floating element out of the clipped subtree (a portal), use the top layer through `popover`, or use **anchor positioning** (`anchor-name` and `position-anchor`) in browsers that support it, so the floating element is placed against its trigger without living inside it. For truncating text, use `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` on a single line, or `line-clamp` for several lines. Keep the scroll position of a long list in a scroll container with a defined height and `overscroll-behavior: contain` so a scrolling modal does not also scroll the page behind it.',
      ],
      code: [
        {
          lang: 'css',
          file: 'sticky-overflow.css',
          code: `/* Sticky table header that actually sticks */
.table-wrap { max-height: 60vh; overflow: auto; }   /* this is the scroll container */
.table-wrap thead th {
  position: sticky;
  top: 0;                    /* required threshold, measured from the scroll container */
  background: var(--bg);     /* opaque, or rows show through */
  z-index: 1;                /* keep it above the cells it scrolls over */
}

/* Why a page-level sticky header breaks */
.layout { overflow-x: hidden; }          /* BAD: now .layout is the scroll container... */
.layout .site-header { position: sticky; top: 0; }  /* ...and the header sticks inside it, not the page */

/* Better: clip without creating a scroll container */
.layout { overflow-x: clip; }

/* One-line truncation */
.title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`,
        },
      ],
    },
    {
      heading: '::before and ::after: generated content',
      paragraphs: [
        'A **pseudo-element** is a box that CSS creates for you, with no HTML behind it. `::before` and `::after` insert a box as the first or last child of an element, and they only exist if you give them a **`content`** property, even an empty one (`content: ""`). They are **inline** by default, so for a decorative shape you will normally set `display: block` or `inline-block`, a size, and a background. Because they live inside the element, they cannot be applied to **replaced elements** such as `<img>` and `<input>`, which have no children. Wrap the image in a container and put the pseudo-element on that.',
        'Typical uses are decoration that does not deserve an element: an overlay gradient over an image (`position: absolute; inset: 0` on a `position: relative` parent), a custom bullet or checkbox mark, a required-field asterisk, a tooltip arrow, or an expanded **hit area** (a `::after` with negative `inset` makes a small button easier to tap without changing its look). Others of the same family are worth knowing: `::marker` for list bullets, `::placeholder` for input hints, `::selection` for highlighted text, and `::first-line` and `::first-letter` for typographic effects.',
        'The accessibility rule is simple: **generated content must be decoration, not information.** The text in `content` is exposed to assistive technology in most browsers, cannot be selected, searched or translated reliably, and is invisible to anything that reads the HTML. Do not put a price, a warning or a label in `content`. If the text is purely decorative, you can give it an empty alternative with `content: "" / ""` so it is not announced. Use real elements for anything a user needs to know, and keep pseudo-elements for what the page would still make sense without.',
      ],
      code: [
        {
          lang: 'css',
          file: 'pseudo.css',
          code: `/* Darkening overlay on an image card, with no extra markup */
.hero { position: relative; }
.hero::after {
  content: "";                    /* required, or nothing renders */
  position: absolute;
  inset: 0;                       /* cover the whole parent */
  background: linear-gradient(transparent 40%, rgb(0 0 0 / 0.6));
  pointer-events: none;           /* clicks pass through to the card */
}
.hero > .caption { position: relative; }   /* keep the text above the overlay */

/* Bigger tap target without a bigger button */
.icon-button { position: relative; }
.icon-button::after { content: ""; position: absolute; inset: -0.5rem; }

/* Required marker: decoration only. The input itself carries required. */
label.required::after { content: " *"; color: crimson; }`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Generated content is not content',
        body: 'Screen readers may read `content` text, but it cannot be copied, searched or localised, and it is lost in reader modes. Never carry meaning in it. Put real information in the HTML.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Josh Comeau\'s [What The Heck, z-index??](https://www.joshwcomeau.com/css/stacking-contexts/) is the best visual explanation of stacking contexts. MDN has the exact rules in [Stacking context](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Stacking_context) and [Understanding z-index](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index), and [web.dev\'s Learn CSS](https://web.dev/learn/css) has chapters on position, overflow and pseudo-elements. For overlays, read the MDN pages on the [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) and [`<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog).',
      ],
    },
  ],
  takeaways: [
    '`position` other than `static` unlocks `inset` and `z-index`; `absolute` is placed against the nearest positioned ancestor, `fixed` against the viewport.',
    'A `transform`, `filter` or `contain: paint` on an ancestor changes the containing block of fixed and absolute descendants.',
    '`z-index` only competes inside one stacking context; `opacity`, `transform`, `isolation` and others create contexts.',
    'Fix stacking bugs by finding the context that traps the element, not by raising the number. Use `isolation: isolate` and a token scale.',
    'Sticky needs a threshold and sticks inside the nearest scroll container, so an ancestor with `overflow` breaks it.',
    '`::before` and `::after` need `content`, are inline by default, and must only carry decoration.',
  ],
  recall: [
    {
      prompt: 'What does an absolutely positioned element position itself against?',
      answer: 'Its containing block: the padding box of the nearest ancestor that is not `position: static` (or one with a transform, filter or contain: paint). If there is none, the initial containing block.',
    },
    {
      prompt: 'Why can `z-index: 9999` fail to put an element on top?',
      answer: 'z-index only compares elements within the same stacking context. If an ancestor created a context (transform, opacity below 1, filter, isolation, position with z-index) that ranks below another element, nothing inside it can rise above that element.',
    },
    {
      prompt: 'Name three things, other than position with a z-index, that create a stacking context.',
      answer: '`opacity` below 1, `transform` (or `filter`, `perspective`, `clip-path`), `isolation: isolate`, `will-change` for those properties, `contain: paint`, and flex or grid items with a z-index.',
    },
    {
      prompt: 'Why does `position: sticky` often not stick?',
      answer: 'No threshold such as `top: 0`; an ancestor with `overflow` hidden, auto or scroll became the scroll container; or the parent is no taller than the element so it has no room to move.',
    },
    {
      prompt: 'What must you remember when using `::before` and `::after`?',
      answer: 'They need a `content` value to render, they are inline by default, they cannot go on replaced elements like `img`, and they must not hold information users need.',
    },
  ],
  exercises: [
    {
      title: 'Fix three layout bugs',
      prompt:
        'The starter has three bugs. (1) A "New" badge should sit in the top-right corner of its card but appears at the top-right of the page. (2) A table header has `position: sticky; top: 0` inside a wrapper that has `overflow-x: hidden`, and it never sticks to the page. (3) A dropdown in a header with `transform: translateY(0)` is hidden behind `main { position: relative; z-index: 1 }`. Fix each with the smallest change, and say which concept each one illustrates.',
      starter: {
        lang: 'css',
        file: 'bugs.css',
        code: `/* 1 */ .badge { position: absolute; top: 0.5rem; right: 0.5rem; }
/* 2 */ .page-wrap { overflow-x: hidden; }
        thead th { position: sticky; top: 0; }
/* 3 */ header { transform: translateY(0); }
        .dropdown { position: absolute; z-index: 9999; }
        main { position: relative; z-index: 1; }`,
      },
      hints: [
        'For the badge, ask which ancestor the offsets are measured from, and what that ancestor needs.',
        'Overflow other than visible makes the element the scroll container that sticky attaches to. Is there a value that clips without doing that?',
        'The dropdown is correct inside the header. The question is where the header ranks against main.',
      ],
      solution: [
        {
          lang: 'css',
          file: 'bugs.css',
          code: `/* 1: give the badge a positioned ancestor */
.card { position: relative; }

/* 2: clip without creating a scroll container */
.page-wrap { overflow-x: clip; }

/* 3: rank the whole header context above main (or drop the transform) */
header { transform: translateY(0); position: relative; z-index: 2; }`,
        },
      ],
      explanation:
        'Bug 1 is the containing block (absolute needs a positioned ancestor). Bug 2 is the scroll container (overflow: hidden made it the sticky reference; clip does not). Bug 3 is the stacking context (the header\'s transform created one, so only the header\'s own z-index matters against main).',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that reproduces and then fixes all three bugs, with DevTools showing why each happened.',
    minutes: 30,
    steps: [
      'Build the starter from the exercise: a card with a badge, a table inside an `overflow-x: hidden` wrapper, and a header with a transform and dropdown above a `main` with `z-index: 1`. Confirm all three bugs appear.',
      'For each bug, use DevTools to find the cause: the computed `position` of ancestors for the badge, the first ancestor with a non-visible `overflow` for sticky, and the first ancestor with a transform for the dropdown. Write the ancestor\'s selector next to each.',
      'Fix each with the smallest change, then replace the dropdown with a `popover` element and confirm it now ignores the header\'s context completely.',
      'Add a `::after` gradient overlay to an image card, then add a `::after` that expands a small button\'s tap area by 8px on each side and check it in the Elements panel.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Where is the badge drawn, assuming `.card` is not positioned and has no transform?',
      [
        'In the top-right corner of the page (the initial containing block)',
        'In the top-right corner of the card, because it is its direct parent',
        'It is not drawn, because position: absolute needs a z-index',
        'At the top-right of its normal-flow position inside the card',
      ],
      0,
      'Absolute positioning uses the nearest positioned ancestor. With none, it falls back to the initial containing block, so the badge goes to the top-right of the page. Adding `position: relative` to the card fixes it.',
      `.card { padding: 1rem; }\n.card .badge {\n  position: absolute;\n  top: 0;\n  right: 0;\n}`,
    ),
    q(
      'Spot the bug',
      'The dropdown has `z-index: 9999` but still renders behind the section below the header. What is the most likely cause?',
      [
        'An ancestor created a stacking context that ranks below the section',
        'z-index only accepts values below 1000 in modern browsers',
        'The dropdown needs `position: static` for z-index to work',
        'A positioned element can never overlap its parent element',
      ],
      0,
      'z-index is only compared inside one stacking context. If the header (via transform, opacity, filter or similar) is its own context ranked below the section, nothing inside it can rise above that section.',
      `header { transform: translateY(0); }\n.dropdown { position: absolute; z-index: 9999; }\nmain { position: relative; z-index: 1; }`,
    ),
    q(
      undefined,
      'Which of these does NOT create a new stacking context?',
      [
        'color: red on an element',
        'opacity: 0.99 on an element',
        'isolation: isolate on an element',
        'transform: scale(1) on an element',
      ],
      0,
      'Color has no effect on layering. Opacity below 1, a transform of any kind (even scale(1)) and isolation: isolate all create a stacking context.',
    ),
    q(
      'Fill the blank',
      'A sticky table header never sticks. Which change makes it stick against the page without breaking the layout?',
      [
        'Change the ancestor\'s overflow-x: hidden to overflow-x: clip',
        'Raise the z-index of the header to a very large number',
        'Change the header to position: absolute and top: 0',
        'Add a top margin to the th elements of the table',
      ],
      0,
      '`overflow: hidden` turns the wrapper into the scroll container that sticky attaches to. `overflow: clip` clips without creating a scroll container, so the header sticks to the page again.',
      `.page-wrap { overflow-x: hidden; }\nthead th { position: sticky; top: 0; }`,
    ),
    q(
      undefined,
      'You write `.hero::after { position: absolute; inset: 0; background: rgb(0 0 0 / 0.5); }` and nothing appears. What is missing?',
      [
        'The content property, even if set to an empty string',
        'A z-index of at least 1 on the pseudo-element',
        'The pseudo-element must be written with one colon',
        'A display: flex declaration on the parent hero element',
      ],
      0,
      'A pseudo-element is only generated when it has a `content` value. `content: ""` is enough. (The parent also needs `position: relative` to contain it.)',
    ),
    q(
      'Which is better',
      'You need a visible "Sale" label on a product card that every customer must be able to read. Which approach is best?',
      [
        'A real element such as a span, styled with CSS',
        'The text in a ::before content value on the card',
        'A background image of the word, applied to the card',
        'A title attribute, shown as a tooltip when hovering',
      ],
      0,
      'Generated content and background images cannot be reliably read, copied, searched or translated. Anything users must know belongs in real HTML.',
    ),
  ],
};
