import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const a11yFoundations: LessonSource = {
  id: 'css-a11y-foundations',
  title: 'Accessibility foundations: keyboard, focus, contrast and names',
  level: 'Intermediate',
  summary:
    'What WCAG asks of an interface in practice: everything usable by keyboard, a visible focus ring, enough contrast, controls with accessible names, and content that survives zoom and reduced motion, with the quickest ways to test each.',
  objectives: [
    'Make an interface fully operable by keyboard with a visible focus order',
    'Check color contrast and avoid conveying information by color alone',
    'Explain accessible names and the accessibility tree, and test with DevTools, axe and a screen reader',
  ],
  sections: [
    {
      heading: 'What accessibility means in practice',
      paragraphs: [
        'Accessibility means people can use your interface regardless of how they perceive or operate a computer: keyboard instead of mouse, screen reader instead of eyes, magnification, voice control, switch devices, or a bright sun on a phone. The Web Content Accessibility Guidelines (WCAG) organise this into four principles, often abbreviated POUR. Content must be **perceivable** (text alternatives, contrast), **operable** (keyboard access, enough time, no seizure triggers), **understandable** (clear labels, predictable behaviour, helpful errors) and **robust** (works with assistive technology, which semantic HTML gives you).',
        'The conformance level most organisations target, and many laws reference, is **WCAG 2.2 level AA**. It is a long list, but most real failures fall into a handful of repeating categories, and a developer who handles those has done most of the work: keyboard access, focus visibility, contrast, names and labels, headings and landmarks, and form errors. These are mostly engineering problems, solved with correct elements and a few lines of CSS, not a design phase at the end.',
        'Generated UI deserves extra attention here. Assistants produce pages that look right in a screenshot and routinely omit labels, use `div` buttons, remove focus outlines and pick low-contrast grey text. None of it appears in a visual review, so an accessibility check has to be part of how you accept code, not an optional extra.',
      ],
    },
    {
      heading: 'Keyboard and focus',
      paragraphs: [
        'Everything you can do with a mouse must be possible with a keyboard. The browser provides this for native controls: links, buttons, inputs, selects and textareas are in the **tab order**, and Tab and Shift+Tab move between them in DOM order. Your job is mostly to avoid breaking that. Use native elements, keep the DOM order the same as the visual order (so `order` and absolute positioning do not scramble it), and never trap a keyboard user somewhere they cannot leave, except deliberately inside a modal dialog that restores focus when it closes.',
        'Two attributes adjust the tab order. `tabindex="0"` puts a non-interactive element in the natural order, which you should need only for custom widgets, and `tabindex="-1"` makes an element focusable by script but not by Tab, which is how you move focus to a heading or an error summary after navigation. **Never use positive values** such as `tabindex="5"`: they override the natural order and create a sequence nobody can maintain.',
        'A keyboard user must always see **where focus is**. Browsers draw a default ring, and the most common accessibility bug in CSS is removing it with `outline: none` without a replacement. Style it instead, with `:focus-visible`, which shows the ring when the browser judges it helpful (always for keyboard, usually not after a mouse click). Provide a **skip link**, an anchor at the very top of the page such as `<a href="#main">Skip to content</a>`, visible when focused, so keyboard users can jump past a long navigation instead of tabbing through it on every page.',
      ],
      code: [
        {
          lang: 'css',
          file: 'focus.css',
          code: `/* Never remove focus without a replacement */
:focus-visible {
  outline: 3px solid var(--accent, #3b6cff);
  outline-offset: 2px;
}
button:focus:not(:focus-visible) { outline: none; }   /* fine: no ring after a mouse click */

/* Skip link: hidden until focused */
.skip-link {
  position: absolute;
  inset-inline-start: 0.5rem;
  inset-block-start: -4rem;
  background: #000;
  color: #fff;
  padding: 0.5rem 1rem;
}
.skip-link:focus { inset-block-start: 0.5rem; }

/* Large enough targets (WCAG 2.2: at least 24 by 24 CSS pixels) */
button, [role='button'], a.icon { min-inline-size: 2.75rem; min-block-size: 2.75rem; }`,
        },
        {
          lang: 'html',
          file: 'skip.html',
          code: `<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header>...long navigation...</header>
  <main id="main" tabindex="-1">                  <!-- -1: script can focus it after navigation -->
    <h1>Orders</h1>
  </main>
</body>`,
        },
      ],
    },
    {
      heading: 'Color, contrast and motion',
      paragraphs: [
        'Text must stand out from its background. WCAG AA requires a **contrast ratio** of at least **4.5:1** for normal text and **3:1** for large text (about 24px, or 19px bold) and for the borders and icons that identify controls. Pale grey on white, a favourite of generated designs, usually fails. Use a contrast checker such as WebAIM\'s while choosing tokens, and DevTools shows the ratio when you inspect a text color. Check the disabled and hover states and placeholder text too, and check both light and dark themes.',
        '**Never rely on color alone** to carry meaning. A red border to mark an error is invisible to a color-blind user and unreadable in a monochrome display, so add text ("Email is required") and perhaps an icon. Links inside text need more than a color difference, which is why the underline default exists. Make sure the interface survives **zoom to 200%** and larger text settings without losing content or forcing horizontal scrolling, which is another reason to use `rem` and flexible layouts.',
        'Honour user preferences about **motion**. Animation can cause nausea or distraction, so wrap non-essential movement in `@media (prefers-reduced-motion: no-preference)` or turn it off under `reduce`. Do not autoplay moving content for more than five seconds without a pause control, and never flash more than three times a second.',
      ],
    },
    {
      heading: 'Names, roles and the accessibility tree',
      paragraphs: [
        'Assistive technology does not read your pixels or your DOM directly. The browser builds an **accessibility tree**: a simplified structure where each node has a **role** (button, link, heading, textbox), a **name** (what it is called), and a **state** (checked, expanded, disabled). A screen reader reads that tree. Your task is to make sure each interactive element has the right role, a meaningful name and correct state, and semantic HTML does most of it automatically.',
        'The **accessible name** is computed from, in order of preference: an `aria-labelledby` reference, an `aria-label`, then native sources such as the text content of a button, the `<label>` of an input, the `alt` of an image or the `<caption>` of a table. An icon-only button, like a hamburger menu or a trash can, has no text, so it needs one: `<button aria-label="Delete order">` or visually hidden text inside it. A name should describe the purpose, not the type ("Delete order", not "button"), and should match what is visible, so that voice-control users can say what they see.',
        'You can see the tree yourself. Chrome DevTools has an **Accessibility** panel for the selected element, showing its role, name and computed properties, and a full tree view. Use it to check that the thing you built is announced as you intended before reaching for ARIA.',
      ],
      walkthrough: {
        title: 'A keyboard and screen reader pass over a page',
        steps: [
          'Reload the page and press Tab once. The first stop should be the skip link, visible when focused. Press Enter and confirm the focus moves to the main content.',
          'Keep pressing Tab. Focus should move in the same order the page reads visually, and every interactive thing should show a clear ring. Note any that do not.',
          'Look for controls you can see but cannot reach with Tab, such as a clickable `div`. Each is a failure to fix with a real button or link.',
          'Open every menu, dialog and dropdown with the keyboard. Escape should close them and return focus to the control that opened them.',
          'Turn on a screen reader and move through headings and landmarks. Each control should be announced with a sensible name and role, such as "Delete order, button".',
          'Finish by running an automated checker such as axe, which catches contrast, missing names and invalid attributes, but not every issue, so it is a complement to the manual pass.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Automation finds only part of the problems',
        body: 'Tools like axe and Lighthouse reliably flag contrast, missing alt text and unlabeled inputs, but they cannot judge whether a name makes sense or whether the focus order is logical. A five-minute keyboard pass catches what they miss.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [web.dev accessibility course](https://web.dev/learn/accessibility) is a good complete tutorial, and the W3C explains the [accessibility principles](https://www.w3.org/WAI/fundamentals/accessibility-principles/) with the [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/) as the checklist. Use the [WebAIM contrast checker](https://webaim.org/resources/contrastchecker/), read [WebAIM articles](https://webaim.org/articles/), and bookmark the [A11Y Project checklist](https://www.a11yproject.com/checklist/) and the [axe tools](https://www.deque.com/axe/). MDN has a section on [accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility).',
      ],
    },
  ],
  takeaways: [
    'Aim for WCAG 2.2 AA: perceivable, operable, understandable and robust.',
    'Everything must work with the keyboard, in a logical order, with a visible focus ring.',
    'Never remove `outline` without a replacement; style `:focus-visible` instead.',
    'Contrast must be at least 4.5:1 for text and 3:1 for large text and UI parts; do not use color alone.',
    'Every control needs an accessible name; icon-only buttons need an `aria-label` or hidden text.',
    'Test with the keyboard, the DevTools Accessibility panel, axe and a screen reader.',
  ],
  recall: [
    {
      prompt: 'What contrast ratios does WCAG AA require?',
      answer: 'At least 4.5:1 for normal text and 3:1 for large text and for the visual parts of controls such as borders and icons.',
    },
    {
      prompt: 'Why is a positive `tabindex` a bad idea?',
      answer: 'It overrides the natural tab order and creates a separate sequence that is hard to maintain and confusing to users.',
    },
    {
      prompt: 'How do you give an icon-only button an accessible name?',
      answer: 'Use `aria-label` (for example "Delete order"), or visually hidden text inside the button.',
    },
    {
      prompt: 'What does a skip link do?',
      answer: 'It lets keyboard users jump past repeated navigation straight to the main content, and is visible when it receives focus.',
    },
  ],
  exercises: [
    {
      title: 'Audit and repair a card',
      prompt:
        'The card below passes a visual review. List every accessibility problem (at least six) and rewrite it so that it passes. Assume the text color is #9a9a9a on white.',
      starter: {
        lang: 'html',
        file: 'card.html',
        code: `<style>
  * { outline: none; }
  .card { color: #9a9a9a; background: #fff; }
  .del { color: red; }
</style>
<div class="card">
  <img src="/p.jpg">
  <div class="title">Blue mug</div>
  <div class="del" onclick="remove(7)">🗑</div>
  <div tabindex="3" class="buy" onclick="buy(7)">Buy</div>
</div>`,
      },
      hints: [
        'Which parts are interactive, and are they real controls?',
        'What happens to keyboard users when all outlines are removed?',
        'Compute or look up the contrast of #9a9a9a on white. Does it reach 4.5:1?',
      ],
      solution: [
        {
          lang: 'html',
          file: 'fixed.html',
          code: `<style>
  :focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }
  .card { color: #4b4b4b; background: #fff; }      /* about 8:1 on white */
  button { min-inline-size: 2.75rem; min-block-size: 2.75rem; }
</style>
<article class="card">
  <img src="/p.jpg" alt="Blue ceramic mug with a white handle" width="300" height="300">
  <h3>Blue mug</h3>
  <button type="button" aria-label="Delete Blue mug from the list" onclick="remove(7)">
    <span aria-hidden="true">🗑</span>
  </button>
  <button type="button" onclick="buy(7)">Buy</button>
</article>`,
        },
      ],
      explanation:
        'The fixes replace clickable divs with buttons, give the icon button a name, restore a focus style, add alt text, use a real heading, remove the positive tabindex and raise the contrast above 4.5:1.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'An accessibility audit of one real page, covering a keyboard pass, a contrast check, the accessibility tree and a screen reader run, with at least five fixes committed.',
    minutes: 45,
    steps: [
      'Pick a page you built (or a generated one). Unplug your mouse mentally and complete its main task using only Tab, Shift+Tab, Enter, Space and Escape. List every point where you got stuck or lost the focus ring.',
      'Run an automated check with the axe browser extension or Lighthouse, and list its findings. Then check the contrast of the five most common text colors with the WebAIM contrast checker.',
      'Open the Accessibility panel in DevTools and inspect every icon-only control. Record the name each one has now and the name it should have.',
      'Turn on VoiceOver or NVDA and navigate by headings and landmarks. Fix at least five problems, and re-run the checks to confirm.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Keyboard users lose track of where they are on the page. What is the cause?',
      [
        'The stylesheet removes the focus outline',
        'Links cannot receive keyboard focus at all',
        'The page is wider than the viewport allows',
        'The buttons are sized with rem units here',
      ],
      0,
      'Setting `outline: none` on everything hides the focus indicator, so keyboard users cannot see which control is active. Style `:focus-visible` instead.',
      `* { outline: none; }`,
    ),
    q(
      undefined,
      'What is the minimum contrast ratio WCAG AA asks for normal-size text?',
      ['4.5:1', '3.0:1', '7.0:1', '2.0:1'],
      0,
      'AA requires 4.5:1 for normal text. Large text and graphical parts of controls need 3:1, and the stricter AAA level asks for 7:1.',
    ),
    q(
      undefined,
      'An icon-only delete button needs an accessible name. Which is the best way?',
      [
        'aria-label naming its purpose, like Delete order',
        'A title attribute on the button, and nothing else',
        'The word button used as the visible label',
        'Nothing is needed, since the icon is visible',
      ],
      0,
      'A name should describe the purpose. A bare icon has no text for a screen reader, and "button" repeats the role without saying what the control does.',
    ),
    q(
      undefined,
      'Why should you avoid `tabindex="5"`?',
      [
        'It overrides the natural order and is fragile',
        'It makes the element invisible on screen',
        'It disables the element for every user',
        'It only ever works when set on links',
      ],
      0,
      'Positive tabindex values jump ahead of every element in the natural order, creating a second sequence that is fragile and confusing. Use 0 or -1 only.',
    ),
    q(
      'Spot the bug',
      'A color-blind user cannot tell which fields have errors. What is wrong?',
      [
        'The error is shown by color alone',
        'The border is too thin to see',
        'The fields lack a placeholder',
        'The form uses a fieldset',
      ],
      0,
      'Color cannot be the only signal. Add text such as "Email is required", linked to the field, and perhaps an icon so the error is clear in any display.',
      `input.invalid { border: 2px solid red; }`,
    ),
    q(
      'Which is better',
      'After you run axe and it reports no issues, what should you still do?',
      [
        'A manual keyboard and screen reader pass',
        'Nothing at all, because the page is accessible',
        'Remove the focus outlines to tidy the design',
        'Switch the whole page to a single colour',
      ],
      0,
      'Automated tools cannot judge whether names make sense or the focus order is logical, so they find only part of the problems. A manual pass covers the rest.',
    ),
  ],
};
