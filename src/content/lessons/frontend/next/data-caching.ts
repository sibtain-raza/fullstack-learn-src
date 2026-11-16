import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextDataCaching: LessonSource = {
  id: 'next-data-caching',
  title: 'Fetching data, streaming and caching in Next.js',
  level: 'Advanced',
  summary:
    'How Server Components fetch data, how to avoid waterfalls and stream slow parts, and the opt-in caching model of recent Next.js versions: `use cache`, cache lifetimes and tags, and what stays dynamic.',
  objectives: [
    'Fetch data in Server Components, run requests in parallel and stream slow parts with Suspense',
    'Use `"use cache"` with `cacheLife` and `cacheTag` to cache data or UI, and revalidate it',
    'Explain which parts of a page are static, cached or dynamic, and why runtime data needs Suspense',
  ],
  sections: [
    {
      heading: 'Fetching in Server Components',
      paragraphs: [
        'A Server Component is an async function, so fetching data is just `await`. You can call `fetch`, query a database or ORM, or read a file directly in the component body. There is no effect, no loading flag and no extra client request, and the credentials never leave the server. Identical `fetch` requests made while rendering the same tree are **de-duplicated**, so two components that ask for the same URL cost one request, and for non-`fetch` access, such as a database call, you can wrap the function in React\'s `cache` to get the same per-request memoisation.',
        'The default behaviour of a request has changed across versions, so be precise. In the current model, which the latest documentation describes, **`fetch` requests are not cached by default**, and a component that awaits uncached data **blocks the page from rendering until it finishes**. You then choose per piece of data: cache it with `"use cache"`, or keep it fresh and **stream** it by wrapping it in `<Suspense>`. Older versions cached `fetch` responses by default, with different controls, which is a frequent source of confusion when you read older tutorials. Always check which model your project uses.',
        'Fetching on the server also exposes the classic **waterfall**: awaiting one request, then another that does not depend on it, makes the total time the sum. If requests are independent, start them together and wait once, with `Promise.all`, or `Promise.allSettled` when a partial result is acceptable. Request only what the page needs, close to where it is used, and let a component fetch its own data instead of passing it through many layers.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/dashboard/page.tsx',
          code: `import { Suspense } from 'react';
import { cache } from 'react';

const getUser = cache(async (id: string) => {          // memoised within one request
  const res = await fetch('https://api.example.com/users/' + id);
  if (!res.ok) throw new Error('Failed to load user');
  return res.json() as Promise<{ id: string; name: string }>;
});

export default async function Dashboard() {
  // Independent requests: start both, wait once. Not one after the other.
  const [stats, activity] = await Promise.all([getStats(), getActivity()]);
  return (
    <>
      <h1>Dashboard</h1>
      <Stats data={stats} />
      <Activity items={activity} />
      <Suspense fallback={<p>Loading recommendations...</p>}>
        <Recommendations />                             {/* slow: streams in when ready */}
      </Suspense>
    </>
  );
}

async function Recommendations() {
  const items = await getRecommendations();             // awaiting here suspends only this part
  return <ul>{items.map((i) => <li key={i.id}>{i.title}</li>)}</ul>;
}`,
        },
      ],
    },
    {
      heading: 'Streaming slow parts',
      paragraphs: [
        'Because rendering is on the server, slow data would delay the whole response if you did nothing. Next.js gives two tools. A **`loading.tsx`** file in a route folder wraps the page in a Suspense boundary and sends its fallback straight away, so navigation shows a skeleton while the page waits. It is the quickest way to get a streaming loading state, though it covers the whole page slot, and a layout that reads uncached or per-request data does not fall back to the loading file of its own segment.',
        'The finer tool is your own **`<Suspense>`** around the specific component that is slow, as in the example above. The page shell and the quick parts render and stream first, and the slow part streams in later, replacing its fallback, without blocking the rest. Put boundaries around independent chunks of UI that have different data speeds, with meaningful skeletons that match the final layout to avoid layout shift. This is the same Suspense you used in the React concurrent lesson, now driven by server data.',
      ],
    },
    {
      heading: 'Opt-in caching with "use cache"',
      paragraphs: [
        'In the model described by the current docs, **caching is opt-in**. You mark what should be cached with the **`"use cache"`** directive, placed at the top of an async function (to cache data), at the top of a component (to cache its rendered UI), or at the top of a file (to cache all its exports). Add **`cacheLife("hours")`** from `next/cache` to say how long the entry stays fresh, using a named profile such as `seconds`, `minutes`, `hours` or `days`, or custom values. Without it, a default profile applies. Add **`cacheTag("products")`** to label the entry so that you can invalidate it later.',
        'The arguments of a cached function become part of its cache key, so `getProduct(id)` caches one entry per id. There is a rule that follows from caching: a cached function cannot read **request-specific** data such as `cookies()`, `headers()` or `searchParams` inside it, because the result would then be shared between users. Read those outside, and pass the values in as arguments. The variant **`"use cache: private"`** is for caching per-user results that depend on cookies or headers, and **`"use cache: remote"`** uses a shared, durable cache handler.',
        '**Revalidation** removes entries before their lifetime ends, after something changes. From a Server Action you call **`revalidateTag("products")`** (or the newer **`updateTag`** for read-your-own-writes behaviour) to invalidate everything with that tag, or **`revalidatePath("/products")`** for a route. A good pattern: cache lists for minutes or hours with a tag, and have each mutation revalidate that tag, so users see their own change immediately while most visitors are served from the cache.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'lib/products.ts',
          code: `import { cacheLife, cacheTag } from 'next/cache';
import { db } from './db';

export async function getProducts() {
  'use cache';                                          // cache this function's result
  cacheLife('hours');                                   // fresh for hours, then regenerated
  cacheTag('products');                                 // label it so an action can invalidate it
  return db.product.findMany({ select: { id: true, name: true, price: true } });
}

export async function getProduct(id: string) {
  'use cache';
  cacheLife('minutes');
  cacheTag('products', 'product-' + id);                // one entry per id, two tags
  return db.product.findUnique({ where: { id } });
}

// app/actions.ts
// 'use server';
// import { revalidateTag } from 'next/cache';
// export async function renameProduct(id: string, name: string) {
//   await db.product.update({ where: { id }, data: { name } });
//   revalidateTag('products');                         // the next request rebuilds the cached data
// }`,
        },
      ],
      walkthrough: {
        title: 'How one product page mixes static, cached and dynamic parts',
        steps: [
          'The page layout, heading and navigation need no data and no request information, so they are part of the **static shell**, prerendered at build time and served from the CDN.',
          'The product details come from `getProduct(id)`, marked with `"use cache"` and `cacheLife("minutes")`. The first request computes it, and later requests reuse the cached result until it expires or its tag is revalidated.',
          'The signed-in user\'s name comes from `cookies()`. That is request data, so it is **dynamic**: it cannot be cached or prerendered, and the component that reads it is wrapped in `<Suspense>` with a fallback.',
          'A visitor requests the page. The CDN responds at once with the static shell and the cached product details, with the fallback in the user-name slot.',
          'The server renders the dynamic component with the real cookie and streams the user\'s name into the slot, replacing the fallback.',
          'An admin renames the product. The Server Action calls `revalidateTag("product-42")`, so the next request recomputes that product while everything else stays cached.',
        ],
      },
    },
    {
      heading: 'Dynamic data, Suspense and choosing lifetimes',
      paragraphs: [
        'Anything that reads **runtime data**, `cookies()`, `headers()`, `searchParams`, or non-deterministic values such as `Math.random()`, `Date.now()` and `crypto.randomUUID()`, is **dynamic**, because its output depends on the request. In the current model you must put such components behind a `<Suspense>` boundary, or Next.js reports that the route is blocking. Runtime APIs such as `cookies()` and `headers()` are **async** in recent versions, so you `await` them. When you need a non-deterministic value to be computed at request time, calling `connection()` from `next/server` tells Next.js to defer until then.',
        'Choose lifetimes by the cost of staleness and the cost of recomputing. A price shown at checkout needs freshness, a blog list can be an hour old, and a navigation menu can be a day old. Prefer **tags and targeted revalidation** to very short lifetimes, since the cache then stays warm until something really changes. Remember that **bots and crawlers** may receive a fully rendered dynamic page instead of the static shell, which is good for indexing.',
        'Finally, be wary of version drift. The `"use cache"` model, `cacheLife`, `cacheTag` and Cache Components arrived with Next.js 16, while earlier versions cached `fetch` by default and used `revalidate` options, `unstable_cache` and route segment config. Projects created with the latest `create-next-app` have the new model on, and the docs include a guide to the **previous model** for older apps. Identify the model first, then read the matching documentation.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never cache user-specific data in a shared cache',
        body: 'A `"use cache"` function that reads cookies or headers, or whose result depends on who is asking, would serve one user\'s data to another. Read request data outside and pass in only what the result depends on, use `"use cache: private"` for per-user caches, or keep it dynamic behind Suspense.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Next.js docs cover [fetching data](https://nextjs.org/docs/app/getting-started/fetching-data) and [caching](https://nextjs.org/docs/app/getting-started/caching), including the guide to the previous caching model. For streaming and Suspense see the [React Suspense reference](https://react.dev/reference/react/Suspense), and for client-side server-state patterns the [TanStack Query overview](https://tanstack.com/query/latest/docs/framework/react/overview). [Rendering on the Web](https://web.dev/articles/rendering-on-the-web) explains the trade-offs, and the [Next.js Learn course](https://nextjs.org/learn) has hands-on chapters on streaming and data.',
      ],
    },
  ],
  takeaways: [
    'Server Components fetch with `await`; duplicate `fetch` calls in one render are de-duplicated.',
    'In the current model, `fetch` is not cached by default and uncached data blocks rendering until it resolves.',
    'Start independent requests together with `Promise.all` to avoid waterfalls.',
    'Stream slow parts with `loading.tsx` or a targeted `<Suspense>` boundary.',
    '`"use cache"` with `cacheLife` and `cacheTag` opts in to caching; revalidate by tag or path after mutations.',
    'Runtime data (cookies, headers, search params) is dynamic and needs Suspense; never cache per-user data in a shared cache.',
  ],
  recall: [
    {
      prompt: 'Why are two sequential awaits of independent requests slow, and what is the fix?',
      answer: 'The total time is the sum of both. Start them together and wait once with `Promise.all`.',
    },
    {
      prompt: 'What do `cacheLife` and `cacheTag` do?',
      answer: '`cacheLife` sets how long a cached entry stays fresh, and `cacheTag` labels it so that `revalidateTag` can invalidate it after a change.',
    },
    {
      prompt: 'Why can a `"use cache"` function not read `cookies()` directly?',
      answer: 'The result would depend on the request and be shared between users. Read the value outside and pass in what the result depends on, or use a private cache.',
    },
    {
      prompt: 'Why wrap a component that reads cookies or search params in Suspense?',
      answer: 'It depends on runtime data, so it is dynamic. Suspense lets the static shell render and stream while that part waits for the request.',
    },
  ],
  exercises: [
    {
      title: 'Speed up and cache a page',
      prompt:
        'The page below is slow and wrong for several reasons. Fix it so that: independent requests run in parallel, the product list is cached for an hour and tagged, the user greeting is dynamic and streams in without blocking the page, and a Server Action that renames a product refreshes the cached list.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `import { cookies } from 'next/headers';

export default async function Home() {
  const products = await getProducts();
  const banners = await getBanners();
  const user = (await cookies()).get('user')?.value;
  return (
    <>
      <p>Hello {user}</p>
      <Banners data={banners} />
      <Products data={products} />
    </>
  );
}

export async function getProducts() {
  'use cache';
  const user = (await cookies()).get('user')?.value;   // problem
  return db.product.findMany({ where: { owner: user } });
}`,
      },
      hints: [
        'Which two requests do not depend on each other?',
        'The greeting reads a cookie. Where does that component need to live?',
        'A cached function must not read cookies. What would you pass in instead, if anything?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { cacheLife, cacheTag, revalidateTag } from 'next/cache';

export default async function Home() {
  const [products, banners] = await Promise.all([getProducts(), getBanners()]);   // parallel
  return (
    <>
      <Suspense fallback={<p>Hello...</p>}>
        <Greeting />                                    {/* dynamic: streams in */}
      </Suspense>
      <Banners data={banners} />
      <Products data={products} />
    </>
  );
}

async function Greeting() {
  const user = (await cookies()).get('user')?.value;    // runtime data stays outside the cache
  return <p>Hello {user ?? 'guest'}</p>;
}

export async function getProducts() {
  'use cache';
  cacheLife('hours');
  cacheTag('products');
  return db.product.findMany();                          // shared list: no user-specific input
}

// app/actions.ts
// 'use server';
// export async function renameProduct(id: string, name: string) {
//   await db.product.update({ where: { id }, data: { name } });
//   revalidateTag('products');
// }`,
        },
      ],
      explanation:
        'The two requests run together, the greeting is isolated in a Suspense boundary because it reads a cookie, the shared product list is cached and tagged without request data, and the action invalidates the tag.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A Next.js page whose timing and caching behaviour is observed and changed: a waterfall fixed, a cached list invalidated by an action, and a streamed dynamic section.',
    minutes: 55,
    steps: [
      'Create two fake API functions that each take one second. Await them one after the other on a page, measure the total in the Network panel, then switch to `Promise.all` and measure again.',
      'Wrap the list loader in `"use cache"` with `cacheLife("minutes")` and `cacheTag("items")`. Reload twice and use server logs to show that the loader ran only once.',
      'Add a form with a Server Action that adds an item and calls `revalidateTag("items")`. Confirm the list updates after the action and is cached again afterwards.',
      'Add a component that reads `cookies()` behind Suspense. Throttle the response to watch the shell arrive first and the personal part stream in. Then move the cookie read inside the cached function and read the warning or the bug.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The page takes about two seconds, but each request is only one second. What is the likely cause?',
      [
        'The requests are awaited one after another',
        'The fetch function cannot run in a server component',
        'The page route is missing a loading file here',
        'The requests are being cached far too aggressively',
      ],
      0,
      'Awaiting sequentially adds the durations. Because the requests do not depend on each other, start both and wait once with `Promise.all`.',
      `const a = await getA();   // about 1s\nconst b = await getB();   // about 1s more`,
    ),
    q(
      undefined,
      'What does `cacheTag("products")` allow you to do?',
      [
        'Invalidate them later with revalidateTag',
        'Set how long the cache entry stays fresh for',
        'Mark the whole function as dynamic data only',
        'Send the cache entry down to the browser too',
      ],
      0,
      'Tags label cached entries so a Server Action can invalidate them together after a change. `cacheLife` controls the freshness duration.',
    ),
    q(
      'Spot the bug',
      'Users sometimes see another person\'s data. What is the problem?',
      [
        'A cached function reads per-user request data',
        'The function itself is declared with async',
        'The cache lifetime has been set far too short',
        'The database query lacks a usable index here',
      ],
      0,
      'A shared cache keyed only by the arguments will serve one user\'s result to others when the function reads cookies. Keep such reads out of shared caches.',
      `async function getCart() {\n  'use cache';\n  const user = (await cookies()).get('user')?.value;\n  return db.cart.findMany({ where: { user } });\n}`,
    ),
    q(
      undefined,
      'A component reads `cookies()` to show the user name. How should the page handle it?',
      [
        'Wrap it in Suspense so the shell can render first',
        'Cache it for a day',
        'Move it into the layout with no boundary',
        'Read the cookie in the browser instead',
      ],
      0,
      'Reading cookies makes the component dynamic. A Suspense boundary lets the static parts render and stream immediately while the dynamic part waits for the request.',
    ),
    q(
      undefined,
      'In the current model, what is the default for a `fetch` request in a Server Component?',
      [
        'It is uncached and blocks rendering until done',
        'It is cached forever, with no way to expire it',
        'It runs only in the browser, never on the server',
        'It is cached for exactly one hour by default',
      ],
      0,
      'The latest documentation says fetch requests are not cached by default and block rendering, so you opt in to caching with `"use cache"` or stream with Suspense.',
    ),
    q(
      'Which is better',
      'A product is renamed and the cached product list must refresh at once. What is the cleanest approach?',
      [
        'Call revalidateTag for the list from the action',
        'Set a very short cache lifetime everywhere',
        'Disable caching for the whole site',
        'Ask users to reload the browser',
      ],
      0,
      'Tag-based revalidation keeps the cache warm until something actually changes, then refreshes only the affected entries. Short lifetimes waste the cache.',
    ),
  ],
};
