import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const ariaComponents: LessonSource = {
  id: 'css-aria-components',
  title: 'ARIA, focus management and accessible components',
  level: 'Advanced',
  summary:
    'When native HTML is not enough: how roles, states and properties describe custom widgets, the keyboard and focus rules for a dialog, disclosure and tabs, live regions for announcing changes, and why you should usually use a tested library.',
  objectives: [
    'State the rules of ARIA and use `aria-expanded`, `aria-controls`, `aria-describedby` and `aria-live` correctly',
    'Build a disclosure and a modal dialog with the right keyboard and focus behaviour',
    'Decide when to build a custom widget and when to use a native element or a headless library',
  ],
  sections: [
    {
      heading: 'What ARIA is, and the rules for using it',
      paragraphs: [
        '**ARIA** (Accessible Rich Internet Applications) is a set of attributes that add information to the accessibility tree: a **role** says what something is (`role="tab"`), **states** say how it is right now (`aria-expanded="true"`, `aria-checked`, `aria-pressed`), and **properties** describe relationships and names (`aria-labelledby`, `aria-controls`, `aria-describedby`). It exists for widgets HTML has no element for. It changes only what assistive technology is told. It adds no behaviour: an element with `role="button"` is not focusable and does not respond to Enter until you write that yourself.',
        'That leads to the rules, in priority order. **First, use a native element** if one does the job: a `button`, `details`, `dialog` or `select` already has the right role, keyboard behaviour and state. **Second, do not change native semantics** without cause, since `<h2 role="button">` is worse than a button. **Third, every interactive ARIA control must work with the keyboard**, so you must implement the keys the pattern calls for. **Fourth, do not hide focusable things**: `aria-hidden="true"` on or around a button leaves it focusable but unannounced, which is confusing. **Fifth, give interactive elements an accessible name.** The popular summary is that no ARIA is better than bad ARIA, and pages with ARIA are on average less accessible than those without, because it is so easy to use wrongly.',
        'Keep your states **in sync** with what is on screen. A disclosure button with `aria-expanded="false"` while its panel is open lies to a screen reader. In a framework, derive the attribute from the same state that shows or hides the panel, never from a separate variable.',
      ],
      code: [
        {
          lang: 'html',
          file: 'disclosure.html',
          code: `<!-- A native option first: -->
<details>
  <summary>Shipping details</summary>
  <p>Orders ship within two working days.</p>
</details>

<!-- When you need custom behaviour, a button with state: -->
<button type="button" id="faq-btn" aria-expanded="false" aria-controls="faq-panel">
  Shipping details
</button>
<div id="faq-panel" hidden>
  <p>Orders ship within two working days.</p>
</div>

<script type="module">
  const btn = document.getElementById('faq-btn');
  const panel = document.getElementById('faq-panel');
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));     // state mirrors what is visible
    panel.hidden = open;
  });
</script>`,
        },
      ],
    },
    {
      heading: 'Dialogs and focus management',
      paragraphs: [
        'A **modal dialog** has the strictest requirements, and is the widget generated code most often gets wrong. When it opens, focus must move **into** the dialog, to its first control or to the dialog itself. While it is open, Tab must stay **inside** (a focus trap), and the content behind must be unreachable and ignored by screen readers. Escape must close it. When it closes, focus must **return to the element that opened it**, so the user is not dumped at the top of the page. It also needs a role and a name, `role="dialog"` with `aria-modal="true"` and `aria-labelledby` pointing to its heading.',
        'The browser can now do nearly all of this for you with the native **`<dialog>`** element. Calling `dialog.showModal()` opens it in the top layer, moves focus in, traps focus, makes the rest of the page inert, closes on Escape and restores focus on `close()`. Use it instead of writing a trap. The same goes for the `popover` attribute for menus and tooltips and for `<details>` for disclosures. Reaching for a `div` plus a library is only needed for the cases native elements do not cover.',
        'Focus management applies outside dialogs too. After a single-page app changes the view, the browser does not reset focus, so a screen reader user hears nothing. Move focus to the new page\'s main heading (give it `tabindex="-1"`), or to an element that announces the change. After a failed form submit, move focus to a summary of errors or to the first invalid field, and after deleting an item, move it to a sensible neighbour, so focus never lands on an element that no longer exists.',
      ],
      code: [
        {
          lang: 'html',
          file: 'dialog.html',
          code: `<button type="button" id="open">Delete order</button>

<dialog id="confirm" aria-labelledby="confirm-title">
  <form method="dialog">
    <h2 id="confirm-title">Delete order #1042?</h2>
    <p>This cannot be undone.</p>
    <button value="cancel">Cancel</button>
    <button value="delete">Delete</button>
  </form>
</dialog>

<script type="module">
  const dialog = document.getElementById('confirm');
  document.getElementById('open').addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'delete') deleteOrder(1042);
    // focus returns to the Delete order button automatically
  });
</script>`,
        },
      ],
      walkthrough: {
        title: 'What a correct modal dialog does',
        steps: [
          'The user activates "Delete order". The script calls `showModal()` on the dialog.',
          'The dialog appears in the top layer, and the page behind it becomes inert: it cannot be focused, clicked or read by assistive technology.',
          'Focus moves into the dialog. A screen reader announces "Delete order #1042?, dialog" from the label and role.',
          'The user presses Tab. Focus cycles through Cancel and Delete and wraps back, never leaving the dialog.',
          'They press Escape. The dialog closes, and `returnValue` is empty, so nothing is deleted.',
          'The browser returns focus to the "Delete order" button that opened the dialog, so the user is where they began.',
        ],
      },
    },
    {
      heading: 'Announcing changes and building widgets',
      paragraphs: [
        'When content changes without a page load, such as a toast, a saved indicator, a search result count or an inline error, a screen reader will not know unless you tell it. A **live region** is an element that assistive technology watches. `role="status"` (or `aria-live="polite"`) announces changes at the next pause, and is right for confirmations and counts. `role="alert"` (or `aria-live="assertive"`) interrupts immediately and is for errors that need action. The region must **exist in the page before** you change its text, or the change may not be announced, so render an empty region at load and fill it later, and keep messages short.',
        'Custom widgets such as tabs, menus and comboboxes each have a defined pattern in the W3C **ARIA Authoring Practices Guide**: the roles, the states and the keys. Tabs use a **roving tabindex**: only the selected tab is in the tab order, and the arrow keys move between tabs. A combobox needs `aria-expanded`, `aria-controls`, `aria-activedescendant` and a long list of key behaviours. They are easy to get subtly wrong, so unless you are building a design system, use a **headless library** such as Radix UI, React Aria or Headless UI. These supply the behaviour and the ARIA, and you supply the styling.',
        'Whatever you use, test it. Complete the main task with the keyboard, listen to it in a screen reader, and check that every state change is announced. A pattern that looks right and passes an automated checker can still fail those two tests.',
      ],
      code: [
        {
          lang: 'html',
          file: 'live.html',
          code: `<!-- The regions exist at load, empty. Their text is filled in later. -->
<p id="status" role="status"></p>
<p id="error" role="alert"></p>

<div role="tablist" aria-label="Order sections">
  <button role="tab" id="t1" aria-selected="true"  aria-controls="p1" tabindex="0">Items</button>
  <button role="tab" id="t2" aria-selected="false" aria-controls="p2" tabindex="-1">History</button>
</div>
<div role="tabpanel" id="p1" aria-labelledby="t1">...</div>
<div role="tabpanel" id="p2" aria-labelledby="t2" hidden>...</div>

<script type="module">
  document.getElementById('status').textContent = 'Order saved';                  // announced politely
  document.getElementById('error').textContent = 'Payment failed. Try another card.'; // announced at once
</script>`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Do not hand-build a combobox unless you must',
        body: 'Autocomplete, date pickers and menus combine focus management, many ARIA states and dozens of key rules. Use a maintained headless library, then test it in a real screen reader with your own styling.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) lists every widget pattern, including the [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) and the [combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/), and explains [keyboard interface](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) practice. MDN has a reference for [ARIA](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA), the [dialog element](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog) and [live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions). [Inclusive Components](https://inclusive-components.design/) works through real widgets, and [Headless UI](https://headlessui.com/) is one library that implements them.',
      ],
    },
  ],
  takeaways: [
    'ARIA changes only what assistive technology is told; it adds no behaviour or focusability.',
    'Use a native element first; avoid ARIA that overrides native semantics, and never `aria-hidden` focusable elements.',
    'Keep `aria-expanded` and other states in sync with what is visible.',
    'A modal dialog moves focus in, traps it, closes on Escape and returns focus; the native `<dialog>` does this.',
    'Live regions must exist before their text changes: `role="status"` for polite, `role="alert"` for urgent.',
    'Prefer a maintained headless library to hand-built tabs, menus and comboboxes.',
  ],
  recall: [
    {
      prompt: 'What does `role="button"` on a `div` actually do?',
      answer: 'It changes how the element is announced. It does not make it focusable or add keyboard activation, which you must write yourself.',
    },
    {
      prompt: 'What must a modal dialog do with focus?',
      answer: 'Move it in when opening, trap it while open, close on Escape, and return it to the opening control when closed.',
    },
    {
      prompt: 'What is the difference between `role="status"` and `role="alert"`?',
      answer: '`status` announces politely at the next pause, for confirmations. `alert` interrupts immediately and is for errors that need action.',
    },
    {
      prompt: 'Why use a headless UI library for a combobox?',
      answer: 'The pattern needs many ARIA states and key behaviours that are easy to get wrong. The library supplies tested behaviour and you supply the styling.',
    },
  ],
  exercises: [
    {
      title: 'Fix the generated modal',
      prompt:
        'An assistant produced this modal. List the accessibility problems (at least seven) and rewrite it with the native dialog element. Include a polite announcement after the user confirms.',
      starter: {
        lang: 'html',
        file: 'modal.html',
        code: `<div class="overlay" id="m" style="display:none">
  <div class="box">
    <div class="close" onclick="m.style.display='none'">x</div>
    <div class="title">Delete order?</div>
    <div class="btn" onclick="del()">Delete</div>
    <div class="btn" onclick="m.style.display='none'">Cancel</div>
  </div>
</div>
<span onclick="m.style.display='block'">Delete order</span>`,
      },
      hints: [
        'Which of these are real controls? What would a keyboard user be able to reach?',
        'What happens to focus when the overlay opens and when it closes?',
        'A status message needs a region that already exists in the page.',
      ],
      solution: [
        {
          lang: 'html',
          file: 'fixed.html',
          code: `<button type="button" id="open">Delete order</button>

<dialog id="confirm" aria-labelledby="confirm-title">
  <form method="dialog">
    <h2 id="confirm-title">Delete order #1042?</h2>
    <button value="cancel" aria-label="Close">x</button>
    <button value="delete">Delete</button>
    <button value="cancel">Cancel</button>
  </form>
</dialog>
<p id="status" role="status"></p>

<script type="module">
  const dialog = document.getElementById('confirm');
  document.getElementById('open').addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'delete') {
      deleteOrder(1042);
      document.getElementById('status').textContent = 'Order 1042 deleted';
    }
  });
</script>`,
        },
      ],
      explanation:
        'The native dialog supplies the role, focus trap, Escape handling, inert background and focus return. Buttons replace clickable divs, a heading names the dialog, and the status region announces the result.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page with a native dialog, a disclosure and a live-region toast, verified with the keyboard and a screen reader, plus a recorded comparison with a hand-built version.',
    minutes: 45,
    steps: [
      'Build the confirm dialog with `<dialog>` and `showModal()`. Verify Tab stays inside, Escape closes it and focus returns to the opening button.',
      'Build the disclosure as a button with `aria-expanded` and `aria-controls`, and verify with the Accessibility panel that the state changes when you toggle it.',
      'Add a `role="status"` region and announce "Saved" after an action. Listen with VoiceOver or NVDA, then move the region creation into the click handler and note whether the first message is still announced.',
      'Recreate the dialog using a `div` and your own focus trap. List every behaviour you had to write by hand and compare the code size.',
    ],
  },
  quiz: [
    q(
      undefined,
      'You add `role="button"` to a `div`. What is still missing?',
      [
        'Focusability and key handling',
        'The accessible role',
        'Any accessible name',
        'Nothing at all',
      ],
      0,
      'ARIA changes how the element is announced but adds no behaviour. You must add `tabindex` and Enter and Space handling yourself, or use a real button.',
    ),
    q(
      'Spot the bug',
      'The panel is open, but a screen reader announces the button as collapsed. What is the cause?',
      [
        'aria-expanded never follows the panel state',
        'The panel needs role="alert" to be read',
        'The button must be changed into a plain div',
        'The aria-controls attribute has to be removed',
      ],
      0,
      'The state attribute must mirror what is visible. Derive `aria-expanded` from the same value that shows the panel, or the screen reader hears wrong information.',
      `<button aria-expanded="false" aria-controls="panel">Details</button>\n<div id="panel">Now visible but aria-expanded was never changed.</div>`,
    ),
    q(
      undefined,
      'After a modal dialog closes, where should focus go?',
      [
        'Back to the control that opened it',
        'To the top of the page',
        'To the browser address bar',
        'To the last link in the page footer area',
      ],
      0,
      'Returning focus to the opener keeps the user where they were. Native dialogs do this automatically on close.',
    ),
    q(
      undefined,
      'Which attribute announces an urgent error message immediately?',
      ['role="alert"', 'role="status"', 'aria-expanded', 'aria-controls'],
      0,
      '`role="alert"` is an assertive live region that interrupts the user. `status` is polite and waits for a pause.',
    ),
    q(
      'Spot the bug',
      'A toast message appears but screen reader users never hear it the first time. What is the likely cause?',
      [
        'The region was created with the text',
        'Toasts must always be marked as aria-hidden',
        'The text is too short for a reader to speak',
        'Live regions only ever work when put on buttons',
      ],
      0,
      'A live region needs to exist in the accessibility tree before its content changes. Render it empty at load and set its text later.',
      `function toast(msg) {\n  const el = document.createElement('div');\n  el.setAttribute('role', 'status');\n  el.textContent = msg;\n  document.body.append(el);\n}`,
    ),
    q(
      'Which is better',
      'You need an accessible autocomplete combobox in a product app. What is the best approach?',
      [
        'Use a maintained headless library and test it',
        'Hand-build it with divs and many aria attributes',
        'Use a text input with no ARIA at all',
        'Copy markup from a random snippet',
      ],
      0,
      'The combobox pattern combines many states and key rules that are easy to get wrong. A tested library supplies them, and you verify with a keyboard and screen reader.',
    ),
  ],
};
