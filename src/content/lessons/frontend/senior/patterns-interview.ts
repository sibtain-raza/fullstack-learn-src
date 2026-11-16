import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const patternsInterview: LessonSource = {
  id: 'senior-patterns-interview',
  title: 'Design patterns as interviewers ask them: Strategy, Adapter, Facade, Command and more',
  level: 'Advanced',
  summary:
    'The named patterns that recur in senior frontend interviews (Strategy, Adapter, Facade, Decorator, Command, Chain of Responsibility, Composite, Provider and the MVC, MVVM and Flux architectures), with tested implementations, the intent of each, where it appears in real frontend code and the cost.',
  objectives: [
    'Answer "what is pattern X and where would you use it in a frontend?" with intent, a concrete example, the cost and a simpler alternative',
    'Implement undo and redo with Command, a middleware pipeline with Chain of Responsibility, and Adapter, Strategy and Composite helpers',
    'Place MVC, MVVM and unidirectional Flux architectures and explain what React and Redux-style apps borrow from them',
  ],
  sections: [
    {
      heading: 'What the interviewer is really asking',
      paragraphs: [
        'Interview question banks list the same patterns again and again: Singleton, Factory, Builder, Decorator, Adapter, Composite, Facade, Proxy, Module, Observer, Strategy, Command, Mediator, Chain of Responsibility, plus the React-flavoured Higher-Order Component, Render Props, Provider and Container/Presentational. A senior question is rarely "define this pattern". It is **"how would you recognise the need for it, what does it cost, and when would you not use it?"** The earlier Patterns track covered the JavaScript and React shapes in depth. This lesson fills in the remaining named patterns and trains the answer format.',
        'Use a four-beat answer. State the **intent** in one sentence (the problem the pattern solves). Give a **frontend example** the interviewer can picture. Name the **cost or risk**. Mention the **modern or simpler alternative** if one exists. For example, for Decorator: "it adds behaviour to something without changing it; in React it was the higher-order component, and today a hook or a wrapper component does most of that; the cost of the HOC form was wrapper nesting and prop collisions." That one answer shows you know the idea, its history and its trade-off.',
        'Be careful with prep material. Many lists show **class-based textbook code** inside React examples (a Singleton class holding state, a Builder returning JSX) that nobody would write in a modern codebase. Interviewers at senior level notice. Show the idiomatic form (a module export for the singleton, a props object or a config for the builder) and say why. Naming a pattern correctly matters less than knowing **which problem it removes**, and being able to say "in this case I would not use it" is a strong signal of seniority.',
        'Group the patterns by what they do. **Creating things**: Factory and Builder (pick or assemble a thing without callers knowing how). **Shaping interfaces**: Adapter (translate one interface to another), Facade (one simple entry to a messy subsystem), Proxy (control access), Decorator (add behaviour), Composite (treat one and many the same). **Coordinating behaviour**: Observer, Mediator, Strategy (swap an algorithm), Command (turn an action into an object), Chain of Responsibility (pass a request along handlers). Knowing the group tells you which problem to reach for.',
      ],
    },
    {
      heading: 'Implementations you should be able to write',
      paragraphs: [
        '**Strategy** swaps behaviour by passing a function or an object instead of branching with `if` chains. Frontend uses: sort and filter functions chosen from a table, validation rules composed per field, pricing or formatting rules per region. In JavaScript a strategy is usually just a **function in a lookup object**, which is why the pattern feels invisible. **Adapter** wraps an interface you do not control so that the rest of the app sees the shape it wants: a legacy API with `user_id` and `full_name` adapted to a typed `User`, or a third-party chart library wrapped behind your own `<Chart>` props. Its value is that the ugly shape lives in one file, so changing the vendor or the API touches one place.',
        '**Facade** gives a small, friendly interface over several moving parts: an `analytics.track(event)` function that fans out to three vendors, or a `checkout` module that hides cart, pricing, payment and address services behind `submit()`. It differs from an Adapter, which changes one interface to match another, because a Facade simplifies many. **Command** turns an action into an object with `execute` and `undo`, which gives you undo and redo, action queues and macro recording. Editors, form builders and canvas tools are the classic cases, and Redux-style actions are a close cousin because an action is a recorded, replayable description of change.',
        '**Chain of Responsibility** passes a request through handlers, each deciding to handle it, change it or call the next one. In frontend work it shows up as **middleware**: Redux and Koa middleware, fetch interceptors that add auth headers and retry, and form validation chains. The key detail is the `next` function and the rule that calling it twice is a bug. **Composite** treats a single item and a group the same way through one interface, which is how trees work: a file explorer, a menu with sub-menus, nested comments and the DOM itself. Functions over a composite are naturally recursive, and the follow-up question is the depth limit and whether to use an iterative traversal.',
        'Finally, know where the **architectural** patterns fit. **MVC** splits an app into a model (data and rules), a view (what is shown) and a controller (reacts to input and updates the model). **MVVM** puts a view-model between them, with the view bound to it so that changes flow automatically, as in Knockout and Vue. **Flux and Redux** make data flow **one way**: view dispatches an action, a reducer computes new state, the store notifies the view. React borrows the last one most directly, which is why "UI is a function of state" and "actions in, state out" are the core ideas to state clearly.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'patterns.ts',
          code: `// Command: undo and redo
export type Command = { execute: () => void; undo: () => void };

export function createHistory() {
  const done: Command[] = [];
  const undone: Command[] = [];
  return {
    execute(command: Command) {
      command.execute();
      done.push(command);
      undone.length = 0;                      // a new action invalidates the redo stack
    },
    undo() {
      const command = done.pop();
      if (!command) return false;
      command.undo();
      undone.push(command);
      return true;
    },
    redo() {
      const command = undone.pop();
      if (!command) return false;
      command.execute();
      done.push(command);
      return true;
    },
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
  };
}

// Chain of responsibility as middleware
export type Middleware<C> = (ctx: C, next: () => Promise<void>) => Promise<void> | void;

export function createPipeline<C>(middlewares: Middleware<C>[]) {
  return async function run(ctx: C): Promise<void> {
    let last = -1;
    const dispatch = async (i: number): Promise<void> => {
      if (i <= last) throw new Error('next() called more than once');
      last = i;
      const fn = middlewares[i];
      if (!fn) return;
      await fn(ctx, () => dispatch(i + 1));
    };
    await dispatch(0);
  };
}`,
        },
      ],
      walkthrough: {
        title: 'Answering "where would you use Command?"',
        steps: [
          'State the intent: "Command turns an action into an object that knows how to do itself and how to undo itself, so actions can be stored, replayed and reversed."',
          'Give the frontend example: "In a diagram editor each move, resize and delete is a command. The history keeps two stacks, done and undone, so Ctrl+Z pops the done stack and calls undo, and Ctrl+Y does the reverse."',
          'Show the detail that proves experience: "A new action after an undo must clear the redo stack, otherwise redo would replay commands that no longer make sense."',
          'Name the cost: "Every action needs an inverse, which is easy for a move and hard for a server side effect, and commands must capture the old values at execution time, not at undo time."',
          'Mention the relation to other ideas: "Redux actions are similar, but undo there is usually done by keeping past states, which is simpler when the state is immutable and small."',
          'Close with the alternative and when you would not use it: "For a simple form I would just keep a snapshot of the last state; Command earns its complexity when actions are many, composable or must be collaborative."',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Intent, example, cost, alternative',
        body: 'Answer every pattern question in those four beats. It shows that you know the idea, can place it in real code and can also say when not to use it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read patterns.dev for the [mediator](https://www.patterns.dev/vanilla/mediator-pattern/), [proxy](https://www.patterns.dev/vanilla/proxy-pattern/) and [observer](https://www.patterns.dev/vanilla/observer-pattern/) patterns, GreatFrontEnd\'s [React interview playbook](https://www.greatfrontend.com/react-interview-playbook/introduction) for how patterns are asked, and the free [front end interview handbook](https://www.frontendinterviewhandbook.com/). Compare your answers with at least one open question bank and note where the textbook code is not how modern code looks.',
      ],
    },
  ],
  takeaways: [
    'Answer pattern questions as intent, frontend example, cost and simpler alternative.',
    'Many prep examples use class-based textbook code; show the idiomatic modern form instead.',
    'Strategy is usually a function in a lookup object; Adapter isolates an ugly interface in one place.',
    'Facade simplifies many parts; Adapter translates one interface; Decorator adds behaviour.',
    'Command gives undo and redo with two stacks, and a new action clears the redo stack.',
    'Chain of Responsibility is middleware, and calling next twice is a bug; Composite fits trees.',
  ],
  recall: [
    {
      prompt: 'What is the difference between Adapter and Facade?',
      answer: 'An Adapter translates one interface into the shape the app expects; a Facade offers one simple interface over several subsystems.',
    },
    {
      prompt: 'Why must a new command clear the redo stack?',
      answer: 'Redo would otherwise replay commands that were based on a history that no longer exists.',
    },
    {
      prompt: 'How is Chain of Responsibility used in frontend code?',
      answer: 'As middleware: each handler can act, change the request or call next, as in Redux middleware, fetch interceptors and validation chains.',
    },
    {
      prompt: 'Which architecture does React most directly borrow from?',
      answer: 'Flux-style unidirectional data flow: view dispatches an action, a reducer computes state, and the view re-renders from it.',
    },
  ],
  exercises: [
    {
      title: '1. Undo and redo',
      prompt:
        'Implement `createHistory()` with `execute(command)`, `undo()`, `redo()`, `canUndo()` and `canRedo()`. A command has `execute` and `undo`. A new execute after an undo clears redo. Follow-ups: merging typing commands, limiting history size.',
      starter: {
        lang: 'ts',
        file: 'history.ts',
        code: `export type Command = { execute: () => void; undo: () => void };

export function createHistory() {
  // your code
}`,
      },
      hints: [
        'Keep two stacks: done and undone.',
        'undo pops done, calls undo and pushes onto undone.',
        'execute must empty the undone stack.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'history.ts',
          code: `export type Command = { execute: () => void; undo: () => void };

export function createHistory() {
  const done: Command[] = [];
  const undone: Command[] = [];
  return {
    execute(command: Command) {
      command.execute();
      done.push(command);
      undone.length = 0;
    },
    undo() {
      const command = done.pop();
      if (!command) return false;
      command.undo();
      undone.push(command);
      return true;
    },
    redo() {
      const command = undone.pop();
      if (!command) return false;
      command.execute();
      done.push(command);
      return true;
    },
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
  };
}`,
        },
      ],
      explanation:
        'Two stacks model the past and the undone future. Clearing the redo stack on a new action keeps history consistent. To merge rapid typing, give commands a merge key and combine adjacent ones; to bound memory, drop the oldest entry beyond a limit.',
    },
    {
      title: '2. Middleware pipeline',
      prompt:
        'Implement `createPipeline(middlewares)` returning `run(ctx)`. Each middleware is `(ctx, next) => void | Promise<void>`, runs in order, can run code before and after `await next()`, and may stop the chain by not calling `next`. Calling `next` twice in one middleware must throw. Errors must propagate to the caller of `run`.',
      starter: {
        lang: 'ts',
        file: 'pipeline.ts',
        code: `export type Middleware<C> = (ctx: C, next: () => Promise<void>) => Promise<void> | void;

export function createPipeline<C>(middlewares: Middleware<C>[]) {
  // your code
}`,
      },
      hints: [
        'A dispatch function takes an index and calls the middleware at that index.',
        'The next function passed in calls dispatch with index + 1.',
        'Track the highest index dispatched; dispatching an index that is not larger means next was called twice.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'pipeline.ts',
          code: `export type Middleware<C> = (ctx: C, next: () => Promise<void>) => Promise<void> | void;

export function createPipeline<C>(middlewares: Middleware<C>[]) {
  return async function run(ctx: C): Promise<void> {
    let last = -1;
    const dispatch = async (i: number): Promise<void> => {
      if (i <= last) throw new Error('next() called more than once');
      last = i;
      const fn = middlewares[i];
      if (!fn) return;
      await fn(ctx, () => dispatch(i + 1));
    };
    await dispatch(0);
  };
}`,
        },
      ],
      explanation:
        'This is the onion model used by Koa and many fetch interceptor stacks. The index guard detects a double next call, async functions turn thrown errors into rejections that bubble to run, and code after await next() runs on the way back out.',
    },
    {
      title: '3. Adapter',
      prompt:
        'A legacy API returns `{ user_id: number, full_name: string, email_addr?: string | null, created: string }`. Write `adaptUser(raw)` returning `{ id: string, name: string, email: string | null, createdAt: Date }`, trimming the name and mapping an empty or missing email to `null`.',
      starter: {
        lang: 'ts',
        file: 'adapter.ts',
        code: `type LegacyUser = { user_id: number; full_name: string; email_addr?: string | null; created: string };
export type User = { id: string; name: string; email: string | null; createdAt: Date };

export function adaptUser(raw: LegacyUser): User {
  // your code
}`,
      },
      hints: [
        'The id becomes a string.',
        'Use a fallback to null for a missing or empty email.',
        'Convert the date string once, here, so the rest of the app never sees the legacy shape.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'adapter.ts',
          code: `type LegacyUser = { user_id: number; full_name: string; email_addr?: string | null; created: string };
export type User = { id: string; name: string; email: string | null; createdAt: Date };

export function adaptUser(raw: LegacyUser): User {
  return {
    id: String(raw.user_id),
    name: raw.full_name.trim(),
    email: raw.email_addr || null,         // missing, null and empty string all become null
    createdAt: new Date(raw.created),
  };
}`,
        },
      ],
      explanation:
        'The legacy shape and its quirks live in one function. When the API changes or is replaced, only this adapter changes. Validate the raw data with a schema first in production, so that bad input fails here.',
    },
    {
      title: '4. Strategy: validation rules',
      prompt:
        'Build `rules.required()`, `rules.minLength(n)`, `rules.pattern(re, message)` as rule factories (a rule maps a string to an error message or `null`), and `validate(value, rules)` returning all error messages. Follow-ups: async rules, per-field config, localisation.',
      starter: {
        lang: 'ts',
        file: 'validate.ts',
        code: `type Rule = (value: string) => string | null;

export const rules = {
  // your code
};

export function validate(value: string, checks: Rule[]): string[] {
  // your code
}`,
      },
      hints: [
        'Each factory returns a function; that function is the strategy.',
        'validate runs every rule and collects the non-null results.',
        'A type guard in filter keeps the result typed as string[].',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'validate.ts',
          code: `type Rule = (value: string) => string | null;

export const rules = {
  required: (): Rule => (value) => (value.trim() ? null : 'Required'),
  minLength: (n: number): Rule => (value) => (value.length >= n ? null : \`At least \${n} characters\`),
  pattern: (re: RegExp, message: string): Rule => (value) => (re.test(value) ? null : message),
};

export function validate(value: string, checks: Rule[]): string[] {
  return checks.map((check) => check(value)).filter((message): message is string => message !== null);
}`,
        },
      ],
      explanation:
        'Rules are interchangeable functions with one signature, which is the Strategy pattern without any class. A field picks the strategies it needs and validate does not change when a rule is added. Async rules return promises and are run with Promise.all.',
    },
    {
      title: '5. Composite: file tree',
      prompt:
        'For nodes shaped `{ name, size?, children? }`, write `totalSize(node)` (a file has a size, a folder is the sum of its children) and `findPath(node, name)` returning the array of names from the root to the first match, or `null`.',
      starter: {
        lang: 'ts',
        file: 'tree.ts',
        code: `export type FsNode = { name: string; size?: number; children?: FsNode[] };

export function totalSize(node: FsNode): number {
  // your code
}

export function findPath(node: FsNode, name: string, path: string[] = []): string[] | null {
  // your code
}`,
      },
      hints: [
        'A node without children is a leaf; use its size or zero.',
        'A folder sums the same function applied to each child.',
        'findPath extends the path as it descends and returns the first non-null result.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'tree.ts',
          code: `export type FsNode = { name: string; size?: number; children?: FsNode[] };

export function totalSize(node: FsNode): number {
  if (!node.children) return node.size ?? 0;
  return node.children.reduce((sum, child) => sum + totalSize(child), 0);
}

export function findPath(node: FsNode, name: string, path: string[] = []): string[] | null {
  const here = [...path, node.name];
  if (node.name === name) return here;
  for (const child of node.children ?? []) {
    const found = findPath(child, name, here);
    if (found) return found;
  }
  return null;
}`,
        },
      ],
      explanation:
        'Files and folders are handled through the same function, which is the point of Composite. Recursion mirrors the structure. For very deep trees use an explicit stack, and for a large explorer virtualise the rendering.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small toolkit (history, pipeline, adapter, rules, tree helpers) with tests, plus a one-page answer sheet for fifteen named patterns in the intent, example, cost, alternative format.',
    minutes: 150,
    steps: [
      'Implement the five exercises with Vitest tests, including undo after redo, a middleware that does not call next, a double next call, a null email, an async-free rule set and a nested tree.',
      'Wire the history into a tiny drawing or list editor with Ctrl+Z and Ctrl+Shift+Z, and a pipeline into a fetch wrapper that adds auth, retries once and logs timing.',
      'Write the answer sheet for Singleton, Factory, Builder, Decorator, Adapter, Facade, Proxy, Module, Observer, Strategy, Command, Mediator, Chain of Responsibility, Composite and Provider, each in four beats.',
      'Say five of them aloud in 45 seconds each, record yourself, and mark where you forgot the cost or the alternative.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which pattern turns an action into an object with execute and undo?',
      [
        'Command',
        'Adapter',
        'Facade',
        'Composite',
      ],
      0,
      'Command encapsulates an action so that it can be stored, replayed and reversed, which is how undo and redo are built.',
    ),
    q(
      undefined,
      'What distinguishes a Facade from an Adapter?',
      [
        'A Facade simplifies many parts',
        'A Facade always wraps exactly one class from a vendor library',
        'An Adapter hides several subsystems behind one method',
        'They are two names for the same thing in practice',
      ],
      0,
      'A Facade gives a simple interface over several subsystems. An Adapter translates one interface into another that callers expect.',
    ),
    q(
      'Spot the bug',
      'This middleware stack sometimes runs the final handler twice. What is wrong?',
      [
        'next is called twice',
        'The handler is declared async',
        'The context object is shared',
        'The middleware has a name',
      ],
      0,
      'Calling next twice re-dispatches the rest of the chain. Pipelines should guard against it and throw.',
      `async function retry(ctx, next) {\n  try {\n    await next();\n  } catch {\n    await next();   // runs every later middleware again, with no guard\n  }\n}`,
    ),
    q(
      undefined,
      'After an undo, the user performs a new action. What must happen to redo?',
      [
        'The redo stack is cleared',
        'The new action is placed under the redo stack',
        'Redo keeps replaying the old commands',
        'The undo stack is cleared instead',
      ],
      0,
      'Old redo entries depend on a history that no longer exists, so a new action discards them.',
    ),
    q(
      'Which is better',
      'A candidate is asked about Singleton in React. Which answer shows most seniority?',
      [
        'Use a module export, and say its limits',
        'Create a class with a private constructor',
        'Store the instance on the window object',
        'Say Singleton is never useful in React',
      ],
      0,
      'A module export is the idiomatic singleton. The senior part is naming its costs: global state, test isolation and leakage between server requests.',
    ),
    q(
      undefined,
      'Which architecture is closest to how React and Redux move data?',
      [
        'Unidirectional Flux',
        'Two-way MVVM binding',
        'A classic MVC with controllers',
        'A client-server mediator',
      ],
      0,
      'Actions go in, a reducer computes new state and the view re-renders from it, in one direction.',
    ),
  ],
};
