import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const animationMotion: LessonSource = {
  id: 'css-animation-motion',
  title: 'Animation and motion: transitions, keyframes, FLIP and view transitions',
  level: 'Intermediate',
  summary:
    'How to author motion that helps users: CSS transitions and keyframes, easing and duration, the Web Animations API, the FLIP technique for layout changes, view transitions for page and state changes, exit animations in React, and respecting `prefers-reduced-motion`.',
  objectives: [
    'Choose between a transition, a keyframe animation and the Web Animations API',
    'Pick durations and easing that feel right, and animate only properties that are cheap',
    'Animate layout changes with FLIP and page or state changes with the View Transitions API',
    'Respect reduced-motion preferences by replacing movement, not just deleting it',
  ],
  sections: [
    {
      heading: 'Transitions: from one state to another',
      paragraphs: [
        'A **transition** animates a property between two values when something changes it: a hover, a focus, a class toggled by JavaScript. You declare it on the element, usually on the **base** state so that it runs both ways: `transition: transform 200ms ease-out, opacity 200ms ease-out;`. The four parts are the property, the **duration**, the **timing function** (easing) and an optional **delay**. The browser works out every frame between the old and the new value; you only describe the endpoints.',
        'Three rules prevent most transition problems. First, name the properties. `transition: all` animates everything that changes, including properties you never meant to animate and some that are expensive, and it breaks when a teammate adds a new rule. Second, **only properties with a numeric midpoint can be animated**. `width`, `opacity`, `transform` and `color` can; `display: none` to `block` cannot, and neither can `height: auto`, because the browser cannot compute a value halfway between 0 and "auto". Third, a transition needs a **starting value**: an element that has just been inserted into the page has no previous style to move from, so it simply appears.',
        'Two newer features address the last two limits. **`@starting-style`** defines the style an element animates *from* when it first renders, so a freshly inserted element or a dialog can fade in with a plain transition. **`transition-behavior: allow-discrete`** lets discrete properties such as `display` take part, so an element can fade out and only then switch to `display: none`. Both are available in current browsers, but check support for your audience. For the long-standing `height: auto` problem, a reliable pattern is to animate a grid track instead: put the content in a grid whose `grid-template-rows` goes from `0fr` to `1fr`, with `overflow: hidden` on the child.',
        'Transitions are the right tool for **simple, interruptible state changes**. If the user moves the pointer away halfway through, the browser reverses from the current value, with no code from you. They are less suited to sequences, loops or anything that must play on its own, which is the job of keyframes.',
      ],
      code: [
        {
          lang: 'css',
          file: 'transitions.css',
          code: `.button {
  transform: translateY(0);
  opacity: 1;
  transition: transform 150ms ease-out, opacity 150ms ease-out;  /* named, not "all" */
}
.button:hover { transform: translateY(-2px); }
.button:active { transform: translateY(0); opacity: 0.9; }

/* Fade a dialog in and out, including display. Newer CSS: check support. */
dialog {
  opacity: 0;
  transition: opacity 200ms ease-out, display 200ms allow-discrete, overlay 200ms allow-discrete;
}
dialog[open] { opacity: 1; }
@starting-style { dialog[open] { opacity: 0; } }   /* where it animates from on first render */

/* Expand a panel to its natural height with no JavaScript */
.panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 250ms ease; }
.panel.open { grid-template-rows: 1fr; }
.panel > .inner { overflow: hidden; }`,
        },
      ],
    },
    {
      heading: 'Keyframes, easing and duration',
      paragraphs: [
        'A **keyframe animation** describes a sequence. You name it with `@keyframes`, give stops (`from` and `to`, or percentages), and attach it with `animation: name 600ms ease-out 1 both`. Unlike a transition it does not wait for a state change: it plays when the rule applies, can repeat (`infinite`), alternate direction, and be paused with `animation-play-state`. The property that surprises people is **`animation-fill-mode`**. By default an animation leaves no trace after it ends, so an element snaps back to its original style. `forwards` keeps the last keyframe, `backwards` applies the first keyframe during the delay, and `both` does both. Without `backwards`, an element with a delay flashes its final style before the animation begins.',
        'Motion has to feel right, and two numbers decide that. **Duration**: feedback to a click or hover should land in about 100 to 200ms, small movements such as a menu opening in 150 to 250ms, and large movements such as a full-screen transition in 300 to 500ms. Below about 100ms an effect reads as instant, and above 500ms users start waiting for the interface. Exits should be a little faster than entrances. **Easing** describes how speed changes. `ease-out` (fast then slow) suits things entering, because they arrive and settle. `ease-in` (slow then fast) suits things leaving. `ease-in-out` suits movement across the screen. `linear` is right only for constant motion such as a progress bar or a spinner. For a custom curve use `cubic-bezier()`, and the newer `linear()` function can approximate springs and bounces with a list of points.',
        'The cost of an animation depends on **which property** it changes, as the rendering lesson explains. Changing `transform` and `opacity` can usually be handled by the compositor on the GPU without layout or paint, so they stay smooth even when the main thread is busy. Changing `width`, `height`, `top`, `left` or `margin` forces layout every frame, and `box-shadow`, `background` and `filter` force paint. The rule is to **move with `transform`, fade with `opacity`**, and to avoid `will-change` unless a measured animation needs it, since every promoted layer costs memory.',
        'Two more tools are worth knowing. **Scroll-driven animations** (`animation-timeline: scroll()` or `view()`) tie progress to scroll position instead of time, for progress bars and reveal effects, but support is still uneven, so treat them as enhancement. And an animation should never be the only way information is conveyed: if a validation error is shown by a shake, it also needs text.',
      ],
      code: [
        {
          lang: 'css',
          file: 'keyframes.css',
          code: `@keyframes slide-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

.toast {
  animation: slide-in 220ms ease-out both;   /* "both": hold the start during a delay, keep the end */
}

@keyframes spin { to { transform: rotate(360deg); } }
.spinner { animation: spin 800ms linear infinite; }   /* linear is right for constant motion */

/* Stagger a list with a custom property set per item */
.list > li {
  animation: slide-in 300ms ease-out both;
  animation-delay: calc(var(--i, 0) * 40ms);    /* style="--i: 3" on each li */
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Animate with transform and opacity',
        body: 'To move an element, animate `transform: translate()`, not `top` or `left`. To resize, use `transform: scale()` where the look allows it. Check the Performance panel: if you see "Layout" on every frame, the animation is using the wrong property.',
      },
    },
    {
      heading: 'FLIP, the Web Animations API and view transitions',
      paragraphs: [
        'CSS cannot animate a change it did not cause: when an item moves because the list around it changed, it is simply in a new place. **FLIP** (First, Last, Invert, Play) solves this with one measurement and a transform. Measure the element\'s **first** position, apply the change so it lands in its **last** position, measure again, then **invert**: apply a transform that moves it back to where it started so that nothing looks different. Finally **play**: remove the transform with a transition, and it glides to its real position. Because the animated property is `transform`, it stays cheap even though the layout change itself was expensive.',
        'For driving this from JavaScript, use the **Web Animations API**: `element.animate(keyframes, options)` runs the same animation engine as CSS, returns an `Animation` object, and gives you `finished` (a promise), `cancel()`, `reverse()` and `pause()`. It is the clean way to write FLIP, to start an animation from an event handler, and to wait for it to end without listening for `animationend` events. Prefer it over animating with `requestAnimationFrame` and manually updating styles, which runs on the main thread and fights with the browser\'s scheduler.',
        'For changes of whole views, the **View Transitions API** does the FLIP work for you. Call `document.startViewTransition(() => updateTheDom())`: the browser captures a screenshot of the old state, runs your update, captures the new state, and cross-fades between them as pseudo-elements you can style (`::view-transition-old(root)`, `::view-transition-new(root)`). Give an element a `view-transition-name` and the browser treats it as the same object in both states and animates its position and size, which is how a thumbnail can appear to grow into a hero image. It works for same-document updates in current Chrome, Edge and Safari, and is arriving in other browsers, with cross-document navigations enabled by `@view-transition { navigation: auto; }`. Always **feature-detect** (`if (document.startViewTransition)`) and fall back to updating immediately, so the interface still works everywhere.',
        'In React, animation has one particular difficulty: **exit animations**. When state removes an element, React unmounts it immediately, so there is nothing left to fade out. You can keep the element mounted until the animation ends (set an "exiting" state, then remove on `transitionend` or `animationend`), use a library such as Motion with its `AnimatePresence`, or use the native top layer with `@starting-style` and `allow-discrete` as shown above. Listening for `transitionend` has a trap: it fires once per property, bubbles from children, and never fires if the transition is skipped (for instance with reduced motion), so add a timeout fallback or check `event.target`.',
      ],
      walkthrough: {
        title: 'FLIP a card that moves when a filter removes the cards before it',
        steps: [
          'The grid shows six cards. The user applies a filter that removes the first two, so the other four reflow and jump to new positions. We want them to glide instead.',
          '**First:** before changing the list, call `getBoundingClientRect()` on each remaining card and store its position in a map keyed by the card id.',
          'Apply the change: remove the filtered cards from the DOM. The remaining cards are immediately laid out at their new **last** positions, and the browser has not painted yet.',
          '**Last:** measure each remaining card again with `getBoundingClientRect()`. For each card, work out the difference: `dx = first.left - last.left`, `dy = first.top - last.top`.',
          '**Invert:** for each card whose position changed, set `transform: translate(dx, dy)` with no transition. The card now looks as though it is still at its old position, and the user sees no jump.',
          '**Play:** in the next frame, animate the transform back to `translate(0, 0)` with `card.animate([{ transform: translate(dx,dy) }, { transform: none }], { duration: 250, easing: "ease-out" })`. The card glides to its true position, and the browser only animates `transform`, so layout is not recomputed every frame.',
        ],
      },
      code: [
        {
          lang: 'js',
          file: 'flip.js',
          code: `// FLIP with the Web Animations API
function flip(container, mutate) {
  const items = [...container.children];
  const first = new Map(items.map((el) => [el, el.getBoundingClientRect()]));   // First

  mutate();                                                                      // Last: change the DOM

  for (const el of container.children) {
    const before = first.get(el);
    if (!before) continue;                          // new elements have no "first"
    const after = el.getBoundingClientRect();
    const dx = before.left - after.left;
    const dy = before.top - after.top;
    if (dx === 0 && dy === 0) continue;
    el.animate(                                       // Invert + Play in one call
      [{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'none' }],
      { duration: 250, easing: 'ease-out' },
    );
  }
}

// View Transitions with a safe fallback
function navigate(update) {
  if (!document.startViewTransition) return update();      // unsupported: just update
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  document.startViewTransition(update);
}`,
        },
      ],
    },
    {
      heading: 'Reduced motion and when not to animate',
      paragraphs: [
        'Large movement, parallax, zooming and spinning can trigger nausea, dizziness and migraines for people with vestibular disorders, and many users set **"reduce motion"** in their operating system. The `prefers-reduced-motion: reduce` media query is how your CSS sees that. The WCAG guidance behind it is criterion 2.3.3 (animation from interactions, level AAA) and, at the level most laws require, 2.2.2 (content that moves or auto-plays for more than five seconds needs a way to pause, stop or hide it).',
        'The right response is usually to **replace** motion rather than delete all feedback. Swap a slide for a fade, a parallax scroll for a still image, and an auto-playing carousel for one that waits for the user. A global rule that sets every `animation-duration` to `0.001ms` is a common blunt fix, and it is acceptable as a safety net, but it removes the information that motion carried, and it can break code that waits for `animationend`. Design the reduced version on purpose.',
        'Finally, ask whether the animation earns its place. Motion is useful when it explains something: where an element came from or went, which element changed, or that work is in progress. It is a cost when it delays the user (a 600ms transition before every page), repeats forever beside content they are trying to read, or is the only signal of an error. Keep durations short, keep the page usable while animating, and test on a slow phone with CPU throttling in DevTools, because animation that is smooth on your laptop may drop frames on the devices your users own.',
      ],
      code: [
        {
          lang: 'css',
          file: 'reduced-motion.css',
          code: `/* Design the reduced version on purpose: replace movement with a fade */
.toast { animation: slide-in 220ms ease-out both; }

@media (prefers-reduced-motion: reduce) {
  .toast { animation: fade-in 150ms linear both; }   /* still tells the user, with no movement */
}
@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }

/* Safety net: stop long, looping and parallax motion */
@media (prefers-reduced-motion: reduce) {
  .spinner { animation-duration: 2s; }        /* slower, still shows activity */
  .parallax { transform: none !important; }
  html { scroll-behavior: auto; }
}`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Josh Comeau\'s [An Interactive Guide to CSS Transitions](https://www.joshwcomeau.com/animation/css-transitions/) and [Keyframe Animations](https://www.joshwcomeau.com/animation/keyframe-animations/) are the best introductions. Paul Lewis\'s [FLIP Your Animations](https://aerotwist.com/blog/flip-your-animations/) explains the technique, and the Chrome team\'s [View Transitions guide](https://developer.chrome.com/docs/web-platform/view-transitions) covers the API and the cross-document form. MDN documents [`Element.animate()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/animate) and [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion), and web.dev\'s [animations guide](https://web.dev/learn/css/animations) is a good reference. For React exit animations, see the [Motion documentation](https://motion.dev/docs/react-animate-presence).',
      ],
    },
  ],
  takeaways: [
    'Transitions animate between two states and are interruptible; keyframes play a sequence. Name properties instead of using `transition: all`.',
    '`display` and `height: auto` do not animate by default; use `@starting-style`, `allow-discrete` or a grid-track trick, and check support.',
    'Move with `transform`, fade with `opacity`: they avoid layout and paint, and run smoothly on the compositor.',
    '`ease-out` for entering, `ease-in` for leaving, `linear` only for constant motion. UI feedback should take roughly 100 to 300ms.',
    'FLIP animates changes CSS did not cause: measure, change, invert with a transform, then play.',
    'Feature-detect view transitions, and replace motion under `prefers-reduced-motion` rather than just removing it.',
  ],
  recall: [
    {
      prompt: 'Why is `transition: all` discouraged?',
      answer: 'It animates every property that changes, including ones you did not intend and some that force layout or paint, and it silently changes behaviour when someone adds a new style. Name the properties instead.',
    },
    {
      prompt: 'Which two properties are cheapest to animate, and why?',
      answer: '`transform` and `opacity`: the compositor can animate them on the GPU without recalculating layout or repainting, so they stay smooth even when the main thread is busy.',
    },
    {
      prompt: 'What does `animation-fill-mode: both` do?',
      answer: 'It applies the first keyframe during the delay (backwards) and keeps the last keyframe after the animation ends (forwards), so the element does not flash or snap back.',
    },
    {
      prompt: 'List the four steps of FLIP.',
      answer: 'First (measure the start position), Last (apply the change and measure the end), Invert (apply a transform that puts it back at the start), Play (animate the transform to none).',
    },
    {
      prompt: 'How should you respond to `prefers-reduced-motion: reduce`?',
      answer: 'Replace large movement, parallax and auto-play with gentler alternatives such as a fade or a still image, rather than removing all feedback. Keep essential information, and design that version deliberately.',
    },
  ],
  exercises: [
    {
      title: 'Animate a notification list properly',
      prompt:
        'Build a list of notifications. (1) New items slide in from below and fade in, using keyframes with no flash before a staggered delay. (2) Dismissing an item fades it out, then removes it from the DOM, with a fallback so it is still removed if the transition never fires. (3) The remaining items glide up into the gap instead of jumping, using FLIP. (4) With `prefers-reduced-motion: reduce`, the slide becomes a plain fade and the glide is skipped.',
      starter: {
        lang: 'js',
        file: 'notifications.js',
        code: `const list = document.querySelector('.notifications');

list.addEventListener('click', (event) => {
  const item = event.target.closest('.notification');
  if (!item) return;
  // TODO: fade out, then remove, then FLIP the rest
  item.remove();
});`,
      },
      hints: [
        'Use animation-fill-mode so the staggered items do not flash their final style before their delay ends.',
        'Remove on transitionend, but also set a timeout slightly longer than the duration in case the event never fires.',
        'Record First positions before removing the item, then call animate() on the others after it is gone.',
        'Read matchMedia("(prefers-reduced-motion: reduce)").matches in the script to skip FLIP.',
      ],
      solution: [
        {
          lang: 'css',
          file: 'notifications.css',
          code: `@keyframes in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }

.notification { animation: in 250ms ease-out both; animation-delay: calc(var(--i, 0) * 40ms); }
.notification.leaving { opacity: 0; transition: opacity 180ms ease-in; }

@media (prefers-reduced-motion: reduce) {
  .notification { animation-name: fade; }
}`,
        },
        {
          lang: 'js',
          file: 'notifications.js',
          code: `const list = document.querySelector('.notifications');
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function removeWithFlip(item) {
  const others = [...list.children].filter((el) => el !== item);
  const first = new Map(others.map((el) => [el, el.getBoundingClientRect()]));

  const finish = () => {
    if (!item.isConnected) return;
    item.remove();                                           // Last
    if (reduce()) return;
    for (const el of others) {
      const dy = first.get(el).top - el.getBoundingClientRect().top;   // Invert
      if (dy) el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }],
        { duration: 200, easing: 'ease-out' });                        // Play
    }
  };

  item.classList.add('leaving');
  item.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 260);                                   // fallback if the transition never fires
}

list.addEventListener('click', (event) => {
  const item = event.target.closest('.notification');
  if (item) removeWithFlip(item);
});`,
        },
      ],
      explanation:
        'The keyframes use fill-mode both so staggered items hold their start state. The exit uses a class and a timeout fallback because transitionend can be skipped. FLIP measures before the removal and animates only transform afterwards, and the reduced-motion path replaces the slide with a fade and skips the glide.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A notification list with staggered entrance, a safe exit, a FLIP reflow, and a reduced-motion variant, profiled to show that only compositor work runs during the animation.',
    minutes: 40,
    steps: [
      'Build the list from the exercise. Record a Performance trace while dismissing items and confirm there are no Layout events during the glide itself, only during the DOM change.',
      'Temporarily change the entrance to animate `top` instead of `transform`, record again, and note the difference in the trace. Revert it.',
      'Turn on "Emulate CSS prefers-reduced-motion" in the DevTools Rendering panel and verify the slide becomes a fade and the glide is skipped.',
      'Add a view transition to a "switch tab" interaction behind a feature check, and confirm that in a browser without support the content still changes immediately.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The animation has a 500ms delay. What does the user see during those 500ms?',
      [
        'The element at its normal style, then it jumps to opacity 0 when the animation starts',
        'The element at opacity 0, because backwards applies the first keyframe',
        'The element invisible, because animations always hide the element during the delay',
        'The element sliding slowly, because the delay is added to the duration',
      ],
      0,
      'Without `animation-fill-mode: backwards` (or `both`), the first keyframe is not applied during the delay, so the element shows its normal style and then jumps when the animation begins.',
      `.toast {\n  animation: slide-in 300ms ease-out 500ms;\n}\n@keyframes slide-in {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}`,
    ),
    q(
      'Spot the bug',
      'The hover effect works, but the page feels janky and DevTools shows layout on every frame. What is the problem?',
      [
        'It animates margin-left, which forces layout on every frame',
        'The duration of 200ms is too short for the browser to render',
        'The ease-out timing function cannot be used with hover',
        'The selector is too specific for the browser to optimise it',
      ],
      0,
      'Margin is a layout property, so every frame recalculates layout. Animating `transform: translateX()` gives the same visual result on the compositor.',
      `.card { transition: margin-left 200ms ease-out; }\n.card:hover { margin-left: 12px; }`,
    ),
    q(
      undefined,
      'You want a panel to animate smoothly to its natural content height with no JavaScript. Which approach is reliable across browsers?',
      [
        'Animate grid-template-rows from 0fr to 1fr on a grid wrapper',
        'Transition height from 0 to auto in a single declaration',
        'Transition display from none to block with a long duration',
        'Animate line-height from 0 to the height of the content',
      ],
      0,
      'The browser cannot interpolate to `auto`, but it can interpolate grid track sizes, so the 0fr to 1fr trick expands to the content height. Some newer browsers also support `interpolate-size`.',
    ),
    q(
      'Which is better',
      'A button should react to a click within the first 100 to 200ms. Which timing is the best default?',
      [
        'ease-out with a duration of about 150ms',
        'linear with a duration of about 1 second',
        'ease-in with a duration of about 600ms',
        'ease-in-out with a duration of about 900ms',
      ],
      0,
      'Feedback should land quickly and settle gently, which `ease-out` at roughly 150ms does. Long durations make the interface feel slow, and `linear` is meant for constant motion.',
    ),
    q(
      'Fill the blank',
      'In the FLIP technique, which step applies a transform that visually puts the element back where it started?',
      ['Invert', 'First', 'Last', 'Play'],
      0,
      'First measures the start, Last applies the change and measures the end, Invert moves the element back with a transform so nothing seems to have changed, and Play removes that transform with a transition.',
      `// 1: const first = el.getBoundingClientRect()\n// 2: change the DOM\n// 3: const last = el.getBoundingClientRect()\n// 4: el.style.transform = translate(dx, dy)   <-- which step?\n// 5: el.animate(..., { transform: none })`,
    ),
    q(
      undefined,
      'A user has "reduce motion" enabled. What is the best response for a card that slides in on load?',
      [
        'Replace the slide with a short fade that still signals the change',
        'Remove every animation and every visual change on the page',
        'Ignore the setting, since it only affects very old devices',
        'Make the slide twice as long so it is easier to follow',
      ],
      0,
      'Reduced motion means less movement, not no feedback. A fade preserves the signal without the vestibular triggers, whereas a longer slide makes the problem worse.',
    ),
  ],
};
