import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const contextComposition: LessonSource = {
  id: 'react-context-composition',
  title: 'Composition, context and where state should live',
  level: 'Intermediate',
  summary:
    'How to share data and structure across a component tree without prop drilling: composing with `children`, using context well and knowing its re-render cost, choosing between local state, context, a client store and a server-state library, and containing failures with error boundaries.',
  objectives: [
    'Use `children` and slots to compose components and reduce prop drilling',
    'Create typed context with a provider, a safe hook and a stable value, and know when consumers re-render',
    'Choose between local state, context, a store and a server-cache library for a given kind of data',
  ],
  sections: [
    {
      heading: 'Composition before context',
      paragraphs: [
        'When data has to travel through several components that do not use it, the reflex is to reach for context. Often the better first move is **composition**. A component that accepts `children` or other elements as props does not need to know what they contain, so the parent can build the pieces and hand them over finished. Instead of passing `user` down five levels so that a `Avatar` deep inside can use it, render `<Avatar user={user} />` at the top and pass the element down as `avatar={...}`. The intermediate components never touch `user`.',
        'This is the idea behind **slots**: a layout component with named props for regions (`header`, `sidebar`, `footer`) or just `children`. It also keeps components reusable, because a `Card` that takes `children` works for anything, while one that takes `title`, `price` and `imageUrl` works for products only. And it is the foundation of **compound components**, where related parts share an implicit state: `<Tabs><Tabs.List /><Tabs.Panel /></Tabs>` or `<Select><Select.Option /></Select>`, which headless libraries use heavily.',
        'The rule of thumb: pass props down a few levels without guilt, then try composition (lift the element, not the data), and use context when the same data is needed by many components at different depths, such as the current user, theme or locale.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'composition.tsx',
          code: `import type { ReactNode } from 'react';

// A layout with slots: it never needs to know what goes inside
function Page({ header, sidebar, children }: { header: ReactNode; sidebar: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <header>{header}</header>
      <aside>{sidebar}</aside>
      <main>{children}</main>
    </div>
  );
}

function App({ user }: { user: User }) {
  return (
    <Page
      header={<Avatar user={user} />}                 // built here, so Page never receives user
      sidebar={<Nav />}
    >
      <Orders />
    </Page>
  );
}`,
        },
      ],
    },
    {
      heading: 'Context: sharing without drilling',
      paragraphs: [
        '**Context** lets a component make a value available to everything below it, without passing it through props. There are three parts. `createContext(defaultValue)` creates it. A **provider**, `<ThemeContext value={...}>` (in React 19 the context itself is the provider; earlier versions use `.Provider`), wraps a part of the tree and supplies the value. And `useContext(ThemeContext)` in any descendant reads the value from the **nearest provider above it**. When the value changes, every consumer re-renders.',
        'A few habits make context pleasant. Wrap `useContext` in your own **custom hook** that throws a clear error when used outside the provider, instead of passing a fake default around, and give the context a typed value so every consumer gets autocomplete. Put the provider as **low in the tree as possible**: a value only used by one section does not need to wrap the whole app. And be careful with the **value object**: `value={{ user, setUser }}` creates a new object on every render of the provider, so every consumer re-renders even if `user` did not change. Stabilise it with `useMemo`, or split rarely changing data from frequently changing data into separate contexts.',
        'Context is a **delivery mechanism, not a state manager**. It does not hold or update anything itself. The state lives in a `useState` or `useReducer` inside the provider component, and the context just makes it reachable. The `useReducer` plus context pairing, with the state in one context and `dispatch` in another, is a well-worn pattern for app-level state of moderate size. For state that changes often and is read by many components, context\'s all-consumers-re-render behaviour becomes a cost, which is where a store with selectors helps.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'ThemeContext.tsx',
          code: `import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

type Theme = 'light' | 'dark';
interface ThemeValue { theme: Theme; toggle: () => void }

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light');
  const value = useMemo<ThemeValue>(
    () => ({ theme, toggle: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) }),
    [theme],                                           // new object only when the theme changes
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>');   // clear failure
  return value;
}

// Anywhere below the provider:
// const { theme, toggle } = useTheme();`,
        },
      ],
    },
    {
      heading: 'Where should this state live?',
      paragraphs: [
        'Most state problems come from putting data in the wrong place, so ask first **what kind of state is it**. **Local UI state**, such as whether a menu is open, a draft in a field, or a selected tab, belongs in the component that uses it, with `useState`. State needed by a few nearby components is **lifted** to their parent. State needed across distant parts of the app, such as the signed-in user, the theme and the locale, suits **context**, with the state itself held in a provider.',
        'Then there is **server state**, data that really lives on a server and that your app only holds a copy of: lists of products, a user profile, search results. It has its own problems that local state is bad at: it becomes stale, several components need the same data, requests should be shared and cached, and mutations need to update the copies. Hand-writing that in effects and context is the biggest source of bugs in React apps. Use a **server-state library**, TanStack Query being the most common, which handles caching, de-duplication, retries and invalidation, and keeps this data out of your own state.',
        'That leaves a small amount of genuine **client-wide state** that is not local, not from the server and changes often, such as a multi-step wizard, a drag-and-drop board or an editor\'s selection. A small store such as Zustand, with selectors so that components subscribe only to the slice they use, or Redux Toolkit for large teams with strict conventions, fits here. A well-built app often ends with very little of this, because most "global state" turns out to be server state. Resist adding a store on day one. Start local, lift when needed, use context for the few truly global values, and use a library for the server data.',
      ],
      walkthrough: {
        title: 'Choosing a home for four pieces of state',
        steps: [
          'Whether a dropdown is open is **local UI state**, used by one component and nobody else. It stays in `useState` inside that component.',
          'The text in a search box that two sibling components read is shared by a few nearby components, so it is **lifted** to their closest common parent.',
          'The signed-in user and the colour theme are needed at many depths, change rarely and are small. They go in **context**, with a provider near the top of the tree.',
          'The list of products and the current cart from the API are **server state**. They go through a data library with a query key, so any component can read them and they stay fresh and cached.',
          'A drag-and-drop board whose state changes constantly and is read by dozens of cards is the case for a **store with selectors**, so each card re-renders only when its own item changes.',
          'Looking back, only the last one needed a new tool. The others used what React already provides, plus a data library.',
        ],
      },
    },
    {
      heading: 'Containing failures with error boundaries',
      paragraphs: [
        'A component that throws while rendering would otherwise take down the whole tree and leave a blank page. An **error boundary** catches errors thrown while rendering its children and shows a fallback instead, so a failure in one widget does not kill the page. It also gives you a place to log the error. Boundaries can only be written as **class components** with `componentDidCatch` and `getDerivedStateFromError`, which is why most projects use the small `react-error-boundary` library instead, with its `ErrorBoundary` component and a `resetErrorBoundary` function for a "Try again" button.',
        'Know what they **do not** catch: errors in **event handlers** (use `try` and `catch` there), in **asynchronous code** such as promises and timers, and in the error boundary itself. Place boundaries thoughtfully: one around the whole app as a last resort, and extra ones around independent regions such as a dashboard widget or a route, so the rest stays usable. Frameworks such as Next.js provide route-level `error.tsx` files built on the same idea.',
      ],
      callout: {
        tone: 'tip',
        title: 'Fewer global things than you think',
        body: 'Before adding context or a store, check whether the data is really from the server (use a data library) or can be passed as an element through composition. Most "global state" disappears under that review.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The React docs have [Passing Data Deeply with Context](https://react.dev/learn/passing-data-deeply-with-context), [Scaling Up with Reducer and Context](https://react.dev/learn/scaling-up-with-reducer-and-context) and [Passing props to a component](https://react.dev/learn/passing-props-to-a-component). For server state read the [TanStack Query overview](https://tanstack.com/query/latest/docs/framework/react/overview), and for client stores the [Zustand documentation](https://zustand.docs.pmnd.rs/). [Patterns.dev](https://www.patterns.dev/react/) catalogues composition patterns, and the React reference explains [class components](https://react.dev/reference/react/Component) and error boundaries.',
      ],
    },
  ],
  takeaways: [
    'Try composition first: pass elements and `children` instead of drilling data.',
    'Context delivers a value from a provider to descendants; the state itself lives in the provider.',
    'Expose context through a typed custom hook that throws outside the provider.',
    'A new `value` object makes every consumer re-render; stabilise it or split contexts.',
    'Local UI state stays local, shared state is lifted, global values use context, server data uses a data library.',
    'Error boundaries contain render errors but not errors in handlers or async code.',
  ],
  recall: [
    {
      prompt: 'How can composition remove the need to pass a prop through several components?',
      answer: 'Build the element that needs the data at the top, such as `<Avatar user={user} />`, and pass it down as `children` or a slot prop, so intermediate components never receive the data.',
    },
    {
      prompt: 'Why can `value={{ user, setUser }}` on a provider cause extra renders?',
      answer: 'It creates a new object each time the provider renders, so every consumer sees a changed value. Memoise it or split the context.',
    },
    {
      prompt: 'What kind of state should go in a data library such as TanStack Query?',
      answer: 'Server state: data that lives on a server and is cached, shared, refetched and invalidated on the client.',
    },
    {
      prompt: 'Which errors does an error boundary not catch?',
      answer: 'Errors in event handlers, in asynchronous code such as promises and timers, and errors thrown by the boundary itself.',
    },
  ],
  exercises: [
    {
      title: 'Remove the drilling and fix the provider',
      prompt:
        'The app below passes `user` through three layers and its provider re-renders every consumer on any change. First rewrite the layout with composition so that `Header` and `Layout` do not know about `user`. Then fix the `AuthProvider` so it exposes a typed hook, throws outside the provider and does not cause needless renders. Say which of the data in the app is server state.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function App({ user, products }: Props) {
  return <Layout user={user} products={products} />;
}
function Layout({ user, products }: Props) {
  return <><Header user={user} /><ProductList products={products} /></>;
}
function Header({ user }: { user: User }) {
  return <Avatar user={user} />;
}

const AuthContext = createContext({});
function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [lastSeen, setLastSeen] = useState(Date.now());
  return <AuthContext.Provider value={{ user, setUser, lastSeen }}>{children}</AuthContext.Provider>;
}`,
      },
      hints: [
        'Build `<Avatar user={user} />` in App and pass it to Layout as a prop.',
        'The provider value needs a type, a null default, a hook that throws, and useMemo.',
        'lastSeen changes often and most consumers only need user. What does that suggest?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `function App({ user, products }: Props) {
  return <Layout header={<Avatar user={user} />} products={products} />;   // built here
}
function Layout({ header, products }: { header: ReactNode; products: Product[] }) {
  return <><header>{header}</header><ProductList products={products} /></>;
}

