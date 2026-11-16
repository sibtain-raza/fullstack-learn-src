import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const reactComponentPatterns: LessonSource = {
  id: 'patterns-react-components',
  title: 'React component patterns: compound, render props, HOCs and hooks',
  level: 'Intermediate',
  summary:
    'How React code is organised for reuse: compound components, render props, higher-order components, container and presentational components, and the custom-hook pattern that replaced most of them. When each is still the right tool.',
  objectives: [
    'Build a compound component that shares state through context without prop drilling',
    'Explain render props, higher-order components and the container/presentational split, and why hooks replaced much of them',
    'Choose between composition, hooks and context for a reuse problem and name the cost of each',
  ],
  sections: [
    {
      heading: 'Reuse by composition',
      paragraphs: [
        'React has no inheritance for components. Reuse comes from **composition**: building bigger pieces out of smaller ones, and passing behaviour and content in as props, children or functions. Over the years the community named several shapes for it, and you will meet all of them in existing code. Knowing the shapes tells you what a library is doing, what to pick for a new component, and how to refactor an old one.',
        'The questions to ask are the same each time. **What varies** between uses (the content, the markup, the behaviour, the data source)? **Who owns the state** (the component, the parent, a context)? **How much control** should the user of the component have, from a few props to full control of the markup? A component that exposes too few options gets copied and modified; one that exposes too many becomes a configuration language that nobody understands.',
        'A good rule is to start with plain props and `children`, and only move to a heavier pattern when you feel a specific pain: props passed through many layers, a component with ten boolean props, the same stateful logic copied in two places. Each pattern below solves one of those pains and adds one cost.',
      ],
    },
    {
      heading: 'Compound components and controlled state',
      paragraphs: [
        'A **compound component** is a set of components designed to work together and share implicit state, like the native `<select>` and `<option>` or `<details>` and `<summary>`. In React you build one with a parent that holds the state and a context, and children that read it: `<Tabs><Tabs.List><Tabs.Tab/></Tabs.List><Tabs.Panel/></Tabs>`. The user controls the **structure and markup** freely, while the parent owns the behaviour. This is how most good design systems and headless libraries (Radix, Reach, Headless UI) expose menus, dialogs, accordions and tabs, and it avoids the prop explosion of a single component with `tabs`, `renderTab`, `tabClassName` and `panelProps`.',
        'Combine it with the **controlled and uncontrolled** pair. Uncontrolled means the component keeps its own state and takes a `defaultValue`. Controlled means the parent passes `value` and `onChange` and the component keeps none. Supporting both (use the prop if it is defined, otherwise internal state) lets simple uses stay simple and lets advanced uses synchronise the component with a URL or a form. Throw a clear error when a compound child is used outside its parent, instead of failing silently with `undefined` context.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Disclosure.tsx',
          code: `import { createContext, useContext, useId, useState, type ReactNode } from 'react';

type Ctx = { open: boolean; toggle: () => void; panelId: string };
const DisclosureContext = createContext<Ctx | null>(null);

function useDisclosure() {
  const ctx = useContext(DisclosureContext);
  if (!ctx) throw new Error('Disclosure parts must be used inside <Disclosure>');   // fail loudly
  return ctx;
}

type RootProps = { children: ReactNode; open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };

export function Disclosure({ children, open, defaultOpen = false, onOpenChange }: RootProps) {
  const [inner, setInner] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const current = isControlled ? open : inner;                   // controlled when open is passed
  const panelId = useId();

  function toggle() {
    if (!isControlled) setInner(!current);
    onOpenChange?.(!current);
  }
  return <DisclosureContext.Provider value={{ open: current, toggle, panelId }}>{children}</DisclosureContext.Provider>;
}

Disclosure.Button = function Button({ children }: { children: ReactNode }) {
  const { open, toggle, panelId } = useDisclosure();
  return (
    <button type="button" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
      {children}
    </button>
  );
};

Disclosure.Panel = function Panel({ children }: { children: ReactNode }) {
  const { open, panelId } = useDisclosure();
  return <div id={panelId} hidden={!open}>{children}</div>;
};

// Usage: the caller owns the markup, the parent owns the behaviour.
// <Disclosure><Disclosure.Button>Details</Disclosure.Button><Disclosure.Panel>...</Disclosure.Panel></Disclosure>`,
        },
      ],
    },
    {
      heading: 'Render props, HOCs, container/presentational and hooks',
      paragraphs: [
        'A **render prop** is a prop whose value is a function that returns elements, so the component supplies data or behaviour and the caller decides how it looks: `<MouseTracker>{({ x, y }) => <Dot x={x} y={y} />}</MouseTracker>`. It separates logic from markup without inheritance. Its costs are nesting ("callback pyramids") when several are combined, and an extra function created per render. It remains useful when a **component must render something at a place the caller controls**, as in virtualised lists (`renderRow`), form libraries and headless components, where a hook alone cannot place elements.',
        'A **higher-order component (HOC)** is a function that takes a component and returns an enhanced one: `withAuth(Page)`, `connect(mapState)(View)`. It was the standard way to share logic before hooks. The costs are **wrapper hell** in the dev tools, name collisions between injected props, hard-to-read types and static typing pain. They persist in older codebases and in a few cases that really are about wrapping a whole component (error boundaries, route guards, instrumentation), but for sharing stateful logic they are almost always replaced by a hook.',
        'The **container and presentational** split divided components into ones that fetch and hold state (containers) and ones that only render props (presentational). The idea still helps, since pure components are easier to test and to put in a design system, but the container role is now usually a **custom hook** (`useOrders()`) called by a thin component. The **custom hook pattern** is the modern core of reuse: extract stateful logic into a function that starts with `use`, return the data and actions, and let every component compose as many hooks as it needs. Hooks compose without nesting and are plain to type and test.',
        'Putting it together, a practical order of preference is: **props and children** first, then a **custom hook** for reusable logic, then a **compound component** when several parts share state and the caller needs markup control, then **context** for state many levels deep, and a **render prop** only when you must hand rendering to the caller at a specific place. Reach for a HOC when you truly need to wrap a component. Whichever you choose, keep the public surface small, write the usage example first and check it against the keyboard and screen reader behaviour of the finished component.',
      ],
      walkthrough: {
        title: 'Refactoring a prop-heavy Accordion',
        steps: [
          'The `Accordion` takes `items`, `renderTitle`, `renderBody`, `titleClassName`, `bodyClassName`, `iconPosition`, `multiple`, `defaultOpenIds` and `onChange`. Every new design request adds another prop.',
          'You split it into compound parts: `Accordion`, `Accordion.Item`, `Accordion.Trigger` and `Accordion.Content`, with a context holding the open ids. Callers now write their own markup and classes.',
          'The root supports `value` and `onValueChange` for control and `defaultValue` for the simple case, so the settings page can sync open sections with the URL.',
          'A `useAccordion` hook extracts the open-set logic, which is also used by a mobile menu that does not look like an accordion at all. The hook has its own unit tests.',
          'A `renderRow` render prop stays on the virtualised list because the list must place rows itself, and a `withErrorBoundary` HOC wraps a few pages in one line.',
          'Props fell from nine to three on the root, the keyboard behaviour is tested once and consumers stopped copying the component to tweak it.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Write the usage first',
        body: 'Before building a reusable component, write three realistic usages. If they are awkward, no amount of internal cleverness will fix the API.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read patterns.dev on the [compound pattern](https://www.patterns.dev/react/compound-pattern/), [render props](https://www.patterns.dev/react/render-props-pattern/), [higher-order components](https://www.patterns.dev/react/hoc-pattern/), [presentational and container components](https://www.patterns.dev/react/presentational-container-pattern/) and [hooks](https://www.patterns.dev/react/hooks-pattern/). The official guide on [reusing logic with custom hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) is the best source for the modern default.',
      ],
    },
  ],
  takeaways: [
    'React reuse is composition: props, children, functions and context, not inheritance.',
    'Compound components give callers markup control while the parent owns state and behaviour.',
    'Support controlled and uncontrolled use, and throw a clear error when a part is used outside its parent.',
    'Render props still fit where the caller must place rendering; HOCs mostly survive as wrappers.',
    'Custom hooks replaced most HOCs and containers for sharing stateful logic.',
    'Prefer props, then hooks, then compound components, then context, and write the usage first.',
  ],
  recall: [
    {
      prompt: 'What problem do compound components solve?',
      answer: 'They avoid a component with many configuration props by sharing state through context among parts whose markup the caller controls.',
    },
    {
      prompt: 'What is the difference between controlled and uncontrolled?',
      answer: 'Controlled gets value and onChange from the parent and keeps no state; uncontrolled keeps internal state and takes a default value.',
    },
    {
      prompt: 'Why did hooks replace most higher-order components?',
      answer: 'Hooks share stateful logic without wrapper nesting, prop-name collisions or hard types, and they compose in one component.',
    },
    {
      prompt: 'When is a render prop still a good choice?',
      answer: 'When the component must render something at a place the caller controls, such as rows in a virtualised list.',
    },
  ],
  exercises: [
    {
      title: 'Redesign an API',
      prompt:
        'A Select component has 14 props, including renderOption, renderValue, optionClassName, groupBy, icon, iconPosition and isOpen. Write three usages you want, redesign the API as compound components with controlled and uncontrolled support, and say which logic goes into a hook.',
      starter: {
        lang: 'tsx',
        file: 'select-api.tsx',
        code: `// Three usages I want:
// 1.

// Parts:
// <Select> ...

// Logic for useSelect():`,
      },
      hints: [
        'What does the caller need to control: markup, state, or both?',
        'What must stay the same across all usages: keyboard behaviour and ARIA?',
        'Could a non-select widget reuse the same state logic?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'select-api.tsx',
          code: `// 1. <Select value={v} onValueChange={setV}><Select.Trigger /><Select.Options><Select.Option value="a">A</Select.Option></Select.Options></Select>
// 2. <Select defaultValue="b"> with grouped options: <Select.Group label="Fruit">...</Select.Group>
// 3. <Select.Option value="c"><Icon /> Custom markup</Select.Option>

// Parts: Select (state, controlled or not), Select.Trigger, Select.Options, Select.Group, Select.Option.
// useSelect(): open state, active index, typeahead, keyboard handling and ARIA ids; also reusable by a menu or combobox.
// Removed props: renderOption, optionClassName, icon, iconPosition, isOpen; callers use their own markup and className.`,
        },
      ],
      explanation:
        'Moving markup decisions to children removes most props, the root keeps only state and control, and a hook holds the keyboard and ARIA logic so that other widgets reuse it.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A compound component with controlled and uncontrolled modes, a reusable hook behind it, tests by role, and a comparison with the prop-heavy version.',
    minutes: 90,
    steps: [
      'Build a prop-heavy Tabs or Accordion first, with at least eight props. Then rebuild it as compound components with context and a hook.',
      'Support `value`/`onValueChange` and `defaultValue`. Write tests that exercise both modes and that a part outside its root throws a helpful error.',
      'Add keyboard tests with Testing Library and user-event, and query by role and name.',
      'Write a short comparison of both versions: API size, how easy a new design request is, and which pattern you would reuse in your own project.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does a compound component share between its parts?',
      [
        'State through context',
        'A copy of every prop on each part',
        'A single global variable on window',
        'Nothing, each part is independent of the others',
      ],
      0,
      'The parent holds state and exposes it through context, so the parts coordinate without the caller wiring props between them.',
    ),
    q(
      undefined,
      'Which is a controlled component?',
      [
        'It receives value and onChange',
        'It stores the value itself and ignores any props passed from the parent',
        'It only accepts a defaultValue prop and never an onChange',
        'It reads the value directly from the DOM element each time',
      ],
      0,
      'A controlled component gets its current value from the parent and reports changes, keeping no state of its own.',
    ),
    q(
      'Spot the bug',
      'The tab buttons do nothing when this is rendered outside Tabs. What should the hook do instead?',
      [
        'Throw a clear error',
        'Return an empty object silently',
        'Create a second context for itself',
        'Rely on a global fallback value',
      ],
      0,
      'Failing loudly with a helpful message tells the developer about the misuse. A null context otherwise causes confusing errors later.',
      `function useTabs() {\n  return useContext(TabsContext) as TabsState;   // undefined outside the provider\n}`,
    ),
    q(
      undefined,
      'Why were custom hooks preferred to higher-order components for sharing logic?',
      [
        'No wrapper layers or prop collisions',
        'Hooks run faster than any function in React',
        'Hooks can only be used with class components',
        'HOCs cannot return JSX in a function component',
      ],
      0,
      'Hooks compose inside one component and keep types simple, while HOCs add wrappers and can collide on injected props.',
    ),
    q(
      'Which is better',
      'A virtualised list needs the caller to decide how each row looks, at a place the list controls. What fits?',
      [
        'A renderRow prop',
        'A higher-order component around the list',
        'A global store of row elements',
        'A class that extends the list',
      ],
      0,
      'The list must place the rows itself, so the caller supplies a function that returns the row markup.',
    ),
    q(
      undefined,
      'A component has fourteen configuration props and keeps growing. What is a good next step?',
      [
        'Split it into compound parts',
        'Add a few more boolean props',
        'Copy it for every special design case that comes in',
        'Move all its props into a single global object',
      ],
      0,
      'Compound parts give callers control over markup and remove most configuration props.',
    ),
  ],
};
