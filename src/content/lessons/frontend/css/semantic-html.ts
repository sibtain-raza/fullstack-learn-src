import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const semanticHtml: LessonSource = {
  id: 'css-semantic-html',
  title: 'Semantic HTML and forms',
  level: 'Intermediate',
  summary:
    'Why the element you choose matters more than how it looks: what the right element gives you for free, how to build forms that work with a keyboard and a screen reader, and the document basics every page needs.',
  objectives: [
    'Choose elements by meaning: landmarks, headings, lists, links, buttons and tables',
    'Build a form with labels, the right input types, autocomplete and native validation',
    'Explain what a `div` with a click handler loses compared with a `button`',
  ],
  sections: [
    {
      heading: 'Elements describe meaning, not appearance',
      paragraphs: [
        'It is easy to build any layout with `div` and `span`, and to make them look like anything with CSS. But a `div` tells the browser nothing. A `button` tells it "this is a control that can be activated", a `nav` says "this is a block of navigation links" and an `h2` says "this is a second-level heading". Browsers, search engines, screen readers and assistive tools all use that meaning. Choosing the right element is the cheapest accessibility work you can do, and it is the part generated code most often gets wrong.',
        'The meaning also arrives with **behaviour you do not have to write**. A `button` is focusable with the Tab key, activates with Enter and Space, fires click events for both, and can be disabled. A link, `<a href>`, is focusable, activates with Enter, opens in a new tab on a middle click, and can be copied. A `div` with an `onClick` has none of that: you would need to add a role, a tabindex and key handlers, and you would still miss details. The rule is to use the native element first, and reach for ARIA only when no native element fits.',
        'Use **landmark** elements to describe the page structure: `header`, `nav`, `main` (exactly one), `aside`, `footer`, and `section` or `article` for self-contained blocks. Screen reader users jump between landmarks the way sighted users scan a layout. Use **headings** `h1` to `h6` as an outline, in order, with one `h1` for the page, not to get a font size. A skipped level, or a bold `div` pretending to be a heading, breaks the outline. Use `ul` and `ol` for lists, so the count is announced, and `table` for tabular data only, with `th` cells, never for layout.',
      ],
      code: [
        {
          lang: 'html',
          file: 'page.html',
          code: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Orders - Shop admin</title>
</head>
<body>
  <header>
    <a href="/">Shop admin</a>
    <nav aria-label="Main">
      <ul>
        <li><a href="/orders" aria-current="page">Orders</a></li>
        <li><a href="/products">Products</a></li>
      </ul>
    </nav>
  </header>

  <main>
    <h1>Orders</h1>
    <section aria-labelledby="recent">
      <h2 id="recent">Recent orders</h2>
      <table>
        <caption>Orders placed this week</caption>
        <thead><tr><th scope="col">Order</th><th scope="col">Total</th></tr></thead>
        <tbody><tr><th scope="row">#1042</th><td>$48.00</td></tr></tbody>
      </table>
    </section>
  </main>

  <footer><small>&copy; 2026 Shop</small></footer>
</body>
</html>`,
        },
      ],
    },
    {
      heading: 'Links, buttons and media',
      paragraphs: [
        'The choice between a link and a button follows one question: does it **go somewhere** or **do something**? Navigating to another page or another place in the page is a link, `<a href>`. Submitting, opening a dialog, toggling a menu or deleting a row is a button, `<button type="button">`. Using a link for an action, `<a href="#" onclick=...>`, breaks middle-click and screen reader expectations, and using a button for navigation breaks opening in a new tab. A link needs an `href` to be a link at all.',
        'A button inside a form has an easy-to-miss default: its `type` is `submit`. A button you add for something else, such as "toggle password visibility", will submit the form unless you write `type="button"`. A link that opens in a new tab with `target="_blank"` should also carry `rel="noopener"` in older browsers, which prevents the new page from reaching back through `window.opener`.',
        '**Images** need an `alt` attribute that says what the image conveys, not "image of". A decorative image gets an empty `alt=""` so that screen readers skip it. Give images `width` and `height` attributes so the browser reserves the space before they load, which stops the layout shifting, and use `loading="lazy"` below the fold. Never put important text in an image; use real text, which can be resized, translated and read aloud.',
      ],
    },
    {
      heading: 'Forms that work for everyone',
      paragraphs: [
        'A form is where accessibility and usability meet most directly. Every input needs a **label** that is programmatically tied to it: either `<label for="email">` with a matching `id` on the input, or the input nested inside the label. The association does three things: a screen reader announces the label when the field is focused, clicking the label focuses the field, and the clickable area grows, which helps on touch screens. A `placeholder` is not a label. It disappears as soon as the user types, has low contrast by default and is not reliably announced.',
        'Choose the **input type** that matches the data: `email`, `tel`, `url`, `number`, `date`, `password`, `search`. The type brings a suitable mobile keyboard, built-in validation and sometimes a picker, for free. Add the `autocomplete` attribute with the standard tokens (`email`, `given-name`, `current-password`, `new-password`, `one-time-code`) so browsers and password managers can fill the field, which is a legal requirement for accessibility in some regions as well as a convenience. Group related fields, such as a set of radio buttons, in a `fieldset` with a `legend`, so the question is read with each option.',
        'Native **validation** attributes, `required`, `minlength`, `maxlength`, `min`, `max`, `pattern` and the input type itself, check values before the form submits and show the browser\'s own messages. They are a good first layer, and they are not a security measure, since anyone can bypass the browser, so the server must validate again. Listen for the form\'s `submit` event, not a click on the button, because the form can also be submitted with the Enter key. Read the values with `new FormData(form)`.',
      ],
      code: [
        {
          lang: 'html',
          file: 'signup.html',
          code: `<form id="signup" novalidate>
  <div>
    <label for="email">Email address</label>
    <input id="email" name="email" type="email" autocomplete="email" required
           aria-describedby="email-hint" />
    <p id="email-hint">We will send a receipt here.</p>
  </div>

  <div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="new-password"
           minlength="12" required />
    <button type="button" id="toggle">Show password</button>   <!-- not a submit button -->
  </div>

  <fieldset>
    <legend>Plan</legend>
    <label><input type="radio" name="plan" value="free" checked /> Free</label>
    <label><input type="radio" name="plan" value="pro" /> Pro</label>
  </fieldset>

  <button type="submit">Create account</button>
</form>

<script type="module">
  document.getElementById('signup').addEventListener('submit', (event) => {
    event.preventDefault();                       // handle it with fetch instead of reloading
    const data = Object.fromEntries(new FormData(event.target));
    console.log(data);                            // { email, password, plan }
  });
</script>`,
        },
      ],
      walkthrough: {
        title: 'What happens when a user presses Enter in a text field',
        steps: [
          'The user focuses the email field. The screen reader announces the label "Email address", the type and the hint, because of `for`/`id` and `aria-describedby`.',
          'They press Enter. The browser finds the form\'s default button, the first `type="submit"` button, and treats it as clicked.',
          'Before firing `submit`, the browser runs native validation. A missing or malformed email stops the process and focuses the first invalid field with a message.',
          'If validation passes, the form fires the `submit` event. Our listener calls `preventDefault()` so the page does not reload.',
          '`new FormData(event.target)` collects every named, enabled field into key and value pairs, and we send them with `fetch`.',
          'If the "Show password" button had no `type="button"`, pressing it would also have submitted the form, which is the common bug.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Placeholders are not labels',
        body: 'A field with only a placeholder has no accessible name once the user starts typing, and the grey hint text often fails the contrast rules. Keep a visible label and use the placeholder, if at all, for an example value.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The web.dev courses on [HTML](https://web.dev/learn/html) and [forms](https://web.dev/learn/forms) cover this material with examples, and MDN has a [reference of all elements](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements) and guides to [structuring content](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content) and [forms](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms). The [autocomplete attribute reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete) lists the standard tokens, and the [A11Y Project checklist](https://www.a11yproject.com/checklist/) is a handy review list.',
      ],
    },
  ],
  takeaways: [
    'Choose the element for its meaning and behaviour, not its look.',
    'Landmarks and an ordered heading outline let assistive technology navigate the page.',
    'A link goes somewhere; a button does something. A button inside a form defaults to `type="submit"`.',
    'Every image needs `alt`, empty for decorative ones, plus `width` and `height`.',
    'Every input needs a real, associated label; a placeholder is not one.',
    'Native validation is a convenience, never a security check; validate again on the server.',
  ],
  recall: [
    {
      prompt: 'What does a `button` give you that a `div` with a click handler does not?',
      answer: 'Keyboard focus, activation with Enter and Space, a disabled state and the right role for screen readers, all without extra code.',
    },
    {
      prompt: 'How do you tie a label to an input?',
      answer: 'Use `<label for="id">` with a matching `id` on the input, or nest the input inside the label.',
    },
    {
      prompt: 'What is the default `type` of a button inside a form, and what is the risk?',
      answer: 'It is `submit`, so a button meant for something else will submit the form unless you set `type="button"`.',
    },
    {
      prompt: 'When should an image have an empty `alt`?',
      answer: 'When it is purely decorative, so that screen readers skip it. Meaningful images need a description of what they convey.',
    },
  ],
  exercises: [
    {
      title: 'Fix the generated markup',
      prompt:
        'An assistant produced the markup below. List every semantic and accessibility problem you can find, and rewrite it correctly. There are at least eight.',
      starter: {
        lang: 'html',
        file: 'generated.html',
        code: `<div class="top">
  <div class="logo" onclick="location='/'">Shop</div>
  <div class="menu">
    <span onclick="go('/orders')">Orders</span>
    <span onclick="go('/products')">Products</span>
  </div>
</div>
<div class="title">Orders</div>
<img src="/hero.jpg">
<input placeholder="Search orders" onkeyup="search(this.value)">
<div class="btn" onclick="save()">Save</div>
<form>
  <input placeholder="Email">
  <button onclick="togglePassword()">Show</button>
</form>`,
      },
      hints: [
        'Which of these are navigation, which are actions, and which are headings?',
        'What does each input need that it does not have?',
        'Check the button inside the form: what type is it?',
      ],
      solution: [
        {
          lang: 'html',
          file: 'fixed.html',
          code: `<header>
  <a href="/">Shop</a>
  <nav aria-label="Main">
    <ul>
      <li><a href="/orders">Orders</a></li>
      <li><a href="/products">Products</a></li>
    </ul>
  </nav>
</header>
<main>
  <h1>Orders</h1>
  <img src="/hero.jpg" alt="Packed orders on a shelf" width="1200" height="400">

  <form role="search">
    <label for="q">Search orders</label>
    <input id="q" type="search" name="q">
  </form>

  <button type="button" onclick="save()">Save</button>

  <form>
    <label for="email">Email</label>
    <input id="email" type="email" name="email" autocomplete="email" required>
    <button type="button" onclick="togglePassword()">Show</button>
  </form>
</main>`,
        },
      ],
      explanation:
        'Links replace click handlers on text, landmarks and a heading give the page structure, every control has a label and the right type, and the extra button no longer submits the form.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A signup page built with semantic elements, tested with the keyboard alone and with a screen reader, with an accessibility tree that matches the visual design.',
    minutes: 40,
    steps: [
      'Build the page from the lesson with landmarks, a heading outline, a form with labels, `autocomplete` and `fieldset`. Put no `onclick` on any non-button element.',
      'Put your mouse aside and complete the form with Tab, Shift+Tab, Space and Enter only. Note any control you cannot reach or operate.',
      'Open the Accessibility panel in DevTools and inspect the tree. Check that each control has a name and a role, and that headings are in order.',
      'Turn on VoiceOver (Cmd+F5 on macOS) or NVDA, and listen to the page once. Write down one thing that sounded wrong and fix it.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Keyboard users cannot activate this control, and screen readers do not announce it as a control. What is the fix?',
      [
        'Use a button element',
        'Add a larger font size',
        'Add a hover style',
        'Wrap it in a section',
      ],
      0,
      'A `div` has no role, focus or keyboard behaviour. A native `button` provides all of them without extra code.',
      `<div class="btn" onclick="save()">Save</div>`,
    ),
    q(
      'Spot the bug',
      'Clicking "Show" submits the form unexpectedly. What is the cause?',
      [
        'A button in a form defaults to type submit',
        'Buttons are not allowed to hold any text',
        'The form element has no action attribute set',
        'The password input lacks a placeholder text',
      ],
      0,
      'Inside a form, a button without a `type` is a submit button. Setting `type="button"` makes it a plain control.',
      `<form>\n  <input type="password" name="pw">\n  <button onclick="toggle()">Show</button>\n</form>`,
    ),
    q(
      undefined,
      'Which element correctly describes a block of main navigation links?',
      ['nav', 'div class="nav"', 'section', 'menu'],
      0,
      '`nav` is a landmark that assistive technology can list and jump to. A div with a class carries no meaning, and `menu` is for toolbars.',
    ),
    q(
      undefined,
      'A purely decorative divider image should have which alt value?',
      ['An empty string', 'divider image', 'The file name', 'No alt attribute at all'],
      0,
      'An empty `alt=""` tells screen readers to skip the image. Omitting the attribute makes some of them read out the file name.',
    ),
    q(
      undefined,
      'Which labelling approach is correct for a text field?',
      [
        'A label whose for matches the input id',
        'Only a placeholder',
        'A title on the form',
        'Text placed next to the input in a div',
      ],
      0,
      'A programmatic association makes the label announced and clickable. A placeholder disappears when typing and is not a dependable name.',
    ),
    q(
      'Which is better',
      'You must send form data with fetch instead of reloading the page. Which approach is best?',
      [
        'Handle the submit event and call preventDefault',
        'Add a click handler to the submit button only, not the form',
        'Remove the form element and use plain inputs',
        'Use a link that has been styled as a button',
      ],
      0,
      'The submit event also fires when a user presses Enter in a field, and it runs after native validation. A click handler on the button misses that path.',
    ),
  ],
};
