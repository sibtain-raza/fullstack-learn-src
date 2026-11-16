import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const thisPrototypes: LessonSource = {
  id: 'js-this-prototypes',
  title: '`this`, objects and the prototype chain',
  level: 'Intermediate',
  summary:
    'How `this` is decided by the way a function is called, why methods lose it in callbacks, and how objects share behaviour through a chain of prototypes instead of copies.',
  objectives: [
    'Predict the value of `this` from the call site using the four binding rules and arrow functions',
    'Fix a method that loses `this` with `bind` or an arrow function',
    'Trace a property lookup along the prototype chain and tell own properties from inherited ones',
  ],
  sections: [
    {
      heading: '`this` is decided at the call, not at the definition',
      paragraphs: [
        'In most languages `this` means "the object this method belongs to". In JavaScript it means "whatever the function was called on", and that is worked out each time the function is called. The same function can have a different `this` on two consecutive lines. This is the single most common source of confusion with objects, and it becomes simple once you stop asking where the function was written and start asking how it was called.',
        'There are four rules, checked in this order. **`new`**: calling a function with `new` creates a fresh object and sets `this` to it. **Explicit binding**: `fn.call(obj, ...)`, `fn.apply(obj, [...])` and `fn.bind(obj)` set `this` to the object you pass. **Method call**: if the call looks like `obj.fn()`, then `this` is the object to the left of the dot. **Default**: a plain call such as `fn()` has no object, so `this` is `undefined` in strict mode and in modules (and the global object in old sloppy scripts, which is a bug waiting to happen).',
        '**Arrow functions** do not follow these rules. They have no `this` of their own. They use the `this` of the scope where they were written, exactly like any other variable from a closure. That makes them the right choice for callbacks that must keep the outer `this`, and the wrong choice for object methods that rely on being called on an object.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'this.js',
          code: `'use strict';

const user = {
  name: 'Ayesha',
  greet() { return 'Hi, ' + this.name; },
  later() { setTimeout(() => console.log(this.name), 0); },   // arrow keeps user as this
};

console.log(user.greet());            // 'Hi, Ayesha'   (method call: this is user)

const loose = user.greet;
// loose();                           // TypeError: cannot read 'name' of undefined (default rule)

const bound = user.greet.bind({ name: 'Bilal' });
console.log(bound());                 // 'Hi, Bilal'    (explicit binding)
console.log(user.greet.call({ name: 'Sara' }));   // 'Hi, Sara'`,
        },
      ],
    },
    {
      heading: 'How methods lose `this`',
      paragraphs: [
        'The bug looks like this. You write `button.addEventListener(\'click\', user.greet)` or `items.map(user.format)`. You passed the function itself, and the call that eventually happens is not `user.greet()` any more. It is a plain call made by the browser or by `map`, so the default rule applies and `this` is wrong. Detaching a method from its object and calling it later is the cause every time.',
        'There are three fixes. Wrap it so the call keeps the dot: `() => user.greet()`. Bind it once: `user.greet.bind(user)`. Or define the handler as an arrow function in the first place. Which to choose is a style decision, except for one thing: a function used as a prototype method, as in the next section, must not be an arrow function, because it needs the `this` of whatever object it is called on.',
        'The same idea explains frameworks, and it is worth recognising whenever a handler works in one place and fails in another. React class components needed `this.handleClick = this.handleClick.bind(this)` for exactly this reason, and one of the practical gains of function components is that they mostly avoid `this`.',
      ],
    },
    {
      heading: 'Objects share behaviour through prototypes',
      paragraphs: [
        'Every object has a hidden link to another object called its **prototype**. When you read a property, the engine looks on the object itself first. If it is not there, it follows the link and looks on the prototype, then on that object\'s prototype, and so on until it reaches an object whose prototype is `null`. That series of links is the **prototype chain**, and it is how objects share methods without each carrying a copy.',
        'You set the link in three ways. `Object.create(proto)` makes a new object whose prototype is `proto`. A function called with `new` makes an object whose prototype is the function\'s `prototype` property. And `class` syntax, covered in the next lesson, is a tidier way of writing the second. Methods placed on the prototype exist once and are shared by every instance, which is why they are kept there and not recreated in each object.',
        'Reading walks the chain, but **writing does not**. Assigning `obj.x = 1` always creates or updates an **own** property on `obj` itself, even if a prototype has an `x`. That is called shadowing, and it is why one instance can override a shared default without changing the others. `Object.hasOwn(obj, key)` tells you whether a property is own, and `for...in` loops over inherited enumerable properties as well, which is a reason to prefer `Object.keys` or `Object.entries` when you only want the object\'s own data.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'prototype.js',
          code: `const animal = {
  sound: '...',
  speak() { return this.name + ' says ' + this.sound; },
};

const dog = Object.create(animal);   // dog's prototype is animal
dog.name = 'Rex';
dog.sound = 'woof';                  // own property shadows animal.sound

console.log(dog.speak());            // 'Rex says woof'  (speak found on animal, this is dog)
console.log(Object.hasOwn(dog, 'speak'));  // false
console.log(Object.getPrototypeOf(dog) === animal);  // true

function Cat(name) { this.name = name; }
Cat.prototype.speak = function () { return this.name + ' says meow'; };
const tom = new Cat('Tom');
console.log(tom.speak(), Object.getPrototypeOf(tom) === Cat.prototype);  // 'Tom says meow' true`,
        },
      ],
      walkthrough: {
        title: 'What `new Cat("Tom")` and `tom.speak()` do',
        steps: [
          '`new Cat("Tom")` creates an empty object and links its prototype to `Cat.prototype`.',
          'It calls `Cat` with `this` set to that new object. `this.name = name` creates an own property `name` on it.',
          'Unless `Cat` returns a different object, `new` hands back the new object, which is stored in `tom`.',
          '`tom.speak()` looks for `speak` on `tom` itself and does not find it.',
          'The engine follows the link to `Cat.prototype` and finds `speak` there.',
          'The call has the shape `tom.speak()`, so by the method-call rule `this` is `tom`, and `this.name` is `"Tom"`.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Do not change built-in prototypes',
        body: 'Adding methods to `Array.prototype` or `Object.prototype` changes every array or object in the program, including those inside libraries, and has broken real sites. Extend your own objects and classes instead.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Modern JavaScript Tutorial](https://javascript.info/) has chapters on object methods and `this`, and on prototypal inheritance and native prototypes. The [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) is the reference for `bind`, `call` and `apply`. For the full model read the `this` and prototypes books of [You Don\'t Know JS](https://github.com/getify/You-Dont-Know-JS), and use the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) to check what you can explain.',
      ],
    },
  ],
  takeaways: [
    '`this` is set by how a function is called, not where it is written.',
    'The rules in order: `new`, explicit `call`/`apply`/`bind`, `obj.fn()` method call, then the default.',
    'Arrow functions take `this` from the surrounding scope and ignore the rules.',
    'A method passed as a callback loses its object; wrap it, bind it or use an arrow function.',
    'Property reads walk the prototype chain; writes always create an own property.',
    'Use `Object.hasOwn` to tell own properties from inherited ones, and never modify built-in prototypes.',
  ],
  recall: [
    {
      prompt: 'List the ways `this` is decided, in priority order.',
      answer: '`new` (the new object), explicit binding with call, apply or bind, a method call (the object before the dot), and otherwise the default (undefined in strict mode).',
    },
    {
      prompt: 'Why does `setTimeout(user.greet, 0)` lose `this`?',
      answer: 'The method is detached from `user`, so the later call is a plain function call with no object, and the default rule applies.',
    },
    {
      prompt: 'How does an arrow function get its `this`?',
      answer: 'From the scope where it was written, like any closed-over variable. It has no `this` of its own and cannot be rebound.',
    },
    {
      prompt: 'What is the difference between reading and writing a property with respect to prototypes?',
      answer: 'Reads walk up the prototype chain. Writes always create or update an own property on the object itself, shadowing any inherited one.',
    },
  ],
  exercises: [
    {
      title: 'Predict this, then fix the bug',
      prompt:
        'For each call in the file, write down what is logged (assume strict mode). Then fix the `Timer` class so `start()` prints the right count when the interval fires, without changing how it is called.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `'use strict';
const obj = {
  label: 'A',
  show() { console.log(this && this.label); },
  arrow: () => console.log(typeof this),
};

obj.show();                  // 1
const f = obj.show;
f();                         // 2
f.call({ label: 'B' });      // 3
obj.show.bind({ label: 'C' }).call({ label: 'D' });   // 4
obj.arrow();                 // 5

function Timer() {
  this.count = 0;
}
Timer.prototype.start = function () {
  setInterval(function () {
    this.count += 1;         // bug
    console.log(this.count);
  }, 1000);
};
new Timer().start();`,
      },
      hints: [
        'For each call, ask: is there an object before the dot, an explicit binding, or neither?',
        'For 4, remember that a bound function ignores later `call` attempts.',
        'In the timer, which `this` does a plain function passed to setInterval get? What would an arrow function use instead?',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `// 1: A        method call, this is obj
// 2: undefined this is undefined (default rule), so this && ... is undefined
// 3: B         explicit binding with call
// 4: C         bind wins; the later call({label:'D'}) cannot change it
// 5: undefined arrow functions take this from module scope, which is undefined in modules,
//              so typeof gives 'undefined' (it would be the global object in a sloppy script)

Timer.prototype.start = function () {
  setInterval(() => {         // arrow keeps start's this, which is the Timer instance
    this.count += 1;
    console.log(this.count);
  }, 1000);
};`,
        },
      ],
      explanation:
        'The fixes follow the rules: the interval callback was a plain call with no object, so an arrow function that inherits `start`\'s `this` is the right tool. A bound function cannot be rebound, which answer 4 shows.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that demonstrates each `this` rule and a hand-built prototype chain you inspect in the console.',
    minutes: 30,
    steps: [
      'Create `this.html` with one function `whoAmI` that logs `this`, and call it five ways: plain, as a method, with `call`, after `bind`, and with `new`. Write the result you predicted beside each.',
      'Attach a handler `obj.onClick` to a button using three versions: passed directly, wrapped in an arrow function, and bound. Click each and note which one loses `this`.',
      'Build a three-level chain with `Object.create`: `base`, `middle` and `leaf`, with one method on each. Log `Object.getPrototypeOf` at each step and use `Object.hasOwn` to show where each method lives.',
      'Expand the object in the console and find the `[[Prototype]]` entry. Screenshot the chain and label the object where each method is defined.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this log in strict mode?',
      ['undefined', 'Zoya', 'A TypeError is thrown', 'null'],
      0,
      'Assigning the method to `fn` detaches it, so `fn()` is a plain call and `this` is `undefined`. Reading `this && this.name` returns `undefined` without throwing.',
      `'use strict';\nconst person = {\n  name: 'Zoya',\n  hello() { return this && this.name; },\n};\nconst fn = person.hello;\nconsole.log(fn());`,
    ),
    q(
      'Predict the output',
      'What does this code log?',
      ['B', 'A', 'undefined', 'It throws'],
      0,
      '`bind` created a new function whose `this` is fixed to `{ id: \'B\' }`. A later call on another object cannot change it, so it logs `B`.',
      `function show() { console.log(this.id); }\nconst bound = show.bind({ id: 'B' });\nbound.call({ id: 'A' });`,
    ),
    q(
      undefined,
      'Where does an arrow function get its `this` from?',
      [
        'The scope where it was written',
        'The object before the dot at call time',
        'Whatever bind was given',
        'It always uses the global object',
      ],
      0,
      'Arrow functions have no `this` of their own and look it up from the enclosing scope like a normal variable, so `call`, `apply` and `bind` cannot change it.',
    ),
    q(
      'Predict the output',
      'What is logged for the second line?',
      ['1 then true', 'undefined then false', '1 then false', '2 then true'],
      0,
      '`b` has no own `n`, so the read walks up to `a` and returns 1. `Object.hasOwn(b, "n")` is false, so its negation is true.',
      `const a = { n: 1 };\nconst b = Object.create(a);\nconsole.log(b.n, !Object.hasOwn(b, 'n'));`,
    ),
    q(
      'Spot the bug',
      'The button handler logs undefined instead of the user\'s name. What is the cause?',
      [
        'The method was detached, so `this` is not `user`',
        'Object literals cannot hold methods',
        '`addEventListener` only accepts an arrow function here',
        'The name property is private',
      ],
      0,
      'Passing `user.show` hands over the function alone. When the click happens it is called without `user`, so `this` is wrong. Wrap it in an arrow function or bind it.',
      `const user = { name: 'Hira', show() { console.log(this.name); } };\nbutton.addEventListener('click', user.show);`,
    ),
    q(
      undefined,
      'You set `dog.sound = "woof"` and the prototype also has a `sound`. What happens?',
      [
        'An own property is created on dog and shadows the prototype',
        'The prototype value is changed for every object',
        'The assignment is ignored silently',
        'The property is added to Object.prototype',
      ],
      0,
      'Writes never go through the chain. The assignment creates an own property on `dog`, hiding the inherited value for `dog` only and leaving the prototype untouched.',
    ),
  ],
};
