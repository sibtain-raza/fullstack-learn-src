import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextRenderingModel: LessonSource = {
  id: 'next-rendering-model',
  title: 'Where does the page render? CSR, SSR, SSG, streaming and hydration',
  level: 'Intermediate',
  summary:
    'The rendering strategies a frontend developer has to choose between, what each costs in speed and complexity, how hydration connects server HTML to client interactivity, and how Next.js mixes them within one page.',
  objectives: [
    'Compare client-side rendering, server-side rendering, static generation and incremental regeneration',
    'Explain hydration, streaming and partial prerendering and what they change for users',
    'Choose a rendering strategy for a page from its data, audience and freshness needs',
  ],
  sections: [
    {
      heading: 'Four ways to produce the HTML',
      paragraphs: [
        'Every page eventually becomes HTML in the browser, and the real question is **where and when** that HTML is produced. **Client-side rendering (CSR)** sends an almost empty HTML file and a JavaScript bundle. The browser downloads and runs the bundle, fetches data, and builds the page. A Vite and React single-page app works like this. It is simple to host and fast to navigate once loaded, but the first view waits for JavaScript and then for data, so users see a blank page or spinner, and search engines and link previews see little.',
        '**Server-side rendering (SSR)** builds the HTML on the server **for each request**. The browser gets a complete page immediately, so the first paint is fast and crawlers see real content. The cost is that a server must do the work on every visit, and the response cannot be sent until the data is ready, so a slow query delays everything. **Static site generation (SSG)** builds the HTML **once at build time** and serves it from a CDN. It is the fastest and cheapest option, ideal for content that is the same for everyone, such as documentation and marketing pages, but it is only as fresh as the last build.',
        '**Incremental static regeneration (ISR)** sits between them: a page is generated statically, served from the cache, and **regenerated in the background** after a set time or when you tell the app its data changed, so you get static speed with bounded staleness. None of these is "best". Pages with user-specific data, such as a dashboard, need a request-time or client-side approach. Pages everyone sees can be static. Real apps contain all of them.',
      ],
    },
    {
      heading: 'Hydration, and why a fast page can still feel broken',
      paragraphs: [
        'HTML from a server is **inert**: buttons are drawn but nothing happens when you click them. **Hydration** is the step where React downloads the JavaScript for the page, rebuilds its component tree in the browser, matches it to the existing HTML and attaches event handlers. Only after hydration is the page interactive. The gap between "looks ready" and "is ready" is where users click and nothing happens, which Core Web Vitals measure as poor responsiveness.',
        'Hydration has a cost in proportion to the amount of JavaScript and the size of the component tree, and it must produce **the same markup** the server sent. If they differ, because a component renders `Date.now()`, `Math.random()`, `window.innerWidth` or a time zone-dependent date, React reports a **hydration mismatch** and may discard the server HTML. Keep the first render deterministic, and read browser-only values after mount, in an effect.',
        'This is why reducing client JavaScript matters. Components that are not interactive, a blog post body or a product description, do not need to be shipped to the browser and hydrated at all. That idea, rendering such components **only on the server**, is exactly what **React Server Components** provide, and it is the basis of the Next.js App Router, covered over the next lessons.',
      ],
    },
    {
      heading: 'Streaming and partial prerendering',
      paragraphs: [
        'Plain SSR has an all-or-nothing flaw: the server waits for **all** the data before sending any HTML, so one slow query delays the whole page. **Streaming** fixes this. The server sends the HTML in pieces as they become ready. With Suspense boundaries, a page can send its shell (header, navigation, layout) at once, with fallbacks in place of slow parts, and then stream each part in as its data arrives, replacing the fallback. Users see and use the page sooner, and a slow section no longer holds the rest hostage.',
        '**Partial prerendering (PPR)** takes this further by combining static and dynamic in **one page**. At build time, the framework prerenders the **static shell**, everything that does not depend on the request, and serves it instantly from a CDN. The **dynamic holes**, such as the signed-in user\'s name or a live stock count, are wrapped in Suspense and streamed in at request time. The page therefore has the first-paint speed of a static page and the freshness of a dynamic one. In current versions of Next.js this is the direction of the default model, which the data and caching lesson explains in detail.',
        'Compare what the user experiences for a product page. With CSR they wait for the bundle, then a spinner, then content. With SSR they wait for the slowest query, then see everything. With streaming and PPR they see the shell and the product details immediately, and the personalised recommendations appear a moment later. This is the same data and the same code, with a different strategy.',
      ],
      walkthrough: {
        title: 'The same product page under four strategies',
        steps: [
          'CSR: the browser receives an empty HTML shell and a bundle. It downloads and runs JavaScript, requests the product data, and only then draws the page. First content appears late.',
          'SSR: the server fetches the product and the recommendations, renders the full HTML and sends it. First content is fast once the slowest fetch finishes, and the user must then wait for hydration before clicking.',
          'SSG or ISR: the full HTML was produced at build time and sits on a CDN, so it arrives almost instantly. The price and stock are as old as the last build or revalidation.',
          'Streaming SSR: the server sends the layout and product details as soon as they are ready, with a fallback where recommendations will go, then streams the recommendations in when their query finishes.',
          'PPR: the static shell and product details come from the CDN immediately, and only the personalised block is rendered on request and streamed into its slot.',
          'After any of these, hydration attaches event handlers, and only the interactive parts need JavaScript, if the page uses Server Components.',
        ],
      },
    },
    {
      heading: 'Choosing a strategy',
      paragraphs: [
        'A short decision process works well. Ask who sees the page: the same content for everyone points to static or cached, per-user content points to dynamic or client rendering. Ask how fresh it must be: never changing is static, changing hourly is ISR or a cache lifetime, changing per request is dynamic. Ask whether it needs to be indexed or shared: public pages that depend on search traffic want server-rendered HTML, while an authenticated dashboard behind a login gains little from SSR. And ask where the interactivity is: most of a content page is not interactive, and the less client JavaScript you ship, the less to hydrate.',
        'Frameworks make this a per-route, even per-component decision, not a global one. The most common mistake is the opposite extreme: making everything dynamic by default and paying for a server render on every request, or making everything a client component and shipping the whole tree. Start with the cheapest option that meets the freshness need, and make parts dynamic only where they must be. And measure: a framework\'s default is a starting point, and the real answer is in Core Web Vitals for your pages.',
      ],
      callout: {
        tone: 'tip',
        title: 'Check the page source',
        body: 'Use "View source" or `curl` on your page. If the content you expect is in the raw HTML, search engines and slow connections will see it. If you only see an empty `div` and script tags, the page is client-rendered, whatever the framework is.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The web.dev article [Rendering on the Web](https://web.dev/articles/rendering-on-the-web) compares the strategies and their trade-offs. The Next.js docs describe [server and client components](https://nextjs.org/docs/app/getting-started/server-and-client-components) and [caching](https://nextjs.org/docs/app/getting-started/caching), and React explains [Server Components](https://react.dev/reference/rsc/server-components). Take the official [Next.js Learn course](https://nextjs.org/learn) alongside these lessons, and see [patterns.dev](https://www.patterns.dev/react/) for rendering patterns.',
      ],
    },
  ],
  takeaways: [
    'CSR builds in the browser, SSR on each request, SSG at build time and ISR regenerates static pages in the background.',
    'Hydration makes server HTML interactive; until it finishes, the page can look ready but not respond.',
    'The first render must match the server HTML, so avoid `Date.now()`, random values and browser-only values during render.',
    'Streaming sends HTML in pieces behind Suspense boundaries so a slow part does not block the rest.',
    'Partial prerendering serves a static shell and streams dynamic holes into it.',
    'Choose per route by audience, freshness, indexing needs and where interactivity is.',
  ],
  recall: [
    {
      prompt: 'What is the main drawback of client-side rendering for a public content page?',
      answer: 'The first view waits for JavaScript and data, and crawlers and link previews see little content in the initial HTML.',
    },
    {
      prompt: 'What does hydration do?',
      answer: 'It downloads the page JavaScript, rebuilds the component tree in the browser, matches it to the server HTML and attaches event handlers.',
    },
    {
      prompt: 'What causes a hydration mismatch?',
      answer: 'The client\'s first render produces different markup from the server HTML, usually because of `Date.now()`, random values or browser-only values read during render.',
    },
    {
      prompt: 'What problem does streaming solve compared with plain SSR?',
      answer: 'Plain SSR waits for all data before sending anything. Streaming sends the shell and ready parts first and fills in slow parts later behind Suspense.',
    },
  ],
  exercises: [
    {
      title: 'Pick a strategy for each page',
      prompt:
        'For each of the five pages below, choose CSR, SSR, SSG, ISR or streaming with PPR, and justify your choice using audience, freshness, indexing needs and interactivity. Then find the hydration bug in the component at the end.',
      starter: {
        lang: 'text',
        file: 'pages.txt',
        code: `1. Documentation site, updated when the team merges a change
2. A product page with a shared description, a live stock count and personalised recommendations
3. A signed-in analytics dashboard, different for every user
4. A news homepage that should reflect new stories within about a minute
5. A marketing landing page that never changes between releases

Component:
function Greeting() {
  return <p>Good {new Date().getHours() < 12 ? 'morning' : 'afternoon'}, it is {new Date().toLocaleTimeString()}</p>;
}`,
      },
      hints: [
        'Ask for each page: same for everyone? how fresh? does it need to be indexed?',
        'Page 2 mixes static and personalised parts in one page.',
        'What differs between the server render and the first client render of Greeting?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. SSG: same for everyone, changes only on deploy, public and indexable.
2. Streaming with PPR: static shell and product description from the CDN, stock and recommendations streamed in behind Suspense.
3. Client rendering or dynamic SSR behind login: per-user, no SEO need, so a static shell plus client or request-time data.
4. ISR: static speed with a revalidation window of about 60 seconds.
5. SSG: never changes between releases, so serve it from a CDN.

Hydration bug: the time and the hour differ between the server render and the browser render
(and may differ by time zone), so the markup does not match and React reports a mismatch.
Fix: render a stable value first and set the time after mount in an effect, or render it only on the client.`,
        },
      ],
      explanation:
        'Each choice follows from who sees the page and how fresh it must be. The greeting breaks hydration because its first render depends on the current time and time zone.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'The same small page built as a client-rendered Vite app and as a server-rendered page, compared with View source, the Network panel and Lighthouse, plus a reproduced and fixed hydration mismatch.',
    minutes: 45,
    steps: [
      'Create a Vite React app that fetches a list of articles on load. Use View source and `curl` to see that the article text is not in the HTML. Record the Performance panel and note when the content first appears.',
      'Create a Next.js app with `create-next-app`. Render the same list in a Server Component. Use View source again and note that the text is now in the HTML.',
      'Add a component that renders `new Date().toLocaleTimeString()` during render, reload and read the hydration warning in the console. Fix it by setting the time in an effect after mount.',
      'Put a deliberately slow section behind a Suspense boundary and watch the shell arrive first in the Network panel. Write down which strategy you would pick for each of three real pages you know.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which strategy builds the HTML once at build time and serves it from a CDN?',
      ['Static site generation', 'Client-side rendering', 'Server-side rendering per request', 'Streaming with Suspense'],
      0,
      'SSG produces the pages ahead of time, which makes them fast and cheap but only as fresh as the last build, unless regenerated incrementally.',
    ),
    q(
      undefined,
      'What does hydration do after server HTML has arrived?',
      [
        'Rebuilds the tree and attaches event handlers',
        'Fetches the whole HTML again from the server',
        'Compiles the TypeScript files into JavaScript',
        'Converts the finished page into static files',
      ],
      0,
      'Until hydration completes the page is inert. React runs the component code in the browser, matches it with the existing DOM and makes it interactive.',
    ),
    q(
      'Spot the bug',
      'React logs a hydration mismatch for this component. What is the cause?',
      [
        'The time differs between the two renders',
        'Paragraph elements cannot hold any text',
        'The component has been given no key prop',
        'The component would need to be a class',
      ],
      0,
      'The server and the browser render at different moments, possibly in different time zones, so the markup differs. Set time-dependent values after mount in an effect.',
      `function Clock() {\n  return <p>{new Date().toLocaleTimeString()}</p>;\n}`,
    ),
    q(
      undefined,
      'One database query is very slow, and plain SSR makes the whole page wait. What helps most?',
      [
        'Streaming it behind a Suspense boundary',
        'Switching to client rendering of the whole page',
        'Removing the shell from the page',
        'Hydrating before sending HTML',
      ],
      0,
      'Streaming sends the ready parts immediately and fills the slow part in when it finishes, so the slow query no longer blocks the rest of the page.',
    ),
    q(
      'Which is better',
      'A page shows the same content to everyone and changes only on each release. What is the best fit?',
      ['Static generation', 'Server rendering on every request', 'Client-only rendering', 'A new API call per visitor'],
      0,
      'Content that is identical for everyone and changes rarely can be built once and served from a CDN, which is faster and cheaper than rendering per request.',
    ),
    q(
      'Which is better',
      'A product page has a shared description and a personalised recommendations block. Which approach fits?',
      [
        'A static shell, personalised block streamed in',
        'Fully static, with no personalisation at all',
        'Client rendering of the entire product page',
        'A separate website generated for each user',
      ],
      0,
      'Partial prerendering gives a static shell from the CDN and streams the dynamic block into its slot, combining static speed with fresh, personal content.',
    ),
  ],
};
