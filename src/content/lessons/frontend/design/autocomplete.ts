import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designAutocomplete: LessonSource = {
  id: 'design-autocomplete',
  title: 'Design an autocomplete: latency, races, caching and the combobox pattern',
  level: 'Advanced',
  summary:
    'A worked design of a type-ahead search: when to debounce and cancel, how to cache by prefix, how to avoid showing stale suggestions, how to support IME input and the keyboard, and how to expose it correctly to assistive technology.',
  objectives: [
    'Specify the requirements and architecture of an autocomplete, including the choice of local or remote search',
    'Combine debouncing, cancellation, stale-response protection and prefix caching',
    'Implement keyboard behaviour, IME handling and the ARIA combobox pattern',
  ],
  sections: [
    {
      heading: 'Requirements and architecture',
      paragraphs: [
        '**Functional**: as the user types, show a short list of suggestions matching the text, let them move through it with the keyboard or pointer, fill the input or navigate when one is chosen, and optionally show recent searches when the field is focused and empty. **Non-functional** requirements drive the design. It must feel **instant**: a suggestion list that lags behind typing is worse than none. It must be correct under **fast typing and slow networks**, so that results for "ca" never replace the results for "cat". It must work with **keyboard and screen readers**, with **IME composition** for languages such as Chinese, Japanese and Korean, on phones, and with right-to-left text. And it must be cheap to run, since every keystroke could become a request.',
        'The first architectural choice is **where the matching happens**. For a **small, fixed dataset** (a few thousand countries or commands), load it once and **filter on the client**: no network, instant results, and offline works. For a **large or changing dataset** (millions of products, users or places), the **server** must rank and return suggestions, so the client sends a debounced request. A hybrid is common: request the results for a short prefix once, then **narrow them locally** as the user types more characters, and fetch again only when the prefix changes in a way the cached set cannot answer.',
        'The component structure is small: an `Autocomplete` that owns the text, the suggestion list and the highlighted index, with an input, a popup list and an optional status region. Keep the **fetching logic in a hook** (`useSuggestions(query)`) separate from the **UI** so that each can be tested alone. The query text is **client state**, the suggestions are a **cache keyed by query**, and the chosen value is reported to the parent through a callback.',
      ],
    },
    {
      heading: 'Data model and interface',
      paragraphs: [
        'A **suggestion** is an object with a stable `id`, a `label`, an optional `type` (product, category, recent) and, if the server provides it, **match ranges** for highlighting, so that you do not guess in the browser. The client keeps a **cache** from normalised query (lower-cased, trimmed) to results, with a size cap and an expiry, plus a short list of **recent searches** in local storage. Store only what is needed, and remember that recent searches are personal data: let users clear them, and do not sync them without consent.',
        'The **server API** is `GET /suggest?q=ca&limit=8`, returning `{ query, items: [...] }`. Echoing the **query** in the response makes stale-response detection trivial. Support **cancellation** (the server can stop work when the connection is aborted), a hard `limit`, and cache headers (`Cache-Control: public, max-age=60`) so that popular prefixes are answered by a CDN. The **component API** is: `value`, `onChange`, `onSelect(item)`, `fetchSuggestions` (so that the data source is pluggable), `renderItem` (to customise rows), `minChars` and `debounceMs`. Cover the states: idle, loading, results, empty ("No results for ..."), and error with a retry, and make the component usable controlled or uncontrolled.',
        'Make the **text** and the **selection** separate ideas. Typing changes the query and refreshes suggestions. Moving through the list with arrows highlights an option, which may preview it in the input, but does not change the query used for searching. Pressing Enter on a highlighted option selects it, and Enter on free text submits the search. Confusing the two causes the common bug where arrowing down re-triggers a fetch for the highlighted text.',
      ],
    },
    {
      heading: 'Optimisations: latency, races and caching',
      paragraphs: [
        '**Debounce** the fetch, waiting 150 to 300 milliseconds after the last keystroke, so that typing "javascript" sends one request, not ten. Choose the delay by experiment: too short wastes requests, too long feels laggy. **Require a minimum length** (often 2 characters) for large datasets. **Cancel** the previous request with an `AbortController` when a new one starts, which saves bandwidth and server work. Even with cancellation, **ignore stale results**: when a response arrives, compare its `query` with the current one and discard it if they differ, because a cancelled request can still resolve and responses can arrive out of order.',
        '**Cache by prefix.** Keep results for each query you have already made, so that backspacing to "ca" shows its suggestions instantly, with no request. Go further with **prefix reuse**: if the server returned the **complete** set for "ca" (fewer results than the limit), then the results for "cat" are a subset, and you can filter locally without a request. Be careful: this is valid only if the set is complete and the ranking is a pure filter. **Prefetch** suggestions for the most common prefixes, and show **recent or popular searches** immediately when the field gains focus, before any typing.',
        'Treat **IME composition** carefully. While a user composes a character sequence in an IME, the input fires events with the **partial** text. Searching on every partial character gives garbage suggestions and flicker. Listen to `compositionstart` and `compositionend`, and **pause searching while `isComposing` is true**, then search once with the final text. Also **escape** the highlighted label (render the matched part as a text node in a `mark` element and never inject HTML), cap the list height and scroll it, and avoid layout shift by reserving the popup in an overlay positioned under the input, not pushing the page.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'useSuggestions.ts',
          code: `import { useEffect, useRef, useState } from 'react';

interface Suggestion { id: string; label: string }
type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; items: Suggestion[] }
  | { status: 'error' };

export function useSuggestions(query: string, { minChars = 2, debounceMs = 200, composing = false } = {}) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const cache = useRef(new Map<string, Suggestion[]>());           // normalised query -> results

  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (composing || q.length < minChars) { setState({ status: 'idle' }); return; }   // wait for IME, short input

    const cached = cache.current.get(q);
    if (cached) { setState({ status: 'ready', items: cached }); return; }              // instant, no request

    setState({ status: 'loading' });
    const controller = new AbortController();
    const timer = setTimeout(async () => {                                              // debounce
      try {
        const res = await fetch('/api/suggest?q=' + encodeURIComponent(q) + '&limit=8', { signal: controller.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = (await res.json()) as { query: string; items: Suggestion[] };
        if (data.query.toLowerCase() !== q) return;                                      // stale response: ignore
        cache.current.set(q, data.items);
        setState({ status: 'ready', items: data.items });
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setState({ status: 'error' });
      }
    }, debounceMs);

    return () => { clearTimeout(timer); controller.abort(); };                           // a newer keystroke cancels this one
  }, [query, minChars, debounceMs, composing]);

  return state;
}`,
        },
      ],
      walkthrough: {
        title: 'Typing "cat" quickly on a slow network',
        steps: [
          'The user types "c". It is below `minChars`, so nothing is fetched and the state stays idle, which avoids a request for a useless one-letter query.',
          'They type "a" and then "t" within 100 ms. Each keystroke clears the pending debounce timer and aborts any request, so no request has been sent yet for "ca".',
          'They pause. After 200 ms the timer fires and a single request goes out for "cat", while the list shows a loading state, not stale data for another word.',
          'Meanwhile they notice a typo and backspace to "ca" before the answer arrives. The effect cleanup aborts the "cat" request, and "ca" results are fetched or served from the cache.',
          'If the "cat" response had still arrived late, its echoed `query` ("cat") would not match the current "ca", so it is ignored and cannot overwrite the right suggestions.',
          'Typing "cat" again later is served from the cache instantly, with no network request at all.',
        ],
      },
    },
    {
      heading: 'Keyboard, ARIA and trade-offs',
      paragraphs: [
        'An autocomplete is the **combobox** pattern, and its accessibility must be built in. The input has **`role="combobox"`**, **`aria-expanded`** (true when the list is shown), **`aria-controls`** pointing to the list, **`aria-autocomplete="list"`**, and **`aria-activedescendant`** set to the id of the highlighted option. The popup is `role="listbox"` and each row `role="option"` with an id and `aria-selected` on the highlighted one. **DOM focus stays in the input** the whole time, and `aria-activedescendant` tells the screen reader which option is current, so the user can keep typing while arrowing through the list.',
        'The **keyboard contract** is: **Down arrow** opens the list and moves down, **Up arrow** moves up, **Enter** selects the highlighted option (or submits the text if none is highlighted), **Escape** closes the list (and clears the text on a second press), **Home and End** move within the text, and **Tab** moves on, optionally accepting the highlighted option. Announce changes: a visually hidden `role="status"` live region that says "5 suggestions available" (or "No results") after each update, but not on every keystroke. Make the touch targets large enough, and ensure the list is not hidden by the on-screen keyboard.',
        'Finally, state the **trade-offs**. Local filtering is instant and offline but limited to small data. Server suggestions scale but need debouncing, cancellation and caching, and add latency. A longer debounce saves requests but feels slower. Prefix reuse saves round trips but is only valid for complete, filter-like result sets. Building the combobox yourself gives control but is error-prone, so most teams use a **headless library** (React Aria, Downshift, Radix) that handles the keyboard and ARIA, and style it themselves. Observe the feature: measure suggestion latency, the click-through rate of suggestions, the zero-result rate and errors, since they show whether the ranking and the speed serve users.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Combobox.tsx',
          code: `function Combobox({ items, onSelect }: { items: Suggestion[]; onSelect: (s: Suggestion) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && open && active >= 0) { e.preventDefault(); onSelect(items[active]); setOpen(false); }
    else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div>
      <label htmlFor={listId + '-input'}>Search</label>
      <input
        id={listId + '-input'}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}   // focus stays in the input
        value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul id={listId} role="listbox">
          {items.map((item, i) => (
            <li key={item.id} id={listId + '-' + i} role="option" aria-selected={i === active} onMouseDown={() => onSelect(item)}>
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">{open ? items.length + ' suggestions available' : ''}</p>
    </div>
  );
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Echo the query in the response',
        body: 'Having the server return the query it answered makes stale-response detection a one-line comparison, and also helps debug out-of-order results in logs and traces.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The ARIA Authoring Practices describe the [combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) and a worked [list autocomplete example](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/). MDN documents [`aria-activedescendant`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-activedescendant) and the [`compositionstart` event](https://developer.mozilla.org/en-US/docs/Web/API/Element/compositionstart_event) used for IME input. Compare with the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook) autocomplete case, and use a headless library such as [Headless UI](https://headlessui.com/) for production.',
      ],
    },
  ],
  takeaways: [
    'Filter locally for small datasets; use the server for large ones, with a hybrid of prefix fetch and local narrowing.',
    'Debounce, cancel previous requests, and ignore stale responses by comparing the echoed query.',
    'Cache results by normalised query, and reuse a complete prefix set to answer longer queries locally.',
    'Pause searching during IME composition and search once with the final text.',
    'Use the combobox pattern: focus stays in the input and aria-activedescendant marks the current option.',
    'Keep the hook and the UI separate, announce result counts politely, and prefer a headless library in production.',
  ],
  recall: [
    {
      prompt: 'Why do you need both cancellation and a stale-response check?',
      answer: 'A cancelled request may still resolve, and responses can arrive out of order, so comparing the response\'s query with the current one guarantees that only the latest results are shown.',
    },
    {
      prompt: 'When can results for "cat" be derived from the cached results for "ca"?',
      answer: 'When the server returned the complete set for "ca" (fewer than the limit) and ranking is a pure filter, so "cat" results are a subset that can be filtered locally.',
    },
    {
      prompt: 'Why handle IME composition events?',
      answer: 'Partial composed text would trigger searches for garbage input and flicker, so searching should wait until composition ends.',
    },
    {
      prompt: 'What does aria-activedescendant do in a combobox?',
      answer: 'It tells assistive technology which option is current while DOM focus stays in the input, so the user can keep typing and navigating.',
    },
  ],
  exercises: [
    {
      title: 'Fix a naive autocomplete',
      prompt:
        'The component below fires a request on every keystroke and shows whatever returns last. It also breaks in Japanese, ignores the keyboard and is invisible to screen readers. List at least eight problems and write the improved design: debounce and abort, stale protection, a cache, IME handling, ARIA roles and the keyboard contract.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `function Search() {
  const [text, setText] = useState('');
  const [results, setResults] = useState<string[]>([]);
  return (
    <div>
      <input value={text} onChange={async (e) => {
        setText(e.target.value);
        const res = await fetch('/api/suggest?q=' + e.target.value);
        setResults(await res.json());
      }} />
      <div>
        {results.map((r) => <div onClick={() => setText(r)} dangerouslySetInnerHTML={{ __html: r.replace(text, '<b>' + text + '</b>') }} />)}
      </div>
    </div>
  );
}`,
      },
      hints: [
        'What happens when responses arrive out of order or the user types fast?',
        'Which line is an XSS risk, and what role should the list have?',
        'How does an IME report partial input?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: a request per keystroke (no debounce, no minimum length); no cancellation and no stale check, so late
responses overwrite newer ones; the query is not URL-encoded; no error, loading or empty state; no cache; IME partial
text triggers searches; dangerouslySetInnerHTML with replace is an XSS hole and breaks on regex characters;
clickable divs with no keyboard support, roles or focus handling; no aria-live announcement; no key on list items.

Design: put the fetching in useSuggestions(query, { minChars: 2, debounceMs: 200, composing }) which lowercases the query,
serves cache hits at once, debounces, aborts the previous request, ignores responses whose echoed query differs, and caches
results (with a size cap). Track composition with onCompositionStart and onCompositionEnd and pass composing to the hook.
Render matches by splitting the label into text and <mark> pieces, never injecting HTML.
Combobox: input role="combobox" aria-expanded aria-controls aria-autocomplete="list" aria-activedescendant; ul role="listbox";
li role="option" aria-selected with ids. Keys: ArrowDown opens and moves, ArrowUp moves, Enter selects, Escape closes, Tab
moves on. A role="status" live region announces "N suggestions available". States: loading, empty, error with retry.
Trade-offs: 200 ms debounce (fewer requests, a small delay); prefix cache (instant backspace, memory use).`,
        },
      ],
      explanation:
        'The naive version wastes requests, shows stale data, injects HTML and excludes keyboard, screen reader and IME users. The design adds the hook with cancellation and caching, safe highlighting and the full combobox contract.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'An autocomplete with a debounced, cancelling, caching hook, IME handling, the full combobox pattern and tests for the race condition and the keyboard, measured with the Network panel.',
    minutes: 80,
    steps: [
      'Build `useSuggestions` against a fake API that adds a random 100 to 800 ms delay and echoes the query. Type quickly and show the stale-response bug first, then fix it with abort and the echoed-query check.',
      'Add the prefix cache and show in the Network panel that backspacing makes no request. Add the "complete set" local narrowing and a test that proves it only applies when the result is complete.',
      'Build the combobox UI with the ARIA roles, `aria-activedescendant` and the keyboard contract. Test it with the keyboard only and with a screen reader, and write Testing Library tests for arrows, Enter and Escape.',
      'Add composition handling and test it with an IME or by dispatching composition events. Write down the debounce delay you chose and the measurements that justified it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which approach avoids showing results for an older query?',
      [
        'Ignore responses with a different query',
        'Make the debounce delay a great deal longer',
        'Cache every response forever with no expiry',
        'Disable the input while a request is running',
      ],
      0,
      'Out-of-order responses are discarded by comparing the query that each one answers with the current query, which guarantees the latest results win.',
    ),
    q(
      undefined,
      'Where does DOM focus stay while the user arrows through the options?',
      [
        'In the input',
        'On the highlighted option',
        'On the page body',
        'On the first option in the list',
      ],
      0,
      'Focus stays in the input so typing continues, and aria-activedescendant tells assistive technology which option is the current one.',
    ),
    q(
      'Spot the bug',
      'A user composing Japanese text sees flickering, unrelated suggestions. What was missed?',
      [
        'Searching during IME composition',
        'Setting a minimum length for the query text',
        'Escaping the label that gets highlighted',
        'Using a listbox role as the list container',
      ],
      0,
      'Partial composed text is not a real query. Pause searching between `compositionstart` and `compositionend`, then search once with the final text.',
      `<input onChange={(e) => search(e.target.value)} />   // fires for every partial composition`,
    ),
    q(
      undefined,
      'When may results for a longer query be derived from the cached results of its prefix?',
      [
        'When the prefix set was complete and a pure filter',
        'Whenever the cache holds any entry whatsoever',
        'Only at times when the user is working offline',
        'Never, because the server has to answer each one',
      ],
      0,
      'A complete set contains every match for the prefix, so the longer query is a subset that can be filtered locally. An incomplete set might miss matches.',
    ),
    q(
      'Spot the bug',
      'Highlighting breaks for queries like "c++" and is an injection risk. What is the cause?',
      [
        'HTML is built by string replace',
        'The list rows use the option role value',
        'The query is lower-cased before it is used',
        'The component has been written as controlled',
      ],
      0,
      'Building markup from strings with replace breaks on special characters and allows script injection. Split text into pieces and render the match in a mark element.',
      `dangerouslySetInnerHTML={{ __html: label.replace(text, '<b>' + text + '</b>') }}`,
    ),
    q(
      'Which is better',
      'The dataset is 3,000 country names that rarely change. What fits best?',
      [
        'Load once and filter on the client',
        'Call the server on every keystroke',
        'Use a WebSocket for suggestions',
        'Poll the server every second',
      ],
      0,
      'A small, stable dataset is instant and works offline when filtered locally. Server calls add latency and cost for no benefit at this size.',
    ),
  ],
};
