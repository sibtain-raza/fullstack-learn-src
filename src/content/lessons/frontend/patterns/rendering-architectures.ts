import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const renderingArchitectures: LessonSource = {
  id: 'patterns-rendering-architectures',
  title: 'Rendering architectures: CSR, SSR, SSG, streaming, islands and RSC',
  level: 'Advanced',
  summary:
    'The ways a page can be produced and delivered, and what each costs in time to first byte, interactivity, server load and complexity: client-side, server-side and static rendering, streaming and progressive hydration, islands, and React Server Components.',
  objectives: [
    'Compare CSR, SSR, SSG and incremental regeneration by what is computed where and when',
    'Explain hydration, its cost, and how streaming, progressive hydration and islands reduce it',
    'Choose a rendering strategy per route from content freshness, personalisation, SEO and interactivity needs',
  ],
  sections: [
    {
      heading: 'Where and when the HTML is made',
      paragraphs: [
        'Every rendering architecture answers two questions: **where** is the HTML produced (browser, server or at build time), and **when** (on every request, ahead of time or on a schedule). The answers decide the metrics users feel: **time to first byte** (how soon anything arrives), **first and largest contentful paint** (how soon something useful shows), and **interactivity** (how soon clicks work). They also decide the cost to you in servers, caching complexity and developer effort.',
        'In **client-side rendering (CSR)** the server sends an almost empty HTML shell and a JavaScript bundle, and the browser builds the page. It is simple to host (static files) and fast after the first load, but the first view waits for the script to download, run and fetch data, search engines and link previews see less, and slow devices suffer. **Server-side rendering (SSR)** produces the full HTML on each request, so content appears early and crawlers see it, at the cost of server work per request, a slower time to first byte when the data is slow, and the **hydration** step described below.',
        '**Static site generation (SSG)** renders the HTML once at build time and serves it from a CDN, which is the fastest and cheapest option for content that is the same for everyone and changes rarely. **Incremental static regeneration** and on-demand revalidation refresh static pages in the background or when content changes, so you keep the speed without a full rebuild. The natural rule is: **make as much static as the content allows, server-render what must be fresh or personal, and use client rendering for highly interactive parts**, and a modern framework lets you mix them per route.',
      ],
    },
    {
      heading: 'Hydration, streaming and islands',
      paragraphs: [
        'Server HTML shows content, but it is not interactive until JavaScript attaches event handlers, a step called **hydration**. React re-runs the component tree in the browser to match the server HTML and wire it up. That costs CPU and, during it, the page looks ready but ignores taps, which hurts **interaction to next paint**. Hydration also requires the server and client output to match, and mismatches (a timestamp, `Math.random`, `window` checks) cause warnings or re-rendering. So the cost of SSR is not only server time but the **JavaScript still shipped and executed** for components that never change.',
        '**Streaming SSR** sends the HTML in chunks as parts become ready instead of waiting for the slowest data. You wrap slow parts in `Suspense`, the server immediately sends the shell with a fallback, and later streams the real content, which the browser swaps in. Users see the header and main content quickly while a slow recommendations section loads. **Progressive and selective hydration** go further: each Suspense boundary hydrates independently, and React can prioritise the part the user is interacting with, so a click on a not-yet-hydrated section is handled first. The effect is that the page becomes usable piece by piece, rather than all at once after the whole bundle runs.',
        '**Islands architecture** takes a different route to the same problem. The page is mostly static HTML, and only small interactive "islands" (a cart, a search box, a carousel) ship JavaScript and hydrate, often with a choice of **when** (on load, on idle, on visible, on interaction). Frameworks such as Astro popularised it. It excels for content sites where most of the page never changes, and it is less natural for apps where nearly everything is interactive and shares state.',
        '**React Server Components (RSC)** are the React and Next.js answer. Server Components run only on the server, can read data directly and **send no component JavaScript to the browser**; only Client Components (marked `"use client"`) hydrate. You get server data access without an API layer for display, smaller bundles and streaming through Suspense. The costs are a stricter mental model (what runs where, what can cross the boundary as props), caching rules to learn, and the need to keep interactive state in small client leaves. The server and client lesson in the Next.js track covers the details, and this lesson places it among its alternatives.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/product/[id]/page.tsx',
          code: `import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getProduct, getRecommendations } from '@/lib/data';
import { AddToCart } from './AddToCart';             // a Client Component: the only interactive island here

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);              // runs on the server, sends no JS for this code
  if (!product) notFound();

  return (
    <main>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <AddToCart productId={product.id} />           {/* hydrates; everything above ships as plain HTML */}

      <Suspense fallback={<p aria-busy="true">Loading recommendations…</p>}>
        <Recommendations id={id} />                  {/* slow data streams in later, without blocking the page */}
      </Suspense>
    </main>
  );
}

async function Recommendations({ id }: { id: string }) {
  const items = await getRecommendations(id);        // a slow query, isolated behind Suspense
  return (
    <ul>
      {items.map((item) => <li key={item.id}>{item.name}</li>)}
    </ul>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'Choosing a strategy for an online shop',
        steps: [
          'The marketing pages and blog change a few times a week and are identical for everyone. You generate them statically and regenerate on publish, so they are served from the CDN in tens of milliseconds.',
          'Product pages need current price and stock but are the same for all visitors. You server-render with a short cache and revalidate on a price change, with the recommendations streamed behind Suspense.',
          'The cart and account pages are personal. They render on the server per request with the user\'s session and are never cached for others, and only the quantity controls are Client Components.',
          'The search results page is interactive and driven by the URL. The server renders the first results for crawlers and speed, and a client component handles filters without full reloads.',
          'The admin dashboard is behind a login, needs no SEO and is very interactive, so it is a client-rendered section with data fetched through a cache library.',
          'Each route\'s choice and reason is written in the README, and field metrics (LCP, INP) are tracked per route to check that the choices work.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Decide per route, not per app',
        body: 'Most products need several strategies at once. Ask for each route how fresh the data must be, whether it is personal, whether search engines need it, and how interactive it is.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read patterns.dev on [rendering patterns](https://www.patterns.dev/vanilla/rendering-patterns/), [client-side rendering](https://www.patterns.dev/react/client-side-rendering/), [server-side rendering](https://www.patterns.dev/react/server-side-rendering/), [streaming SSR](https://www.patterns.dev/react/streaming-ssr/), [progressive hydration](https://www.patterns.dev/react/progressive-hydration/), [islands architecture](https://www.patterns.dev/vanilla/islands-architecture/) and [React Server Components](https://www.patterns.dev/react/react-server-components/). The web.dev article on [rendering on the web](https://web.dev/articles/rendering-on-the-web) is a clear overview.',
      ],
    },
  ],
  takeaways: [
    'Each architecture decides where and when the HTML is made, which sets TTFB, LCP, interactivity and cost.',
    'CSR is simple but slow to first content; SSR is early but costs server time and hydration.',
    'SSG and incremental regeneration give CDN speed for content that is shared and changes rarely.',
    'Hydration makes server HTML interactive and costs JavaScript and CPU; mismatches cause bugs.',
    'Streaming, selective hydration, islands and Server Components all reduce or defer that cost.',
    'Choose per route using freshness, personalisation, SEO and interactivity.',
  ],
  recall: [
    {
      prompt: 'What is hydration?',
      answer: 'The step where JavaScript runs in the browser to attach event handlers and state to server-rendered HTML so the page becomes interactive.',
    },
    {
      prompt: 'How does streaming SSR help?',
      answer: 'The server sends the shell and ready parts at once and streams slow parts later behind Suspense, so users see content without waiting for the slowest data.',
    },
    {
      prompt: 'What is the idea of islands architecture?',
      answer: 'Most of the page is static HTML, and only small interactive islands ship JavaScript and hydrate, often on idle, visible or interaction.',
    },
    {
      prompt: 'What do Server Components change about the bundle?',
      answer: 'Their code runs only on the server and sends no component JavaScript to the browser; only Client Components hydrate.',
    },
  ],
  exercises: [
    {
      title: 'Assign a rendering strategy to each route',
      prompt:
        'For a news site, assign a strategy (SSG, incremental regeneration, SSR, streaming, client-side) to each route and justify it: the home page, an article, a live blog, the user\'s saved list, a search results page and the comment section under articles.',
      starter: {
        lang: 'text',
        file: 'routes.txt',
        code: `Home:
Article:
Live blog:
Saved list:
Search results:
Comments:`,
      },
      hints: [
        'Which routes are the same for everyone, and how often do they change?',
        'Which are personal and so cannot be shared from a CDN?',
        'Which parts are slow or secondary and could stream or load later?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Home: incremental regeneration with on-demand revalidation when editors publish; same for everyone, needs speed and SEO.
Article: static with revalidation on edit; the body is static HTML, with small interactive islands (share, bookmark).
Live blog: server-render the first view for SEO and speed, then update on the client through SSE or polling.
Saved list: server-render per request with the session, never shared in a CDN cache; the remove buttons are Client Components.
Search results: server-render the first results from the URL (shareable, crawlable); client component refines filters.
Comments: below the fold, loaded on visibility or streamed behind Suspense so that they never block the article.`,
        },
      ],
      explanation:
        'Shared, slow-changing content is static or regenerated, personal content is rendered per request, and secondary parts stream or load later so that the main content is never blocked.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'The same small app rendered three ways with measured differences, and a route-by-route strategy table you can defend.',
    minutes: 150,
    steps: [
      'Build a small content app (list and detail pages). Implement it with client-side rendering, then with server rendering, then with static generation and revalidation, using your framework of choice.',
      'For each version, record time to first byte, LCP, JavaScript transferred, and interaction readiness on a throttled phone profile. Put the numbers in a table.',
      'Add a slow section behind Suspense and watch it stream. Introduce a hydration mismatch on purpose (a timestamp), read the warning and fix it.',
      'Write the route-by-route strategy table for your own project with the reason for each choice, and a note on which parts could be islands or Server Components.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which approach fits a blog post that is the same for every visitor and changes rarely?',
      [
        'Static generation',
        'Server rendering for each separate request',
        'Client rendering with an empty HTML shell',
        'A streaming response from a live database',
      ],
      0,
      'Static HTML served from a CDN is the fastest and cheapest for shared, slow-changing content, with revalidation when it changes.',
    ),
    q(
      undefined,
      'What does hydration do?',
      [
        'Makes server HTML interactive',
        'Compresses the HTML before it is sent to the browser',
        'Moves every component to the server permanently',
        'Generates the static pages while the app is building',
      ],
      0,
      'Hydration attaches event handlers and state to HTML that the server already produced, at a cost in JavaScript and CPU.',
    ),
    q(
      'Spot the bug',
      'React warns about a hydration mismatch for this component. What is the cause?',
      [
        'Server and client render different text',
        'The span element is not allowed here',
        'The component has no props',
        'The function has no default export',
      ],
      0,
      'The time differs between server render and client render, so the HTML does not match. Render it after mount or format a stable value.',
      `export function Clock() {\n  return <span>{new Date().toLocaleTimeString()}</span>;\n}`,
    ),
    q(
      undefined,
      'How does streaming SSR improve the experience of a slow section?',
      [
        'The rest of the page appears first',
        'It makes the slow query run faster',
        'It removes hydration from the page',
        'It caches the slow section in the browser',
      ],
      0,
      'The shell and ready parts are sent immediately and the slow part streams in behind a Suspense fallback.',
    ),
    q(
      'Which is better',
      'A mostly static documentation site has two interactive widgets. Which architecture fits best?',
      [
        'Islands architecture',
        'A full client-rendered single-page app',
        'Server rendering with all components hydrated',
        'A separate server for every widget',
      ],
      0,
      'Islands ship JavaScript only for the interactive widgets, leaving the rest as static HTML.',
    ),
    q(
      undefined,
      'What is the effect of a Server Component on the browser bundle?',
      [
        'Its code is not sent to the browser',
        'Its code is sent twice, in two bundles',
        'It becomes a global variable',
        'It cannot use any data fetching',
      ],
      0,
      'Server Components run on the server only and send no component JavaScript, which shrinks the bundle.',
    ),
  ],
};
