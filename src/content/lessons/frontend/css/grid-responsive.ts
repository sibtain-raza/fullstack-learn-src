import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const gridResponsive: LessonSource = {
  id: 'css-grid-responsive',
  title: 'Grid and responsive design',
  level: 'Intermediate',
  summary:
    'Two-dimensional layout with CSS grid, the `repeat(auto-fit, minmax())` pattern that needs no media queries, and the mobile-first, container-aware approach that makes one design work on any screen.',
  objectives: [
    'Define grids with `fr` units, `repeat`, `minmax` and `gap`, and place items by line or area',
    'Build a responsive card grid that needs no breakpoints',
    'Choose between media queries and container queries, and design mobile-first',
  ],
  sections: [
    {
      heading: 'Grid: rows and columns together',
      paragraphs: [
        'Where flexbox lays things out in one direction, **CSS grid** defines rows and columns and places items into the cells. Set `display: grid` on a container and describe its columns with `grid-template-columns`. The unit that makes grid pleasant is **`fr`**, a fraction of the free space: `grid-template-columns: 1fr 2fr 1fr` makes three columns where the middle one is twice as wide as each side, whatever the container width. Mix units freely: `240px 1fr` is a fixed sidebar and a flexible main area. Use `gap` for the space between rows and columns.',
        'Writing the same track many times is tedious, so there is `repeat(3, 1fr)`, three equal columns. The function **`minmax(min, max)`** sets a range for a track, and `minmax(0, 1fr)` is a useful guard that lets a column shrink below its content, the grid equivalent of `min-width: 0`. Rows are usually implicit: if you only define columns, the grid creates as many rows as needed, sized by their content, and `grid-auto-rows` lets you control them.',
        'Items normally fill cells in order, but you can place them. `grid-column: 1 / 3` starts at line 1 and ends at line 3, covering two columns, and `grid-column: span 2` says "take two columns" wherever you land. For page layouts, **named areas** are readable: define `grid-template-areas` as a picture of the layout in strings, and assign each item with `grid-area`. Alignment works along both axes with `justify-items`, `align-items`, and `place-items: center` as the shorthand.',
      ],
      code: [
        {
          lang: 'css',
          file: 'grid.css',
          code: `.page {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);   /* fixed sidebar, flexible main */
  grid-template-areas:
    "header header"
    "sidebar main"
    "footer footer";
  gap: 1rem;
  min-height: 100dvh;
  grid-template-rows: auto 1fr auto;             /* header and footer fit, main takes the rest */
}
.page > header { grid-area: header; }
.page > aside  { grid-area: sidebar; }
.page > main   { grid-area: main; }
.page > footer { grid-area: footer; }

.feature { grid-column: span 2; }                /* this card is twice as wide */

.centered { display: grid; place-items: center; }   /* centre a child both ways */`,
        },
      ],
    },
    {
      heading: 'The grid that needs no breakpoints',
      paragraphs: [
        'The most useful single line in CSS layout is `grid-template-columns: repeat(auto-fit, minmax(220px, 1fr))`. It says: make as many columns as fit, each at least 220px wide, and share any leftover space equally between them. On a wide screen you get four or five columns; on a phone, one. No media query is involved, because the browser works out the column count from the available width. This **intrinsic** approach is more robust than listing breakpoints, since it adapts to any container width and not only the ones you thought of.',
        '`auto-fit` and `auto-fill` differ only when there are fewer items than columns. `auto-fill` keeps the empty columns, so items stay at their minimum size, while `auto-fit` collapses the empty ones and lets the existing items stretch. For a card grid you usually want `auto-fit`. Add `minmax(min(220px, 100%), 1fr)` if the container could be narrower than 220px, so that the grid never overflows a very small screen.',
      ],
      walkthrough: {
        title: 'How the auto-fit grid reflows',
        steps: [
          'The rule is `repeat(auto-fit, minmax(200px, 1fr))` with `gap: 0` and six cards. The container is 650px wide.',
          'The browser checks how many 200px minimum columns fit in 650px: 650 / 200 = 3.25, so three columns.',
          'It gives each of the three columns an equal share of the 650px: about 216px. The six cards form two rows of three.',
          'The window shrinks to 450px. Now only two 200px columns fit (450 / 200 = 2.25), so the cards become three rows of two, each about 225px wide.',
          'At 300px only one column fits, and the cards stack in a single column of 300px.',
          'No code ran and no breakpoint was written: the same declaration produced all three layouts.',
        ],
      },
      code: [
        {
          lang: 'css',
          file: 'cards.css',
          code: `.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 1rem;
}`,
        },
      ],
    },
    {
      heading: 'Responsive design, mobile first',
      paragraphs: [
        'Responsive design means one page that works from a small phone to a wide monitor. It has three ingredients. First, the **viewport meta tag**, `<meta name="viewport" content="width=device-width, initial-scale=1">`, without which phones pretend to be 980px wide and shrink the page. Second, **flexible layout**: percentages, `fr`, `minmax`, `max-width` and wrapping, not fixed pixel widths. A single element with `width: 1200px` is enough to make a phone page scroll sideways. Third, **media queries**, for the places where the layout needs to change.',
        'Write them **mobile first**: start with the layout for the narrowest screen as the default styles, and add `@media (min-width: 40rem) { ... }` for larger ones. The base CSS is then simple and the extra rules only add. Choose breakpoints where your content breaks, not at the sizes of popular devices, and use `em` or `rem` units in queries so that they respect a user who has increased their text size.',
        'Media queries ask about the **viewport**, which is the wrong question for a reusable component. A card does not know whether it sits in a wide main area or a narrow sidebar. **Container queries** answer this: mark a parent with `container-type: inline-size`, then write `@container (min-width: 30rem) { ... }` so that the component responds to the space it is given. This is how design-system components stay layout-independent. Also respect user preferences with `@media (prefers-reduced-motion: reduce)` to calm animation and `(prefers-color-scheme: dark)` for dark mode.',
      ],
      code: [
        {
          lang: 'css',
          file: 'responsive.css',
          code: `/* Mobile first: the default is a single column */
.layout { display: grid; gap: 1rem; }

@media (min-width: 48rem) {                /* then add columns for wider screens */
  .layout { grid-template-columns: 240px minmax(0, 1fr); }
}

/* A component that responds to its container, not the viewport */
.card-wrap { container-type: inline-size; }
.card { display: grid; gap: 0.5rem; }
@container (min-width: 28rem) {
  .card { grid-template-columns: 8rem 1fr; }   /* image beside text when there is room */
}

img { max-width: 100%; height: auto; }          /* images never overflow their container */

@media (prefers-reduced-motion: reduce) {
  * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Test the extremes, then the in-between',
        body: 'Use the device toolbar in DevTools at 320px and at a very wide size, then drag the width slowly through everything in between. Also zoom the page to 200% and increase the text size: layouts that fail there fail real users.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The web.dev course covers [grid](https://web.dev/learn/css/grid) and [container queries](https://web.dev/learn/css/container-queries), and its [responsive design course](https://web.dev/learn/design) covers the rest. MDN has a [grid guide](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Grids) and a reference for [container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), and [A Complete Guide to Grid](https://css-tricks.com/snippets/css/complete-guide-grid/) is the standard visual cheat sheet. [Modern CSS Solutions](https://moderncss.dev/) has current patterns.',
      ],
    },
  ],
  takeaways: [
    'Grid defines rows and columns; `fr` shares free space and `gap` spaces tracks.',
    '`repeat(auto-fit, minmax(220px, 1fr))` makes a breakpoint-free responsive grid.',
    '`grid-template-areas` makes page layouts readable.',
    'Include the viewport meta tag and avoid fixed pixel widths.',
    'Write media queries mobile first with `min-width`, in `rem` or `em`.',
    'Use container queries for reusable components, and respect user preferences.',
  ],
  recall: [
    {
      prompt: 'What does the `fr` unit mean?',
      answer: 'A fraction of the free space in the grid container, shared among the tracks that use it in proportion to their numbers.',
    },
    {
      prompt: 'What does `repeat(auto-fit, minmax(220px, 1fr))` do?',
      answer: 'It creates as many columns as fit with a minimum of 220px each and shares the leftover space equally, so the column count adapts without media queries.',
    },
    {
      prompt: 'Why write media queries mobile first?',
      answer: 'The base styles are the simple narrow layout, and larger-screen rules only add to them with `min-width`, which keeps the CSS small and predictable.',
    },
    {
      prompt: 'When are container queries better than media queries?',
      answer: 'For reusable components, which should respond to the space their container gives them, not to the viewport width.',
    },
  ],
  exercises: [
    {
      title: 'Build a responsive page without a framework',
      prompt:
        'Write the CSS for a page with a header, a sidebar, a main area and a footer using `grid-template-areas`, where the sidebar sits above the main area on screens narrower than 48rem. Inside the main area, add a card grid that never needs a breakpoint, and make one card span two columns when there is room.',
      starter: {
        lang: 'css',
        file: 'exercise.css',
        code: `/* <div class="page"><header/><aside/><main><ul class="cards"><li class="feature"/>...</ul></main><footer/></div> */`,
      },
      hints: [
        'Mobile first: define a single-column area layout first and add a second column in a min-width query.',
        'The card grid needs repeat with auto-fit and minmax.',
        'Spanning two columns when there is room can be done with a container query, or by span 2 inside a min-width media query.',
      ],
      solution: [
        {
          lang: 'css',
          file: 'exercise.css',
          code: `* { box-sizing: border-box; }
.page {
  display: grid;
  gap: 1rem;
  grid-template-areas: "header" "sidebar" "main" "footer";   /* one column by default */
}
.page > header { grid-area: header; }
.page > aside  { grid-area: sidebar; }
.page > main   { grid-area: main; min-width: 0; }
.page > footer { grid-area: footer; }

@media (min-width: 48rem) {
  .page {
    grid-template-columns: 240px minmax(0, 1fr);
    grid-template-areas: "header header" "sidebar main" "footer footer";
  }
}

.cards { display: grid; gap: 1rem; list-style: none; padding: 0;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); }
main { container-type: inline-size; }
@container (min-width: 40rem) { .feature { grid-column: span 2; } }`,
        },
      ],
      explanation:
        'The area layout starts as a single column and gains a sidebar from 48rem. The card grid adapts by itself, and a container query lets the featured card widen only when its container has room.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A fully responsive page layout with a breakpoint-free card grid, tested at 320px, 768px and 1440px and at 200% zoom.',
    minutes: 40,
    steps: [
      'Build the page layout from the exercise. Open the DevTools grid overlay and screenshot the grid lines at two widths.',
      'Add six cards to the grid and step the window width from 1200px down to 320px. Count the columns at each step and compare with your prediction.',
      'Put the same card component in the main area and in the narrow sidebar, and use a container query so that its layout differs between the two places without any viewport query.',
      'Add the viewport meta tag, then deliberately add an element with `width: 900px` and see the horizontal scrollbar on a 375px viewport. Fix it, and test at 200% zoom with a larger default font.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The container is 800px wide with no gap. How wide, in pixels, is the middle column?',
      ['400', '200', '267', '800'],
      0,
      'The `fr` units divide the width in proportion 1:2:1, which is 200, 400 and 200 pixels.',
      `.grid {\n  display: grid;\n  grid-template-columns: 1fr 2fr 1fr;\n}`,
    ),
    q(
      'Predict the output',
      'The container is 650px wide with no gap. How many columns does the grid make?',
      ['3', '2', '4', '6'],
      0,
      'The browser fits as many 200px minimum columns as possible. 650 divided by 200 is 3.25, so three columns, each sharing the leftover space.',
      `.cards {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));\n}`,
    ),
    q(
      undefined,
      'Which approach to media queries is recommended for responsive CSS?',
      [
        'Mobile first, adding rules with min-width',
        'Desktop first, using max-width only',
        'One query for every device model',
        'Fixed widths with no queries',
      ],
      0,
      'Starting from the narrow layout keeps the base styles simple, and `min-width` queries add complexity only where there is room for it.',
    ),
    q(
      undefined,
      'A reusable card should switch to a side-by-side layout when its own container is wide. What do you use?',
      [
        'A container query',
        'A media query on the viewport',
        'A fixed pixel width',
        'The float property',
      ],
      0,
      'Container queries respond to the size of the nearest container, so the same component adapts in a wide main area and in a narrow sidebar.',
    ),
    q(
      'Spot the bug',
      'On a 375px phone the page scrolls sideways. What is the likely cause?',
      [
        'A fixed width wider than the screen',
        'The viewport meta tag is present in the head',
        'The grid uses the gap property',
        'The font size is in rem units',
      ],
      0,
      'A fixed `width: 900px` is wider than the viewport, so the page overflows horizontally. Use `max-width: 100%` or flexible units instead.',
      `.banner { width: 900px; }`,
    ),
    q(
      'Which is better',
      'You need columns that are at least 220px wide and fill the row, with no breakpoints. Which value fits?',
      [
        'repeat(auto-fit, minmax(220px, 1fr))',
        'repeat(3, 220px)',
        '1fr 1fr 1fr',
        'repeat(auto-fill, 220px)',
      ],
      0,
      'Auto-fit with `minmax` chooses the column count from the available width and stretches the columns to fill the row. The fixed options do not adapt.',
    ),
  ],
};
