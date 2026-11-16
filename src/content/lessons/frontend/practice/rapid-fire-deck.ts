import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const rapidFireDeck: LessonSource = {
  id: 'practice-rapid-fire',
  title: 'Practice set 6: the rapid-fire question deck',
  level: 'Intermediate',
  summary:
    'Thirty short-answer questions covering JavaScript, CSS, HTML, React, the browser and performance, written the way an interviewer expects them answered: a definition, the reason it matters and one example or trade-off. Use as a spaced-repetition deck.',
  objectives: [
    'Answer concept questions in thirty seconds using definition, reason and example',
    'Recall the most-asked facts about JavaScript, CSS, HTML, React, networking and performance without notes',
    'Spot the common wrong answers and misconceptions that interviewers listen for',
  ],
  sections: [
    {
      heading: 'How to answer a concept question',
      paragraphs: [
        'Rapid-fire rounds, and the warm-up questions at the start of longer rounds, test whether you can **explain a concept clearly in under a minute**. The interviewer is listening for three things in order: that you know the **definition**, that you understand **why it matters** or when it goes wrong, and that you can give a **concrete example or trade-off**. An answer with all three is complete. An answer with only the definition sounds memorised, and one with only an example sounds as though you cannot generalise.',
        'Use a fixed shape. Start with one sentence of definition in plain words. Add one sentence on **why it exists or what problem it solves**. Finish with a short example, a common mistake or a trade-off, then stop. Practise saying this aloud, because the real skill is compression: a thirty second answer is better than a three minute lecture, and you can always offer to go deeper ("I can explain how this interacts with the event loop if useful"). Avoid hedging filler such as "basically" and "kind of", and do not bluff. "I am not sure, but I would expect it to behave like X because Y" is respected, while a confident wrong answer is not.',
        'Build depth on each topic in layers. The **first layer** is the one-sentence definition every candidate gives. The **second layer** is the mechanism: how it works inside the engine or the browser. The **third layer** is the failure mode: what goes wrong in real code and how you diagnosed it. Interviewers often ask one follow-up to see which layer you reach, so prepare the second and third layers for the twelve topics that come up most: closures, this, the event loop, promises, specificity, the box model, stacking contexts, keys, effects, CORS, caching and Core Web Vitals.',
        'Practise **connecting topics**, because senior interviews reward it. The event loop explains why long tasks hurt INP, why effects run after paint and why debounced handlers need cleanup. Specificity explains why utility classes and CSS layers exist. The box model and stacking contexts explain many layout bugs. Caching headers explain why hashed file names matter. When you answer a question and add one link to a neighbouring topic, you show a connected mental model instead of a list of facts.',
        'Finally, **say the numbers and names you know**. Quote the Core Web Vitals thresholds you have used (good LCP under 2.5 seconds, CLS under 0.1, INP under 200 milliseconds), the specificity order, the HTTP status classes and the usual header names. Precise details make an answer credible, and you should only quote what you are sure of.',
        'Study with the deck below as **spaced repetition**. Cover the answer, say yours aloud, then reveal and grade yourself honestly in three levels: knew it cold, knew most of it, missed it. Review the missed cards the next day, the partial ones after three days and the solid ones after a week. A deck of thirty cards reviewed this way takes ten minutes a day and sticks far better than rereading chapters. Add your own cards whenever an interview or a code review exposes a gap, because your own misses are the most valuable cards.',
        'Watch for the **classic misconceptions**, because interviewers use them as traps. `let` and `const` are hoisted, but they are in the temporal dead zone until declared. `==` is not "worse" than `===`, it applies coercion rules you should be able to state. `async` and `defer` scripts both avoid blocking the parser, but `defer` keeps order and runs after parsing. Flexbox is one-dimensional and Grid two-dimensional, but they combine well. Keys in React are about **identity across renders**, not about silencing a warning. CORS is enforced by the **browser**, not the server, and it does not protect the server from other clients. Know why each is wrong and you will not be caught.',
      ],
      walkthrough: {
        title: 'One card, three levels of answer',
        steps: [
          'Question: "What is the event loop?" A weak answer: "It is how JavaScript handles async stuff." It names the topic and explains nothing.',
          'A better answer defines it: "JavaScript runs one call stack. When async work finishes, its callback is queued, and the event loop moves queued callbacks onto the stack when it is empty."',
          'Add the reason it matters: "That is why a long synchronous loop freezes the page, and why a timer set to zero does not run immediately."',
          'Add the detail that shows depth: "Promise callbacks are microtasks, which run after the current code and before the next timer, so a resolved promise callback runs before a setTimeout of zero."',
          'Close with an example the interviewer can check: "In a script that logs a, sets a zero timeout for b, resolves a promise for c and logs d, the output is a, d, c, b."',
          'Stop there, in about thirty seconds, and offer more: "I can go into how rendering fits between tasks if that is useful." You have given definition, reason, detail and example without a lecture.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Definition, reason, example, stop',
        body: 'Give one sentence for what it is, one for why it matters, and a short example or trade-off. Then stop talking. Compression is a skill, and offering to go deeper keeps the conversation yours.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Use the [front end interview handbook](https://www.frontendinterviewhandbook.com/) for more questions by topic, [javascript.info](https://javascript.info/) and the [MDN guides](https://developer.mozilla.org/en-US/docs/Learn_web_development) to check any answer you are unsure about, and [web.dev](https://web.dev/learn) for CSS, performance and accessibility. Turn every gap into a new card.',
      ],
    },
  ],
  takeaways: [
    'Answer concept questions in three beats: definition, why it matters, example or trade-off.',
    'Compression is the skill: thirty seconds, then offer to go deeper.',
    'Do not bluff; say what you would expect and why.',
    'Use the deck as spaced repetition and grade yourself honestly.',
    'Learn the classic misconceptions, since interviewers use them as traps.',
    'Turn every interview or review gap into a new card.',
  ],
  recall: [
    { prompt: 'What is a closure?', answer: 'A function together with the variables of the scope where it was created, so it keeps access to them after that scope has finished. Used for private state, callbacks and factories; a common bug is a loop var captured by var.' },
    { prompt: 'What does hoisting mean for var, let and const?', answer: 'Declarations are processed before code runs. var is hoisted and initialised to undefined; let and const are hoisted but stay in the temporal dead zone until their line, so using them earlier throws.' },
    { prompt: 'How do == and === differ?', answer: '=== compares without coercion; == applies coercion rules first (for example "1" == 1 is true). Prefer === and use == null only to check null or undefined together.' },
    { prompt: 'Explain the event loop in three sentences.', answer: 'JavaScript runs one call stack. Async work finishes elsewhere and queues callbacks: microtasks (promises) run after the current code, before the next task; tasks (timers, events) run one per loop turn. So a resolved promise callback runs before a setTimeout of 0.' },
    { prompt: 'How does this get its value?', answer: 'By how the function is called: method call uses the object, plain call is undefined in strict mode, new creates an object, call/apply/bind set it explicitly, and arrow functions take it from the enclosing scope.' },
    { prompt: 'What is prototypal inheritance?', answer: 'Objects have a hidden link to a prototype; a missing property is looked up along that chain. Classes are syntax over it. Use Object.create or class extends, and prefer composition for most reuse.' },
    { prompt: 'Promise versus async/await?', answer: 'async/await is syntax over promises: await pauses the async function until the promise settles, and errors use try/catch. Independent work should still start together and use Promise.all, not sequential awaits.' },
    { prompt: 'What are debounce and throttle?', answer: 'Debounce runs after calls stop for a delay (search box); throttle runs at most once per interval (scroll handler). Both use a timer in a closure.' },
    { prompt: 'Explain CSS specificity.', answer: 'The browser picks the rule with the highest specificity: inline style, then ids, then classes/attributes/pseudo-classes, then elements; ties go to the later rule. !important overrides, and layers or low-specificity selectors keep things manageable.' },
    { prompt: 'Describe the box model.', answer: 'Every element is content, padding, border and margin. With box-sizing: border-box, width includes padding and border, which makes layout arithmetic predictable. Vertical margins between blocks can collapse.' },
    { prompt: 'Flexbox or Grid?', answer: 'Flexbox lays out in one dimension (a row or a column) and suits components and alignment; Grid lays out rows and columns together and suits page and gallery layout. They combine freely.' },
    { prompt: 'What creates a stacking context?', answer: 'Positioned elements with a z-index, opacity below 1, transforms, filters and similar properties. z-index values only compete inside the same stacking context, which explains most "z-index does not work" bugs.' },
    { prompt: 'Why use semantic HTML?', answer: 'Elements like button, nav, main and label carry built-in roles, keyboard behaviour and meaning for assistive technology, search engines and tooling. A div with a click handler gives none of that.' },
    { prompt: 'async versus defer on a script?', answer: 'Both download without blocking parsing. async runs as soon as it arrives, in any order; defer runs after parsing, in document order. Use defer for app scripts and async for independent ones such as analytics.' },
    { prompt: 'When should you use ARIA?', answer: 'Only when native HTML cannot express the semantics. First rule of ARIA: prefer a native element. Wrong ARIA is worse than none, and custom widgets also need keyboard and focus handling.' },
    { prompt: 'Why does React need keys?', answer: 'Keys give list items a stable identity across renders so React can match, reorder and preserve state correctly. Use stable ids, not array indexes, for lists that change order.' },
    { prompt: 'What is the rule for useEffect?', answer: 'Effects synchronise a component with something outside React. List every reactive value in the dependency array, clean up subscriptions and timers, and do not use an effect to compute values or handle events.' },
    { prompt: 'When does a component re-render?', answer: 'When its state changes, its parent re-renders (new props or not), or a context it reads changes. memo skips re-render when props are shallowly equal, but measure before adding it.' },
    { prompt: 'Controlled versus uncontrolled inputs?', answer: 'Controlled inputs get their value from state and report changes through onChange; uncontrolled inputs keep the value in the DOM and are read through a ref or on submit.' },
    { prompt: 'Why does a context change re-render consumers?', answer: 'Every component reading the context re-renders when its value changes. Use it for rarely changing values, split contexts, or use a store with selectors for hot state.' },
    { prompt: 'What is CORS?', answer: 'A browser rule that blocks a page from reading responses of another origin unless the server allows it with CORS headers. The browser enforces it; it does not protect the server from other clients.' },
    { prompt: 'localStorage, sessionStorage or cookies?', answer: 'localStorage persists and is script-readable; sessionStorage lasts for the tab; cookies are sent with requests and can be HttpOnly, Secure and SameSite. Keep session tokens in HttpOnly cookies, not in storage.' },
    { prompt: 'What is XSS and how do you prevent it?', answer: 'Injected script running in your origin. Escape output by default, avoid innerHTML and dangerouslySetInnerHTML with untrusted data, sanitise with an allow-list when needed and add a Content Security Policy.' },
    { prompt: 'How does HTTP caching work at a high level?', answer: 'Cache-Control sets how long a response may be reused; ETag or Last-Modified let the browser revalidate cheaply. Hash file names so assets can be cached for a year and HTML kept short-lived.' },
    { prompt: 'What happens when you type a URL and press Enter?', answer: 'DNS lookup, TCP and TLS connection, HTTP request, server response, HTML parsing that discovers CSS, JS and images, then style, layout, paint and compositing, with JavaScript possibly changing the page.' },
    { prompt: 'What are the Core Web Vitals?', answer: 'LCP (loading: when the main content appears), INP (responsiveness to interactions) and CLS (visual stability). Measure in the lab and in the field, and fix the biggest cause first.' },
    { prompt: 'How do you reduce a slow page load?', answer: 'Measure, then send less (remove unused JS, compress, resize images), load smarter (split code, preload the LCP resource, lazy-load below the fold) and avoid layout shifts. Verify with a trace.' },
    { prompt: 'What causes layout shift and how do you stop it?', answer: 'Content that changes size after render, such as images without dimensions, late fonts, injected banners. Reserve space with width and height or aspect-ratio and avoid inserting above existing content.' },
    { prompt: 'What is the difference between a unit, integration and end-to-end test?', answer: 'Unit tests check small logic in isolation; integration tests check parts working together (a component with its data layer); end-to-end tests drive the real app in a browser. Favour many fast lower-level tests and a few journeys.' },
  ],
  exercises: [
    {
      title: 'A 10 minute oral round',
      prompt:
        'Pick ten cards at random. For each, set a 40 second timer and answer aloud using definition, reason and example, ideally recording yourself. Afterwards, replay the recording and mark for every answer whether it had all three beats, filler words and a wrong or vague claim.',
      starter: {
        lang: 'text',
        file: 'oral-round.txt',
        code: `Card:
Definition said? y/n
Reason said? y/n
Example or trade-off said? y/n
Filler or hedging:
Wrong or vague claim:
Fix (rewrite in two sentences):`,
      },
      hints: [
        'Answers longer than a minute usually have no clear ending.',
        'If you cannot give an example, you probably do not own the concept yet.',
        'Rewrite the weakest answer in two sentences and say it again.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'sample.txt',
          code: `Card: What is a closure?
Weak: "It is when a function is inside another function and uses stuff from it."
Better: "A closure is a function plus the variables from the scope where it was created, so it still sees them after that scope has ended. That is how private counters and callbacks that remember values work. A common bug is a var in a loop captured by every callback, which let fixes."`,
        },
      ],
      explanation:
        'The better answer defines, gives the reason and ends with a concrete example and a classic pitfall in about twenty seconds. Recording yourself exposes filler and missing beats that you cannot hear while speaking.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A personal deck of at least 60 cards (the 30 above plus 30 of your own) reviewed on a spaced schedule for two weeks, with a graded oral round at the end.',
    minutes: 150,
    steps: [
      'Copy the 30 cards into a flashcard tool or a spreadsheet with columns for the last review date and a grade of cold, partial or missed.',
      'Add at least 30 cards of your own from gaps in this course, code reviews and mock interviews, covering accessibility, TypeScript, Next.js, testing and security.',
      'Review daily for ten minutes using the schedule: missed cards next day, partial after three days, cold after a week.',
      'After two weeks, ask a friend to ask 15 random cards, grade each answer on definition, reason and example, and make new cards for every weak one.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What are the three beats of a good concept answer?',
      [
        'Definition, reason, example',
        'Opinion, history, joke',
        'Syntax, version, library name',
        'Question, answer, apology',
      ],
      0,
      'A definition shows knowledge, the reason shows understanding and an example or trade-off shows you can apply it.',
    ),
    q(
      undefined,
      'Which statement about let and const is correct?',
      [
        'They are hoisted but unusable before declaration',
        'They are not hoisted at all by the engine',
        'They are initialised to undefined at the top of the scope',
        'They behave the same as var inside blocks',
      ],
      0,
      'let and const sit in the temporal dead zone from the start of the scope until their declaration runs, and access before that throws.',
    ),
    q(
      'Spot the bug',
      'What is the misconception in this interview answer?',
      [
        'CORS is enforced by the browser',
        'CORS uses HTTP headers',
        'CORS concerns different origins',
        'CORS can be configured',
      ],
      0,
      'The server does not enforce CORS and it does not protect the server from other clients. The browser blocks cross-origin reads unless headers allow them.',
      `"CORS protects my API from other websites, because the server rejects requests from origins that are not allowed."`,
    ),
    q(
      undefined,
      'A script must run after parsing, in document order, without blocking the parser. Which attribute?',
      [
        'defer',
        'async',
        'preload',
        'module-less',
      ],
      0,
      'defer downloads in parallel and runs scripts in order after the document is parsed. async runs as soon as the file arrives, in any order.',
    ),
    q(
      'Which is better',
      'You do not know the answer to a concept question. What is the best response?',
      [
        'Say what you expect and why',
        'Guess confidently without any hedge',
        'Change the subject to something familiar',
        'Say you never need to know it',
      ],
      0,
      'Honest reasoning from related knowledge shows how you think and is respected. A confident wrong answer damages trust.',
    ),
    q(
      undefined,
      'Which is the best place for a session token in a browser app?',
      [
        'An HttpOnly, Secure cookie',
        'localStorage for easy reading',
        'A query parameter in every URL',
        'A global variable on window',
      ],
      0,
      'An HttpOnly cookie cannot be read by script, which limits damage from XSS. Storage and URLs expose the token to scripts and logs.',
    ),
    q(
      undefined,
      'Why use stable ids as React keys instead of array indexes?',
      [
        'Items keep identity when reordered',
        'Indexes are slower to compare in React',
        'Keys must always be numbers in React',
        'Ids stop components from re-rendering',
      ],
      0,
      'Keys identify items across renders. With index keys, a reorder can attach the wrong state to the wrong item.',
    ),
    q(
      undefined,
      'Which image practice reduces layout shift?',
      [
        'Set width and height or aspect-ratio',
        'Load every image lazily with no sizes',
        'Use larger images for faster painting',
        'Insert images above the existing content',
      ],
      0,
      'Reserving the space lets the browser lay out the page before the image arrives, so nothing moves when it loads.',
    ),
  ],
};
