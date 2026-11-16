import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const serverState: LessonSource = {
  id: 'data-server-state',
  title: 'Server state with TanStack Query: caching, mutations and optimistic updates',
  level: 'Advanced',
  summary:
    'Why data that lives on a server needs a different tool from local state, how query keys, staleness and the cache work, and how to change server data with mutations, invalidation and optimistic updates that roll back safely.',
  objectives: [
    'Explain why server state differs from client state and what a data library handles for you',
    'Use query keys, `staleTime` and `gcTime` to control caching, de-duplication and refetching',
    'Write mutations with invalidation, and an optimistic update with rollback',
  ],
  sections: [
    {
      heading: 'Server state is a cache of someone else\'s data',
      paragraphs: [
        'Local state, a menu being open or a draft in a field, is **owned by your app**: it exists because the user did something, and you are the only source of truth. **Server state** is different. The data lives in a database somewhere else, your app only holds a **copy**, and that copy can become wrong at any moment because another user, another tab or a background job changed the original. A page that shows server data therefore needs answers to questions that local state never raises. When is the copy too old? Should two components that need it share one request? What should the user see while it loads, or if it fails? How is the copy updated after the user changes something?',
        'Writing all of that with `useEffect` and `useState` produces long, fragile code that every screen repeats, with race conditions, missing error states and duplicate requests. A **server-state library** treats the problem as caching. **TanStack Query** (formerly React Query) is the most widely used. You describe **what** data you want with a **query key** and **how** to fetch it with a function, and the library handles loading and error states, caching, sharing requests between components, retries, refetching when the window regains focus or the network returns, and keeping everything consistent. Most "global state" in React apps turns out to be server state, so adopting such a library removes most of the need for a client store.',
        'Set it up once: create a `QueryClient` and wrap your app in a `QueryClientProvider`. In a framework with Server Components, you can fetch on the server for the first render and use a client library for the interactive parts, such as filters, pagination and mutations, so the two approaches complement each other.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'queries.tsx',
          code: `import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Todos />
    </QueryClientProvider>
  );
}

interface Todo { id: number; title: string; done: boolean }

async function fetchTodos(filter: string): Promise<Todo[]> {
  const res = await fetch('/api/todos?filter=' + encodeURIComponent(filter));
  if (!res.ok) throw new Error('HTTP ' + res.status);       // a thrown error becomes the query error
  return res.json();
}

function Todos({ filter = 'all' }: { filter?: string }) {
  const { data, isPending, isError, error, isFetching } = useQuery({
    queryKey: ['todos', { filter }],                         // identity of this data: part of the cache key
    queryFn: () => fetchTodos(filter),
    staleTime: 30_000,                                       // treat as fresh for 30 seconds
  });

  if (isPending) return <p role="status">Loading...</p>;
  if (isError) return <p role="alert">Could not load: {error.message}</p>;
  return (
    <>
      {isFetching && <p role="status">Updating...</p>}       {/* background refetch, data still shown */}
      <ul>{data.map((t) => <li key={t.id}>{t.title}</li>)}</ul>
    </>
  );
}`,
        },
      ],
    },
    {
      heading: 'Query keys, staleness and the cache',
      paragraphs: [
        'The **query key** is an array that uniquely identifies the data, such as `["todos", { filter: "open" }]`. Everything that affects the result belongs in the key, because the key **is** the cache key: two components using the same key share one cache entry and **one request**, and a change in the key, such as a different filter, is automatically a different entry. A good habit is to build keys from broad to specific, `["todos"]`, `["todos", "list", filters]`, `["todos", "detail", id]`, so that you can invalidate a whole group by a shared prefix.',
        'Two timers define how the cache behaves, and their defaults surprise people. **`staleTime`** is how long data counts as **fresh**. The default is **0**, so data is stale immediately, and a stale entry is shown from the cache at once and **refetched in the background** when a new component mounts, when the window regains focus or when the network reconnects. **`gcTime`** (called `cacheTime` in older versions) is how long **unused** data stays in memory before being garbage collected, five minutes by default. So with the defaults, you get instant navigation back to a screen, with a quiet refresh behind it. Raise `staleTime` for data that rarely changes, such as reference lists, and keep it low for data that must be fresh.',
        'Keep these ideas apart: **fresh** means "do not refetch yet", **stale** means "show it but refetch when triggered", and **inactive** means "no component is using it, start the `gcTime` countdown". The status flags map to this too. `isPending` means there is no data yet, `isFetching` means a request is in flight, which can be true while old data is shown, and `isError` means the last attempt failed. Showing a full-page spinner on `isFetching`, instead of `isPending`, is a common mistake that makes every background refresh look like a reload.',
      ],
    },
    {
      heading: 'Mutations and invalidation',
      paragraphs: [
        'Reading is a query and changing is a **mutation**. `useMutation({ mutationFn })` returns a `mutate` function and state (`isPending`, `isError`, `data`) for the change. Unlike queries, mutations do not run automatically and are not cached. After a mutation succeeds, the cached copies of the affected data are out of date, so you tell the library: **`queryClient.invalidateQueries({ queryKey: ["todos"] })`** marks every entry whose key starts with `["todos"]` as stale and refetches the ones currently on screen. This is the simplest correct pattern, and it avoids hand-writing cache edits: change on the server, invalidate, let the library refetch the truth.',
        'Invalidation means one extra round trip, and the user waits for it. For interactions where that delay feels sluggish, such as ticking a checkbox, use an **optimistic update**: show the expected result **immediately**, send the request, and **roll back** if it fails. The classic recipe has four steps in the mutation options. In `onMutate`, cancel in-flight queries for the key so that they cannot overwrite your change, save the previous data and write the optimistic data into the cache with `setQueryData`. In `onError`, restore the saved data. In `onSettled`, invalidate the query so that the cache ends up matching the server whether the call succeeded or failed.',
        'Use optimism for **low-risk, high-confidence** changes, where failure is rare and easy to explain. Do not use it for payments or irreversible actions, where showing success before it is true is harmful. Always show a message when a rollback happens, because data silently reverting is confusing.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'mutations.tsx',
          code: `import { useMutation, useQueryClient } from '@tanstack/react-query';

function useToggleTodo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (todo: Todo) =>
      fetch('/api/todos/' + todo.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: !todo.done }),
      }).then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); }),

    onMutate: async (todo) => {
      await queryClient.cancelQueries({ queryKey: ['todos'] });          // stop refetches from overwriting us
      const previous = queryClient.getQueryData<Todo[]>(['todos', { filter: 'all' }]);
      queryClient.setQueryData<Todo[]>(['todos', { filter: 'all' }], (old = []) =>
        old.map((t) => (t.id === todo.id ? { ...t, done: !t.done } : t)),   // show the result now
      );
      return { previous };                                               // available as context below
    },
    onError: (_error, _todo, context) => {
      queryClient.setQueryData(['todos', { filter: 'all' }], context?.previous);   // roll back
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['todos'] });            // always end in sync with the server
    },
  });
}`,
        },
      ],
      walkthrough: {
        title: 'An optimistic checkbox, including the failure',
        steps: [
          'The user ticks a todo. `mutate(todo)` starts, and `onMutate` runs before any network request is sent.',
          '`onMutate` cancels any in-flight refetch of the todos, so an older response cannot arrive later and undo the change.',
          'It saves the current list as `previous`, then writes a copy with that todo marked done into the cache. The checkbox updates instantly.',
          'The PATCH request is sent. Suppose the server answers with an error.',
          '`onError` receives the saved `previous` from the returned context and writes it back, so the checkbox unticks. You also show a message.',
          '`onSettled` runs either way and invalidates the todos, so the cache refetches the server truth and ends up consistent.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Put the key in one place',
        body: 'Build query keys with small helper functions or a `queryOptions` object per resource, such as `todoKeys.list(filter)`. A typo in a key creates a separate cache entry, so invalidation silently misses it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The TanStack Query docs explain [queries](https://tanstack.com/query/latest/docs/framework/react/guides/queries), [query keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys), [important defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults), [caching](https://tanstack.com/query/latest/docs/framework/react/guides/caching), [mutations](https://tanstack.com/query/latest/docs/framework/react/guides/mutations), [invalidation](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation) and [optimistic updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates). TkDodo\'s [Practical React Query](https://tkdodo.eu/blog/practical-react-query) series is the best set of real-world advice.',
      ],
    },
  ],
  takeaways: [
    'Server state is a cache of data owned elsewhere, and it needs caching, sharing and invalidation, which a data library provides.',
    'The query key is the cache key: include everything that affects the result, and build keys from broad to specific.',
    '`staleTime` (default 0) says how long data is fresh; `gcTime` (default five minutes) says how long unused data is kept.',
    '`isPending` means no data yet; `isFetching` means a request is in flight, possibly with old data shown.',
    'After a mutation, invalidate the affected keys and let the library refetch.',
    'Optimistic updates cancel, snapshot, write, roll back on error and invalidate on settle.',
  ],
  recall: [
    {
      prompt: 'Why is server state different from local state?',
      answer: 'The app holds only a copy of data owned elsewhere, which can go stale at any time, so it needs caching, request sharing, refetching and invalidation.',
    },
    {
      prompt: 'What is the difference between `staleTime` and `gcTime`?',
      answer: '`staleTime` is how long data counts as fresh before background refetching is allowed. `gcTime` is how long unused data stays in memory before being removed.',
    },
    {
      prompt: 'What is the difference between `isPending` and `isFetching`?',
      answer: '`isPending` means there is no data yet. `isFetching` means a request is running, and it can be true while cached data is already on screen.',
    },
    {
      prompt: 'What are the steps of an optimistic update?',
      answer: 'In `onMutate`, cancel queries, snapshot the data and write the optimistic value. In `onError`, restore the snapshot. In `onSettled`, invalidate to sync with the server.',
    },
  ],
  exercises: [
    {
      title: 'Convert an effect-based list to a query with a mutation',
      prompt:
        'Rewrite the component below with TanStack Query. Give the query a sensible key and a `staleTime`, show loading and error states correctly, and add a mutation that deletes a todo, invalidating the list afterwards. Then make the delete optimistic with rollback. Say what changes if two components display the same list.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Todos() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/todos').then((r) => r.json()).then((d) => { setTodos(d); setLoading(false); });
  }, []);

  function remove(id: number) {
    fetch('/api/todos/' + id, { method: 'DELETE' });
    setTodos(todos.filter((t) => t.id !== id));
  }

  if (loading) return <p>Loading...</p>;
  return <ul>{todos.map((t) => <li key={t.id}>{t.title} <button onClick={() => remove(t.id)}>x</button></li>)}</ul>;
}`,
      },
      hints: [
        'The key should identify the list, for example ["todos"].',
        'Use isPending for the first load and isError for failures. Throw when the response is not ok.',
        'The optimistic delete needs onMutate, onError and onSettled.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

async function getTodos(): Promise<Todo[]> {
  const res = await fetch('/api/todos');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function Todos() {
  const queryClient = useQueryClient();
  const { data, isPending, isError } = useQuery({ queryKey: ['todos'], queryFn: getTodos, staleTime: 30_000 });

  const remove = useMutation({
    mutationFn: (id: number) =>
      fetch('/api/todos/' + id, { method: 'DELETE' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['todos'] });
      const previous = queryClient.getQueryData<Todo[]>(['todos']);
      queryClient.setQueryData<Todo[]>(['todos'], (old = []) => old.filter((t) => t.id !== id));
      return { previous };
    },
    onError: (_e, _id, context) => queryClient.setQueryData(['todos'], context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['todos'] }),
  });

  if (isPending) return <p role="status">Loading...</p>;
  if (isError) return <p role="alert">Could not load your todos.</p>;
  return (
    <ul>
      {data.map((t) => (
        <li key={t.id}>{t.title} <button type="button" onClick={() => remove.mutate(t.id)}>Delete</button></li>
      ))}
    </ul>
  );
}
// With two components using ['todos'] the cache entry and the request are shared, and an optimistic
// delete or an invalidation updates both at once, which the effect version could not do.`,
        },
      ],
      explanation:
        'The key makes the data shareable, `isPending` and `isError` replace the loading flag, and the mutation with the four optimistic steps removes the item immediately and restores it if the call fails.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A todo or notes app on TanStack Query with a fake API that has delay and random failures, showing caching, background refetch, invalidation, and an optimistic update with a visible rollback.',
    minutes: 60,
    steps: [
      'Build a small fake API (for example with MSW or a local server) that adds 800 ms of delay and fails about one in four writes. Fetch a todo list with `useQuery`, with loading and error states and `staleTime` of 30 seconds.',
      'Open the same list in two components and confirm in the Network panel that only one request is made. Navigate away and back and note the instant render followed by a background refetch.',
      'Add create and toggle mutations that invalidate the list. Then make toggling optimistic with rollback, and show a message when it rolls back after a failure.',
      'Install the TanStack Query DevTools, and watch entries move between fresh, stale and inactive. Change `staleTime` and `gcTime` and write down what changed in behaviour.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two components call `useQuery` with the same query key. What happens?',
      [
        'They share one entry and one request',
        'Each component makes its own network request',
        'The second component throws a duplicate key error',
        'Only the first component ever renders the data',
      ],
      0,
      'The key identifies the cache entry, so concurrent consumers are served by a single request and see the same data.',
    ),
    q(
      undefined,
      'What does the default `staleTime` of 0 mean?',
      [
        'Data is stale at once, refetched on triggers',
        'Data is never stored in the cache at all',
        'Data is deleted from memory straight away',
        'Data is treated as fresh for as long as it lives',
      ],
      0,
      'Cached data is shown straight away but counts as stale, so it is refetched in the background when a component mounts, the window refocuses or the network reconnects.',
    ),
    q(
      'Spot the bug',
      'Every background refresh makes the whole page show a spinner. What is wrong?',
      [
        'The spinner follows isFetching, not isPending',
        'The query key is much too short to be unique',
        'The staleTime option has been set far too high',
        'The query function is declared with async await',
      ],
      0,
      '`isFetching` is true during any request, including background refetches with data on screen. Use `isPending` for the first load only, and a subtle indicator for `isFetching`.',
      `if (isFetching) return <FullPageSpinner />;\nreturn <List items={data} />;`,
    ),
    q(
      undefined,
      'After a successful mutation, what is the simplest correct way to update the list?',
      [
        'Invalidate the queries for that key',
        'Reload the whole page',
        'Edit the cache by hand always',
        'Increase gcTime',
      ],
      0,
      'Invalidation marks the cached data stale and refetches what is on screen, so the cache reflects the server without hand-written updates.',
    ),
    q(
      'Spot the bug',
      'An optimistic checkbox sometimes flips back to its old value a moment after you click it, even though the save succeeded. What was likely missed?',
      [
        'Cancelling in-flight queries in onMutate',
        'Using isPending anywhere',
        'A longer gcTime for the query',
        'A second query key',
      ],
      0,
      'An older refetch can finish after the optimistic write and overwrite it with stale data. Cancelling queries in `onMutate` prevents that race.',
      `onMutate: async (todo) => {\n  const previous = queryClient.getQueryData(['todos']);\n  queryClient.setQueryData(['todos'], (old = []) => old.map(/* flip done */));\n  return { previous };\n},`,
    ),
    q(
      'Which is better',
      'A payment confirmation must never show success before the server agrees. What should the mutation do?',
      [
        'Wait for the server, then invalidate',
        'Update the cache optimistically',
        'Show success and retry quietly',
        'Skip the error state',
      ],
      0,
      'Optimistic updates suit low-risk changes. For payments, the interface must reflect the server result, so wait and then refresh the data.',
    ),
  ],
};