interface AuthValue { user: User | null; setUser: (u: User | null) => void }
const AuthContext = createContext<AuthValue | null>(null);

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const value = useMemo(() => ({ user, setUser }), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
// lastSeen changes often and few components need it: keep it out of this context
// (a separate context or local state), so it does not re-render every consumer.
// products is server state: fetch it with a data library (for example TanStack Query).`,
        },
      ],
      explanation:
        'Composition removes the drilling because Header and Layout never touch the user. The memoised, typed provider avoids needless renders, and the fast-changing value is kept apart. The product list is server state.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small app with a composed layout, a typed theme and auth context, an error boundary around one widget, and a written map of where each piece of state lives and why.',
    minutes: 45,
    steps: [
      'Build a page with a header, sidebar and content. First pass the user down through props, then refactor with slots so the layout never receives it.',
      'Add `ThemeProvider` and `AuthProvider` with typed hooks that throw outside the provider. Use the React DevTools Profiler to compare renders with and without `useMemo` on the value.',
      'Add the `react-error-boundary` package, wrap one widget that sometimes throws, and add a "Try again" button. Show that an error inside an event handler is not caught, and handle it with `try` and `catch`.',
      'List ten pieces of state in your app (or an example app) and classify each as local, lifted, context, server or store. Write one sentence of reasoning for each.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Data needs to reach a deeply nested `Avatar`, but the components in between do not use it. What should you try first?',
      [
        'Composition: pass the built element down',
        'A global variable stored on the window object',
        'Context with a brand new object as its value',
        'Copying the data separately into each layer',
      ],
      0,
      'Building the element where the data is available and passing it down as `children` or a slot means the intermediate components never see the data.',
    ),
    q(
      'Spot the bug',
      'Every consumer re-renders whenever the provider re-renders, even when `user` is unchanged. What is the cause?',
      [
        'The value object is created anew on each render',
        'Providers must be placed at the very bottom',
        'The user state is too small',
        'useContext cannot read objects',
      ],
      0,
      'A fresh object literal is a new reference every render, so React sees a changed value. Memoise it with `useMemo` or split the context.',
      `function Provider({ children }) {\n  const [user, setUser] = useState(null);\n  return <Ctx.Provider value={{ user, setUser }}>{children}</Ctx.Provider>;\n}`,
    ),
    q(
      undefined,
      'A product list comes from an API and many components need it. Which tool fits best?',
      [
        'A server-state library such as TanStack Query',
        'A context that holds the array',
        'A module-level variable',
        'A prop passed through every layer',
      ],
      0,
      'Server data needs caching, shared requests, refetching and invalidation, which a data library handles. Hand-rolling these with context and effects is a common source of bugs.',
    ),
    q(
      undefined,
      'Which error is NOT caught by an error boundary?',
      [
        'An error thrown inside an event handler',
        'An error thrown while rendering a child',
        'An error in a child component\'s render method',
        'An error during a child\'s initial render',
      ],
      0,
      'Boundaries catch errors during rendering. Event handlers run outside rendering, so use `try` and `catch` in them, and the same goes for async code.',
    ),
    q(
      'Which is better',
      'A custom `useAuth` hook is called outside the provider. What is the best behaviour?',
      [
        'Throw a clear error naming the missing provider',
        'Return an empty object silently, with no warning',
        'Return a random user so the page keeps going',
        'Crash the whole page with no message at all',
      ],
      0,
      'A clear thrown error points at the real mistake immediately. A silent default hides the missing provider and causes confusing bugs later.',
    ),
    q(
      'Which is better',
      'A drag-and-drop board changes constantly and many cards read parts of it. What fits best?',
      [
        'A store with selectors',
        'One large context value',
        'Props through every layer',
        'The browser address bar',
      ],
      0,
      'A store with selectors lets each card subscribe to only its own slice. A single context re-renders every consumer on any change.',
    ),
  ],
};
