import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const eventLoop: LessonSource = {
  id: 'js-event-loop',
  title: 'The event loop: tasks, microtasks and rendering',
  level: 'Intermediate',
  summary:
    'How a single-threaded language handles timers, network responses and clicks, in what order queued work runs, and why a long task freezes the page.',
  objectives: [
    'Explain how the call stack, Web APIs, task queue and microtask queue fit together',
    'Predict the output order of code that mixes synchronous calls, timers and promises',
    'Recognise a long task and choose a way to keep the page responsive',
  ],
  sections: [
    {
      heading: 'One thread, many things happening',
      paragraphs: [
        'JavaScript in the browser runs on a **single thread**: there is one call stack, and only one piece of code runs at a time. Yet a page can wait for a network response, count down a timer and react to a click all at once. The trick is that the waiting does not happen in your code. The browser provides **Web APIs** (timers, `fetch`, DOM events) that run outside the JavaScript thread. When one finishes, it does not interrupt your code. It puts a **callback** in a queue, and the **event loop** moves callbacks from the queues onto the call stack when the stack is empty.',
        'That one rule has a large consequence. While a function is running, nothing else can run: not a timer callback, not a click handler and not the browser\'s own rendering. A function that takes two seconds blocks the page for two seconds. The browser cannot repaint, scroll smoothness suffers, and clicks wait in line. Most "the page feels slow" problems in JavaScript are a long task occupying the single thread.',
        'Think of the event loop as a restaurant with one chef. Orders (callbacks) wait on a counter, and the chef takes the next one only after finishing the current dish. Web APIs are the oven and the timer: they work on their own and signal when something is ready, but the chef is the only person who cooks.',
      ],
    },
    {
      heading: 'Two queues: tasks and microtasks',
      paragraphs: [
        'There is more than one queue, and the difference decides the order in which things happen. The **task queue** (often called the macrotask queue) holds callbacks from timers (`setTimeout`, `setInterval`), DOM events such as clicks, and messages. The **microtask queue** holds promise reactions (`.then`, `.catch`, `.finally` and the code after an `await`), `queueMicrotask` callbacks and mutation observer callbacks.',
        'The loop follows a fixed routine. Run the current script, which is the first task. When the call stack is empty, **run every microtask**, including any new ones those microtasks add, until the microtask queue is empty. Then the browser may **render** (apply style, layout and paint, and run `requestAnimationFrame` callbacks). Then take the **next task** from the task queue, and repeat. Two rules follow: microtasks always run before the next task or the next paint, and only one task runs per turn of the loop.',
        'Combining these gives the standard ordering. Synchronous code first. Then all promise callbacks. Then timers. A `setTimeout(fn, 0)` does not mean "now": it means "put this in the task queue after at least 0 ms", so it always runs after the current code and after every pending microtask. The delay is also a minimum, not a promise: if the thread is busy, the timer waits.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'order.js',
          code: `console.log('A');                                   // sync

setTimeout(() => console.log('B'), 0);              // task

Promise.resolve().then(() => console.log('C'));     // microtask
queueMicrotask(() => console.log('D'));             // microtask

console.log('E');                                   // sync

// A, E, C, D, B`,
        },
      ],
      walkthrough: {
        title: 'Tracing the order of A, E, C, D, B',
        steps: [
          'The script runs as one task. `console.log("A")` runs immediately and prints A.',
          '`setTimeout` hands the callback to the timer Web API. After 0 ms the callback goes into the task queue, but it cannot run yet because the script is still on the stack.',
          '`Promise.resolve().then(...)` queues its callback in the microtask queue straight away, and `queueMicrotask` adds the second one behind it.',
          '`console.log("E")` runs, printing E. The script ends and the call stack is empty.',
          'The loop drains the microtask queue in order: C is printed, then D.',
          'The microtask queue is empty. The browser may render, then takes the next task, the timer callback, and prints B.',
        ],
      },
    },
    {
      heading: 'async and await are microtasks in disguise',
      paragraphs: [
        'An `async` function runs **synchronously** until its first `await`. At the `await`, the function pauses and the rest of its body is scheduled as a microtask to run when the awaited promise settles. Even `await null`, which settles immediately, still moves the rest of the function behind the currently running code. That is why code after an `await` runs after the code that called the function, even if nothing was actually asynchronous.',
        'This also explains a hazard called **microtask starvation**. Because the loop drains the microtask queue completely before it does anything else, a microtask that keeps scheduling another microtask never lets the browser render or handle a click. A loop of promises that endlessly chain themselves can freeze a page just as a `while (true)` can. When a task is long, split it up so the loop can breathe.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'async-order.js',
          code: `async function load() {
  console.log('2: inside, before await');
  await null;
  console.log('4: after await (a microtask)');
}

console.log('1: before call');
load();
console.log('3: after call');
setTimeout(() => console.log('5: timer'), 0);`,
        },
      ],
    },
    {
      heading: 'Keeping the page responsive',
      paragraphs: [
        'A task that runs for more than about 50 milliseconds is called a **long task**. While it runs, the page cannot respond, and this is the main cause of poor interaction responsiveness, which you will measure in the performance track. There are three ways to handle one. First, do less: avoid needless work and cache results. Second, **yield**: break a long loop into chunks and give the loop a chance to run between them, with `setTimeout(next, 0)` or, where it is available, `scheduler.yield()`. Third, move heavy computation off the main thread entirely with a **Web Worker**, which has its own thread and its own event loop and talks to the page by messages.',
        'Use `requestAnimationFrame` for work that updates the screen, because it runs just before the next paint, and never use a timer as a substitute for a render loop. If you only remember one thing from this lesson, remember that **everything on the page shares one thread**, so the cost of your code is paid by the user\'s clicks and scrolling.',
      ],
      callout: {
        tone: 'tip',
        title: 'See it in the Performance panel',
        body: 'Record a trace and look at the main thread. Long tasks are drawn with a red corner, and the flame chart shows which functions made them long. Seeing a 300 ms block above a missed click makes the model concrete.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [event loop chapter on javascript.info](https://javascript.info/event-loop) and the matching microtasks chapter give clear step-by-step diagrams, and MDN has pages on the [event loop](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop) and a [microtask guide](https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide). For the full algorithm, read the [event loops section of the HTML specification](https://html.spec.whatwg.org/multipage/webappapis.html#event-loops). The web.dev guide to [optimizing long tasks](https://web.dev/articles/optimize-long-tasks) shows how to yield, and episode 15 of the [Namaste JavaScript playlist](https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP) walks through the event loop from scratch.',
      ],
    },
  ],
  takeaways: [
    'JavaScript has one call stack; while code runs, nothing else on the page can run.',
    'Web APIs do the waiting outside the thread and queue callbacks for the event loop.',
    'The loop runs a task, then all microtasks, then possibly renders, then the next task.',
    'Promise callbacks and code after `await` are microtasks; timers and events are tasks.',
    '`setTimeout(fn, 0)` runs after the current code and after every pending microtask.',
    'Break up long tasks, or move heavy work to a Web Worker, so input and painting stay responsive.',
  ],
  recall: [
    {
      prompt: 'In what order does the loop handle synchronous code, microtasks and tasks?',
      answer: 'It finishes the current synchronous code, drains every microtask, may render, and then takes the next task from the task queue.',
    },
    {
      prompt: 'Which things are microtasks and which are tasks?',
      answer: 'Promise callbacks, `await` continuations and `queueMicrotask` are microtasks. Timers, DOM events and messages are tasks.',
    },
    {
      prompt: 'Why does `setTimeout(fn, 0)` not run immediately?',
      answer: 'The callback goes to the task queue, so it waits until the current code and all pending microtasks have finished, and until the thread is free.',
    },
    {
      prompt: 'Name three ways to deal with a long task.',
      answer: 'Do less work, yield between chunks (with `setTimeout` or `scheduler.yield`), or move the work to a Web Worker.',
    },
  ],
  exercises: [
    {
      title: 'Order the output, then unblock the page',
      prompt:
        'First write down the order in which the numbers are printed. Then run it to check. After that, explain why the page freezes when `crunch()` runs on a button click, and rewrite it so that the page stays responsive.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `console.log(1);
setTimeout(() => console.log(2), 0);
Promise.resolve().then(() => {
  console.log(3);
  setTimeout(() => console.log(4), 0);
});
(async () => {
  console.log(5);
  await Promise.resolve();
  console.log(6);
})();
console.log(7);

function crunch() {
  for (let i = 0; i < 5e8; i += 1) { /* heavy work */ }
  console.log('done');
}
button.addEventListener('click', crunch);`,
      },
      hints: [
        'First list every synchronous line. Then add the microtasks in the order they were queued. Then timers.',
        'The timer inside the promise callback is queued only when that callback runs. Where does it go relative to timer 2?',
        'To keep the page responsive you can process the loop in chunks and yield between them, or use a worker.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `// Order: 1, 5, 7, 3, 6, 2, 4
// sync: 1, 5 (async function runs to its first await), 7
// microtasks: 3 (also queues timer 4), then 6
// tasks: timer 2 (queued first), then timer 4

// A chunked version that lets clicks and painting happen between chunks:
function crunch() {
  let i = 0;
  const total = 5e8;
  function step() {
    const end = Math.min(i + 5e6, total);
    for (; i < end; i += 1) { /* heavy work */ }
    if (i < total) setTimeout(step, 0);   // yield to the event loop
    else console.log('done');
  }
  step();
}
// Or run the loop inside a Web Worker and send the result back with postMessage.`,
        },
      ],
      explanation:
        'The order follows the routine: synchronous code, then the whole microtask queue, then tasks in the order they were queued. The freeze is one task monopolising the thread, so splitting it lets the loop run other work.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that proves the ordering rules with logging, freezes on a long task, and then stays responsive after the task is split or moved to a worker.',
    minutes: 35,
    steps: [
      'Create `loop.html` with the example from the lesson plus your own variant that adds an `async` function and a nested timer. Write your predicted order as a comment, then compare it with the console.',
      'Add a button that runs a five-second busy loop and a counter updated every 100 ms with `setInterval`. Click and watch the counter freeze. Record the click in the Performance panel and screenshot the long task.',
      'Rewrite the loop to process in chunks that yield with `setTimeout`. Confirm the counter keeps running and the long task disappears from the trace.',
      'Move the same work into a Web Worker, post the result back, and compare the main thread in the trace with the chunked version.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What order does this print?',
      ['A E C D B', 'A B C D E', 'A C D E B', 'A E B C D'],
      0,
      'Synchronous code prints A and E first. Then both microtasks run, C and D, and the timer callback, a task, runs last as B.',
      `console.log('A');\nsetTimeout(() => console.log('B'), 0);\nPromise.resolve().then(() => console.log('C'));\nqueueMicrotask(() => console.log('D'));\nconsole.log('E');`,
    ),
    q(
      'Predict the output',
      'What order are the lines printed in?',
      ['0 1 3 2', '0 1 2 3', '0 3 1 2', '1 0 2 3'],
      0,
      'The async function runs synchronously until `await`, so 1 prints before 3. The code after `await` is a microtask and prints 2 after the synchronous code finishes.',
      `async function f() {\n  console.log('1');\n  await null;\n  console.log('2');\n}\nconsole.log('0');\nf();\nconsole.log('3');`,
    ),
    q(
      undefined,
      'Which of these is a microtask?',
      ['A promise `.then` callback', 'A setTimeout callback', 'A click handler', 'A setInterval timer callback function'],
      0,
      'Promise reactions and `queueMicrotask` run in the microtask queue. Timers and DOM events are tasks and run later, one per turn of the loop.',
    ),
    q(
      undefined,
      'What does `setTimeout(fn, 0)` guarantee?',
      [
        'It runs after the current code and microtasks',
        'It runs immediately, before the next line',
        'It runs before every pending promise callback',
        'It runs on a separate thread in the browser',
      ],
      0,
      'The callback is queued as a task, so it runs only after the current script and every microtask. It never runs in another thread and gives no exact timing.',
    ),
    q(
      'Spot the bug',
      'Users report that the page freezes for seconds after they click Export. What is the cause?',
      [
        'A long synchronous task blocks the single thread',
        'Click handlers always run in a worker',
        'The array is stored as a string',
        'The browser limits clicks per second',
      ],
      0,
      'While the loop runs, the thread cannot paint or handle input. Split the work into yielding chunks or move it to a Web Worker.',
      `exportBtn.addEventListener('click', () => {\n  const rows = [];\n  for (let i = 0; i < 2e7; i += 1) rows.push(format(i));\n  download(rows);\n});`,
    ),
    q(
      'Which is better',
      'You must run a CPU-heavy calculation without freezing the page and without blocking input. Which approach fits best?',
      [
        'Run it in a Web Worker',
        'Wrap it in a promise',
        'Use `async` on the function',
        'Call it inside `Promise.resolve().then`',
      ],
      0,
      'Promises and `async` still run on the main thread, so a heavy calculation blocks it just the same. A worker has its own thread and event loop.',
    ),
  ],
};
