import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const testNetworkMsw: LessonSource = {
  id: 'test-network-msw',
  title: 'Testing the network boundary with Mock Service Worker',
  level: 'Advanced',
  summary:
    'Why you should fake the network, not `fetch`, how Mock Service Worker intercepts real requests, how to test loading, error, slow and racing responses, and how to keep fake handlers honest.',
  objectives: [
    'Set up MSW in Vitest with handlers, per-test overrides and a strict unhandled-request policy',
    'Test loading, error, empty, slow and out-of-order responses at the network boundary',
    'Capture request bodies and avoid drift between fake handlers and the real API',
  ],
  sections: [
    {
      heading: 'Fake the network, not fetch',
      paragraphs: [
        'Components fetch data, and tests need to control what comes back. The tempting approach is to **mock `fetch`** (or your API module) with `vi.mock`, returning canned values. It works, but it removes a lot from the test: the URL, the method, the headers, JSON parsing and your error handling are no longer exercised, and the mock is tightly bound to how the code happens to call the network. Change `fetch` to `axios`, or add a query parameter, and every test breaks even though behaviour is unchanged.',
        '**Mock Service Worker (MSW)** fakes at a **lower, more honest level**: it intercepts the actual HTTP requests your code makes and answers them with responses you define, so your real `fetch` calls, the query client, the parsing and the error handling all run for real. The tests describe the **server behaviour**, "GET /api/todos returns two items", which is stable, while the code that talks to it is free to change. In Node, MSW patches the request layer, in the browser it uses a Service Worker, and the **same handlers** can serve unit tests, Storybook and local development with no backend.',
        'The result sits well with the earlier lessons. Component tests with Testing Library plus MSW are integration tests that cover the component, its data fetching, its loading and error states and its caching, with only the network replaced. That is the highest-value layer of the testing trophy.',
      ],
    },
    {
      heading: 'Handlers, the server and per-test overrides',
      paragraphs: [
        'You define **handlers** for each endpoint with `http.get`, `http.post` and friends, returning `HttpResponse.json(...)`. A **default set** describes the happy path that most tests need. In Node you create the server with `setupServer(...handlers)` and manage its lifecycle in a setup file: `beforeAll` starts it with **`onUnhandledRequest: "error"`**, which fails any test that makes a request you did not define (so a forgotten endpoint is caught at once and tests never hit the real network), `afterEach` calls **`server.resetHandlers()`** so that a test\'s overrides do not leak, and `afterAll` closes it.',
        'Each test can **override** the defaults with `server.use(...)` to create the situation it needs: a 500 for an error test, an empty array for an empty state, a delayed response for a loading state. Because overrides are reset after each test, tests stay independent. Handlers can also **inspect the request**: read the JSON body or the query string, return different data for different inputs, and record what was sent, so you can assert that a form posted the right payload.',
        'Keep handlers close to the real contract. If the API has typed responses, import the same types, or better, **generate** handlers or types from the OpenAPI description, so that a server change shows up as a compile error. A fake that quietly diverges from the real API gives tests that pass against a lie, which is the main risk of any mocking.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'src/test/server.ts',
          code: `import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';

export const handlers = [
  http.get('/api/todos', () =>
    HttpResponse.json([
      { id: 1, title: 'Buy milk', done: false },
      { id: 2, title: 'Write tests', done: true },
    ]),
  ),
  http.post('/api/todos', async ({ request }) => {
    const body = (await request.json()) as { title: string };
    return HttpResponse.json({ id: 3, title: body.title, done: false }, { status: 201 });
  }),
];

export const server = setupServer(...handlers);

// src/test/setup.ts
import { afterAll, afterEach, beforeAll } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { server } from './server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));   // unknown requests fail the test
afterEach(() => server.resetHandlers());                           // overrides do not leak
afterAll(() => server.close());`,
        },
      ],
    },
    {
      heading: 'Testing the states users actually meet',
      paragraphs: [
        'Real interfaces have more states than "it loaded", and each one is a place where bugs live and where the network lets you create the condition cheaply. Test the **loading** state with a response that never resolves or that waits with `await delay("infinite")`, and assert that the skeleton or spinner is present. Test **errors** with `HttpResponse.json({ message: "..." }, { status: 500 })` and a network failure with `HttpResponse.error()`, and assert that a clear, accessible message and a retry control appear. Test the **empty** state with an empty array, **validation errors** with a 422 and field messages, and **authentication expiry** with a 401 and check that the user is sent to sign in.',
        'The harder and more valuable cases are about **timing**. A **race condition** test makes the first of two requests slow and the second fast, then asserts that the screen shows the result of the **latest** action, which proves your cancellation or ignore logic works. A **double submit** test clicks twice and asserts that only one POST was sent, by counting calls in the handler. An **optimistic update** test makes the POST fail and asserts that the UI rolled back and showed a message. These are the bugs users hit and manual testing rarely reproduces.',
        'Mind the **client library** in tests. TanStack Query keeps a cache and retries failed queries by default, so a test that expects an error would wait through retries and may see stale data from another test. Create a **fresh QueryClient per test** with `retry: false`, as the custom render in the previous lesson does. And always assert on what the user sees (text, roles, enabled state), using `findBy` for anything that arrives asynchronously.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Todos.test.tsx',
          code: `import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { expect, it } from 'vitest';
import { server } from '../test/server';
import { renderWithProviders } from '../test/utils';
import { Todos } from './Todos';

it('shows the list from the API', async () => {
  renderWithProviders(<Todos />);
  expect(await screen.findByText('Buy milk')).toBeInTheDocument();
});

it('shows an accessible error and lets the user retry', async () => {
  server.use(http.get('/api/todos', () => HttpResponse.json({ message: 'Boom' }, { status: 500 })));
  const user = userEvent.setup();
  renderWithProviders(<Todos />);

  expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i);

  server.use(http.get('/api/todos', () => HttpResponse.json([{ id: 1, title: 'Back again', done: false }])));
  await user.click(screen.getByRole('button', { name: /try again/i }));
  expect(await screen.findByText('Back again')).toBeInTheDocument();
});

it('sends exactly one request on a double click', async () => {
  let posts = 0;
  server.use(http.post('/api/todos', async () => { posts += 1; await delay(50); return HttpResponse.json({ id: 9, title: 'x', done: false }); }));
  const user = userEvent.setup();
  renderWithProviders(<Todos />);

  await user.type(await screen.findByLabelText(/new todo/i), 'Walk');
  const add = screen.getByRole('button', { name: /add/i });
  await user.dblClick(add);

  expect(await screen.findByText('Walk')).toBeInTheDocument();
  expect(posts).toBe(1);
});`,
        },
      ],
      walkthrough: {
        title: 'Proving a search shows only the latest results',
        steps: [
          'The component searches as you type and is supposed to ignore stale responses. You write a test to prove it.',
          'You add a handler that answers the query `a` after 300 ms with "Alpha" and the query `ab` after 20 ms with "Albatross".',
          'The test types "a", then "b", producing two requests, so the slow one is sent first and the fast one second.',
          'The fast response arrives and the screen shows "Albatross". The slow response arrives later, with the stale result "Alpha".',
          'The test waits long enough and asserts that "Albatross" is still shown and "Alpha" never appears.',
          'If the component lacked cancellation, "Alpha" would overwrite the newer result and the test would fail, which is exactly the bug it guards against.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A fake that drifts is a lie',
        body: 'Handlers that no longer match the real API let tests pass while production breaks. Share types with the server, generate from the OpenAPI description, and run a few end-to-end tests against the real backend to catch contract drift.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [MSW documentation](https://mswjs.io/docs/) covers [intercepting requests](https://mswjs.io/docs/http/intercepting-requests/), the [Node integration](https://mswjs.io/docs/integrations/node), [`setupServer`](https://mswjs.io/docs/api/setup-server) and [network behaviour overrides](https://mswjs.io/docs/best-practices/network-behavior-overrides). The TanStack Query guide to [testing](https://tanstack.com/query/latest/docs/framework/react/guides/testing) explains fresh clients and retries, and the [openapi-typescript](https://openapi-ts.dev/) tool helps keep types and handlers in step with the contract.',
      ],
    },
  ],
  takeaways: [
    'Fake the network with MSW, not `fetch`, so real request, parsing and error code is exercised.',
    'Define happy-path handlers, start the server with `onUnhandledRequest: "error"` and reset handlers after each test.',
    'Override handlers per test with `server.use` to create loading, error, empty and slow situations.',
    'Test race conditions, double submits and optimistic rollback, which manual testing rarely reproduces.',
    'Use a fresh query client with retries off in every test.',
    'Keep handlers aligned with the real contract by sharing or generating types.',
  ],
  recall: [
    {
      prompt: 'Why is MSW preferable to mocking `fetch` directly?',
      answer: 'It intercepts real requests, so the actual fetch code, parsing and error handling run, and tests describe server behaviour instead of how the code calls the network.',
    },
    {
      prompt: 'What does `onUnhandledRequest: "error"` do?',
      answer: 'It fails any test that makes a request with no matching handler, so forgotten endpoints are caught and tests never touch the real network.',
    },
    {
      prompt: 'Why call `server.resetHandlers()` after each test?',
      answer: 'It removes per-test overrides, so one test\'s fake responses cannot leak into the next and tests stay independent.',
    },
    {
      prompt: 'How do you test that stale responses are ignored?',
      answer: 'Make an earlier request slow and a later one fast, then assert that the screen shows the later result and never the stale one.',
    },
  ],
  exercises: [
    {
      title: 'Test the unhappy paths of a search box',
      prompt:
        'A `Search` component calls GET `/api/search?q=` as the user types, shows "Searching..." while loading, results as a list, "No results" for an empty array, and an alert on failure. Write MSW handlers and tests for: results, empty, server error, a slow first request that must not overwrite a faster second one, and that the request carries the typed query. Then say what `onUnhandledRequest: "error"` protects against.',
      starter: {
        lang: 'tsx',
        file: 'exercise.test.tsx',
        code: `// default handler in server.ts: GET /api/search returns { results: ['Alpha', 'Beta'] }

describe('Search', () => {
  // your tests here
});`,
      },
      hints: [
        'Override the handler per test with server.use, reading the q query parameter from the request URL.',
        'For the race, delay the response for q=a longer than the one for q=ab.',
        'Capture the query inside the handler to assert what was requested.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.test.tsx',
          code: `import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/server';
import { renderWithProviders } from '../test/utils';
import { Search } from './Search';

describe('Search', () => {
  it('shows results', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Search />);
    await user.type(screen.getByRole('searchbox'), 'al');
    expect(await screen.findByText('Alpha')).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    server.use(http.get('/api/search', () => HttpResponse.json({ results: [] })));
    const user = userEvent.setup();
    renderWithProviders(<Search />);
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByText(/no results/i)).toBeInTheDocument();
  });

  it('shows an alert on a server error', async () => {
    server.use(http.get('/api/search', () => HttpResponse.json({}, { status: 500 })));
    const user = userEvent.setup();
    renderWithProviders(<Search />);
    await user.type(screen.getByRole('searchbox'), 'al');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('ignores a slow earlier response', async () => {
    server.use(http.get('/api/search', async ({ request }) => {
      const q = new URL(request.url).searchParams.get('q');
      if (q === 'a') { await delay(300); return HttpResponse.json({ results: ['Alpha'] }); }
      return HttpResponse.json({ results: ['Albatross'] });
    }));
    const user = userEvent.setup();
    renderWithProviders(<Search />);
    await user.type(screen.getByRole('searchbox'), 'ab');
    expect(await screen.findByText('Albatross')).toBeInTheDocument();
    await delay(400);
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
  });

  it('sends the typed query', async () => {
    const seen: string[] = [];
    server.use(http.get('/api/search', ({ request }) => {
      seen.push(new URL(request.url).searchParams.get('q') ?? '');
      return HttpResponse.json({ results: [] });
    }));
    const user = userEvent.setup();
    renderWithProviders(<Search />);
    await user.type(screen.getByRole('searchbox'), 'hat');
    await screen.findByText(/no results/i);
    expect(seen.at(-1)).toBe('hat');
  });
});
// onUnhandledRequest: 'error' fails any test that calls an endpoint nobody defined, so a typo in a URL, a new
// request or a missing handler is noticed immediately and the test never reaches the real network.`,
        },
      ],
      explanation:
        'Each situation is created by a handler, assertions look at what the user sees, the race test proves stale results are ignored, and the strict unhandled-request setting guards against silent real network calls.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A data-driven component tested with MSW for happy, empty, error, slow and racing responses, with the same handlers reused in the browser during development.',
    minutes: 65,
    steps: [
      'Install MSW and Testing Library, create `server.ts`, `handlers.ts` and the setup file with the strict unhandled-request policy. Write a first test that loads a list.',
      'Add tests for loading, empty, 500, network error (`HttpResponse.error()`) and 401. For each one, assert on role-based, user-visible outcomes.',
      'Write a race-condition test and a double-submit test that counts POSTs. Remove the cancellation logic from the component on purpose and watch the race test fail.',
      'Run the same handlers in the browser with `setupWorker` in development, so you can build the UI without a backend, and write down how you would detect handler drift from the real API.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the main advantage of MSW over mocking fetch with vi.mock?',
      [
        'Real request and error handling code still runs',
        'It removes the need for any network code',
        'It makes tests slower on purpose',
        'It only works with one HTTP library',
      ],
      0,
      'MSW intercepts actual requests, so URL building, parsing and error handling are exercised, and tests do not break when you change how the code calls the network.',
    ),
    q(
      undefined,
      'What should `afterEach` do with the MSW server?',
      [
        'Reset handlers so overrides do not leak',
        'Close the server permanently',
        'Delete all default handlers',
        'Start listening again',
      ],
      0,
      '`resetHandlers` removes per-test overrides and restores the defaults, keeping each test independent of the ones before it.',
    ),
    q(
      'Spot the bug',
      'A test passes locally but quietly calls the real backend in CI. What setting would have caught it?',
      [
        'onUnhandledRequest set to error',
        'A longer test timeout',
        'The jsdom environment',
        'The strict mode flag in React',
      ],
      0,
      'With the strict policy, a request that has no handler fails the test immediately, instead of leaking out to a real server.',
      `beforeAll(() => server.listen());   // default: unmatched requests pass through`,
    ),
    q(
      undefined,
      'How can you create a loading state in a test?',
      [
        'Respond after a long delay or never',
        'Remove the component from the page',
        'Skip the render call',
        'Set the CSS to display none',
      ],
      0,
      'A response that is delayed or never resolves keeps the request pending, so the component stays in its loading state while you assert on the spinner.',
    ),
    q(
      'Spot the bug',
      'Tests that expect an error wait a long time and sometimes show data from another test. What is the likely cause?',
      [
        'A shared query client that retries and caches',
        'The use of async functions in tests',
        'A handler returning JSON',
        'The test file name ending in tsx',
      ],
      0,
      'TanStack Query retries failures and caches results by default. Use a fresh client per test with retries off so that failures are immediate and isolated.',
      `const queryClient = new QueryClient();   // created once, shared by every test`,
    ),
    q(
      'Which is better',
      'You want to prove that two quick clicks send only one POST. What do you do?',
      [
        'Count requests in the handler and assert it',
        'Check that the button element has a class name',
        'Mock the internal state of the component itself',
        'Take a full snapshot of the rendered page tree',
      ],
      0,
      'A counter in the handler observes what the network actually received, which is the behaviour that matters, with no dependence on implementation details.',
    ),
  ],
};
