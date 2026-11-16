import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const executionScopeHoisting: LessonSource = {
  id: 'js-execution-scope',
  title: 'Execution context, scope and hoisting',
  level: 'Intermediate',
  summary:
    'How the engine sets up memory before it runs a line, how a variable name is looked up through the scope chain, and why `var`, `let`, `const` and function declarations behave differently when used early.',
  objectives: [
    'Describe what an execution context holds and how the call stack grows and shrinks',
    'Resolve any variable by following the scope chain outward from where the code was written',
    'Predict the result of using a `var`, `let`, `const` or function before its declaration',
  ],
  sections: [
    {
      heading: 'Code always runs inside an execution context',
      paragraphs: [
        'JavaScript does not execute your file top to bottom with a blank slate. Before the first line runs, the engine creates an **execution context**: a record of the variables and functions available, and of what `this` refers to. The first one is the **global** context. Every time a function is called, the engine creates a new **function** context for that call, runs the body, and throws the context away when the function returns.',
        'These contexts are tracked on the **call stack**, a last-in, first-out list. Calling a function pushes its context on top. Returning pops it off. The context on top is the one currently running, which is why a function that keeps calling itself without stopping ends in "Maximum call stack size exceeded": the stack has a limit and recursion with no base case fills it.',
        'Each context is built in two phases. In the **creation** phase the engine scans the code, sets aside memory for every variable and function declaration, and decides the value of `this`. In the **execution** phase it runs line by line, assigning values and calling functions. The creation phase is the reason you can sometimes use something before the line that declares it. It is not that the code moves; the names already exist by the time the first line runs.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'stack.js',
          code: `function third() {
  console.log('third');
}
function second() {
  third();
  console.log('second');
}
function first() {
  second();
  console.log('first');
}
first();
// logs: third, second, first
// stack while third runs: [global, first, second, third]`,
        },
      ],
    },
    {
      heading: 'Scope: where a name can be seen',
      paragraphs: [
        '**Scope** is the set of places in the code where a given name is visible. JavaScript uses **lexical scope**, meaning scope is decided by where code is written, not by where a function happens to be called from. A function can see its own variables, the variables of the function or block that physically contains it, and so on outward to the global scope.',
        'When the engine meets a name, it looks in the current scope first. If it is not there, it looks in the enclosing scope, then the one around that, until it reaches the global scope. That chain of scopes is the **scope chain**. If the name is found nowhere, reading it throws a `ReferenceError`. The search always goes outward and never inward, so an outer scope can never see a variable declared inside an inner function.',
        'There are three kinds of scope to keep apart. **Global** scope is the outermost one. **Function** scope covers everything declared inside a function. **Block** scope covers the braces of an `if`, a `for` or a bare `{ }`. The keywords differ in which of these they respect: `let` and `const` are block scoped, while `var` ignores blocks and is scoped to the whole function. That one difference causes a large share of old JavaScript bugs, and it is why modern code uses `const` by default, `let` when a value must change, and avoids `var`.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'scope.js',
          code: `const city = 'Lahore';           // global scope

function describe() {
  const country = 'Pakistan';    // function scope
  if (true) {
    let note = 'block';          // block scope
    var leaked = 'function';     // var ignores the block
    console.log(city, country, note);   // Lahore Pakistan block
  }
  console.log(leaked);           // 'function'
  console.log(note);             // ReferenceError: note is not defined
}
describe();`,
        },
      ],
    },
    {
      heading: 'Hoisting and the temporal dead zone',
      paragraphs: [
        '**Hoisting** is the name for what the creation phase does to declarations. It is easiest to remember as three separate rules. A **function declaration** is hoisted completely, name and body, so you can call it before the line where it is written. A **`var`** declaration is hoisted with the value `undefined`, so reading it early gives `undefined` instead of an error, which is how a typo hides for months. A **`let` or `const`** declaration is also hoisted, in the sense that the name is reserved, but it is not usable until the line that declares it has run. Touching it earlier throws a `ReferenceError`. The stretch between the start of the scope and that line is called the **temporal dead zone**.',
        'The dead zone is a feature, not a quirk. It turns "I used a variable before I set it" from a silent `undefined` into a loud error at the exact line, which is exactly what you want from a language. A function expression, such as `const add = function () {}` or an arrow function, follows the rules of its variable: it only exists once the assignment has run.',
        'One more consequence is **shadowing**. Declaring a variable with the same name as one in an outer scope hides the outer one inside the inner scope. This is legal for `let` and `const` and sometimes useful, but it is also a common cause of confusion, so lint rules usually flag it. Be careful with `var` at the top level of a classic script: it becomes a property of the global object, which is another reason to prefer modules and `const`.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'hoisting.js',
          code: `log(price);                 // ReferenceError: price is in the temporal dead zone

const price = 10;

function log(value) {
  console.log(value, typeof console);
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Use the debugger instead of guessing',
        body: 'Set a breakpoint, run the code, and open the Scope section of the Sources panel. It shows the Local, Closure and Global scopes with their current values, and the Call Stack list shows each pending call. Watching a context appear and disappear teaches this faster than any rule.',
      },
      walkthrough: {
        title: 'What the engine does with this code',
        steps: [
          '`log(price)` is called first. The global context is created: `log` (a function declaration) is stored fully, `price` is reserved but uninitialised because it is a `const`.',
          'Execution starts. The call `log(price)` reads `price` while it is still in the temporal dead zone, so a `ReferenceError` is thrown before `log` even runs.',
          'If the line were removed and the code continued, `const price = 10` runs and `price` now holds 10.',
          'Calling `log(price)` pushes a function context for `log` on the call stack, with its parameter `value` set to 10.',
          'Inside `log`, the name `value` is found in the local scope. The name `console` is not, so the engine follows the scope chain outward to the global scope and finds it there.',
          '`log` returns, its context is popped off the stack, and the local variables are discarded, since nothing needs them.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Modern JavaScript Tutorial](https://javascript.info/) covers variable scope and closures in its functions chapters, and the [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) is the reference. For a longer treatment, read the scope chapters of [You Don\'t Know JS](https://github.com/getify/You-Dont-Know-JS), and watch the opening episodes of the [Namaste JavaScript playlist](https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP), which animate the execution context. The [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) is a good checklist for what to review next.',
      ],
    },
  ],
  takeaways: [
    'Every call creates an execution context, tracked on a last-in, first-out call stack.',
    'Contexts are built in a creation phase (declarations) and then an execution phase (running lines).',
    'Scope is lexical: decided by where code is written, searched outward along the scope chain.',
    '`let` and `const` are block scoped; `var` is function scoped and ignores blocks.',
    'Function declarations hoist fully, `var` hoists as `undefined`, and `let`/`const` sit in the temporal dead zone.',
    'Prefer `const`, then `let`, and avoid `var`.',
  ],
  recall: [
    {
      prompt: 'What are the two phases of creating an execution context?',
      answer: 'The creation phase sets aside memory for declarations and fixes `this`; the execution phase then runs the code line by line.',
    },
    {
      prompt: 'What is the scope chain, and which direction does a lookup go?',
      answer: 'It is the series of enclosing scopes. A name is looked up in the current scope, then outward through each enclosing scope to the global one, never inward.',
    },
    {
      prompt: 'What happens when you read a `var`, a `let` and a function declaration before their declarations?',
      answer: 'The `var` gives `undefined`, the `let` throws a ReferenceError (temporal dead zone), and the function declaration works because it is fully hoisted.',
    },
    {
      prompt: 'How do `var` and `let` differ in scope?',
      answer: '`var` is scoped to the whole function and ignores blocks. `let` and `const` are scoped to the nearest block.',
    },
  ],
  exercises: [
    {
      title: 'Predict, then run',
      prompt:
        'For each snippet, write down what is logged (or which error is thrown) before running it. Then run it in the console and explain any difference between your answer and the result.',
      starter: {
        lang: 'javascript',
        file: 'predict.js',
        code: `// A
console.log(a);
var a = 1;

// B
console.log(b);
let b = 2;

// C
sayHi();
function sayHi() { console.log('hi'); }

// D
sayBye();
var sayBye = function () { console.log('bye'); };

// E
let x = 'outer';
function show() {
  console.log(x);
  let x = 'inner';
}
show();`,
      },
      hints: [
        'For each name, decide which of the three hoisting rules applies.',
        'In D, the name `sayBye` is a var. What value does it hold before the assignment?',
        'In E, the inner `let x` is in scope for the whole function body, including the line above it.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `A: logs undefined. var is hoisted and initialised to undefined.
B: ReferenceError. b is in the temporal dead zone until its declaration runs.
C: logs "hi". Function declarations are hoisted with their body.
D: TypeError: sayBye is not a function. The var exists but holds undefined, so calling it fails.
E: ReferenceError. The inner let x shadows the outer x for the whole function body,
   so the console.log reads it before it is initialised.`,
        },
      ],
      explanation:
        'Each result follows from one hoisting rule plus shadowing. The telling cases are D (a different error from B) and E (an inner declaration affecting a line above it).',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A short page of experiments that shows each hoisting rule, with the call stack and scope panels screenshotted at a breakpoint.',
    minutes: 25,
    steps: [
      'Create `scope.html` with a script that holds the snippets from the exercise, one per function so an error in one does not stop the rest.',
      'Run it and compare every result with your prediction. Keep a note of each one you got wrong.',
      'Add a breakpoint inside a function that is called by two other functions. In the Sources panel, take a screenshot showing the Call Stack and the Scope section.',
      'Rewrite one buggy snippet to use `const` and `let` only, and explain in a sentence how that turns a silent bug into an obvious error.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this code log?',
      ['undefined', '5', 'ReferenceError', 'null'],
      0,
      '`var count` is hoisted and set to `undefined` during the creation phase. The assignment runs on the next line, so the log sees `undefined`.',
      `console.log(count);\nvar count = 5;`,
    ),
    q(
      'Predict the output',
      'What happens when this runs?',
      ['A ReferenceError is thrown at the log line', 'It logs undefined, because limit is hoisted', 'It logs 7, because declarations run first', 'A SyntaxError is thrown before anything runs'],
      0,
      '`let` bindings exist from the start of the scope but cannot be read until the declaration runs. The log line is inside the temporal dead zone, so it throws.',
      `console.log(limit);\nlet limit = 7;`,
    ),
    q(
      undefined,
      'Where does the engine look first when it meets a variable name?',
      ['In the current scope', 'In the global scope', 'In the innermost function that is called later', 'In the nearest enclosing block only'],
      0,
      'Lookups start in the current scope and move outward along the scope chain until the name is found or the global scope is exhausted.',
    ),
    q(
      undefined,
      'Which statement about `var` is true?',
      [
        'It ignores block boundaries and is function scoped',
        'It is block scoped, exactly like let is',
        'It cannot be hoisted at all by the engine',
        'It always throws if it is used too early',
      ],
      0,
      'A `var` declared inside an `if` or `for` is still visible in the whole function. It is hoisted with the value `undefined`, so early use does not throw.',
    ),
    q(
      'Spot the bug',
      'A developer calls `start()` and gets the error shown in the comment. What is the cause?',
      [
        '`start` is a var holding undefined until assigned',
        'Function expressions cannot be called',
        '`start` was declared with const',
        'The call stack is full',
      ],
      0,
      'Only the declaration `var start` is hoisted, and its value is `undefined` until the assignment line runs. Calling `undefined` raises a TypeError. A function declaration would have worked.',
      `start();                       // TypeError: start is not a function\nvar start = function () {\n  console.log('go');\n};`,
    ),
    q(
      undefined,
      'What does the call stack hold while `third()` runs in the lesson example?',
      [
        'The global context plus first, second and third',
        'Only the third function that is running right now today',
        'Only the global context, nothing else yet',
        'Every function that was ever called before',
      ],
      0,
      'Each call pushes a context and each return pops it. While `third` runs, the pending calls `first` and `second` are still on the stack beneath it.',
    ),
  ],
};
