import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const a11yReview: LessonSource = {
  id: 'css-a11y-review',
  title: 'Testing accessibility and reviewing generated UI',
  level: 'Intermediate',
  summary:
    'How to build accessibility checks into the pipeline with linting, axe and Playwright, what only a human can check, accessible form errors, and a short review checklist for any UI you did not write by hand.',
  objectives: [
    'Layer linting, component tests, end-to-end axe checks and manual testing',
    'Build form error messages that are announced and associated with their fields',
    'Apply a ten-point checklist when reviewing generated or third-party UI',
  ],
  sections: [
    {
      heading: 'A layered approach to testing',
      paragraphs: [
        'Accessibility bugs are cheapest to fix when they are caught as you type and most expensive after launch, so test at several layers, each catching different things. **Linting** runs in the editor and CI: `eslint-plugin-jsx-a11y` flags a click handler on a `div`, an image with no `alt`, an invalid ARIA attribute, or an anchor with no `href`, with no browser at all. **Component tests** can run the same engine used by browser extensions, **axe-core**, against rendered output, through a helper such as `vitest-axe` or `jest-axe`, so that a pull request fails if a component renders an unlabelled input.',
        '**End-to-end tests** run the real app in a real browser and are the right place to check whole pages, including color contrast, which needs actual styles. Playwright integrates with axe through `@axe-core/playwright`: load a page, run `new AxeBuilder({ page }).analyze()`, and assert that there are no violations. Run it for the key pages and the key states, including an open dialog, an error state and dark mode, because a page that passes closed can fail open. Add it to the same CI job as your other end-to-end tests.',
        'Be honest about what this finds. Automated tools reliably detect a subset of problems: missing names, bad ARIA, contrast, duplicate ids, missing language. They cannot judge whether alt text is meaningful, whether the focus order makes sense, or whether a custom widget is usable. Treat a passing automated run as a **floor**, not a pass. A short manual check before each release covers the rest.',
      ],
      code: [
        {
          lang: 'typescript',
          file: 'a11y.spec.ts',
          code: `import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('orders page has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/orders');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('the delete dialog is accessible when open', async ({ page }) => {
  await page.goto('/orders');
  await page.getByRole('button', { name: 'Delete order' }).click();
  const results = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Delete order' })).toBeFocused();   // focus returned
});`,
        },
      ],
    },
    {
      heading: 'Manual checks that take ten minutes',
      paragraphs: [
        'A short manual routine catches what automation cannot. **Keyboard**: do the page\'s main task using only the keyboard, as in the earlier lesson. **Zoom and text size**: zoom to 200% and set a larger default font, and look for clipped text and horizontal scrolling. **Screen reader**: turn on VoiceOver on macOS (Cmd+F5) or NVDA on Windows, and move through headings and landmarks, then through the main task, listening to names, roles and state changes. You do not need to become an expert user to find the obvious faults.',
        'Also test user **preferences**. Switch the operating system to reduced motion and check that animation calms. Try forced-colors (Windows high contrast) mode, where custom backgrounds and shadows disappear and borders must carry the meaning. Try dark mode for contrast. Finally, check the **content**: do headings describe their sections, do link texts make sense out of context (not "click here"), is the page title unique and descriptive, and is the language set on the `html` element?',
      ],
    },
    {
      heading: 'Forms and error messages',
      paragraphs: [
        'Errors are where forms fail users most. A good error is **in text**, says what went wrong and how to fix it, appears next to the field, and is **programmatically associated** with it. Put the message in an element with an id, point to it from the input with `aria-describedby`, and set `aria-invalid="true"` on the invalid field, so a screen reader reads the problem when the field is focused. Do not rely on color or an icon alone, and do not use `title` or a placeholder as the message.',
        'On submit, tell the user that something went wrong and where. Either move focus to the **first invalid field**, or show an **error summary** at the top, focused and with `role="alert"` or a heading, linking to each field. Validate on blur or on submit rather than on every keystroke, since an error shown while someone is still typing an email is noise. And keep the data: never clear the form when validation fails.',
      ],
      walkthrough: {
        title: 'What a correct failed submit does',
        steps: [
          'The user presses Submit with an empty email. The form is not sent, and the page does not reload.',
          'The script marks the invalid field with `aria-invalid="true"` and shows the message next to it, in text.',
          'The message has an id, and the input points to it with `aria-describedby`, so the pair is linked in the accessibility tree.',
          'An error summary appears at the top with `role="alert"`, and focus moves to it, so a screen reader announces the problem at once.',
          'The summary lists each problem as a link to its field, so a keyboard user can jump straight to it.',
          'The user fixes the field. The message and `aria-invalid` are removed, and the typed data was never cleared.',
        ],
      },
      code: [
        {
          lang: 'html',
          file: 'field-error.html',
          code: `<div>
  <label for="email">Email address</label>
  <input id="email" name="email" type="email" autocomplete="email"
         aria-invalid="true" aria-describedby="email-error" />
  <p id="email-error">Enter an email address like name@example.com.</p>
</div>

<div id="summary" tabindex="-1" role="alert">
  <h2>There is a problem</h2>
  <ul><li><a href="#email">Email address: enter an email like name@example.com</a></li></ul>
</div>
<script type="module">
  document.getElementById('summary').focus();   // after a failed submit: land on the summary
</script>`,
        },
      ],
    },
    {
      heading: 'A review checklist for generated UI',
      paragraphs: [
        'When you review UI that an assistant or a library produced, these ten checks cover most real failures, and each takes a few seconds. **1. Elements**: are buttons buttons and links links, with no clickable `div`? **2. Names**: does every control, especially icon-only ones, have an accessible name? **3. Labels**: does every input have a real label, not just a placeholder? **4. Headings and landmarks**: is there one `h1`, in order, and `main` and `nav`? **5. Images**: is there meaningful `alt`, or empty for decoration? **6. Keyboard**: can you reach and operate everything, and do Escape and Enter behave? **7. Focus**: is it visible, and does it move sensibly in dialogs and after route changes?',
        '**8. Contrast**: do text and UI parts reach 4.5:1 and 3:1, in both themes? **9. States**: are loading, empty and error states present and announced, with errors in text? **10. Motion and zoom**: does it respect reduced motion, and survive 200% zoom? You can give this list to an assistant in the brief, so that it checks its own output, and use it as the template for your pull-request review. Keep a known-bad example of each fault in your test suite, so a regression is caught by CI, not by a user.',
      ],
      callout: {
        tone: 'tip',
        title: 'Put the checklist in the brief',
        body: 'Add "semantic elements, labelled controls, visible focus, 4.5:1 contrast, no clickable divs" to every UI prompt, and ask the assistant to list any place it could not comply. It prevents most faults before you review them.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'See the [Playwright accessibility testing guide](https://playwright.dev/docs/accessibility-testing), the [axe-core project](https://github.com/dequelabs/axe-core) and [eslint-plugin-jsx-a11y](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y) for the tools. WebAIM has a guide to [using VoiceOver](https://webaim.org/articles/voiceover/), and the [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/) lists every criterion. The [A11Y Project checklist](https://www.a11yproject.com/checklist/) works as a practical review list, and the [web.dev accessibility course](https://web.dev/learn/accessibility) fills in the background.',
      ],
    },
  ],
  takeaways: [
    'Layer tests: lint in the editor, axe in component tests, axe in Playwright, then manual checks.',
    'Test key states, not just the default page: dialogs, errors and dark mode.',
    'Automated tools find a subset of issues; treat a clean run as a floor, not a pass.',
    'Associate errors with fields using `aria-describedby` and `aria-invalid`, in text.',
    'On a failed submit, move focus to the first error or an error summary, and keep the data.',
    'Use a ten-point checklist for generated UI, and put it in the brief.',
  ],
  recall: [
    {
      prompt: 'What does `eslint-plugin-jsx-a11y` catch without running a browser?',
      answer: 'Static problems such as a click handler on a `div`, an image without `alt`, invalid ARIA attributes and anchors without `href`.',
    },
    {
      prompt: 'Why run axe in an end-to-end test as well as in component tests?',
      answer: 'Contrast and many layout-dependent issues need real styles and the whole page, and states like open dialogs can only be checked in the running app.',
    },
    {
      prompt: 'How do you link an error message to its input?',
      answer: 'Give the message an id and reference it with `aria-describedby` on the input, and set `aria-invalid="true"` on the field.',
    },
    {
      prompt: 'Why is a passing automated accessibility run not enough?',
      answer: 'Tools cannot judge whether alt text, names and focus order make sense, so manual keyboard and screen reader checks are still needed.',
    },
  ],
  exercises: [
    {
      title: 'Add automated checks and fix an error form',
      prompt:
        'Write a Playwright test that checks a login page with axe in both its default state and its error state (after submitting an empty form), and asserts that the error summary receives focus. Then rewrite the field markup below so that the error is announced and associated with the input.',
      starter: {
        lang: 'html',
        file: 'field.html',
        code: `<input placeholder="Email" class="error">
<span style="color:red">Invalid</span>`,
      },
      hints: [
        'The test needs two steps: load the page and analyse, then submit and analyse again.',
        'A visible label, a stable id for the message and aria-describedby will fix most of the markup.',
        'The message should say what is wrong and how to fix it, in text.',
      ],
      solution: [
        {
          lang: 'typescript',
          file: 'login.a11y.spec.ts',
          code: `import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('login page is accessible, including its error state', async ({ page }) => {
  await page.goto('/login');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Sign in' }).click();       // submit empty
  await expect(page.getByRole('alert')).toBeFocused();               // summary gets focus
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

/* field.html, fixed:
<label for="email">Email address</label>
<input id="email" name="email" type="email" autocomplete="email"
       aria-invalid="true" aria-describedby="email-error">
<p id="email-error">Enter an email address like name@example.com.</p>
*/`,
        },
      ],
      explanation:
        'The test covers the default and the error state and checks the focus behaviour. The markup gains a label, an associated message in text, and the invalid state, instead of colour alone.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A CI job that fails on accessibility regressions, a reviewed page with a recorded checklist result, and a form whose errors are announced correctly.',
    minutes: 45,
    steps: [
      'Add `eslint-plugin-jsx-a11y` (or its recommended config) to your project and fix or justify every warning.',
      'Add a Playwright test with `@axe-core/playwright` for one page in its default and error states. Break it on purpose with an unlabelled input and watch the build fail, then fix it.',
      'Run the ten-point checklist on an assistant-generated page. Record pass, fail and the fix for each point.',
      'Build the error form pattern with `aria-describedby`, `aria-invalid` and a focused summary, then listen to it with a screen reader and note how a field is announced before and after the fix.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which layer can flag a `div` with an `onClick` without running a browser?',
      [
        'A lint rule from jsx-a11y',
        'A Playwright end-to-end axe check',
        'A screen reader pass',
        'A Lighthouse report',
      ],
      0,
      'Linting analyses source code statically, so it can warn about a non-interactive element carrying a click handler as you type. The other options need a running page.',
    ),
    q(
      undefined,
      'An axe run reports no violations. What is the correct conclusion?',
      [
        'No detectable issues; manual checks still needed',
        'The page is now fully accessible to absolutely everyone',
        'The page automatically passes WCAG level AAA',
        'No keyboard testing is required after that',
      ],
      0,
      'Automated tools detect only a portion of problems. They cannot judge meaningful names, alt text or focus order, so a manual pass is still required.',
    ),
    q(
      'Spot the bug',
      'A screen reader says only "edit text" when this field is focused, and never reads the error. What is missing?',
      [
        'A label, and aria-describedby for the message',
        'A bigger font size for the error message',
        'A different input type such as number',
        'A title attribute added on the whole form element tag',
      ],
      0,
      'Without a label the field has no name, and without `aria-describedby` the message is not associated with it, so assistive technology never reads it.',
      `<input placeholder="Email" class="error">\n<span style="color:red">Invalid</span>`,
    ),
    q(
      undefined,
      'After a failed submit, what is the best place to move focus?',
      [
        'The first invalid field or an error summary',
        'The browser address bar at the top',
        'The footer links at the bottom',
        'The submit button that was just pressed by the user',
      ],
      0,
      'Moving focus to the problem tells keyboard and screen reader users that something went wrong and where. Leaving it on the button gives no signal.',
    ),
    q(
      undefined,
      'Why should an automated test also open the dialog and check it?',
      [
        'A page can pass closed yet fail when open',
        'Dialogs are never a part of the page',
        'Axe is unable to run on any closed page',
        'Dialogs do not need any focus checks at all',
      ],
      0,
      'Hidden or unopened UI is not checked in its open state. Testing each key state catches problems that appear only when the dialog, menu or error is visible.',
    ),
    q(
      'Which is better',
      'You are reviewing UI an assistant wrote. What is the most useful first step?',
      [
        'Apply a short checklist of common failures',
        'Check only that it looks right in a screenshot',
        'Run Prettier on the file',
        'Assume that the tool added labels',
      ],
      0,
      'Generated UI usually looks correct yet misses labels, names, focus and contrast. A checklist finds the common failures quickly, and none of them appear in a screenshot.',
    ),
  ],
};
