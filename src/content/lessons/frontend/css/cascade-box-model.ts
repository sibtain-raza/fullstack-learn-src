import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const cascadeBoxModel: LessonSource = {
  id: 'css-cascade-box-model',
  title: 'The cascade, specificity and the box model',
  level: 'Intermediate',
  summary:
    'How the browser decides which of several conflicting rules wins, which properties pass down to children, how every element is sized as a box, and the habits that keep a stylesheet predictable as it grows.',
  objectives: [
    'Predict which declaration wins using origin, importance, specificity and source order',
    'Explain inheritance, relative units and why `box-sizing: border-box` is the default you want',
    'Write selectors that stay low in specificity and avoid `!important`',
  ],
  sections: [
    {
      heading: 'How a conflict is resolved',
      paragraphs: [
        'Several rules can set the same property on the same element: a browser default, a reset, a component style, a utility class. **The cascade** is the algorithm that picks one winner, and it has a fixed order of questions. First, **origin and importance**: browser styles lose to author styles, and a declaration marked `!important` beats a normal one. Then **cascade layers**, if you use `@layer`, where a later layer beats an earlier one. Then **specificity**: a more specific selector beats a less specific one. And finally **source order**: if everything else is tied, the rule written last wins.',
        'Most day-to-day confusion comes from the last two steps. A rule earlier in the file does not lose because it is earlier; it loses because a **more specific** selector, written anywhere, beat it. Order matters only between rules of equal specificity. When a style "does not apply", open DevTools, select the element and look at the Styles pane: it lists every matching rule in priority order and strikes through the declarations that lost, and the order tells you why.',
        'The design goal for any stylesheet is to keep the answer to "what wins?" boring. The fewer special cases, the easier it is to change a style without breaking a distant page, which matters even more when part of the CSS is generated.',
      ],
    },
    {
      heading: 'Specificity as a score',
      paragraphs: [
        'Specificity is easiest to think of as three numbers, compared left to right. Count the **ID selectors** (`#nav`), then the **classes, attributes and pseudo-classes** (`.menu`, `[type="text"]`, `:hover`), then the **element and pseudo-element selectors** (`a`, `li`, `::before`). A selector `#nav a` scores (1, 0, 1). A selector `.menu .link` scores (0, 2, 0). Compare the first number first: 1 beats 0, so `#nav a` wins even though the other selector has more parts. The numbers do not carry over, so no number of classes beats one ID.',
        'Inline `style` attributes beat all selectors, and `!important` beats inline styles unless the other side also uses it. The universal selector `*` and the combinators `>`, `+` and `~` add nothing. Two newer tools let you control the score on purpose: `:where(...)` always counts as zero, which is ideal for defaults you want to be easy to override, while `:is(...)` and `:not(...)` count as their most specific argument.',
        'The practical rules follow from the score. Style with **classes**, not IDs, so that every rule sits at one low level and source order decides ties. Keep selectors **short and flat**: `.card-title` is better than `main .content .card h2`, which is brittle and hard to override. Avoid `!important` except in a utility class that is meant to always win. And if you find yourself raising specificity to beat a rule, ask whether the other rule is the one to change.',
      ],
      code: [
        {
          lang: 'css',
          file: 'specificity.css',
          code: `/* <nav id="nav" class="menu"><a class="link" href="/">Home</a></nav> */

a { color: gray; }                    /* (0,0,1) */
.link { color: blue; }                /* (0,1,0) beats the element rule */
.menu .link { color: green; }         /* (0,2,0) beats .link */
#nav a { color: red; }                /* (1,0,1) beats all the class rules */

.btn { color: black !important; }     /* wins over the above, except other !important */

:where(.card) h2 { margin: 0; }       /* (0,0,1): the :where adds nothing, easy to override */`,
        },
      ],
      walkthrough: {
        title: 'Which color does the link get?',
        steps: [
          'The browser collects every declaration that matches the link: gray from `a`, blue from `.link`, green from `.menu .link` and red from `#nav a`.',
          'None is `!important` and none is inline, so origin and importance do not decide. There are no layers, so that step is skipped.',
          'It compares specificity. `a` is (0,0,1), `.link` is (0,1,0), `.menu .link` is (0,2,0) and `#nav a` is (1,0,1).',
          'Comparing the first number, only `#nav a` has an ID, so it wins immediately, regardless of the class counts.',
          'Source order is never used, because the specificities are all different. Moving the rules around would change nothing.',
          'DevTools shows red applied and the other three declarations struck through, which is how you confirm it.',
        ],
      },
    },
    {
      heading: 'Inheritance and units',
      paragraphs: [
        'Some properties pass down from parent to child without being set. **Text properties** such as `color`, `font-family`, `font-size`, `line-height` and `text-align` are inherited, which is why setting a font on `body` styles the whole page. **Box properties** such as `margin`, `padding`, `border` and `background` are not, because you rarely want a child to repeat its parent\'s border. The keywords `inherit` (take the parent\'s value), `initial` (the spec default) and `unset` (inherit if the property normally does, otherwise initial) let you control this explicitly, and `currentColor` reuses the current text color, handy for icons and borders.',
        'Units decide how values scale. `px` is fixed and ignores a user\'s font-size preference, so use it for hairlines and borders. **`rem`** is relative to the root font size, which makes layouts respect the user\'s setting, and is the standard for font sizes and spacing. `em` is relative to the element\'s own font size, useful when spacing should scale with the text, such as button padding. `%` is relative to the parent, `vw` and `vh` to the viewport (with `dvh` correcting for mobile browser bars), and `ch` to the width of a zero, useful for readable line lengths such as `max-width: 65ch`. The function `clamp(min, preferred, max)` gives fluid values with limits, as in `font-size: clamp(1rem, 2.5vw, 1.5rem)`.',
      ],
      code: [
        {
          lang: 'css',
          file: 'units.css',
          code: `html { font-size: 100%; }                    /* respect the user setting */
body {
  font-family: system-ui, sans-serif;        /* inherited by everything below */
  line-height: 1.5;
  color: #1a1a1a;
}

.card {
  padding: 1rem;                             /* scales with the root font size */
  border: 1px solid currentColor;            /* a hairline stays 1px */
  max-width: 65ch;                           /* readable line length */
}

h1 { font-size: clamp(1.75rem, 4vw, 3rem); } /* fluid, with limits */

.child { border: inherit; }                  /* borders are not inherited unless asked */`,
        },
      ],
    },
    {
      heading: 'Every element is a box',
      paragraphs: [
        'The browser lays out each element as a rectangular **box** made of four layers, from the inside out: the **content**, the **padding** around it, the **border**, and the **margin** outside the border, which is transparent and separates the box from its neighbours. By default, `width` and `height` set only the content, so adding padding and a border makes the box bigger than the width you wrote. A `width: 200px` box with 20px padding and a 5px border is 250px wide on screen, a source of countless layout bugs.',
        'The fix, now standard practice, is `box-sizing: border-box`, which makes `width` and `height` include the padding and the border, so a 200px box stays 200px. Almost every project starts with a reset: `*, *::before, *::after { box-sizing: border-box; }`. Margins have a quirk too: **vertical margins of adjacent blocks collapse**, so a 20px margin above a block and a 30px margin below the previous one produce a 30px gap, not 50px. They do not collapse inside flex and grid containers, which is one reason those layouts feel more predictable.',
        'How a box flows depends on its `display` value. **Block** elements start on a new line and fill the available width, and respect width, height and vertical margins. **Inline** elements flow within text and ignore width, height and vertical margins. `inline-block` sits in a line but accepts a size. `none` removes the element from the layout, and `flex` and `grid`, covered next, create layout containers for their children. Overflowing content is controlled with `overflow`, where `auto` adds scrollbars only when needed and `hidden` clips.',
      ],
      callout: {
        tone: 'tip',
        title: 'Debug with the box model view',
        body: 'Select an element in DevTools and open the Computed tab, which draws the box model with its margin, border, padding and content sizes. Hover over elements to see their outlines on the page. Most spacing mysteries are answered within a minute.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [web.dev Learn CSS course](https://web.dev/learn/css) has chapters on the cascade, [specificity](https://web.dev/learn/css/specificity), the box model and units. MDN documents the [CSS cascade](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade), [specificity](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Specificity) and the [box model](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_box_model). For modern techniques read [Modern CSS Solutions](https://moderncss.dev/) and the CSS articles by [Josh Comeau](https://www.joshwcomeau.com/css/).',
      ],
    },
  ],
  takeaways: [
    'The cascade decides by origin and importance, then layers, then specificity, then source order.',
    'Specificity is three counts compared left to right: IDs, then classes and attributes, then elements.',
    'Style with flat class selectors and avoid IDs and `!important`.',
    'Text properties inherit; box properties do not.',
    'Use `rem` for type and spacing, `px` for hairlines, `ch` for line length and `clamp()` for fluid sizes.',
    'Set `box-sizing: border-box` everywhere, and remember vertical margins collapse.',
  ],
  recall: [
    {
      prompt: 'In what order does the cascade resolve a conflict?',
      answer: 'Origin and importance, then cascade layers, then specificity, and finally source order as the tie-breaker.',
    },
    {
      prompt: 'How is specificity compared?',
      answer: 'As three counts (IDs, classes and attributes, elements) compared left to right, so one ID beats any number of classes.',
    },
    {
      prompt: 'Which kinds of properties are inherited?',
      answer: 'Text-related ones such as color, font and line-height. Box properties such as margin, padding and border are not.',
    },
    {
      prompt: 'What does `box-sizing: border-box` change?',
      answer: 'The width and height include padding and border, so a box stays the size you set instead of growing.',
    },
  ],
  exercises: [
    {
      title: 'Predict the winner, then simplify',
      prompt:
        'For the HTML and CSS below, write down the final color of the link, the final width of the `.panel` box on screen, and the gap between the two paragraphs. Then rewrite the CSS so that it uses no IDs and no `!important`, yet keeps the same result.',
      starter: {
        lang: 'css',
        file: 'exercise.css',
        code: `/* <div class="panel" id="main"><a class="link" href="/">Go</a></div>
   <p class="a">One</p><p class="b">Two</p> */

.panel { width: 300px; padding: 20px; border: 5px solid; }
a { color: gray; }
.link { color: blue; }
#main a { color: red; }
.link { color: green !important; }

.a { margin-bottom: 20px; }
.b { margin-top: 30px; }`,
      },
      hints: [
        'Without border-box, how wide is a 300px box with 20px padding and a 5px border?',
        'An !important declaration beats a more specific normal one. Which rules are important here?',
        'Vertical margins of adjacent blocks collapse to the larger of the two.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Link color: green. The !important declaration on .link beats the more specific #main a.
Panel width: 350px (300 content + 40 padding + 10 border), since the box is content-box.
Paragraph gap: 30px, because the 20px and 30px margins collapse to the larger one.

Simplified:
  * { box-sizing: border-box; }               /* now the panel is exactly 300px */
  .panel { width: 300px; padding: 20px; border: 5px solid; }
  .link { color: green; }                     /* one class rule, no ids, no !important */
  .a { margin-bottom: 30px; }                 /* say what you mean, no collapsing needed */`,
        },
      ],
      explanation:
        'Each answer follows one rule: importance beats specificity, content-box adds padding and border, and adjacent vertical margins collapse. The rewrite removes the special cases.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page of experiments proving specificity, inheritance, box sizing and margin collapse, each with a screenshot of the DevTools panel that explains it.',
    minutes: 35,
    steps: [
      'Create `cascade.html` with the link example from the lesson. Add the four rules one at a time and note the color after each. Screenshot the Styles pane showing the struck-through declarations.',
      'Build a 200px box with 20px padding and a 5px border. Measure it in the Computed tab, then add the border-box reset and measure again.',
      'Place two paragraphs with margins of 20px and 30px, and show that the gap is 30px. Then wrap them in a flex column container and observe that the margins no longer collapse.',
      'Set a font on `body` and a border on a parent, then show which of them the child inherits. Replace three `px` values with `rem` and change the browser font size to see the page scale.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What color is the link?',
      ['Red', 'Blue', 'Gray', 'Green'],
      0,
      'The ID selector gives `#nav a` a specificity of (1,0,1), which beats `.menu .link` at (0,2,0) regardless of order.',
      `#nav a { color: red; }\n.menu .link { color: blue; }\n/* <nav id="nav" class="menu"><a class="link">Home</a></nav> */`,
    ),
    q(
      'Predict the output',
      'The box uses the default `content-box` sizing. How wide is it on screen, in pixels?',
      ['250', '200', '220', '245'],
      0,
      'The width sets only the content: 200 plus 20 padding on each side (40) plus 5 border on each side (10) gives 250. With border-box it would be 200.',
      `.box {\n  width: 200px;\n  padding: 20px;\n  border: 5px solid;\n}`,
    ),
    q(
      undefined,
      'Which of these properties is inherited by child elements by default?',
      ['color', 'margin', 'border', 'background-color'],
      0,
      'Text properties such as color and font are inherited, while box properties like margin, border and background are not.',
    ),
    q(
      undefined,
      'Two selectors have the same specificity. Which declaration wins?',
      [
        'The one written later in the source',
        'The one written earlier',
        'The one with more properties',
        'The one with the longer selector or more parts',
      ],
      0,
      'Source order is the final tie-breaker, so with equal specificity the last rule applies. Selector length and property count are irrelevant.',
    ),
    q(
      'Spot the bug',
      'The gap between the two paragraphs is 30px, not the expected 50px. What explains it?',
      [
        'Adjacent vertical margins collapse',
        'Margins ignore the top value',
        'The paragraphs are inline elements',
        'The padding is overriding the margin',
      ],
      0,
      'Vertical margins between adjacent blocks collapse to the larger of the two, so 20px and 30px give 30px. Flex and grid containers do not collapse margins.',
      `.a { margin-bottom: 20px; }\n.b { margin-top: 30px; }`,
    ),
    q(
      'Which is better',
      'You want a heading size that grows with the viewport but stays within limits. Which value fits?',
      [
        'clamp(1.75rem, 4vw, 3rem)',
        '4vw alone',
        '3rem fixed',
        'calc(100% - 20px)',
      ],
      0,
      '`clamp` gives a fluid value with a minimum and maximum. A bare `vw` value can become tiny or huge, and a fixed value does not scale at all.',
    ),
  ],
};
