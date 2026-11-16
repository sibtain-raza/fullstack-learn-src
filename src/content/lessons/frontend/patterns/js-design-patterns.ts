import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const jsDesignPatterns: LessonSource = {
  id: 'patterns-js-design',
  title: 'JavaScript design patterns that still matter',
  level: 'Intermediate',
  summary:
    'The classic patterns as they appear in modern JavaScript: module, singleton, observer, proxy, factory, mediator and flyweight. What each one solves, how the language already gives it to you, and when using it adds more cost than value.',
  objectives: [
    'Recognise module, singleton, observer, proxy, factory, mediator and flyweight in real frontend code',
    'Implement a typed event emitter and a validating Proxy, and explain their trade-offs',
    'Say when a language feature or library makes a classic pattern unnecessary',
  ],
  sections: [
    {
      heading: 'Patterns are names for solutions you will meet anyway',
      paragraphs: [
        'A design pattern is a **named, reusable shape of solution** to a problem that keeps recurring. Their main value is vocabulary: saying "this is an observer" or "wrap it in a proxy" lets a team discuss a design in one sentence, and lets you recognise the shape inside a library you are reading. They were catalogued for languages such as C++ and Java, so in JavaScript several of them are **already built into the language or the platform**, and copying the textbook version is often the wrong move.',
        'Use patterns as a **diagnosis tool, not a checklist**. Start from the problem (many parts must react to one change, an object must be created in different ways, access must be controlled) and then ask which pattern, if any, fits. The usual failure is the opposite: reaching for a pattern because it sounds professional, and ending up with three layers of indirection around a function call. A pattern that does not remove a real pain is **accidental complexity**, and in a frontend codebase that costs bundle size, debugging time and onboarding effort.',
        'This lesson covers the patterns that appear most often on the web. For each one, learn the problem, the modern form, the cost and the sign that you should not use it. The [patterns.dev](https://www.patterns.dev/) site is a good companion, and the pages on each pattern are linked at the end.',
      ],
    },
    {
      heading: 'Module, singleton and factory',
      paragraphs: [
        'The **module pattern** hides private state and exposes a small public interface. Before ES modules it meant an immediately invoked function that returned an object. Today **an ES module is the pattern**: anything you do not `export` is private to the file, and the module is evaluated once. So the question "how do I encapsulate this?" is usually answered by a file with a few exports, and a closure inside it for state that must be hidden. Avoid exporting mutable variables, and export functions that manage them instead.',
        'A **singleton** guarantees that there is one instance, such as a configuration object, a logger or an API client. In JavaScript the module system already gives you that, because a module is cached after its first evaluation, so `export const client = createClient()` **is** a singleton without any class machinery. The downsides are real, though. A singleton is **global state**: it makes tests share data unless you can reset it, hides dependencies from function signatures and can leak between requests on a server (a module-level cache in a server runtime is shared across users). Prefer **passing the dependency in**, or providing it through React context, and keep true singletons for things that are genuinely process-wide and stateless.',
        'A **factory** is a function that creates objects so that callers do not depend on how they are built. In frontend code it appears as `createStore(config)`, `createApiClient({ baseUrl })` or a component picked from a map by type (`const widgets = { chart: Chart, table: Table }`). It is valuable when construction varies by input, needs setup or should be replaceable in tests, and it is cheap, because it is just a function returning an object or a closure. You rarely need a class hierarchy of factories; a plain function with a switch or a lookup object is the modern form.',
      ],
    },
    {
      heading: 'Observer, mediator, proxy and flyweight',
      paragraphs: [
        'The **observer pattern** lets a subject notify many subscribers without knowing them. You use it constantly: DOM events, `EventTarget`, `addEventListener`, RxJS, store subscriptions and the `subscribe` function behind `useSyncExternalStore`. The shape is `subscribe(listener)` returning an `unsubscribe` function, plus a way to publish. The costs are **memory leaks** when a subscriber never unsubscribes (always clean up in an effect), **ordering surprises** when listeners trigger further events and hard-to-trace data flow when everything listens to everything. A typed emitter, as in the code below, keeps the event names and payloads checked by the compiler.',
        'A **mediator** puts a single coordinator between components so that they talk to it and not to each other, reducing a tangle of many-to-many links to many-to-one. In a UI this is the parent component that owns shared state, a store, a message bus or a form library that coordinates its fields. It simplifies the parts but concentrates logic in the mediator, which can become a god object, so keep it narrow. The observer and the mediator are related: a mediator is often built with an observer, but it exists to coordinate while the observer exists to broadcast.',
        'A **proxy** stands in for another object and intercepts access. JavaScript has a built-in `Proxy` with traps such as `get`, `set` and `has`, which is how some libraries implement reactivity (Vue 3 tracks reads and writes through proxies), validation, default values and logging. It is powerful and **slower than direct access**, it can surprise debugging because the target is hidden and it breaks identity checks (`proxy !== target`), so use it where interception is the point and not as a general wrapper. The **flyweight** pattern saves memory by sharing the common part of many similar objects. On the web it appears as caching and reuse: one shared image or font instead of many copies, an object pool, a **virtualised list** that reuses a few row elements for thousands of items, and interned constants. Reach for it when you can measure a memory or object-count problem, not before.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'patterns.ts',
          code: `// Observer: a typed emitter. subscribe() returns the cleanup, so effects can unsubscribe.
type Handler<T> = (payload: T) => void;

export function createEmitter<Events extends Record<string, unknown>>() {
  const handlers = new Map<keyof Events, Set<Handler<any>>>();
  return {
    on<K extends keyof Events>(event: K, handler: Handler<Events[K]>) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return () => handlers.get(event)!.delete(handler);     // unsubscribe
    },
    emit<K extends keyof Events>(event: K, payload: Events[K]) {
      handlers.get(event)?.forEach((handler) => handler(payload));
    },
  };
}

type CartEvents = { added: { id: string; qty: number }; cleared: undefined };
export const cartBus = createEmitter<CartEvents>();           // module-level singleton: fine here, it holds no user data

// Proxy: validate writes, keep the rest transparent.
export function validated<T extends object>(target: T, check: (key: keyof T, value: unknown) => boolean): T {
  return new Proxy(target, {
    set(obj, key, value) {
      if (!check(key as keyof T, value)) throw new TypeError(\`Invalid value for \${String(key)}\`);
      return Reflect.set(obj, key, value);
    },
  });
}

// Factory: construction varies by input, callers do not care how.
const widgets = { chart: () => import('./Chart'), table: () => import('./Table') } as const;
export const loadWidget = (kind: keyof typeof widgets) => widgets[kind]();`,
        },
      ],
      walkthrough: {
        title: 'Choosing a pattern for a shared cart',
        steps: [
          'Three parts of the page (header badge, mini cart and checkout button) must react when an item is added. Passing callbacks between them would create many-to-many links.',
          'You first try the observer: a typed `cartBus` emits `added`, and each part subscribes in an effect and unsubscribes in the cleanup. It works, but the data flow is now hard to follow and the cart total is recomputed in three places.',
          'You move the cart state into one store that the three parts read from. That is the mediator idea: one place owns the state and parts talk only to it.',
          'The store is a module-level singleton, which is fine in the browser. When the same code later runs during server rendering, you notice the shared state would leak between users, so you create the store per request and provide it through context.',
          'For the product page you pick the chart or table widget by name with the factory map, loaded on demand, so the factory also becomes a code-splitting point.',
          'Nothing needed a Proxy or a flyweight here, and you leave them out. The decision record notes which pattern solved which pain and which ones were deliberately not used.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A singleton on the server is shared by every user',
        body: 'Module-level state lives for the whole server process. A cache or store created at module level and mutated per request can leak one user\'s data to another, so create such objects per request.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the pattern.dev pages for [module](https://www.patterns.dev/vanilla/module-pattern/), [singleton](https://www.patterns.dev/vanilla/singleton-pattern/), [factory](https://www.patterns.dev/vanilla/factory-pattern/), [observer](https://www.patterns.dev/vanilla/observer-pattern/), [mediator](https://www.patterns.dev/vanilla/mediator-pattern/), [proxy](https://www.patterns.dev/vanilla/proxy-pattern/) and [flyweight](https://www.patterns.dev/vanilla/flyweight-pattern/). MDN documents [Proxy](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Proxy) and [EventTarget](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget).',
      ],
    },
  ],
  takeaways: [
    'Patterns are named solutions; use them to diagnose a problem, not to decorate code.',
    'An ES module is the module pattern, and a cached module export is already a singleton.',
    'Singletons are global state: they hurt tests and can leak between users on a server.',
    'Observer needs unsubscribe discipline; a mediator concentrates coordination in one place.',
    'Proxy intercepts access at a cost in speed and debuggability; flyweight shares common data to save memory.',
    'If a pattern does not remove a real pain, it is accidental complexity.',
  ],
  recall: [
    {
      prompt: 'Why is a module-level export often already a singleton?',
      answer: 'A module is evaluated once and cached, so every importer receives the same instance.',
    },
    {
      prompt: 'What is the main risk of the observer pattern?',
      answer: 'Subscribers that never unsubscribe leak memory, and chains of events make the data flow hard to trace.',
    },
    {
      prompt: 'When is a Proxy a good fit?',
      answer: 'When intercepting reads or writes is the goal, such as reactivity, validation or logging, accepting its cost in speed and debugging.',
    },
    {
      prompt: 'What is a flyweight in frontend terms?',
      answer: 'Sharing common data or reusing objects, such as a virtualised list that reuses a few row elements for many items.',
    },
  ],
  exercises: [
    {
      title: 'Pick the pattern, or none',
      prompt:
        'For each situation, name the pattern that fits (or "none"), the modern JavaScript form and one cost: (a) several components react to a theme change, (b) a function must return a different chart component depending on a string, (c) an object must reject negative prices, (d) a table with 50,000 rows must scroll smoothly, (e) one config object is read everywhere.',
      starter: {
        lang: 'text',
        file: 'patterns.txt',
        code: `(a) theme change:
(b) chart by name:
(c) reject negative prices:
(d) 50,000 rows:
(e) shared config:`,
      },
      hints: [
        'Is the pain broadcast, construction, interception or memory?',
        'Could a plain function or a language feature do the job?',
        'What changes if the code runs on a server for many users?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `(a) Observer (or React context): subscribe and unsubscribe, or a provider. Cost: leaks if cleanup is forgotten; hidden data flow.
(b) Factory: a lookup map from name to component, loaded with dynamic import. Cost: keep names and types in sync.
(c) Proxy or, simpler, a validating setter or schema check at the boundary. Cost: Proxy hides the target and is slower; the setter is clearer.
(d) Flyweight idea via virtualisation: render only visible rows and reuse them. Cost: more complex scrolling and accessibility work.
(e) Module singleton: export a frozen object. Cost: global state; on a server, never put per-user data in it.`,
        },
      ],
      explanation:
        'Each answer starts from the pain, uses the lightest modern form and names the cost. Several have a simpler alternative to the textbook pattern, which is often the best choice.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small library of typed patterns (emitter, validating proxy, widget factory) with tests, and a short decision note on where each belongs in a real app.',
    minutes: 75,
    steps: [
      'Implement the typed emitter, a validating Proxy and a widget factory with dynamic imports. Write Vitest tests including unsubscribe, a rejected write and a failing factory name.',
      'Use the emitter in a small React app with two components that subscribe in effects. Prove with a test or a counter that unsubscribing on unmount removes the listeners.',
      'Replace the emitter with a single store and context in the same app and compare how easy each version is to follow and test.',
      'Write a one-page note: for each of the seven patterns, one place in your own code where it appears, one place where it would be overkill, and why.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is `export const client = createClient()` already a singleton?',
      [
        'Modules are evaluated once and cached',
        'Const prevents any further calls to createClient',
        'The bundler rewrites every import into a global variable',
        'Classes are required to create singletons in JavaScript',
      ],
      0,
      'Every importer receives the same cached module instance, so no class machinery is needed.',
    ),
    q(
      undefined,
      'What should an observer subscription return so that components can clean up?',
      [
        'An unsubscribe function',
        'The list of all other subscribers currently registered on the emitter',
        'A promise that resolves after every event has been handled',
        'The previous value of the event payload',
      ],
      0,
      'Returning the cleanup function lets an effect remove the listener on unmount and avoids leaks.',
    ),
    q(
      'Spot the bug',
      'What can go wrong when this runs in a server runtime that handles many users?',
      [
        'The cache is shared by all users',
        'The Map has no maximum size',
        'The key is a string',
        'The function is async',
      ],
      0,
      'Module-level state lives as long as the server process, so one user\'s data can be served to another. Create such state per request.',
      `const cache = new Map<string, Profile>();\n\nexport async function getProfile(userId: string) {\n  if (!cache.has('current')) cache.set('current', await fetchProfile(userId));\n  return cache.get('current')!;\n}`,
    ),
    q(
      undefined,
      'A table must show 50,000 rows smoothly. Which idea from the patterns fits?',
      [
        'Reuse a few row elements',
        'Wrap every row in a Proxy and observe each cell',
        'Create a separate singleton for each row in the table',
        'Mediate all row clicks through one global event bus',
      ],
      0,
      'Virtualisation is the flyweight idea: render only visible rows and reuse them instead of creating thousands of elements.',
    ),
    q(
      'Which is better',
      'A team wraps every plain function call in a factory, a mediator and an observer "for flexibility". What is the likely result?',
      [
        'Accidental complexity',
        'Faster rendering of lists',
        'Smaller bundles',
        'Easier testing everywhere',
      ],
      0,
      'Patterns that remove no real pain only add indirection, bundle size and debugging cost.',
    ),
    q(
      undefined,
      'What is a known downside of using Proxy broadly?',
      [
        'It is slower and hides the target',
        'It cannot intercept property writes',
        'It only works for arrays and never for objects',
        'It forces the use of classes everywhere',
      ],
      0,
      'Proxies add overhead, make debugging harder and break identity checks, so use them where interception is the goal.',
    ),
  ],
};
