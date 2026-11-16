import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextServerClient: LessonSource = {
  id: 'next-server-client',
  title: 'Server Components and Client Components',
  level: 'Advanced',
  summary:
    'The most important idea in the App Router: components render on the server by default and ship no JavaScript, and you opt in to the client only where you need state, events or browser APIs. How to place the boundary, pass data across it and avoid leaking secrets.',
  objectives: [
    'State what Server Components can and cannot do, and what `"use client"` changes',
    'Place the client boundary low in the tree and compose server content inside client components',
    'Pass only serialisable props across the boundary and keep secrets on the server',
  ],
  sections: [
    {
      heading: 'Two kinds of component in one tree',
      paragraphs: [
        'In the App Router, every component is a **Server Component** unless you say otherwise. It runs **only on the server**, during the request or the build, and what it sends to the browser is its **rendered output**, not its code. That has three large consequences. It ships **no JavaScript** for itself, so the bundle stays small however much logic it contains. It can be **`async`** and `await` data directly: query a database, read a file or call an API in the component body, with no effect, no loading state variable and no extra round trip. And it can use **secrets** such as API keys and database credentials safely, because that code never reaches the client.',
        'The price is a list of things a Server Component **cannot** do: use state or effects (`useState`, `useEffect`, `useReducer`), attach event handlers like `onClick`, read browser-only APIs such as `window`, `localStorage` or geolocation, or use React context. Anything interactive or browser-dependent needs a **Client Component**, a file that begins with the directive **`"use client"`**. Client Components render on the server for the first HTML too, and then **hydrate** in the browser, so their JavaScript is sent and run.',
        'The directive marks a **boundary**, not a single component. Once a file has `"use client"`, everything it imports, and every component it renders directly, becomes part of the client bundle. So the placement matters. A common mistake is to put `"use client"` at the top of a page because one button needs `onClick`, which turns the entire page and all its dependencies into client code. The right move is to make only the button a client component.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/products/page.tsx',
          code: `// Server Component by default: async, direct data access, no client JavaScript
import { db } from '@/lib/db';
import { AddToCart } from './AddToCart';              // a Client Component, imported like any other

export default async function ProductsPage() {
  const products = await db.product.findMany();       // runs on the server; the query never ships

  return (
    <ul>
      {products.map((p) => (
        <li key={p.id}>
          <h2>{p.name}</h2>
          <p>{p.description}</p>                       {/* static text: no JavaScript needed */}
          <AddToCart productId={p.id} />               {/* only this part is interactive */}
        </li>
      ))}
    </ul>
  );
}`,
        },
        {
          lang: 'tsx',
          file: 'app/products/AddToCart.tsx',
          code: `'use client';                                        // a boundary: this file and its imports go to the browser

import { useState } from 'react';

export function AddToCart({ productId }: { productId: number }) {
  const [added, setAdded] = useState(false);
  return (
    <button type="button" onClick={() => setAdded(true)}>
      {added ? 'Added' : 'Add to cart'}
    </button>
  );
}`,
        },
      ],
    },
    {
      heading: 'Composition across the boundary',
      paragraphs: [
        'Server and Client Components can be mixed in a tree, with rules that follow from where code runs. A **Server Component can import and render a Client Component**, as the page above does. A **Client Component cannot import a Server Component**, because once it is on the client, there is no server to run it. But a Client Component **can receive Server Components as props, especially `children`**, because the server renders them first and passes the finished result in. This is the composition pattern from the earlier React lesson, now with real consequences: a client `Modal` or `Tabs` shell can wrap server-rendered content without turning that content into client code.',
        'Props that cross the boundary go over the network as data, so they must be **serialisable**: strings, numbers, booleans, plain objects, arrays, `Date`s, and promises. You cannot pass functions (other than Server Actions), class instances, or anything with methods. If you see an error about functions that cannot be passed to Client Components, a handler or callback is trying to cross the boundary, so move the handler into the client component.',
        '**Context** does not work in Server Components. To provide a theme or other context, create a small **Client Component provider** that renders `{children}`, and wrap the app in it from the server layout. The server-rendered children are passed in as a prop, so they stay on the server. Third-party components that use state or effects but lack the directive, such as many UI libraries, need a one-line wrapper file marked `"use client"` that re-exports them.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'composition.tsx',
          code: `// app/layout.tsx (Server Component)
import { ThemeProvider } from './ThemeProvider';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>{children}</ThemeProvider>      {/* children remain server-rendered */}
      </body>
    </html>
  );
}

// app/ThemeProvider.tsx (Client Component)
'use client';
import { createContext, useState, type ReactNode } from 'react';

export const ThemeContext = createContext<'light' | 'dark'>('light');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme] = useState<'light' | 'dark'>('light');
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

// A client shell wrapping server content: the content is not turned into client code
// <Modal><ServerRenderedReport /></Modal>`,
        },
      ],
      walkthrough: {
        title: 'What is sent to the browser for the products page',
        steps: [
          'The browser requests `/products`. The server runs `ProductsPage`, an async Server Component, and awaits the database query.',
          'It renders the list, including every name and description, into HTML. None of the page\'s own code, nor the query, is included in the response.',
          'For each `AddToCart`, the server renders its initial HTML (a button), and also records a reference to its client JavaScript.',
          'The response goes out with the HTML and a compact description of the tree (the Server Component payload), plus the bundle for `AddToCart` only.',
          'The browser shows the HTML immediately. React then **hydrates** only the `AddToCart` buttons, attaching their click handlers.',
          'Clicking a button updates its own state in the browser. The rest of the page stays as server-rendered HTML with nothing to hydrate.',
        ],
      },
    },
    {
      heading: 'Choosing where each piece lives',
      paragraphs: [
        'A good default is **server first**. Start every component as a Server Component, and add `"use client"` only when it needs state, effects, event handlers, browser APIs, or a library that requires them. Push the boundary **down** to the smallest interactive piece, such as a button, a form field or a menu, and keep data fetching, layout and static content on the server. Fetching on the server also removes **client-side waterfalls**: the component reads the data where it renders, close to the database, instead of the browser downloading JavaScript, running it and only then requesting data.',
        'A rough guide. **Server**: fetching data, reading the filesystem, using secrets, rendering static or mostly static content, and keeping large dependencies, such as a Markdown parser or a date library, off the client. **Client**: `onClick` and other handlers, `useState`, `useEffect`, `useReducer`, browser APIs, custom hooks that depend on them, and context providers. Many components are **both**, split into a server shell that fetches and a small client island that handles interaction, with the data passed as serialisable props.',
        'Be careful about **secrets and server-only code**. Environment variables without the `NEXT_PUBLIC_` prefix are never sent to the client, and are replaced with an empty value if client code reads them, while those with the prefix are inlined in the public bundle and visible to everyone. To make sure a module with server secrets is never imported into client code by accident, add `import "server-only"` at its top, which causes a **build error** if a Client Component pulls it in. Treat anything that crosses to the client, props included, as public.',
      ],
      callout: {
        tone: 'warn',
        title: 'Props to Client Components are public',
        body: 'Every prop you pass to a Client Component is serialised into the page payload and readable by users. Never pass a whole database row, a token or a password hash when the component needs only a name. Select the fields it needs.',
      },
      code: [
        {
          lang: 'ts',
          file: 'lib/data.ts',
          code: `import 'server-only';                          // build error if a Client Component imports this file
import { db } from './db';

export async function getUserProfile(id: string) {
  const user = await db.user.findUnique({ where: { id } });
  if (!user) return null;
  // Return only what the UI needs. Never the password hash, tokens or internal fields.
  return { id: user.id, name: user.name, avatarUrl: user.avatarUrl };
}`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official page on [server and client components](https://nextjs.org/docs/app/getting-started/server-and-client-components) is the reference, and React documents the model in [Server Components](https://react.dev/reference/rsc/server-components). The [data fetching guide](https://nextjs.org/docs/app/getting-started/fetching-data) shows how server components fetch, and the [Next.js Learn course](https://nextjs.org/learn) builds an app that uses both kinds. [Patterns.dev](https://www.patterns.dev/react/react-server-components) has diagrams of the boundary and bundle effects.',
      ],
    },
  ],
  takeaways: [
    'Components are Server Components by default: async, secret-safe and no client JavaScript.',
    '`"use client"` marks a boundary; the file and everything it imports ship to the browser.',
    'Keep the boundary low: make the button a client component, not the whole page.',
    'A Server Component can render a Client Component, and can pass server content to it as `children`.',
    'Props crossing the boundary must be serialisable and are public.',
    'Use `server-only` for server modules, and `NEXT_PUBLIC_` only for values safe to expose.',
  ],
  recall: [
    {
      prompt: 'What can a Server Component do that a Client Component cannot, and what can it not do?',
      answer: 'It can be async, read data directly and use secrets, with no client JavaScript. It cannot use state, effects, event handlers, browser APIs or context.',
    },
    {
      prompt: 'What does `"use client"` do to the files it imports?',
      answer: 'It marks a boundary, so that file and everything it imports and renders directly becomes part of the client bundle.',
    },
    {
      prompt: 'How can a Client Component include server-rendered content?',
      answer: 'It receives that content as a prop, typically `children`, rendered by a Server Component, so the content stays on the server.',
    },
    {
      prompt: 'Why use `import "server-only"` in a data module?',
      answer: 'It makes the build fail if a Client Component imports the module, so server code and secrets cannot be bundled for the browser by mistake.',
    },
  ],
  exercises: [
    {
      title: 'Move the boundary down',
      prompt:
        'The page below is a Client Component only because of one like button, so all of it ships to the browser. Split it so that the page is a Server Component that fetches data, and only the button is a Client Component. Then find the two security problems with the props and imports, and fix them.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `'use client';
import { useEffect, useState } from 'react';
import { marked } from 'marked';
import { db } from '@/lib/db';

export default function PostPage({ id }: { id: string }) {
  const [post, setPost] = useState<any>(null);
  const [likes, setLikes] = useState(0);
  useEffect(() => { db.post.findUnique({ where: { id } }).then(setPost); }, [id]);
  if (!post) return null;
  return (
    <article>
      <h1>{post.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: marked(post.body) }} />
      <button onClick={() => setLikes(likes + 1)}>Like ({likes})</button>
      <p>Author email: {post.author.email} / {post.author.passwordHash}</p>
    </article>
  );
}`,
      },
      hints: [
        'Which part needs state and a click handler, and which only needs data?',
        'The `db` import and the whole record are visible to the browser here. What should be sent instead?',
        'A Markdown parser is a heavy dependency. Where would you rather run it?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// app/posts/[id]/page.tsx : Server Component
import { marked } from 'marked';
import { getPost } from '@/lib/data';             // lib/data.ts starts with: import 'server-only'
import { LikeButton } from './LikeButton';

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await getPost(id);                  // returns only { title, body, authorName }
  if (!post) return null;
  const html = marked(post.body);                  // heavy parser stays on the server
  return (
    <article>
      <h1>{post.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: html }} />   {/* sanitise untrusted Markdown first */}
      <LikeButton />
      <p>By {post.authorName}</p>                  {/* no email, no password hash */}
    </article>
  );
}

// app/posts/[id]/LikeButton.tsx : the only Client Component
'use client';
import { useState } from 'react';
export function LikeButton() {
  const [likes, setLikes] = useState(0);
  return <button type="button" onClick={() => setLikes(likes + 1)}>Like ({likes})</button>;
}
// Problems fixed: the database module and sensitive fields (email, passwordHash) were exposed
// to the browser; the fix selects only needed fields and marks the data module server-only.`,
        },
      ],
      explanation:
        'The page fetches and renders on the server, the heavy parser never ships, and only the button hydrates. The original exposed the database module and sensitive columns to the browser.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A Next.js page where only a small island is interactive, with a bundle comparison before and after moving the boundary down, and a build error caught by server-only.',
    minutes: 50,
    steps: [
      'Build a page that lists posts and a like button. First mark the whole page `"use client"` and fetch in an effect. Run `next build` and note the page JavaScript size reported.',
      'Refactor so the page is an async Server Component and only the button is a Client Component. Rebuild and compare the size, and confirm in View source that the post text is in the HTML.',
      'Add `import "server-only"` to your data module, then import it from a Client Component on purpose and read the build error. Fix it by passing data down as props instead.',
      'Add a theme provider as a Client Component in the root layout, and show that server-rendered pages beneath it still render on the server by checking that their code is absent from the browser bundle.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which of these can a Server Component do directly?',
      [
        'Await a database query in its body',
        'Use the useState hook',
        'Attach an onClick handler',
        'Read window.innerWidth',
      ],
      0,
      'Server Components can be async and read data directly. State, event handlers and browser APIs need a Client Component.',
    ),
    q(
      'Spot the bug',
      'The whole page ships to the browser and loses its server benefits. What is the cause?',
      [
        'The directive sits on the page, not the button',
        'The page is declared with an async function',
        'The button has been given no type attribute',
        'The page data is fetched using the await keyword',
      ],
      0,
      '`"use client"` makes the file and everything it imports client code. Put it only on the small interactive component so the page stays on the server.',
      `'use client';\nexport default function Page() {\n  return (\n    <main>\n      <LongArticle />\n      <button onClick={() => alert('hi')}>Hi</button>\n    </main>\n  );\n}`,
    ),
    q(
      undefined,
      'How can a Client Component display server-rendered content?',
      [
        'Receive it as children from a Server Component',
        'Import the Server Component directly',
        'Call the database from its body',
        'Copy the markup into a string',
      ],
      0,
      'A client component cannot import a server component, but it can receive one as `children`, rendered by the server beforehand, so the content stays on the server.',
    ),
    q(
      undefined,
      'Which prop can safely cross from a Server to a Client Component?',
      [
        'A plain object with strings and numbers',
        'A class instance with methods',
        'An arbitrary callback function',
        'A database connection',
      ],
      0,
      'Props are serialised to cross the network, so plain data works. Functions (other than Server Actions), class instances and connections cannot be serialised.',
    ),
    q(
      'Spot the bug',
      'Users can read the password hash in the page payload. What is the problem?',
      [
        'The whole user row goes to a Client Component',
        'The user table in the database has too many columns',
        'The component is declared as an async function',
        'The row is missing a key prop in the list here',
      ],
      0,
      'Every prop passed to a Client Component is serialised into the payload and visible to users. Select only the fields the UI needs.',
      `const user = await db.user.findUnique({ where: { id } });\nreturn <ProfileCard user={user} />;   // ProfileCard is a Client Component`,
    ),
    q(
      'Which is better',
      'A module reads private API keys and must never be bundled for the browser. What should you add to it?',
      [
        'import "server-only" at the top',
        'A comment saying not to import it',
        'The NEXT_PUBLIC_ prefix on the keys',
        'A use client directive',
      ],
      0,
      '`server-only` causes a build error if client code imports the module. A `NEXT_PUBLIC_` prefix would publish the keys, and `use client` would ship the file to the browser.',
    ),
  ],
};
