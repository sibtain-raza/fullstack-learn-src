import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const modernTokens: LessonSource = {
  id: 'css-modern-tokens',
  title: 'Modern CSS: custom properties, layers, :has and design tokens',
  level: 'Intermediate',
  summary:
    'The features that replaced preprocessors and many scripts: custom properties for theming, nesting, `@layer` to tame specificity, `:has()` and `:is()` selectors, logical properties, and how a small set of design tokens keeps a whole interface consistent.',
  objectives: [
    'Use custom properties for themes, including dark mode, and know how they inherit',
    'Organise a stylesheet with `@layer`, nesting and logical properties',
    'Define primitive, semantic and component design tokens and explain why the tiers exist',
  ],
  sections: [
    {
      heading: 'Custom properties: variables that cascade',
      paragraphs: [
        '**Custom properties** (often called CSS variables) are values you name and reuse. You declare one with a double dash, `--brand: #3b6cff;`, and read it with `var(--brand)`. Unlike variables in a preprocessor, they live in the browser at runtime and obey the cascade and **inheritance**: a property set on `:root` is available everywhere, and one set on a component applies to that component and its children. That makes theming straightforward, because you change the value in one scope and everything that reads it follows, with no extra JavaScript beyond toggling a class or an attribute.',
        'They accept a **fallback**: `var(--gap, 1rem)` uses `1rem` when `--gap` is not set, which makes components configurable from outside without requiring it. They can hold any value, including lengths, colors and even parts of a value such as `--shadow-color`, and JavaScript can read and write them with `element.style.setProperty("--x", "10px")`, which is a clean way to pass a computed number, like a progress percentage or a mouse position, into CSS.',
        'Dark mode is the classic use. Define the color tokens once under `:root`, then override them in a `@media (prefers-color-scheme: dark)` block or under a `[data-theme="dark"]` selector, and declare `color-scheme: light dark` so that built-in controls and scrollbars match. Components never mention a specific color; they only read tokens, so adding a theme later changes nothing in them. The same approach gives you density or brand variants.',
      ],
      code: [
        {
          lang: 'css',
          file: 'theme.css',
          code: `:root {
  color-scheme: light dark;
  --space-2: 0.5rem;
  --space-4: 1rem;
  --radius: 8px;

  --bg: #ffffff;
  --text: #1a1a1a;
  --accent: #3b6cff;
}

@media (prefers-color-scheme: dark) {
  :root { --bg: #14161a; --text: #ececec; --accent: #7a9bff; }
}
[data-theme='dark'] { --bg: #14161a; --text: #ececec; --accent: #7a9bff; }   /* manual toggle */

body { background: var(--bg); color: var(--text); }

.button {
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius);
  background: var(--btn-bg, var(--accent));      /* a component hook with a fallback */
  color: white;
}
.button.danger { --btn-bg: #c0392b; }            /* override the hook, not the property */`,
        },
      ],
    },
    {
      heading: 'Layers, nesting and newer selectors',
      paragraphs: [
        'Specificity wars end when you control the order of whole groups of rules. **`@layer`** declares named layers, and a later layer beats an earlier one regardless of selector specificity. A common setup is `@layer reset, base, components, utilities;`, so that a utility class always beats a component rule, without `!important` and without raising selector weight. Rules outside any layer beat rules inside layers, so keep third-party CSS in an early layer and yours later. This also makes it safe to adopt a CSS library without being overridden by its heavy selectors.',
        '**Nesting** is now native CSS: write a child rule inside its parent with `&` standing for the parent, as in `.card { & .title { ... } &:hover { ... } }`. It reads like the markup and removes repeated prefixes. Keep nesting shallow, two or three levels at most, because deep nesting recreates the specificity problems you were avoiding.',
        '`:has()` is the **parent selector** developers waited years for: `.card:has(img)` styles a card that contains an image, and `form:has(:invalid)` styles a form that has an invalid field, with no JavaScript. `:is()` groups selectors, `:where()` does the same at zero specificity, and `:focus-visible` shows a focus ring only when the browser decides it is useful, such as for keyboard users. Prefer **logical properties**, `margin-inline`, `padding-block`, `inset-inline-start` and `border-inline-end`, over left and right, because they follow the writing direction, so one stylesheet serves left-to-right and right-to-left languages.',
      ],
      code: [
        {
          lang: 'css',
          file: 'modern.css',
          code: `@layer reset, base, components, utilities;      /* later layers win, whatever the specificity */

@layer base {
  body { font: 1rem/1.5 system-ui; }
}

@layer components {
  .card {
    padding-block: var(--space-4);               /* logical: top and bottom */
    padding-inline: var(--space-4);              /* logical: start and end */
    border: 1px solid color-mix(in srgb, currentColor 20%, transparent);

    & .title { font-weight: 600; }               /* native nesting */
    &:hover { box-shadow: 0 2px 8px rgb(0 0 0 / 0.15); }
    &:has(img) { display: grid; grid-template-columns: 8rem 1fr; }   /* parent selector */
  }
  form:has(:user-invalid) .submit { opacity: 0.5; }
}

@layer utilities {
  .mt-4 { margin-block-start: var(--space-4); }  /* always beats component rules */
}

:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`,
        },
      ],
    },
    {
      heading: 'Design tokens in three tiers',
      paragraphs: [
        'A **design token** is a named design decision: a color, a size, a radius, a duration. Using tokens instead of raw values means a change to the brand color is one edit, and screens stay consistent because nobody invents a new grey. In large systems the tokens are written in a neutral format, such as the emerging [Design Tokens specification](https://www.designtokens.org/), and a tool such as [Style Dictionary](https://styledictionary.com/) turns them into CSS variables, TypeScript constants and mobile values from one source.',
        'The pattern that scales has three tiers. **Primitive** tokens are the raw palette and scale and carry no meaning: `--blue-500`, `--space-4`. **Semantic** tokens give a primitive a role: `--color-accent: var(--blue-500)`, `--color-surface`, `--color-text-muted`. **Component** tokens bind a role to one component: `--button-bg: var(--color-accent)`. Components read semantic or component tokens, never primitives. The payoff is theming: dark mode only has to remap the semantic tier (`--color-surface` points to a dark primitive), and a rebrand only has to remap primitives to new values.',
        'You do not need a build pipeline to benefit. For a small app, a single CSS file with primitive and semantic variables on `:root` captures most of the value. Start by listing your real colors and spacings, collapse near-duplicates into a scale, and name by role. The same list becomes valuable when you review generated UI: an assistant that is given your tokens will use them, and one that is not will hard-code hex values.',
      ],
      walkthrough: {
        title: 'Switching to dark mode with three token tiers',
        steps: [
          'Primitives are defined once: `--gray-50: #fafafa`, `--gray-900: #14161a`, `--blue-500` and `--blue-300`. They never change.',
          'The semantic tier maps roles to primitives for the light theme: `--color-surface: var(--gray-50)`, `--color-text: var(--gray-900)`, `--color-accent: var(--blue-500)`.',
          'A component such as `.button` reads `var(--color-accent)`, and its own `--button-bg` token defaults to that.',
          'The user\'s system switches to dark. A `prefers-color-scheme: dark` block remaps only the semantic tier: surface to `--gray-900`, text to `--gray-50`, accent to `--blue-300`.',
          'Every component updates at once, because they read semantic tokens that inherit from `:root`. No component rule was touched.',
          'A rebrand later changes only the primitives, for example `--blue-500`, and light and dark themes both follow.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Hard-coded values are a smell',
        body: 'When reviewing CSS, search for hex colors and raw pixel values inside components. Each one is a decision that bypassed the system, and it will not follow a theme or a rebrand.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN documents [custom properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Using_CSS_custom_properties), [nesting](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting), [`:has()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:has) and [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme). The [web.dev Learn CSS course](https://web.dev/learn/css) has chapters on layers and theming, and [Modern CSS Solutions](https://moderncss.dev/) shows current techniques. For tokens, read the [Design Tokens specification](https://www.designtokens.org/) and the [Style Dictionary docs](https://styledictionary.com/).',
      ],
    },
  ],
  takeaways: [
    'Custom properties are runtime variables that inherit, so theming means overriding them in a scope.',
    'Give variables fallbacks so components stay configurable but work alone.',
    '`@layer` orders groups of rules regardless of specificity; a later layer wins.',
    'Native nesting, `:has()`, `:is()`, `:where()` and `:focus-visible` replace many scripts and preprocessors.',
    'Logical properties follow writing direction; prefer them to left and right.',
    'Use primitive, semantic and component tokens, and let components read only the semantic or component tier.',
  ],
  recall: [
    {
      prompt: 'How do custom properties differ from preprocessor variables?',
      answer: 'They exist at runtime, obey the cascade and inheritance, and can be changed by scripts or media queries, so theming works without recompiling.',
    },
    {
      prompt: 'What does `@layer` do for specificity?',
      answer: 'A later layer beats an earlier one regardless of selector specificity, so you can order groups of rules without using `!important`.',
    },
    {
      prompt: 'What does `.card:has(img)` select?',
      answer: 'A `.card` element that contains an `img`. It works as a parent selector.',
    },
    {
      prompt: 'Why separate semantic tokens from primitives?',
      answer: 'Themes only remap the semantic tier, and a rebrand only changes primitives, so components never need editing.',
    },
  ],
  exercises: [
    {
      title: 'Theme a component with tokens',
      prompt:
        'Create a three-tier token set (primitives, semantic, and one component token) for a button and an alert. Write the dark theme by remapping only the semantic tier, using both the system preference and a `data-theme` attribute. Then replace the hard-coded values in the snippet at the bottom, and add a `:has()` rule that highlights a form containing an invalid field.',
      starter: {
        lang: 'css',
        file: 'exercise.css',
        code: `.btn { background: #3b6cff; color: #fff; padding: 8px 16px; border-radius: 6px; }
.alert { background: #fff4e5; border: 1px solid #ffb74d; color: #5d3a00; padding: 12px; }
.btn:hover { background: #2a52d6; }`,
      },
      hints: [
        'Primitives are raw values with a scale number; semantic names describe the role, such as accent or warning surface.',
        'The dark theme block should change only the lines that start with the semantic names.',
        'form:has(:user-invalid) is the selector for the highlight, or :invalid if you want it immediately.',
      ],
      solution: [
        {
          lang: 'css',
          file: 'exercise.css',
          code: `:root {
  color-scheme: light dark;
  /* primitives */
  --blue-500: #3b6cff; --blue-600: #2a52d6; --blue-300: #7a9bff;
  --amber-50: #fff4e5; --amber-300: #ffb74d; --amber-900: #5d3a00;
  --amber-950: #2b1a00; --amber-700: #8a5a00; --amber-200: #ffd9a0;
  --space-2: 0.5rem; --space-3: 0.75rem; --space-4: 1rem; --radius: 6px;

  /* semantic */
  --color-accent: var(--blue-500);
  --color-accent-hover: var(--blue-600);
  --color-warning-bg: var(--amber-50);
  --color-warning-border: var(--amber-300);
  --color-warning-text: var(--amber-900);
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-accent: var(--blue-300);
    --color-accent-hover: #9db5ff;
    --color-warning-bg: var(--amber-950);
    --color-warning-border: var(--amber-700);
    --color-warning-text: var(--amber-200);
  }
}
/* repeat the same overrides under [data-theme='dark'] { ... } for a manual toggle */

.btn {
  --btn-bg: var(--color-accent);                 /* component token */
  background: var(--btn-bg);
  color: #fff;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius);
}
.btn:hover { --btn-bg: var(--color-accent-hover); }

.alert {
  background: var(--color-warning-bg);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning-text);
  padding: var(--space-3);
}

form:has(:user-invalid) { outline: 2px solid var(--color-warning-border); }`,
        },
      ],
      explanation:
        'Components read only semantic or component tokens, so the dark theme remaps one tier and every component follows. The `:has()` rule replaces a script that would have toggled a class.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A themed page whose light, dark and manually toggled themes all come from one semantic token layer, with no hard-coded colors left in the components.',
    minutes: 40,
    steps: [
      'Collect every color and spacing value from a page of your own. Merge near-duplicates into a scale, name them as primitives, and then add a semantic tier for surface, text, accent, border and warning.',
      'Replace the hard-coded values in three components with tokens. Search the stylesheet for `#` and `px` to find any you missed.',
      'Add the dark theme by remapping the semantic tier under `prefers-color-scheme` and under `[data-theme="dark"]`, plus a toggle button that sets the attribute and stores the choice in localStorage.',
      'Add a `@layer` order (reset, base, components, utilities), and show that a utility class overrides a component rule without `!important`. Use `:has()` for one parent-state style.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What background does the button get when `--btn-bg` is not set anywhere?',
      ['#3b6cff', 'transparent', 'white', 'The browser default grey'],
      0,
      'When the custom property is not defined, `var()` falls back to the second argument, so the accent color is used.',
      `.button { background: var(--btn-bg, #3b6cff); }`,
    ),
    q(
      undefined,
      'You declare `@layer base, components, utilities;`. Which rule wins for the same property?',
      [
        'The one in the utilities layer',
        'The one in the base layer',
        'The one with more selector parts',
        'The one written first',
      ],
      0,
      'A later layer beats an earlier one regardless of specificity, so utilities beat components, which beat base, with no `!important` needed.',
    ),
    q(
      undefined,
      'What does the selector `form:has(:invalid)` match?',
      [
        'A form containing an invalid field',
        'An invalid form element only',
        'Every field inside a form',
        'The first form in the page',
      ],
      0,
      '`:has()` matches an element based on its descendants, so this selects any form that contains a field currently failing validation.',
    ),
    q(
      undefined,
      'Which token tier should a component read directly?',
      [
        'Semantic or component tokens',
        'Primitive color tokens',
        'Raw hex values',
        'Only inline styles',
      ],
      0,
      'Components that read primitives bypass the theming layer. Reading semantic tokens means a theme only needs to remap that tier.',
    ),
    q(
      'Spot the bug',
      'The dark theme changes the page background but the card stays white. What is the likely cause?',
      [
        'The card hard-codes a color instead of a token',
        'Custom properties cannot be inherited',
        'color-scheme must be set on every element',
        'Dark mode only affects the body',
      ],
      0,
      'A literal color bypasses the token system, so the theme cannot change it. Replace it with a semantic variable such as `var(--surface)`.',
      `:root { --surface: #fff; }\n@media (prefers-color-scheme: dark) { :root { --surface: #14161a; } }\nbody { background: var(--surface); }\n.card { background: #ffffff; }`,
    ),
    q(
      'Which is better',
      'A stylesheet must work for both left-to-right and right-to-left languages. Which property fits?',
      ['margin-inline-start', 'margin-left', 'float: left', 'left'],
      0,
      'Logical properties follow the writing direction, so the same rule mirrors correctly in right-to-left layouts. Physical properties do not.',
    ),
  ],
};
