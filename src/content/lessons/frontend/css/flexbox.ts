import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const flexbox: LessonSource = {
  id: 'css-flexbox',
  title: 'Flexbox: one-dimensional layout',
  level: 'Intermediate',
  summary:
    'The main and cross axes, how a flex container shares out space between its items, the properties that control it, and the two or three traps (overflow, `min-width`, the wrong axis) that cause most flexbox bugs.',
  objectives: [
    'Describe a flex layout in terms of the main axis and the cross axis',
    'Predict how `flex-grow`, `flex-shrink` and `flex-basis` divide space',
    'Build common patterns: navigation bars, centred content, sticky footers and wrapping card rows',
  ],
  sections: [
    {
      heading: 'Two axes and a container',
      paragraphs: [
        'Flexbox lays out items along **one** direction at a time. Set `display: flex` on a parent and its direct children become **flex items** that sit in a row by default. The row is the **main axis**, and the direction across it is the **cross axis**. Every flexbox property is defined in terms of these two axes, not in terms of left, right, top and bottom, which is why changing `flex-direction` to `column` swaps them and changes what the other properties do.',
        'Four container properties cover most layouts. **`flex-direction`** picks the main axis: `row` (the default) or `column`. **`justify-content`** distributes items along the main axis: `flex-start`, `center`, `flex-end`, `space-between`, `space-around`, `space-evenly`. **`align-items`** aligns items on the cross axis: `stretch` (the default, which makes items as tall as the row), `center`, `flex-start`, `flex-end`, `baseline`. **`flex-wrap`** lets items move onto a new line when they run out of room, instead of shrinking. Use **`gap`** for spacing between items, not margins: it adds space only between items and is much easier to maintain.',
        'Centring content, long considered awkward in CSS, is now two lines: `display: flex; justify-content: center; align-items: center;` centres a child both ways in its parent. If a column container does not centre horizontally, remember that in a column the axes have swapped, so `align-items` is the one that controls horizontal position.',
      ],
      code: [
        {
          lang: 'css',
          file: 'flex.css',
          code: `.toolbar {
  display: flex;
  align-items: center;             /* cross axis: vertical middle in a row */
  justify-content: space-between;  /* main axis: logo left, actions right */
  gap: 1rem;                       /* space between items, not margins */
}

.center-me {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100dvh;              /* give the cross axis some height to centre in */
}

.stack {
  display: flex;
  flex-direction: column;          /* axes swap: align-items is now horizontal */
  gap: 0.75rem;
}

.cards {
  display: flex;
  flex-wrap: wrap;                 /* wrap to new lines instead of squeezing */
  gap: 1rem;
}`,
        },
      ],
    },
    {
      heading: 'How items share space',
      paragraphs: [
        'Each item has three sizing properties, usually written together as the shorthand **`flex`**. **`flex-basis`** is the item\'s starting size along the main axis, before any sharing. **`flex-grow`** says how much of the **leftover** space the item takes when there is room, as a share of the total of all items\' growth values. **`flex-shrink`** says how much it gives up when there is **not enough** room. The defaults are `0 1 auto`: do not grow, shrink if needed, start from the content or width size.',
        'The shorthand values worth memorising are `flex: 1`, which means `1 1 0%` and makes items share the row equally ignoring their content size; `flex: none`, for items that must keep their size; and `flex: 0 0 200px`, a fixed-width item. A classic layout is a fixed sidebar with a main area that takes the rest: give the sidebar `flex: 0 0 240px` and the main area `flex: 1`. The item property **`align-self`** overrides the container\'s `align-items` for one item, `order` changes visual order (which can confuse keyboard users, since tab order does not follow it), and an auto margin such as `margin-left: auto` absorbs all the free space and pushes an item to the far end.',
      ],
      walkthrough: {
        title: 'How three `flex: 1` items fill a 600px row',
        steps: [
          'The container is 600px wide with `gap: 0`. There are three items, each set to `flex: 1`, which means grow 1, shrink 1, basis 0.',
          'The browser starts from the bases: 0 + 0 + 0 = 0px used, so all 600px is free space.',
          'It adds up the grow factors: 1 + 1 + 1 = 3. Each item receives a share of 1 out of 3 of the free space.',
          'Each item gets 600 / 3 = 200px, so the three items are exactly equal, regardless of their content.',
          'If the first item were `flex: 2`, the total would be 4, and the widths would be 300, 150 and 150.',
          'If the items had `flex: 1 1 auto` instead, their content widths would be added first, and only the leftover would be shared, so the result would be uneven.',
        ],
      },
      code: [
        {
          lang: 'css',
          file: 'items.css',
          code: `.layout { display: flex; gap: 1.5rem; }
.sidebar { flex: 0 0 240px; }     /* fixed width, never grows or shrinks */
.main    { flex: 1; min-width: 0; }  /* takes the rest; min-width: 0 lets it shrink below content */

.row > * { flex: 1; }             /* equal columns */
.push-right { margin-left: auto; } /* absorbs free space: item moves to the far end */`,
        },
      ],
    },
    {
      heading: 'The traps',
      paragraphs: [
        'Three problems account for most flexbox bugs. First, **overflowing content**. A flex item will not shrink below its minimum content size, so a long unbroken word, URL or wide image can push the item past its container. The fix is `min-width: 0` on the item (and `overflow: hidden` or `overflow-wrap: anywhere` on the text), which allows it to shrink. The same applies vertically with `min-height: 0` in a column.',
        'Second, **the wrong axis**. If `justify-content` appears to do nothing, check that `flex-direction` is what you think, and that the container has extra space along that axis to distribute: `justify-content: center` on a container that is exactly as wide as its content has no visible effect. Third, **the stretch default**. Items stretch to the full cross-axis size, so a card in a row grows to match the tallest sibling, which is usually good, and surprising when an image distorts. Set `align-items: flex-start` or `align-self` when you do not want it.',
        'Flexbox is the right tool when you lay things out in **one direction** and let the content decide the sizes: toolbars, button groups, form rows, a media object, centring. When you need to align items in **rows and columns at once**, such as a gallery or page layout, use grid instead, which the next lesson covers. Mixing them is normal: grid for the page, flex inside the components.',
      ],
      callout: {
        tone: 'warn',
        title: 'order changes sight, not focus',
        body: 'Reordering items with `order` or `flex-direction: row-reverse` changes what you see but not the DOM order, so Tab and screen readers still follow the source. Keep the source order logical, and avoid visual reordering of interactive items.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [web.dev flexbox chapter](https://web.dev/learn/css/flexbox) and the [MDN flexbox guide](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Flexbox) walk through each property, and [A Complete Guide to Flexbox](https://css-tricks.com/snippets/css/a-guide-to-flexbox/) is the standard visual reference. Practise with [Modern CSS Solutions](https://moderncss.dev/) and the layout articles by [Josh Comeau](https://www.joshwcomeau.com/css/).',
      ],
    },
  ],
  takeaways: [
    'Flexbox lays out along one main axis; the cross axis runs across it.',
    '`justify-content` distributes along the main axis, `align-items` along the cross axis.',
    'Use `gap` for spacing, and `flex-wrap` to let items move to a new line.',
    '`flex: 1` shares leftover space equally; `flex: 0 0 240px` is a fixed item.',
    'Add `min-width: 0` to fix items that overflow because of long content.',
    'Use flex for one-dimensional layout and grid for rows and columns together.',
  ],
  recall: [
    {
      prompt: 'What are the main axis and the cross axis?',
      answer: 'The main axis is the direction items are laid out (row by default). The cross axis runs perpendicular to it. `flex-direction` swaps them.',
    },
    {
      prompt: 'What does `flex: 1` mean?',
      answer: 'Grow 1, shrink 1, basis 0: every item with it shares the free space equally, ignoring content size.',
    },
    {
      prompt: 'Why does a long URL push a flex item out of its container, and how do you fix it?',
      answer: 'A flex item will not shrink below its minimum content size. Set `min-width: 0` on the item (and allow the text to wrap or clip).',
    },
    {
      prompt: 'When would you choose grid over flexbox?',
      answer: 'When you need to align items in both rows and columns at once, such as a gallery or whole-page layout.',
    },
  ],
  exercises: [
    {
      title: 'Build three common layouts',
      prompt:
        'Write the CSS for: (1) a header with a logo on the left and three links and a button on the right, vertically centred; (2) a page with a fixed 240px sidebar and a main area that takes the rest and does not overflow when it contains a very long URL; (3) a row of cards that wraps onto new lines, with each card at least 200px wide and the cards on the last line not stretching oddly.',
      starter: {
        lang: 'css',
        file: 'exercise.css',
        code: `/* 1. header: <header><a class="logo">Shop</a><nav>...</nav><button>Sign in</button></header> */

/* 2. <div class="layout"><aside>...</aside><main>very long https://... url</main></div> */

/* 3. <ul class="cards"><li>...</li> ... </ul> */`,
      },
      hints: [
        'For the header, think about which item should absorb the free space, and use margin auto.',
        'For the main area, remember the minimum content size problem.',
        'For the cards, wrap and give each a flex basis, with a growth of 0 so that the last row does not stretch.',
      ],
      solution: [
        {
          lang: 'css',
          file: 'exercise.css',
          code: `/* 1 */
header { display: flex; align-items: center; gap: 1rem; }
header nav { margin-left: auto; display: flex; gap: 1rem; }   /* pushes nav and button right */

/* 2 */
.layout { display: flex; gap: 1.5rem; }
.layout aside { flex: 0 0 240px; }
.layout main { flex: 1; min-width: 0; overflow-wrap: anywhere; }

/* 3 */
.cards { display: flex; flex-wrap: wrap; gap: 1rem; list-style: none; padding: 0; }
.cards li { flex: 0 1 200px; }       /* basis 200px, may shrink, never grows: last row stays neat */`,
        },
      ],
      explanation:
        'An auto margin takes the free space for the header, min-width: 0 lets the main area shrink instead of overflowing, and a growth of 0 keeps the last row of cards at their natural size.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page with a toolbar, a sidebar layout and a wrapping card row, tested at three widths, with the DevTools flex overlay screenshotted for each.',
    minutes: 35,
    steps: [
      'Build the three layouts from the exercise on one page. Turn on the flex overlay in DevTools (the "flex" badge in the Elements panel) and screenshot each container.',
      'Put a 200-character URL in the main area and remove `min-width: 0` to reproduce the overflow. Then restore it and confirm the fix.',
      'Change the card row to `flex: 1 1 200px` and compare the last line with `flex: 0 1 200px`. Write one sentence on which you prefer and why.',
      'Resize the window from 320px to 1200px and note the width where each layout first looks wrong. Fix one problem using `flex-wrap` or a media query.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The container is 600px wide. How wide is each item, in pixels?',
      ['200', '300', '100', '150'],
      0,
      'With `flex: 1` the basis is 0, so all 600px is free and divided by the three equal grow factors, giving 200px each.',
      `.row { display: flex; width: 600px; }\n.row > div { flex: 1; }\n/* three div children */`,
    ),
    q(
      'Predict the output',
      'The container is a column. Which property moves the child to the horizontal centre?',
      ['align-items: center', 'justify-content: center', 'text-align: center only', 'align-content: space-around'],
      0,
      'In a column the main axis is vertical, so `justify-content` controls vertical position and `align-items` controls horizontal position.',
      `.box {\n  display: flex;\n  flex-direction: column;\n  /* which property centres horizontally? */\n}`,
    ),
    q(
      'Spot the bug',
      'A long URL in the main area pushes it past the container on small screens. What is the fix?',
      [
        'Add min-width: 0 to the main item',
        'Add justify-content to the container',
        'Set flex-grow to 0 on the sidebar',
        'Remove display: flex',
      ],
      0,
      'A flex item will not shrink below its content size by default. `min-width: 0` lets it shrink, and wrapping or clipping the text then keeps it inside.',
      `.layout { display: flex; }\n.sidebar { flex: 0 0 240px; }\n.main { flex: 1; }   /* contains a very long unbroken URL */`,
    ),
    q(
      undefined,
      'You want space between flex items without adding margins to each one. Which property do you use?',
      ['gap', 'padding on the container', 'justify-items', 'align-content'],
      0,
      '`gap` adds space only between items and works along both axes, so it needs no first-child or last-child exceptions like margins do.',
    ),
    q(
      undefined,
      'Which shorthand makes an item keep a fixed 240px width and never grow or shrink?',
      ['flex: 0 0 240px', 'flex: 1', 'flex: 240', 'flex: auto'],
      0,
      'The values are grow, shrink and basis. Setting both factors to 0 with a basis of 240px fixes the width. `flex: 1` would let it grow.',
    ),
    q(
      'Which is better',
      'You are building a photo gallery that must align in both rows and columns. Which layout tool fits best?',
      ['CSS grid', 'Flexbox with fixed widths', 'Floats', 'Inline-block elements'],
      0,
      'Grid controls rows and columns together, while flexbox lays out in a single direction and needs workarounds to align across lines.',
    ),
  ],
};
