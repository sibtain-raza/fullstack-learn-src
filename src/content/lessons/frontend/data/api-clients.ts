import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const apiClients: LessonSource = {
  id: 'data-api-clients',
  title: 'API clients: REST, GraphQL, errors, retries and pagination',
  level: 'Advanced',
  summary:
    'How to build a small, typed, well-behaved API client: a single wrapper, status handling, safe retries with backoff, cancellation and timeouts, contract-based types, pagination strategies, and when GraphQL or a typed RPC layer is a better fit.',
  objectives: [
    'Write a typed fetch wrapper that classifies failures and retries only what is safe to retry',
    'Compare offset and cursor pagination and implement infinite loading',
    'Choose between REST, GraphQL and typed RPC, and keep types in step with the server contract',
  ],
  sections: [
    {
      heading: 'One client, one place for the rules',
      paragraphs: [
        'Calling `fetch` directly in every component repeats the same decisions and gets them slightly different each time. Put them in **one small API client**. It sets the base URL and headers, attaches authentication, turns non-OK responses into errors (remember that `fetch` fulfils for a 404 or 500), parses JSON, validates the response shape, supports cancellation with an `AbortSignal`, and applies a timeout. Components then call `api.get("/orders")` and never think about those details. When the rules change, say a new auth header or a new error format, you change one file.',
        'Classify failures, because each deserves a different reaction. A **network error** (no connection, CORS block) is usually temporary. A **400 or 422** means the request was invalid, so retrying is pointless and the response usually has field errors to show. A **401** means the session is missing or expired: send the user to sign in, once. A **403** means signed in but not allowed. A **404** means missing. A **409** is a conflict, such as a stale edit. A **429** means slow down, and may include a `Retry-After` header. A **5xx** means the server failed, often temporary. A custom `ApiError` class carrying the status, a machine-readable code and the message lets every caller branch on these cleanly.',
        'Keep the **types honest**. Typing a response with `as Order[]` trusts the server, as the TypeScript lesson showed. Either validate it with a schema at the client boundary, or **generate types from the API contract**. If the backend publishes an OpenAPI description, a tool such as `openapi-typescript` produces TypeScript types for every path and body, so a change on the server turns into a compile error in the client, which is far cheaper than a production bug.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'api.ts',
          code: `export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

interface Options { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number }

export async function api<T>(path: string, { method = 'GET', body, signal, timeoutMs = 10_000 }: Options = {}): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;   // caller cancel or timeout

  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      signal: combined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;   // let callers ignore it
    throw new ApiError(0, 'NETWORK', 'Could not reach the server', error);
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.code ?? 'HTTP_' + response.status, data?.message ?? 'Request failed', data);
  }
  return data as T;                                       // validate with a schema for untrusted data
}`,
        },
      ],
    },
    {
      heading: 'Retries, backoff and idempotency',
      paragraphs: [
        'Networks fail briefly and often, so retrying can turn a transient error into nothing. But a careless retry is dangerous. A retry is only **safe** if repeating the request has the same effect as sending it once, which is the property called **idempotency**. `GET`, `PUT` and `DELETE` are idempotent by definition. A plain `POST` that creates an order is **not**: if the first request reached the server but the response was lost, a retry creates a second order. For such requests, send an **idempotency key**, a unique id the server remembers, so that a repeat returns the original result.',
        'Retry only the failures that are likely to be temporary: network errors, `502`, `503`, `504` and `429` (respecting `Retry-After`), and never `400`, `401`, `403`, `404` or `422`. Wait **between** attempts with **exponential backoff**: 500 ms, then 1 s, then 2 s, so a struggling server is not hammered, and add **jitter**, a random fraction, so that thousands of clients that failed together do not all retry in the same instant. Cap the attempts at two or three, and give up with a clear error. Data libraries such as TanStack Query implement this: their default is a few retries with backoff, and you can turn it off for mutations that are not idempotent.',
        'Pair retries with **timeouts** and **cancellation**. A request with no timeout can hang forever, leaving a spinner on screen, so every call needs an upper bound. When the user navigates away or types a new search, cancel the old request with its `AbortController`, which also saves bandwidth. And tell the user what is happening: "Reconnecting..." for a retry in progress, and an actionable message with a Retry button when you give up.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'retry.ts',
          code: `const RETRYABLE = new Set([0, 429, 502, 503, 504]);       // 0 = network error

export async function withRetry<T>(fn: () => Promise<T>, attempts = 3, baseMs = 500): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = error instanceof ApiError ? error.status : -1;
      if (!RETRYABLE.has(status) || attempt === attempts - 1) throw error;        // not temporary, or out of tries
      const backoff = baseMs * 2 ** attempt;                                       // 500, 1000, 2000
      const jitter = Math.random() * backoff * 0.5;                                // spread clients out
      await new Promise((resolve) => setTimeout(resolve, backoff + jitter));
    }
  }
  throw lastError;
}

// Safe: a GET can be repeated
// const orders = await withRetry(() => api<Order[]>('/orders'));

// A POST needs an idempotency key before it may be retried
// const key = crypto.randomUUID();
// await withRetry(() => api('/orders', { method: 'POST', body: order, headers: { 'Idempotency-Key': key } }));`,
        },
      ],
      walkthrough: {
        title: 'A GET that fails twice and then succeeds',
        steps: [
          'The client calls `withRetry(() => api("/orders"))` with three attempts and a 500 ms base.',
          'Attempt 1 fails with a 503. It is in the retryable set and attempts remain, so the client waits about 500 ms plus jitter.',
          'Attempt 2 fails with a 503 again. It waits about 1,000 ms plus jitter, since the delay doubles.',
          'Attempt 3 succeeds. The data is returned, and the caller never saw the two failures, apart from a slightly slower response.',
          'Had the failure been a 422, the error would be rethrown at once, because retrying an invalid request cannot help.',
          'Had the request been a plain POST, the retry would be unsafe until an idempotency key was added, since the first call might have succeeded.',
        ],
      },
    },
    {
      heading: 'Pagination and infinite lists',
      paragraphs: [
        'Large collections must be loaded in pages. **Offset pagination** uses `?page=3&limit=20` (or `offset=40`). It is simple, allows jumping to any page and showing a total, and it works well for stable data and admin tables. Its weakness is that if rows are added or removed while the user pages, items shift, so the next page repeats or skips rows, and large offsets get slow on big databases. **Cursor pagination** asks for "the 20 items after this cursor", where the cursor is an opaque token for the last item seen. It is stable under inserts and fast at any depth, and it is the right choice for feeds and infinite scroll, but it cannot jump to page 17 or easily show a total.',
        'On the client, store **filters, sort and page in the URL** as search params, so that a view can be shared, bookmarked and restored with the back button, and include them in the query key so that each combination is cached separately. For infinite scroll, `useInfiniteQuery` keeps a list of pages, takes `getNextPageParam` from the last response, and exposes `fetchNextPage` and `hasNextPage`, which you trigger from an `IntersectionObserver` on a sentinel element at the end of the list. For very long lists, combine it with virtualisation so that the DOM stays small.',
        'Design for the edges. Show a skeleton on first load, a spinner at the bottom while fetching more, an explicit "No more results" state, and an inline error with Retry if a page fails, without discarding the pages already loaded. Keep a stable sort, usually by a unique field as a tie-breaker, or items will repeat between pages. Reset to the first page whenever the filters change, and cancel the previous request.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'feed.tsx',
          code: `import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

interface Page { items: Post[]; nextCursor: string | null }

function Feed({ topic }: { topic: string }) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isPending, isError } = useInfiniteQuery({
    queryKey: ['posts', { topic }],                              // each topic is cached separately
    queryFn: ({ pageParam, signal }) =>
      api<Page>('/posts?topic=' + topic + (pageParam ? '&cursor=' + pageParam : ''), { signal }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,    // undefined means: no more pages
  });

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (isPending) return <p role="status">Loading...</p>;
  if (isError) return <p role="alert">Could not load posts.</p>;
  return (
    <>
      <ul>{data.pages.flatMap((p) => p.items).map((post) => <li key={post.id}>{post.title}</li>)}</ul>
      <div ref={sentinel} />
      {isFetchingNextPage && <p role="status">Loading more...</p>}
      {!hasNextPage && <p>No more posts.</p>}
    </>
  );
}`,
        },
      ],
    },
    {
      heading: 'REST, GraphQL or typed RPC?',
      paragraphs: [
        '**REST** models resources with URLs and HTTP verbs, and it leans on HTTP features such as status codes and caching. It is simple, universal and easy to debug with `curl`. Its common frictions are **over-fetching** (a list endpoint returns fields the screen does not use), **under-fetching** (a screen needs several calls to assemble its data), and many endpoints for many views. **GraphQL** gives the client a single endpoint and a query language: the client states **exactly the fields** it needs, including related objects, in one request, against a typed schema. That suits product teams with many clients and rapidly changing screens, and generated types come with the schema.',
        'GraphQL has costs. HTTP caching mostly does not apply, so client libraries such as Apollo or urql maintain a **normalised cache**, which is powerful and complex. The server must guard against expensive queries and the N+1 problem, and it needs tooling for the schema. For a small team building one web app with its own backend, REST with a generated OpenAPI client, or a **typed RPC** layer such as tRPC, where server functions are called from the client with end-to-end types, can be simpler. In a Next.js app, Server Components and Server Actions often remove the need for a separate client API at all.',
        'Choose by constraints, not fashion. Many clients and varied data needs lean towards GraphQL. A public, cacheable, resource-oriented API leans towards REST. A single full-stack TypeScript app leans towards direct server functions or typed RPC. Whatever you pick, put a thin client layer in front of it, keep the types generated or validated, and treat errors, retries and pagination as part of the design from the start.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never retry a non-idempotent request blindly',
        body: 'If the first POST reached the server but its response was lost, a retry creates a duplicate order or payment. Retry such calls only with an idempotency key that the server honours, and prefer to show the user the current state instead of resubmitting.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN documents [HTTP status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status) and [idempotency](https://developer.mozilla.org/en-US/docs/Glossary/Idempotent). The AWS Builders\' Library article on [timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) explains the retry maths. For types see [openapi-typescript](https://openapi-ts.dev/) and [tRPC](https://trpc.io/), for GraphQL the [official learn guide](https://graphql.org/learn/), its [pagination guide](https://graphql.org/learn/pagination/) and [Apollo Client](https://www.apollographql.com/docs/react), and for infinite lists the TanStack Query [infinite queries guide](https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries).',
      ],
    },
  ],
  takeaways: [
    'Centralise requests in one typed client that classifies errors, validates data and supports cancellation and timeouts.',
    '`fetch` fulfils for 4xx and 5xx, so convert non-OK responses into errors yourself.',
    'Retry only temporary failures, with exponential backoff and jitter, and never non-idempotent calls without an idempotency key.',
    'Offset pagination is simple and jumpable; cursor pagination is stable and fast for feeds.',
    'Keep filters, sort and page in the URL and in the query key.',
    'Choose REST, GraphQL or typed RPC by constraints, and generate or validate types from the contract.',
  ],
  recall: [
    {
      prompt: 'Which HTTP statuses are reasonable to retry, and which are not?',
      answer: 'Network errors, 429, 502, 503 and 504 may be temporary. 400, 401, 403, 404 and 422 will fail the same way, so retrying them is pointless.',
    },
    {
      prompt: 'Why is retrying a plain POST dangerous?',
      answer: 'The first request may have succeeded with a lost response, so a retry could create a duplicate. Use an idempotency key the server honours.',
    },
    {
      prompt: 'What does jitter do in a retry policy?',
      answer: 'It adds a random delay so that many clients that failed together do not all retry at the same moment.',
    },
    {
      prompt: 'When is cursor pagination better than offset pagination?',
      answer: 'For feeds and infinite scroll, where items are added while paging. It stays stable and fast at any depth, but cannot jump to arbitrary pages.',
    },
  ],
  exercises: [
    {
      title: 'Harden a naive client',
      prompt:
        'The client below trusts every response, retries everything forever, has no timeout and loses the status of failures. Rewrite it so that it throws a typed `ApiError`, retries only safe temporary failures with backoff and jitter up to three times, has a timeout and cancellation, and does not retry the POST without an idempotency key. Then add cursor pagination to the list call.',
      starter: {
        lang: 'ts',
        file: 'exercise.ts',
        code: `async function request(path: string, init?: RequestInit) {
  while (true) {
    try {
      const res = await fetch(path, init);
      return await res.json();
    } catch {
      // try again
    }
  }
}

export const getOrders = () => request('/api/orders');
export const createOrder = (order: Order) =>
  request('/api/orders', { method: 'POST', body: JSON.stringify(order) });`,
      },
      hints: [
        'A 404 returns normally from fetch. What should the client do with it?',
        'Which status codes are worth retrying, and how long should you wait between attempts?',
        'What does the POST need before a retry is safe?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'exercise.ts',
          code: `class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'ApiError'; }
}
const RETRYABLE = new Set([0, 429, 502, 503, 504]);

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(10_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(path, { ...init, signal: combined });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'Network error');
  }
  if (!res.ok) throw new ApiError(res.status, 'HTTP ' + res.status);       // 4xx and 5xx become errors
  return res.json() as Promise<T>;
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 0; ; i += 1) {
    try { return await fn(); } catch (e) {
      const status = e instanceof ApiError ? e.status : -1;
      if (!RETRYABLE.has(status) || i >= attempts - 1) throw e;
      const delay = 500 * 2 ** i;
      await new Promise((r) => setTimeout(r, delay + Math.random() * delay * 0.5));   // backoff and jitter
    }
  }
}

export const getOrders = (cursor?: string, signal?: AbortSignal) =>
  withRetry(() => request<{ items: Order[]; nextCursor: string | null }>(
    '/api/orders' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), {}, signal));

export const createOrder = (order: Order) => {
  const key = crypto.randomUUID();                                          // one key for all attempts
  return withRetry(() => request<Order>('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(order),
  }));
};`,
        },
      ],
      explanation:
        'Failures become typed errors, only temporary ones are retried with spread-out delays, every call has a timeout, and the POST carries one idempotency key across its attempts so a retry cannot create a duplicate.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small API client with typed errors, retries with backoff, timeouts and cancellation, exercised against a flaky fake server, plus an infinite feed using cursor pagination.',
    minutes: 60,
    steps: [
      'Create a fake server (MSW or a tiny Express app) that returns 503 for the first two calls to a route, 429 with `Retry-After` sometimes, and slow responses. Write the `api` and `withRetry` functions and show the call succeeding after retries in the Network panel.',
      'Add an `Idempotency-Key` to a POST route on the fake server that stores keys, and prove that a retried POST creates only one record. Then remove the key and see the duplicate.',
      'Add a timeout and `AbortController` cancellation. Build a search that cancels the previous request on each keystroke, and show a timeout message when the server hangs.',
      'Build an infinite feed with `useInfiniteQuery` and an `IntersectionObserver`. Insert new items on the server while paging and compare offset and cursor behaviour, noting repeated or skipped items.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A request returns status 422 with field errors. What should the client do?',
      [
        'Show the errors and not retry',
        'Retry three times with backoff',
        'Retry until it succeeds',
        'Ignore the response body',
      ],
      0,
      'A 422 means the request is invalid, so repeating it cannot succeed. The response usually contains field errors to show to the user.',
    ),
    q(
      undefined,
      'Why add jitter to a retry delay?',
      [
        'So clients do not all retry at once',
        'To make retries faster',
        'To avoid using backoff',
        'To bypass the server timeout',
      ],
      0,
      'Without jitter, many clients that failed together retry in lockstep and overload the recovering server. A random fraction spreads the load out.',
    ),
    q(
      'Spot the bug',
      'Some customers are charged twice after a flaky connection. What is the likely cause?',
      [
        'A non-idempotent POST is retried with no key',
        'The request used HTTPS',
        'The response was parsed as JSON',
        'The timeout was set to ten seconds',
      ],
      0,
      'If the first POST reached the server and only the response was lost, the retry creates a second charge. An idempotency key lets the server return the original result.',
      `await withRetry(() => api('/payments', { method: 'POST', body: payment }));`,
    ),
    q(
      undefined,
      'Which pagination style stays stable while new items are inserted at the top of a feed?',
      ['Cursor pagination', 'Offset pagination', 'Fetching everything at once', 'Random sampling'],
      0,
      'A cursor refers to the last item seen, so inserts above it do not shift the next page. With offsets, items move and the next page repeats or skips rows.',
    ),
    q(
      'Spot the bug',
      'The browser shows an error page as if it were data, and the app crashes parsing it. What was missed?',
      [
        'Checking response.ok before using the body',
        'Setting the credentials option',
        'Using an AbortController',
        'Adding a query key',
      ],
      0,
      '`fetch` fulfils for 404 and 500 responses, so the client must test `response.ok` and throw, or the error body is treated as valid data.',
      `const res = await fetch('/api/orders');\nconst orders = await res.json();\norders.map((o) => o.id);`,
    ),
    q(
      'Which is better',
      'Many different clients need different slices of the same data, and screens change often. What fits best?',
      ['GraphQL', 'A single REST endpoint per screen', 'Server-sent events', 'localStorage'],
      0,
      'GraphQL lets each client ask for exactly the fields it needs in one request, which suits many clients with varied and changing needs.',
    ),
  ],
};
