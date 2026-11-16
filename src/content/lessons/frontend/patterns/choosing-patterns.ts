import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const choosingPatterns: LessonSource = {
  id: 'patterns-choosing',
  title: 'Choosing patterns well, and the anti-patterns to avoid',
  level: 'Advanced',
  summary:
    'A decision guide for the whole patterns track: start from the pain, pick the lightest tool, know the common anti-patterns (premature abstraction, prop drilling and context abuse, state duplication, effect chains), and review code for pattern misuse, including AI-generated code.',
  objectives: [
    'Map a concrete pain to a pattern, and a pattern to its cost and its simpler alternative',
    'Recognise common anti-patterns in React and JavaScript code and refactor them',
    'Review a change, including AI-generated code, for needless abstraction and misapplied patterns',
  ],
  sections: [
    {
      heading: 'Pain first, pattern second',
      paragraphs: [
        'The previous lessons gave you a catalogue. This one is about **using it with judgement**, which is what separates a senior from someone who has merely read a list. The method is always the same. Name the **pain** in concrete terms ("these three components must update when one thing changes", "this bundle is 1.4 MB", "this component has fourteen props"). Look for the **lightest tool** that removes it, often a language feature or a plain function. Only if that fails, reach for a named pattern, and write down **what it costs**. If you cannot state the pain, you do not need the pattern yet.',
        'A useful habit is the **rule of three**: the first time you write something, write it plainly; the second time, notice the duplication; the third time, abstract it, because by then you can see what actually varies. Abstracting at the first repetition guesses the axes of change, and a wrong abstraction is more expensive than duplication, since every caller is bent to fit it. Prefer **duplication over the wrong abstraction**, and **composition over configuration**: small pieces that callers assemble beat a big component with a flag for each case.',
        'Patterns also have a **lifecycle**. Some were essential and have been absorbed by the platform (module pattern into ES modules, many singletons into module scope, container components into hooks, class-based HOC chains into hooks). Treat the older forms as things to **read and maintain**, not to start new code with, unless the situation really calls for them. Always check whether the framework or a standard API already solves the problem before building your own.',
      ],
    },
    {
      heading: 'A decision table',
      paragraphs: [
        'Use this table as a first pass, not a rulebook. For **sharing logic between components**: a custom hook first. For **many parts of one widget that share state** and need markup control: compound components. For **a caller that must place rendering**: a render prop. For **wrapping a whole component** with a concern such as an error boundary: a HOC or a wrapper component. For **state with rules**: a reducer or state machine. For **state outside React**: `useSyncExternalStore` or a store library. For **values that rarely change and are needed deep in the tree**: context.',
        'For **performance**: send less (tree shaking, removing dependencies, compression) before splitting; split by route first, then by interaction and visibility; preload for this page, prefetch for the next; virtualise only very large lists after measuring. For **rendering**: static for shared slow-changing content, server rendering for fresh or personal content, streaming for slow secondary parts, islands or Server Components when most of the page does not need JavaScript, client rendering for highly interactive, private tools. For **object-level design**: factory for varying construction, observer for broadcast, mediator for coordination, proxy for interception, and flyweight (sharing and reuse) when you can measure a memory problem.',
      ],
    },
    {
      heading: 'Anti-patterns to recognise on sight',
      paragraphs: [
        '**Premature abstraction**: a generic `<DataTable>` with thirty props written for one table, a `BaseService` that nothing else extends, an interface with a single implementation "for flexibility". The cure is to inline it back and abstract on the third real use. **Prop drilling versus context abuse** are twin mistakes: passing a value through six components that ignore it is noise, but putting everything in context makes every consumer re-render and hides where data comes from. The fix for drilling is usually **composition** (pass the child element down, not the data) before context.',
        '**State duplication**: copying props or server data into `useState` and then trying to keep both in sync, or storing a value that can be computed from other state (`fullName` next to `firstName` and `lastName`). Derive it during render instead. **Effect chains**: one effect sets state that triggers another effect that sets more state, which makes a slow, flickering, hard-to-follow update; move the logic into the event handler that caused it, or derive the value. **Giant components and god hooks**: a hook with fifteen returned values or a component of a thousand lines is a missing decomposition. **Index as key** on a reorderable list, **inline object props** that defeat memoisation, and **boolean prop explosions** (`primary danger large outlined`) are smaller smells with a pattern fix each (stable ids, a stable reference, a variant union).',
        'On the JavaScript side, watch for **singletons holding per-user data on a server**, **observers that never unsubscribe**, **proxies used as general wrappers**, **deep inheritance** where composition would do, and **clever code that hides control flow**, such as metaprogramming for a problem a plain function solves. In every case the symptom is the same: you need a long explanation for what should be a simple thing.',
        'Apply the same lens to **AI-generated code**. Assistants have read many tutorials and like to produce patterns: an abstract factory, a custom context provider, a reducer for two booleans, a hook wrapping a single `useState`. Ask of each: **what pain does this remove here?** If the answer is "none, but it looks professional", ask for the simpler version. Likewise watch for outdated patterns (class components, HOC stacks, `componentDidMount` ports) and effect-based data fetching with no cleanup. You are the one who knows the real constraints of the codebase.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'before-after.tsx',
          code: `// Anti-patterns: duplicated state, effect chain, index key, boolean explosion
function Profile({ user }: { user: User }) {
  const [name, setName] = useState(user.name);               // copy of a prop that goes stale
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [full, setFull] = useState('');
  useEffect(() => setFull(first + ' ' + last), [first, last]); // derived value stored in state, one render late

  return (
    <ul>
      {items.map((item, i) => <li key={i}>{item}</li>)}      {/* index key on a reorderable list */}
      <Button primary danger large outlined />                {/* flags can contradict each other */}
    </ul>
  );
}

// After: derive, key by id, one variant value
function ProfileFixed({ user, items }: { user: User; items: { id: string; label: string }[] }) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const full = \`\${first} \${last}\`.trim();                     // derived during render, never stale

  return (
    <ul>
      {items.map((item) => <li key={item.id}>{item.label}</li>)}
      <Button variant="danger" size="large" />
    </ul>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'Reviewing an AI-generated change',
        steps: [
          'An assistant adds a feature and delivers a `ThemeFactory`, a `ThemeContextProvider`, a `useThemeReducer` and a `ThemeObserver` to switch between light and dark.',
          'You ask what pain each piece removes. The theme has two values, is read in four components and changes only on a button click.',
          'You replace the reducer, factory and observer with one `useState` in a provider and a `useTheme` hook that throws outside the provider. Lines drop from 140 to 35.',
          'You find that the code copies the user\'s saved theme into state at mount and never updates it. You derive the initial value from a cookie on the server so that the first paint is already correct.',
          'You notice an effect that writes the choice to localStorage and another that reads it back, forming a chain. You write to storage in the click handler instead.',
          'The final diff is small, tested, and each part has a stated reason. The reviewer asks "what pain does this remove?" of every new abstraction, and the answers are in the pull request.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A wrong abstraction costs more than duplication',
        body: 'Every caller of a bad abstraction has to bend to fit it. Wait for the third real use, and when an abstraction stops fitting, inline it and start again.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Browse [patterns.dev](https://www.patterns.dev/) for the full catalogue and pair it with the React docs on [you might not need an effect](https://react.dev/learn/you-might-not-need-an-effect) and [choosing the state structure](https://react.dev/learn/choosing-the-state-structure). Revisit the rendering and loading lessons in this track when you plan a new page.',
      ],
    },
  ],
  takeaways: [
    'Name the pain first, then pick the lightest tool, and note the cost of any named pattern.',
    'Follow the rule of three: abstract on the third real use, and prefer duplication to a wrong abstraction.',
    'Many classic patterns are absorbed by the platform or by hooks; check before building your own.',
    'Anti-patterns to spot: premature abstraction, context abuse, duplicated state, effect chains, god hooks and bad keys.',
    'Derive values during render instead of storing and syncing them.',
    'Review AI-generated code by asking what pain each pattern removes.',
  ],
  recall: [
    {
      prompt: 'What is the rule of three?',
      answer: 'Write it plainly first, notice duplication the second time, and abstract on the third use, when you can see what really varies.',
    },
    {
      prompt: 'How do you fix prop drilling before reaching for context?',
      answer: 'Use composition: pass the child element or a slot down instead of the data, so the middle layers do not need to know about it.',
    },
    {
      prompt: 'Why is storing a derived value in state a problem?',
      answer: 'It creates two sources of truth that can drift apart and is often a render late; compute it during render instead.',
    },
    {
      prompt: 'What question do you ask of a pattern in a code review?',
      answer: 'What concrete pain does this remove here, and is there a simpler way?',
    },
  ],
  exercises: [
    {
      title: 'Review and simplify',
      prompt:
        'Review this description of a pull request and list what you would challenge: a UserServiceFactory with one implementation; a context holding the cart, the theme and the current user; a useCart hook that returns 14 values; a Button with props primary, secondary, danger and outlined; state copied from props. For each, name the smell, the question you would ask and the simpler alternative.',
      starter: {
        lang: 'text',
        file: 'review.txt',
        code: `1. UserServiceFactory:
2. One context for everything:
3. useCart returns 14 values:
4. Button primary/secondary/danger/outlined:
5. State copied from props:`,
      },
      hints: [
        'Which of these abstractions has a single user?',
        'What re-renders when any one context field changes?',
        'Can any of the state be computed from what already exists?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Premature abstraction. Ask: what second implementation exists or is planned? Use a plain module of functions.
2. Context abuse. Ask: what re-renders when the cart changes? Split into separate contexts or use a store with selectors; keep context for rare changes.
3. God hook. Ask: who needs all 14? Split into useCartItems, useCartTotals and useCartActions.
4. Boolean explosion. Ask: can primary and danger both be set? Use variant and appearance unions.
5. Duplicated state. Ask: what happens when the prop changes? Use the prop directly or a key to reset, and derive the rest.`,
        },
      ],
      explanation:
        'Each smell hides a missing question about the real pain. The alternatives are simpler: plain modules, split contexts or stores, focused hooks, unions for variants, and derived values.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A refactor of a real or sample codebase that removes at least five anti-patterns, with a before and after note stating the pain, the pattern or simplification and the cost of each change.',
    minutes: 120,
    steps: [
      'Take a project of yours (or generate a sample app with an AI tool) and list at least eight pattern uses or smells: abstractions, contexts, effects, props and keys.',
      'For each, write the pain it is meant to remove. Mark the ones where you cannot name a pain.',
      'Refactor at least five: inline premature abstractions, derive stored values, split a context, replace boolean props with a variant, and move an effect chain into a handler. Keep the tests green.',
      'Write a one-page summary with lines of code before and after, the bundle size or render counts if they changed, and the three questions you will ask in future reviews.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should come first when choosing a pattern?',
      [
        'The concrete pain to remove',
        'The name of the most popular pattern in use',
        'The pattern that has the most lines of code',
        'The one that the framework docs mention first',
      ],
      0,
      'Patterns are tools for specific pains. If you cannot state the pain, you probably do not need the pattern yet.',
    ),
    q(
      undefined,
      'According to the rule of three, when should you abstract?',
      [
        'On the third real use',
        'Immediately, before writing any code',
        'Only after the project has shipped',
        'Never, since duplication is always fine',
      ],
      0,
      'By the third use you can see what actually varies, so the abstraction fits instead of guessing at future needs.',
    ),
    q(
      'Spot the bug',
      'The full name is sometimes one render behind. What is the cause?',
      [
        'A derived value is stored in state',
        'The effect has an empty dependency array',
        'The first name state starts as an empty string',
        'The component uses template strings',
      ],
      0,
      'Storing a computed value in state and updating it from an effect makes it lag. Compute it during render instead.',
      `const [full, setFull] = useState('');\nuseEffect(() => setFull(first + ' ' + last), [first, last]);`,
    ),
    q(
      undefined,
      'Six components pass a value they never use down to one child. What is a good first fix?',
      [
        'Pass the child element down as children',
        'Put every value in one big context',
        'Store the value on the window object',
        'Duplicate the value as state in each layer',
      ],
      0,
      'Composition removes the intermediate layers\' knowledge of the data. Context is the next step if composition cannot work.',
    ),
    q(
      'Which is better',
      'An AI assistant produces a factory, a provider, a reducer and an observer to toggle a boolean. What is the best response?',
      [
        'Ask what pain each part removes',
        'Merge it because it looks professional',
        'Add tests for the observer only',
        'Rename the files and keep the code',
      ],
      0,
      'Needless abstraction adds cost without value. Ask for the simplest version that solves the real problem.',
    ),
    q(
      undefined,
      'Why is an array index a poor key on a reorderable list?',
      [
        'Items change identity when moved',
        'Keys must always be strings of letters',
        'Index keys are not allowed in React',
        'Indexes make the list render twice',
      ],
      0,
      'With index keys, React matches elements by position, so moved items can keep the wrong state. Use a stable id.',
    ),
  ],
};
