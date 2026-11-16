import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextAppRouter: LessonSource = {
  id: 'next-app-router',
  title: 'The App Router: files, layouts, params and navigation',
  level: 'Intermediate',
  summary:
    'How folders and special files become routes in the Next.js App Router, how nested layouts and loading and error files wrap a page, how dynamic segments and search params arrive, and how navigation works.',
  objectives: [
    'Map a URL to the folders and files in `app` and name what each special file does',
    'Build nested layouts, dynamic routes and route groups, and read `params` and `searchParams`',
    'Provide loading, error and not-found states and navigate with `Link` and the navigation hooks',
  ],
  sections: [
    {
      heading: 'Folders are routes, files are behaviour',
      paragraphs: [
        'In the App Router, the file system is the router. Each **folder** inside `app` is a URL segment, and a folder becomes a public route only when it contains a **`page`** file (or a `route` file for an API endpoint). So `app/page.tsx` is `/`, `app/about/page.tsx` is `/about` and `app/blog/[slug]/page.tsx` is `/blog/anything`. Other files in those folders, components, tests and styles, are **colocated** safely, because only the special names are treated as routes.',
        'The special files each play one role. **`page`** is the unique UI of a route. **`layout`** is UI that wraps pages and persists across navigation. **`loading`** is the fallback shown while the page or its data is loading. **`error`** is the fallback if something throws. **`not-found`** is shown when you call `notFound()` or no route matches. **`template`** is like a layout but re-mounts on every navigation. **`route`** defines an HTTP handler. **`global-error`** catches errors in the root layout.',
        'They nest in a fixed order, which is worth memorising because it explains behaviour: `layout` wraps `template`, which wraps an error boundary (`error`), which wraps a Suspense boundary (`loading`), which wraps `not-found`, which wraps the `page` or a nested layout. That means a `loading.tsx` automatically shows while the page below it suspends, and an `error.tsx` catches errors from the page but **not from the layout in the same folder**, because the layout sits above the boundary.',
      ],
      code: [
        {
          lang: 'text',
          file: 'app/',
          code: `app/
  layout.tsx            Root layout (required): the <html> and <body>
  page.tsx              /
  globals.css
  (marketing)/          Route group: organises files, adds nothing to the URL
    about/page.tsx      /about
    pricing/page.tsx    /pricing
  dashboard/
    layout.tsx          Persistent shell for everything under /dashboard
    loading.tsx         Shown while a dashboard page is loading
    error.tsx           Shown if a dashboard page throws
    page.tsx            /dashboard
    settings/page.tsx   /dashboard/settings
  blog/
    page.tsx            /blog
    [slug]/
      page.tsx          /blog/hello-world  (dynamic segment)
      not-found.tsx     Shown when notFound() is called here
  api/
    health/route.ts     GET /api/health  (a route handler)
proxy.ts                Optional: runs before requests (named middleware.ts in older versions)
next.config.ts`,
        },
      ],
    },
    {
      heading: 'Layouts, pages and dynamic segments',
      paragraphs: [
        'The **root layout** is required and must contain the `<html>` and `<body>` tags, since Next.js does not add them. It is where you load fonts, global CSS and providers. Layouts **nest**: `app/dashboard/layout.tsx` wraps its pages and receives them as `children`, and it sits inside the root layout. The important behaviour is that a layout is **preserved across navigation between its child pages**. It keeps its state, stays interactive, and does not re-render, so a sidebar or a music player in a layout survives while only the page content changes. When you need a fresh mount on each navigation, use a `template`.',
        'A folder name in square brackets is a **dynamic segment**: `[slug]`, `[id]`. The value reaches the page in the **`params`** prop. In current versions of Next.js, `params` is a **Promise**, so you write `export default async function Page({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; ... }`. The same is true of **`searchParams`** (the query string) on a page, and using `searchParams` makes the page dynamic, since it depends on the request. Variants exist: `[...slug]` catches several segments (`/docs/a/b/c`), and `[[...slug]]` also matches the bare route. The framework generates global helper types such as `PageProps<"/blog/[slug]">` so that you do not write the shapes by hand.',
        '**Route groups**, a folder name in parentheses such as `(marketing)`, group routes without changing the URL, which lets you give several routes a shared layout or split a large app into sections. **Private folders** that start with an underscore, `_components`, are never routes. Two more advanced conventions exist for later: **parallel routes** (`@slot`) render several pages in one layout, and **intercepting routes** show a route inside the current page, which is how a photo opens in a modal over a feed but can still be opened on its own URL.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/blog/[slug]/page.tsx',
          code: `import { notFound } from 'next/navigation';

interface PageProps {
  params: Promise<{ slug: string }>;                           // a Promise in current versions
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function PostPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { preview } = await searchParams;                      // reading this makes the page dynamic

  const post = await getPost(slug);
  if (!post) notFound();                                       // renders the nearest not-found.tsx

  return (
    <article>
      <h1>{post.title}</h1>
      {preview === 'true' && <p>Preview mode</p>}
      <div>{post.body}</div>
    </article>
  );
}

// Optionally tell Next.js which slugs to prerender at build time:
export async function generateStaticParams() {
  const posts = await getAllPosts();
  return posts.map((p) => ({ slug: p.slug }));
}`,
        },
        {
          lang: 'tsx',
          file: 'app/layout.tsx',
          code: `import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>My site</header>
        {children}
      </body>
    </html>
  );
}`,
        },
      ],
    },
    {
      heading: 'Loading, error and not-found UI',
      paragraphs: [
        'Because each folder can have its own boundaries, a slow or failing part of the app gets a fitting fallback without code in the page. A **`loading.tsx`** exports a component, and Next.js wraps the page in a Suspense boundary with it as the fallback, so the layout appears immediately and the page slot shows the skeleton until the data is ready. For finer control, put your own `<Suspense>` boundary around just the slow component, which is usually better than one spinner for the whole page.',
        'An **`error.tsx`** must be a **Client Component** (it starts with `"use client"`), because error boundaries are a client feature. It receives the `error` and a function to try rendering the segment again, named `reset` in earlier versions and `retry` in the newest documentation, so check the one for your version. Errors bubble to the nearest parent error file. It does not catch errors in event handlers or async code outside rendering, and it cannot catch errors in the layout beside it, which is the job of the **`global-error.tsx`** at the root, which must supply its own `html` and `body`. **`not-found.tsx`** is rendered by `notFound()`, which you call when a record does not exist, and which also sets the 404 status.',
        'A useful rule separates two kinds of failure. **Expected** errors, such as a validation failure or a record that does not exist, should be handled and returned as values, using `notFound()` or messages from Server Actions. **Unexpected** errors, bugs and outages, should be allowed to throw to an error boundary, where you show a retry and report the error.',
      ],
    },
    {
      heading: 'Navigation',
      paragraphs: [
        'Navigate between routes with the **`<Link href>`** component from `next/link`. It renders an ordinary `<a>`, which keeps links accessible, openable in a new tab and crawlable, and it adds client-side transitions: the page changes without a full reload, layouts are preserved, and Next.js **prefetches** the linked route when the link enters the viewport so the navigation feels instant. Use a plain `<a>` only for external sites.',
        'In Client Components, hooks read navigation state: **`usePathname()`** returns the current path (for highlighting the active nav item), **`useSearchParams()`** reads the query string, **`useRouter()`** gives `push`, `replace`, `back` and `refresh` for programmatic navigation after an event. On the server, **`redirect("/login")`** from `next/navigation` sends the user elsewhere and **stops execution**, since it works by throwing, so code after it does not run, and it must not be wrapped in a `try` and `catch` that swallows it.',
        'Because `Link` is the default, every link in your app is a place where a page can be prefetched. Use `prefetch={false}` for long lists of links to rarely visited pages, and make sure links are real links: a `div` with `router.push` in an `onClick` loses prefetching, keyboard access and the context menu.',
      ],
      walkthrough: {
        title: 'What happens when you navigate to /dashboard/settings',
        steps: [
          'You click a `<Link href="/dashboard/settings">`. Next.js had already prefetched the route when the link scrolled into view.',
          'It finds `app/dashboard/settings/page.tsx` and the layouts above it: the root layout and `app/dashboard/layout.tsx`.',
          'You were already on `/dashboard`, so the root layout and the dashboard layout are **kept** with their state. Only the page slot changes.',
          'The new page suspends on its data. The nearest `loading.tsx`, in `app/dashboard`, shows its fallback inside the layout straight away.',
          'The data arrives and the page streams in, replacing the loading fallback, with no full page reload and the sidebar untouched.',
          'If the page had thrown, `app/dashboard/error.tsx` would show its fallback instead, still inside the dashboard layout.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Next.js changes quickly',
        body: 'File names and prop shapes such as `params` being a Promise, `proxy.ts` replacing `middleware.ts` and the retry function on `error.tsx` have changed between major versions. Check the docs for the exact version in your `package.json` before copying a snippet, including those written by an assistant.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official docs cover the [layouts and pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages), the [project structure](https://nextjs.org/docs/app/getting-started/project-structure) and the whole [App Router](https://nextjs.org/docs/app), and the [Next.js Learn course](https://nextjs.org/learn) builds a dashboard that uses all of these conventions. The [nextjs/learn source code](https://github.com/vercel/next-learn) is on GitHub, and [patterns.dev](https://www.patterns.dev/react/) explains the routing and rendering patterns behind them.',
      ],
    },
  ],
  takeaways: [
    'Folders are URL segments; a route exists only when it has a `page` (or `route`) file.',
    'Special files: `layout`, `page`, `loading`, `error`, `not-found`, `template`, `route`, `global-error`.',
    'Layouts persist across navigation between their children; templates re-mount.',
    '`params` and `searchParams` are Promises in current versions; reading `searchParams` makes a page dynamic.',
    '`loading.tsx` is a Suspense fallback, and `error.tsx` is a Client Component error boundary.',
    'Use `Link` for navigation, `redirect` and `notFound` on the server, and check docs for your version.',
  ],
  recall: [
    {
      prompt: 'When does a folder in `app` become a public route?',
      answer: 'When it contains a `page` file, or a `route` file for an API endpoint. Other files in the folder are not routes.',
    },
    {
      prompt: 'How do layouts and templates differ?',
      answer: 'A layout persists across navigation between its children and keeps its state. A template wraps the same way but re-mounts on every navigation.',
    },
    {
      prompt: 'Why must `error.tsx` be a Client Component?',
      answer: 'Error boundaries are a client-side React feature, so the file must start with `"use client"`.',
    },
    {
      prompt: 'What does `redirect()` do, and what is the pitfall?',
      answer: 'It navigates elsewhere by throwing, so code after it never runs. Wrapping it in a try and catch that swallows errors would break it.',
    },
  ],
  exercises: [
    {
      title: 'Design the file tree and write the page',
      prompt:
        'Design the `app` folder for a shop with: a home page, `/products` list, `/products/[id]` detail that returns a 404 for unknown ids, a signed-in `/account` area with its own sidebar layout, a loading skeleton for the account area, and a JSON endpoint `/api/health`. Then write the product page, reading `params` correctly.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `app/
  ???

// app/products/[id]/page.tsx
export default function ProductPage({ params }) {
  const product = getProduct(params.id);
  return <h1>{product.name}</h1>;
}`,
      },
      hints: [
        'Which folders need a layout, which need a loading file, and where does not-found belong?',
        'In current versions, params is a Promise and the component must be async.',
        'Call notFound() when no product is found, instead of crashing on a null.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `app/
  layout.tsx                 root layout with <html> and <body>
  page.tsx                   /
  products/
    page.tsx                 /products
    [id]/
      page.tsx               /products/42
      not-found.tsx          shown by notFound()
  account/
    layout.tsx               sidebar shell, persists across account pages
    loading.tsx              skeleton while an account page loads
    page.tsx                 /account
    orders/page.tsx          /account/orders
  api/health/route.ts        GET /api/health

// app/products/[id]/page.tsx
import { notFound } from 'next/navigation';

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  return <h1>{product.name}</h1>;
}`,
        },
      ],
      explanation:
        'Each requirement maps to one special file. The product page awaits `params`, because it is a Promise in current versions, and uses `notFound()` for the missing case.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small Next.js app with nested layouts, a dynamic route, loading and error states, a not-found page and a route group, with the layout-persistence behaviour demonstrated and recorded.',
    minutes: 50,
    steps: [
      'Run `npx create-next-app@latest` with TypeScript and the App Router. Add `/products` and `/products/[id]` with fake data, and a `/dashboard` area with its own layout.',
      'Put a counter with `useState` in the dashboard layout (as a Client Component). Navigate between dashboard pages and show that the count survives. Then move it to a `template.tsx` and show that it resets.',
      'Add `loading.tsx` with a skeleton and make a page slow with a delayed fetch. Add `error.tsx` and throw on purpose. Then call `notFound()` for an unknown product id and style `not-found.tsx`.',
      'Use a route group to give the marketing pages a different layout without changing their URLs. Add `usePathname` to highlight the active link, and write down the exact file-to-URL map you built.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which file creates the page at the URL /blog/hello?',
      [
        'app/blog/[slug]/page.tsx',
        'app/blog/hello.tsx',
        'app/blog/layout.tsx',
        'app/blog/[slug]/route.tsx',
      ],
      0,
      'A dynamic folder `[slug]` containing a `page` file matches any value in that segment. A layout only wraps pages, and a route file defines an HTTP endpoint.',
    ),
    q(
      'Spot the bug',
      'The build reports a type error on `params`, and the id is undefined at runtime. What is the problem?',
      [
        'params is a Promise and is not awaited',
        'The page must be a Client Component',
        'The folder needs a layout file',
        'The segment needs parentheses',
      ],
      0,
      'In current versions of Next.js, `params` is a Promise. The component must be async and `await params` before reading `id`.',
      `export default function Page({ params }: { params: { id: string } }) {\n  return <h1>{params.id}</h1>;\n}`,
    ),
    q(
      undefined,
      'You navigate between two pages that share a layout. What happens to the layout?',
      [
        'It is preserved with its state',
        'It re-mounts and loses state',
        'It is rebuilt on the server only',
        'It is removed and added again',
      ],
      0,
      'Layouts persist across navigation between their children, which keeps their state. A template is the file that re-mounts on every navigation.',
    ),
    q(
      undefined,
      'What does a folder named `(marketing)` do to the URL?',
      [
        'Nothing, it only groups routes',
        'It adds /marketing to the path',
        'It makes the routes private',
        'It turns the routes into API endpoints',
      ],
      0,
      'Route groups organise files and share layouts without affecting the URL. A private folder uses an underscore prefix and is not routable.',
    ),
    q(
      undefined,
      'Why must `error.tsx` start with "use client"?',
      [
        'Error boundaries are a client-side feature',
        'It runs only once, during the production build',
        'It is a little faster when written that way',
        'A server file is not allowed to contain any JSX',
      ],
      0,
      'React error boundaries work in the client, so the file has to be a Client Component. It can contain JSX and it receives the error and a function to retry.',
    ),
    q(
      'Which is better',
      'A link in your navigation should work with keyboards, new tabs and prefetching. What should you use?',
      [
        'The Link component',
        'A div with an onClick calling router.push',
        'A button that sets window.location',
        'A span with a data attribute',
      ],
      0,
      '`Link` renders a real anchor with client-side transitions and prefetching. A div with a click handler loses keyboard access, the context menu and prefetching.',
    ),
  ],
};
