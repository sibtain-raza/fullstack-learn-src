import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const domEvents: LessonSource = {
  id: 'js-dom-events',
  title: 'The DOM and events',
  level: 'Intermediate',
  summary:
    'How the page is represented as a tree you can read and change, what makes DOM updates expensive, and how events travel through that tree so that one listener can serve a whole list.',
  objectives: [
    'Select, create and modify DOM nodes safely, and avoid unsafe `innerHTML`',
    'Explain capturing, target and bubbling, and use event delegation',
    'Avoid layout thrashing and clean up listeners and observers',
  ],
  sections: [
    {
      heading: 'The page is a tree of objects',
      paragraphs: [
        'You met the DOM in the browser lesson as the tree the parser builds from HTML. From JavaScript it appears as objects: `document` is the root, and every element, piece of text and comment is a **node** with properties and methods. You read and change the page by reading and changing these objects, and the browser re-renders when you do. Every framework you will use, including React, does exactly this behind the scenes.',
        'To find elements use `document.querySelector(selector)` for the first match and `querySelectorAll(selector)` for all matches. They take any CSS selector. `getElementById` is a little faster and fine for ids. Avoid relying on the live collections returned by older methods such as `getElementsByClassName`, which change as the page changes. To read or write content, `textContent` sets plain text and is safe. `innerHTML` parses a string as HTML and **runs any markup in it**, so putting user-provided text into `innerHTML` is the classic cross-site scripting hole. Build elements with `createElement` and `append`, or use `textContent`, and reserve `innerHTML` for markup you wrote yourself.',
        'Attributes and properties are related but not identical. An attribute is what is written in the HTML (`value="x"`); a property is the live state on the object (`input.value`). For a text input the attribute is the starting value and the property is what the user has typed, and you almost always want the property. Change classes with `classList.add`, `remove` and `toggle` instead of editing the `className` string, and set styles by toggling classes instead of writing inline styles.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'dom.js',
          code: `const list = document.querySelector('#todos');

function addTodo(text) {
  const li = document.createElement('li');
  li.textContent = text;                       // safe: text, never parsed as HTML
  li.classList.add('todo');
  list.append(li);
}

addTodo('Buy milk');

const name = new URLSearchParams(location.search).get('name') ?? 'friend';
greeting.textContent = 'Hello, ' + name;       // good
// greeting.innerHTML = 'Hello, ' + name;      // XSS if name contains <img onerror=...>

const box = document.querySelector('.panel');
box.classList.toggle('open');                  // style through classes
console.log(box.dataset.id);                   // reads data-id="..." from the HTML`,
        },
      ],
    },
    {
      heading: 'Events travel through the tree',
      paragraphs: [
        'When you click, the browser creates an **event** object and sends it along a path through the DOM. It goes in three phases. In **capturing**, it travels from the root down toward the element you clicked. It then reaches the **target**, the element itself. Finally, in **bubbling**, it travels back up through each ancestor to the root. A listener added with `addEventListener("click", fn)` runs during bubbling by default, so a click on a button inside a card inside a list also triggers click listeners on the card and the list.',
        'The event object gives you what you need. `event.target` is the element that was actually clicked, `event.currentTarget` is the element the listener is attached to, `event.preventDefault()` stops the browser\'s default action (following a link, submitting a form) and `event.stopPropagation()` stops the event travelling further. Use `stopPropagation` rarely, because it hides the event from listeners elsewhere, which makes bugs hard to find.',
        'Bubbling enables **event delegation**: instead of attaching a listener to each item in a list, attach one to the parent and look at `event.target` to see which item was clicked. This uses less memory, works for items added later, and means you do not need to add and remove a listener whenever the list changes. Use `event.target.closest(selector)` to find the item even when the click landed on a child inside it. Events that do not bubble, such as `focus`, have bubbling cousins (`focusin`) for exactly this.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'delegation.js',
          code: `// One listener for the whole list, including items added later
list.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action="delete"]');
  if (!button || !list.contains(button)) return;     // clicked something else
  button.closest('li').remove();
});

// Listeners must be cleaned up when their element or screen goes away
const controller = new AbortController();
window.addEventListener('resize', onResize, { signal: controller.signal });
window.addEventListener('keydown', onKey, { signal: controller.signal });
// later:
controller.abort();                                  // removes both listeners at once

form.addEventListener('submit', (event) => {
  event.preventDefault();                            // stop the full page reload
  save(new FormData(form));
});`,
        },
      ],
      walkthrough: {
        title: 'What happens when you click a delete button inside a list item',
        steps: [
          'The click happens on a `<button>` inside an `<li>` inside the `<ul id="todos">`. The browser builds the event path from `window` down to the button.',
          'Capturing runs first. Listeners registered for the capture phase on `window`, `document` and the ancestors run in order from the top. Most code does not use this phase.',
          'The event reaches the target, the button. Any listener directly on it runs, with `event.target` and `event.currentTarget` both the button.',
          'Bubbling begins. The event travels up to the `<li>`, then to the `<ul>`. Our delegated listener is on the `<ul>`, so it runs here, with `currentTarget` the list and `target` still the button.',
          'The handler calls `closest("button[data-action=delete]")`, confirms the click was on a delete button, finds its `<li>` and removes it from the page.',
          'The event continues to bubble to `document` and `window`, unless something called `stopPropagation`.',
        ],
      },
    },
    {
      heading: 'Why DOM updates are costly',
      paragraphs: [
        'Changing the DOM can force the browser to recompute layout and repaint, as the rendering pipeline showed. The worst pattern is **layout thrashing**: reading a layout value such as `offsetHeight` or `getBoundingClientRect()` right after writing a style, inside a loop. Each read forces the browser to apply the pending change and recalculate layout immediately, so a loop over 500 items does 500 layouts. The fix is to **batch**: do all the reads first, then all the writes.',
        'A few habits keep updates cheap. Build a group of new nodes in a `DocumentFragment` or a detached element and insert it once. Prefer changing classes to changing many inline styles. Use `requestAnimationFrame` for visual updates so they line up with the next paint. And do not touch the DOM at all if you can avoid it, which is the idea behind frameworks that compare the old and new description of the UI and apply only the difference.',
        'For reacting to the page instead of polling it, use observers. `IntersectionObserver` tells you when an element enters the viewport, the right tool for lazy loading and infinite scroll, while `ResizeObserver` reports size changes and `MutationObserver` reports DOM changes. They are far cheaper than a scroll listener that measures positions on every event, and like listeners they should be disconnected when no longer needed.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never put user input in innerHTML',
        body: 'If any part of the string comes from a user, a URL or an API, treat `innerHTML` as unsafe. Use `textContent`, or build elements with `createElement`. If you must render rich text, sanitise it with a library first.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [document chapters](https://javascript.info/document) of the Modern JavaScript Tutorial cover the tree, searching and modifying it. Its chapters on [bubbling and capturing](https://javascript.info/bubbling-and-capturing) and [event delegation](https://javascript.info/event-delegation) are clear and have diagrams. On MDN, read the [introduction to the DOM](https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction), the guide to [event bubbling](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling) and the reference for [IntersectionObserver](https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver).',
      ],
    },
  ],
  takeaways: [
    'The DOM is a tree of node objects; changing them changes the page.',
    'Use `textContent` or `createElement` for user data; `innerHTML` with user input is an XSS risk.',
    'Events capture down, hit the target, then bubble up.',
    'Event delegation puts one listener on a parent and uses `event.target.closest(...)`.',
    'Batch reads before writes to avoid layout thrashing.',
    'Remove listeners and disconnect observers when their screen goes away.',
  ],
  recall: [
    {
      prompt: 'What are the three phases of event propagation?',
      answer: 'Capturing (root to target), the target phase, and bubbling (target back up to the root).',
    },
    {
      prompt: 'What is event delegation and why use it?',
      answer: 'One listener on a parent handles events from its children by checking `event.target`. It saves memory and works for items added later.',
    },
    {
      prompt: 'What is the difference between `event.target` and `event.currentTarget`?',
      answer: '`target` is the element that was actually clicked. `currentTarget` is the element the running listener is attached to.',
    },
    {
      prompt: 'What is layout thrashing and how do you avoid it?',
      answer: 'Alternating DOM reads of layout values with style writes forces repeated layout. Do all reads first, then all writes.',
    },
  ],
  exercises: [
    {
      title: 'Delegate, sanitise and batch',
      prompt:
        'Build a todo list where one listener on the `ul` handles both a Delete button and a checkbox toggle for every item, including ones added later. Make sure the text a user types cannot inject HTML. Then fix `resizeAll`, which reads and writes layout inside a loop, so that it triggers layout only once.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `const list = document.querySelector('#todos');
function addTodo(text) {
  const li = document.createElement('li');
  li.innerHTML = '<input type="checkbox"> ' + text + ' <button data-action="delete">x</button>';   // unsafe
  list.append(li);
}
// your delegated listener here

function resizeAll(boxes) {
  boxes.forEach((box) => {
    box.style.width = box.parentElement.offsetWidth / 2 + 'px';   // read, write, read, write ...
  });
}`,
      },
      hints: [
        'Create the text node with textContent in its own span so it is never parsed as HTML.',
        'In the listener, use closest to identify the delete button or the checkbox, then act on its li.',
        'For resizeAll, gather all widths in one pass, then write all the styles in a second pass.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `function addTodo(text) {
  const li = document.createElement('li');
  const box = document.createElement('input');
  box.type = 'checkbox';
  const label = document.createElement('span');
  label.textContent = text;                       // safe
  const del = document.createElement('button');
  del.dataset.action = 'delete';
  del.textContent = 'x';
  li.append(box, ' ', label, ' ', del);
  list.append(li);
}

list.addEventListener('click', (event) => {
  const del = event.target.closest('button[data-action="delete"]');
  if (del && list.contains(del)) del.closest('li').remove();
});
list.addEventListener('change', (event) => {
  if (event.target.matches('input[type="checkbox"]')) {
    event.target.closest('li').classList.toggle('done', event.target.checked);
  }
});

function resizeAll(boxes) {
  const widths = boxes.map((box) => box.parentElement.offsetWidth / 2);   // all reads
  boxes.forEach((box, i) => { box.style.width = widths[i] + 'px'; });     // then all writes
}`,
        },
      ],
      explanation:
        'Delegation keeps listeners constant as the list changes, textContent removes the injection risk, and separating reads from writes means the browser lays out once instead of once per box.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working todo list with delegated events, safe rendering, an IntersectionObserver lazy-loader, and a Performance trace that shows layout thrashing before and after the fix.',
    minutes: 40,
    steps: [
      'Build the todo list from the exercise. Try adding the text `<img src=x onerror=alert(1)>` and confirm it appears as text and does nothing. Then switch to `innerHTML` briefly to see the difference, and switch back.',
      'Add one delegated listener and confirm that deleting and toggling work for items added after page load. Log how many listeners exist using `getEventListeners(list)` in DevTools.',
      'Create 500 boxes and resize them with the read-write loop. Record a trace and find the repeated layout events. Rewrite it to batch reads and writes and record again, and compare the total layout time.',
      'Add an `IntersectionObserver` that loads an image only when it scrolls into view, then disconnect the observer once the image has loaded.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The user clicks the inner button. What is logged, in order?',
      ['inner, outer', 'outer, inner', 'inner only', 'outer only'],
      0,
      'Listeners run during bubbling by default, from the target upward. The button\'s listener runs first, then its ancestor\'s.',
      `outer.addEventListener('click', () => console.log('outer'));\ninner.addEventListener('click', () => console.log('inner'));\n// <div id="outer"><button id="inner"></button></div>`,
    ),
    q(
      'Spot the bug',
      'A visitor opens the page with `?name=<img src=x onerror=alert(1)>` and a script runs. What is the cause?',
      [
        'innerHTML parses user input as HTML',
        'URLSearchParams cannot read the name parameter',
        'The greeting element is hidden',
        'Alerts only run on mobile',
      ],
      0,
      '`innerHTML` turns the query string into real elements and runs their handlers. Setting `textContent` would display the text without parsing it.',
      `const name = new URLSearchParams(location.search).get('name');\ngreeting.innerHTML = 'Hello, ' + name;`,
    ),
    q(
      undefined,
      'You have a list of 1,000 items that changes often, and each needs a click handler. What is the best approach?',
      [
        'One delegated listener on the parent',
        'A listener on every item',
        'A setInterval that polls and checks each item',
        'A global variable per item',
      ],
      0,
      'Delegation uses a single listener, works for items added later and needs no cleanup as the list changes. A listener per item costs memory and bookkeeping.',
    ),
    q(
      undefined,
      'What does `event.currentTarget` refer to inside a delegated handler on a `ul`?',
      [
        'The ul the listener is attached to',
        'The li that was clicked',
        'The button inside the li',
        'The document element',
      ],
      0,
      '`currentTarget` is always the element that owns the running listener, here the list. `target` is the deepest element that received the click.',
    ),
    q(
      'Spot the bug',
      'Resizing 500 boxes is very slow. What is the likely cause?',
      [
        'It reads layout and writes styles each pass',
        'forEach cannot change element styles at all',
        'offsetWidth is never returned as a number',
        'Boxes must be removed from the page first',
      ],
      0,
      'Reading `offsetWidth` after a write forces a layout every time, so the loop lays out 500 times. Read all values first, then write.',
      `boxes.forEach((box) => {\n  box.style.width = box.parentElement.offsetWidth / 2 + 'px';\n});`,
    ),
    q(
      'Which is better',
      'You want to load images only when they are about to be seen. Which tool is the most efficient?',
      [
        'IntersectionObserver',
        'A scroll listener measuring every image',
        'setInterval every 100 ms',
        'Loading all images at once',
      ],
      0,
      'An observer reports when elements enter the viewport without you measuring positions on every scroll event, so it is far cheaper than a scroll handler.',
    ),
  ],
};
