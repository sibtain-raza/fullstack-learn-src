import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const classes: LessonSource = {
  id: 'js-classes',
  title: 'Classes and inheritance',
  level: 'Intermediate',
  summary:
    'What `class` really does on top of prototypes, how `extends` and `super` build a chain, how private fields and static members work, and why composition usually beats inheritance in frontend code.',
  objectives: [
    'Explain a class as syntax over constructor functions and prototypes',
    'Use fields, private members, static members, getters and setters correctly',
    'Build a subclass with `extends` and `super`, and choose composition when inheritance is the wrong fit',
  ],
  sections: [
    {
      heading: 'A class is a tidier way to write a prototype',
      paragraphs: [
        'The previous lesson built objects with `Object.create` and with constructor functions plus `Cat.prototype.speak = ...`. The `class` keyword, added in 2015, writes the same thing in one block. A class declaration creates a function. The methods you write inside it are placed on that function\'s `prototype`, so they exist once and are shared by every instance. Nothing about the underlying model changes: `typeof` a class is still `"function"`, and an instance still finds its methods by walking the prototype chain.',
        'A few behaviours differ from plain constructor functions, and they are all improvements. A class body is always in strict mode. A class cannot be called without `new`, so the common mistake of forgetting it throws an error instead of quietly setting properties on the wrong object. And a class declaration is not usable before the line that declares it, because it follows the same temporal dead zone as `let`.',
        'The `constructor` method runs when you write `new`, with `this` set to the new object. You assign the initial own properties there. Everything else in the class body is either a method on the prototype, a **field** defined on each instance, or a **static** member that lives on the class itself.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'account.js',
          code: `class Account {
  static count = 0;                  // belongs to the class, not to instances
  #balance = 0;                      // private field: only code inside the class can touch it

  constructor(owner) {
    this.owner = owner;              // own property on each instance
    Account.count += 1;
  }

  deposit(amount) {
    if (amount <= 0) throw new RangeError('Deposit must be positive');
    this.#balance += amount;
    return this;                     // allows chaining
  }

  get balance() { return this.#balance; }   // read-only from outside

  static compare(a, b) { return a.balance - b.balance; }
}

const acc = new Account('Ali');
acc.deposit(50).deposit(25);
console.log(acc.balance);                    // 75
console.log(acc.#balance);                   // SyntaxError: private field
console.log(typeof Account, Account.count);  // 'function' 1
console.log(Object.hasOwn(acc, 'deposit'));  // false: the method is on the prototype`,
        },
      ],
    },
    {
      heading: 'Fields, privacy, getters and static members',
      paragraphs: [
        '**Public fields**, written as `name = value` in the class body, create an own property on each instance. They are evaluated per instance, so an array field gives every object its own array. **Private fields** start with `#`. They are enforced by the language: code outside the class cannot read or write them, and trying is a syntax error, unlike the old convention of an underscore prefix, which only asked politely. A private field is an alternative to the closure trick from the closures lesson, and it works with `this` and prototypes.',
        '**Getters and setters**, written with `get` and `set`, look like properties but run code. A getter without a setter makes a value read-only from outside, and a setter lets you validate on assignment. Use them for derived values and light validation, and avoid hiding expensive work behind something that looks like a plain property.',
        '**Static** members belong to the class itself and are called on it, as in `Account.compare(a, b)`. They suit helpers that do not need an instance, factory functions such as `Account.fromJSON`, and shared counters. One trap carries over from the `this` lesson: a class method used as a callback loses its `this`. The usual fix is a field that holds an arrow function, written `handle = () => { ... }`. That creates one function per instance, which is fine for event handlers and wasteful for methods you create thousands of.',
      ],
    },
    {
      heading: 'Inheritance with extends and super',
      paragraphs: [
        '`class Admin extends User` sets up two prototype links. Instances of `Admin` have `Admin.prototype` as their prototype, and `Admin.prototype` itself has `User.prototype` as its prototype. So a method that is not on `Admin` is found on `User`, exactly as in the chain you traced before. The class itself is also linked, so static methods are inherited.',
        'Two rules govern construction. In a derived class\'s constructor you must call `super(...)` before you touch `this`, because the parent constructor is what creates the object. Forgetting it, or using `this` first, throws a `ReferenceError`. Inside a method, `super.method()` calls the parent\'s version, which lets a subclass extend behaviour instead of replacing it. A subclass that does not write a constructor gets a default one that passes all its arguments to the parent.',
        '`instanceof` checks whether a constructor\'s `prototype` appears anywhere on an object\'s chain, so an `Admin` instance is an instance of both `Admin` and `User`. Extending the built-in `Error` is the one place classes are routine in frontend code: a custom error such as `class HttpError extends Error` carries a status code and can be checked with `instanceof` in a `catch` block.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'inherit.js',
          code: `class User {
  constructor(name) { this.name = name; }
  describe() { return 'User ' + this.name; }
}

class Admin extends User {
  constructor(name, level) {
    super(name);                     // must come before this
    this.level = level;
  }
  describe() { return super.describe() + ' (admin ' + this.level + ')'; }
}

const root = new Admin('Sana', 2);
console.log(root.describe());                       // 'User Sana (admin 2)'
console.log(root instanceof Admin, root instanceof User);   // true true

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}`,
        },
      ],
      walkthrough: {
        title: 'What `new Admin("Sana", 2)` does',
        steps: [
          '`new Admin(...)` starts the `Admin` constructor. Because the class is derived, `this` is not created yet.',
          'The call `super(name)` runs the `User` constructor. It creates the object, links it to `Admin.prototype`, and sets `this.name`.',
          'Control returns to the `Admin` constructor with `this` now available, and `this.level = level` adds the second own property.',
          '`root.describe()` looks on `root`, then on `Admin.prototype`, and finds `describe` there.',
          'Inside it, `super.describe()` calls the version on `User.prototype`, with `this` still set to `root`.',
          '`root instanceof User` is true because `User.prototype` is on the chain behind `Admin.prototype`.',
        ],
      },
    },
    {
      heading: 'When not to use inheritance',
      paragraphs: [
        'Inheritance says "an Admin is a User". It is a strong claim, because the subclass inherits everything, including parts it never wanted, and any change to the parent can break every child. Deep hierarchies become hard to follow because behaviour is spread across several files and you must read the whole chain to know what a method does.',
        '**Composition** says "an object has these abilities". You build small functions or objects, each with one job, and combine them. In JavaScript that often means plain functions and objects, not classes at all. The frontend world has largely moved this way: React replaced class components with function components and hooks, which compose behaviour without any inheritance. A good default is to reach for a class only when you need many instances sharing methods, private state or `instanceof`, and to prefer passing in the pieces you need over extending a base class.',
      ],
      callout: {
        tone: 'tip',
        title: 'The "is-a" test',
        body: 'Before writing `extends`, say the sentence "X is a Y" aloud and check that it holds in every situation. If you would write "X uses a Y" or "X has a Y", pass the Y in as an argument or a field instead.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The classes chapters of the [Modern JavaScript Tutorial](https://javascript.info/) cover basic syntax, inheritance, static members and private fields, and the [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) is the reference. [You Don\'t Know JS](https://github.com/getify/You-Dont-Know-JS) explains how classes relate to prototype delegation, and the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) includes inheritance and classes as checkpoints.',
      ],
    },
  ],
  takeaways: [
    '`class` is syntax over constructor functions and prototypes; methods live once on the prototype.',
    'A class needs `new`, runs in strict mode and is not usable before its declaration.',
    'Private fields use `#`, are enforced by the language, and cannot be read from outside.',
    'In a derived constructor, call `super(...)` before using `this`.',
    '`super.method()` extends parent behaviour instead of replacing it.',
    'Prefer composition: use `extends` only when "is a" is true in every case.',
  ],
  recall: [
    {
      prompt: 'Where do the methods written in a class body end up?',
      answer: 'On the class\'s prototype, so they exist once and are shared by every instance.',
    },
    {
      prompt: 'What must a derived class constructor do before using `this`?',
      answer: 'Call `super(...)`, because the parent constructor creates the object. Using `this` first throws a ReferenceError.',
    },
    {
      prompt: 'How do private fields differ from an underscore prefix?',
      answer: 'A `#` field is enforced by the language, so outside code cannot access it. An underscore is only a convention.',
    },
    {
      prompt: 'Name one reason to prefer composition over inheritance.',
      answer: 'Inheritance couples a child to everything in its parent and spreads behaviour across a chain. Composition combines small pieces and is easier to change.',
    },
  ],
  exercises: [
    {
      title: 'Build a class, then replace its inheritance',
      prompt:
        'Write an `EventEmitter` class with `on(event, fn)`, `off(event, fn)` and `emit(event, ...args)`, keeping the listener map private. Then write a `Store` that needs to emit a `change` event whenever `set` is called. First write it with `extends EventEmitter`, then rewrite it with composition. Say which version you would keep and why.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `class EventEmitter {
  // your code
}

class Store /* extends EventEmitter */ {
  // your code
}

const store = new Store();
store.on('change', (value) => console.log('now', value));
store.set(5);     // now 5`,
      },
      hints: [
        'A private field `#listeners = new Map()` can hold arrays of functions per event name.',
        'For the extended version, call `this.emit` inside `set`. For composition, create an emitter in the Store and delegate `on` and `emit` to it.',
        'Ask whether a Store really is an EventEmitter, or just uses one.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `class EventEmitter {
  #listeners = new Map();
  on(event, fn) {
    const list = this.#listeners.get(event) ?? [];
    this.#listeners.set(event, [...list, fn]);
  }
  off(event, fn) {
    const list = this.#listeners.get(event) ?? [];
    this.#listeners.set(event, list.filter((item) => item !== fn));
  }
  emit(event, ...args) {
    for (const fn of this.#listeners.get(event) ?? []) fn(...args);
  }
}

// Composition: the store has an emitter instead of being one.
class Store {
  #value;
  #events = new EventEmitter();
  on(event, fn) { this.#events.on(event, fn); }
  off(event, fn) { this.#events.off(event, fn); }
  set(value) {
    this.#value = value;
    this.#events.emit('change', value);
  }
  get value() { return this.#value; }
}

// Composition keeps emit private, so outside code cannot fake a change event.`,
        },
      ],
      explanation:
        'Both versions work, but the composed Store exposes only on, off and set. The inherited one would also expose emit, letting any caller fire a fake change event.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small page with a class hierarchy, a custom error class and a composed alternative, with the prototype chains inspected in the console.',
    minutes: 30,
    steps: [
      'Write `User` and `Admin extends User` with an overridden `describe` that calls `super.describe()`. Log `Object.getPrototypeOf` at each level and confirm `Admin.prototype` links to `User.prototype`.',
      'Remove the `super(name)` call on purpose and read the error. Then put it back after a use of `this` and read that error too.',
      'Create `HttpError extends Error` with a `status` field. Throw it from a fake `fetchUser`, catch it, and branch on `instanceof HttpError` and on `error.status`.',
      'Rewrite the hierarchy as three small functions that each add one ability to a plain object, and compare how many lines you need to change to add a new ability in both versions.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Where does a method written inside a class body live?',
      [
        'On the class prototype, shared by all instances',
        'As an own property copied to each instance',
        'On the global object',
        'Inside the constructor function only',
      ],
      0,
      'Class methods are defined once on the prototype, and instances reach them through the chain. Own properties come from the constructor or from fields.',
    ),
    q(
      'Predict the output',
      'What happens when this runs?',
      ['A ReferenceError is thrown', 'It logs Ana', 'It logs undefined', 'A TypeError is thrown'],
      0,
      'In a derived constructor `this` does not exist until `super()` has run. Touching `this` first throws a ReferenceError before the parent constructor is called.',
      `class Person { constructor(n) { this.name = n; } }\nclass Student extends Person {\n  constructor(n) {\n    this.school = 'X';\n    super(n);\n  }\n}\nnew Student('Ana');`,
    ),
    q(
      'Predict the output',
      'What does the last line log?',
      ['true false', 'true true', 'false true', 'false false'],
      0,
      'A dog is an `Animal` through the prototype chain, so the first check is true. An animal is not an instance of the subclass `Dog`, so the second is false.',
      `class Animal {}\nclass Dog extends Animal {}\nconst d = new Dog();\nconsole.log(d instanceof Animal, new Animal() instanceof Dog);`,
    ),
    q(
      undefined,
      'What does a `#balance` private field guarantee?',
      [
        'Code outside the class cannot read or write it',
        'It is stored on the prototype for sharing',
        'It is only hidden by naming convention',
        'It is shared by every single instance of the class itself',
      ],
      0,
      'Private fields are enforced by the language, so access from outside the class body is a syntax error. They are per instance, not shared.',
    ),
    q(
      'Spot the bug',
      'Clicking the button logs undefined instead of the counter. What is the cause?',
      [
        'The method was detached, so `this` is lost',
        'Class methods cannot read fields',
        'The field must be declared static',
        'The constructor was never called',
      ],
      0,
      'Passing `this.log` hands over the function without its object, so the later click calls it with no `this`. An arrow-function field or `bind` keeps the instance.',
      `class Counter {\n  count = 3;\n  log() { console.log(this.count); }\n  mount(btn) { btn.addEventListener('click', this.log); }\n}`,
    ),
    q(
      'Which is better',
      'A Store needs the ability to emit events but should not let callers fire them. Which design fits best?',
      [
        'Composition: hold an emitter and expose on and off only',
        'Extend EventEmitter and keep emit public',
        'Copy the emitter code into a global function',
        'Make every method static',
      ],
      0,
      'Holding an emitter privately lets the store decide what to expose. Extending it would publish `emit` to every caller as part of the store\'s interface.',
    ),
  ],
};
