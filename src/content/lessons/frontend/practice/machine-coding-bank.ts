import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const machineCodingBank: LessonSource = {
  id: 'practice-machine-coding',
  title: 'Practice set 3: machine-coding UI rounds',
  level: 'Advanced',
  summary:
    'Six timed UI builds with a rubric, starters, hints and reviewed solutions: modal, star rating, infinite scroll, typeahead, pagination and tic-tac-toe. How these rounds are scored and how to plan forty-five minutes.',
  objectives: [
    'Plan a machine-coding round in phases and keep a working version at every stage',
    'Build accessible modal, rating, typeahead and infinite-scroll components with correct state and cleanup',
    'Extract pure logic (pagination ranges, winner detection) so that it can be tested without rendering',
  ],
  sections: [
    {
      heading: 'How machine-coding rounds are scored',
      paragraphs: [
        'A machine-coding round gives you 45 to 90 minutes, an editor and a prompt such as "build a typeahead" or "build tic-tac-toe". Unlike a whiteboard question, **the code must run**, and the interviewer reads it afterwards. Most companies score on four axes, roughly in this order of weight. **Functionality**: do the required features work, including the awkward cases? **Code quality and structure**: are state, logic and rendering separated, are names clear, is there no copy-pasted code? **UX and accessibility**: does it work with a keyboard, show loading and error states, avoid layout jumps? And **communication**: did you clarify requirements, explain trade-offs and say what you would do with more time?',
        'Plan the time before you type. A good split for 60 minutes is: **5 minutes** to clarify and list the requirements (write them as a checklist in a comment), **5 minutes** to sketch the component structure and the state, **30 minutes** to build the core and get it working end to end, **10 minutes** for edge cases, keyboard support and states, and **10 minutes** for cleanup, a quick test of the awkward cases and a spoken summary of what is left. The most common failure is spending forty minutes on styling or on a perfect abstraction and never having a working version.',
        'Choose the **state shape first**, because everything else follows from it. Ask what the minimum state is, what can be **derived** instead of stored (the current player in tic-tac-toe from the number of moves, the visible page range from the current page and total), and where the state should live. Keep pure logic in **plain functions outside the component**: a function `getPageRange` or `calculateWinner` can be tested in a few lines without rendering, and it signals good structure to the reader. Then write the component as a thin layer that calls those functions.',
        'Build **vertically**, not horizontally. Get one path working all the way (type a query, see results, pick one) before adding keyboard handling, then error states, then polish. At every point the page should run. If you break it, undo rather than pile fixes on top. Use real elements first (`button`, `dialog`, `input type="radio"`), because they come with keyboard and screen reader behaviour for free, and say so out loud as a design decision.',
      ],
      walkthrough: {
        title: 'Sixty minutes on a typeahead',
        steps: [
          '0 to 5 minutes: ask about the data source (async function returning strings), debounce, keyboard support, accessibility, loading and empty states, and whether results are cached. Write the agreed list at the top of the file.',
          '5 to 10 minutes: decide the state (`query`, `results`, `activeIndex`, `open`), note that the active option is derived from the index, and write the props type: `search(query, signal)` and `onSelect`.',
          '10 to 30 minutes: input with controlled value, an effect that debounces and calls `search`, and a list that renders results. Click to select. At the end of this block the typeahead works with the mouse.',
          '30 to 42 minutes: cancel stale requests with an AbortController in the effect cleanup, add arrow keys, Enter and Escape, and the combobox roles and `aria-activedescendant`.',
          '42 to 52 minutes: add loading, empty and error messages, clear results on an empty query and keep the typed text when the request fails. Test by typing fast and by blocking the network.',
          '52 to 60 minutes: tidy names, remove dead code and say what you would do next: caching by query, highlighting the match, virtualising a long list and tests with Testing Library.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'A working small version beats a broken big one',
        body: 'Get the simplest end-to-end path running first. Every feature after that is an increment on something that works, and you can always stop and demo.',
      },
    },
    {
      heading: 'What to say at the end of the round',
      paragraphs: [
        'Reserve the last minutes for a spoken summary, because interviewers often write their feedback from it. State what works, what you tested and how, and what you consciously left out. A strong close sounds like this: "The core flow and keyboard support work. I tested a fast typist and a failing request. With more time I would add a result cache, highlight the matching text, virtualise long lists and write Testing Library tests by role." Naming the gaps and the fix for each shows judgement and turns an unfinished feature into evidence of good prioritisation.',
        'Also be ready for the **requirement change**. Interviewers often add one late: half stars, a maximum selection, a dark theme, server-side data. Point to the part of your design that absorbs it (derived state, a pure function, a prop with a default) or describe the small refactor it needs. Staying calm and explaining your design is worth more than a frantic rewrite. Practise this by asking a friend to add a surprise requirement halfway through your next timed build.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Practise the same format on the [GreatFrontEnd UI questions](https://www.greatfrontend.com/prepare/system-design) (some are free), and compare your keyboard behaviour with the [ARIA Authoring Practices patterns](https://www.w3.org/WAI/ARIA/apg/) for dialog, combobox and radio group. The React docs on [thinking in React](https://react.dev/learn/thinking-in-react) describe the state-first approach used above.',
      ],
    },
  ],
  takeaways: [
    'Rounds are scored on functionality, structure, UX and accessibility, and communication.',
    'Split the time: clarify, sketch state, build the core, handle edge cases, then summarise.',
    'Choose a minimal state shape and derive everything else.',
    'Put pure logic in plain functions so it is trivially testable.',
    'Build one path end to end first, and keep the page running at every step.',
    'Use real elements for free keyboard and screen reader support, and say so.',
  ],
  recall: [
    {
      prompt: 'What are the four scoring axes in a machine-coding round?',
      answer: 'Functionality, code quality and structure, UX and accessibility, and communication.',
    },
    {
      prompt: 'What should you decide first when building a component live?',
      answer: 'The minimal state shape, what can be derived from it, and where the state lives.',
    },
    {
      prompt: 'Why extract pure logic out of the component?',
      answer: 'Plain functions are easy to test without rendering and show clear separation of logic and UI.',
    },
    {
      prompt: 'What is the most common way to fail the round?',
      answer: 'Spending most of the time on styling or abstraction and never having a working end-to-end version.',
    },
  ],
  exercises: [
    {
      title: '1. Modal dialog',
      prompt:
        'Build `Modal({ open, title, onClose, children })`. It must trap focus while open, close on Escape and on a backdrop click, return focus to the opener afterwards and have an accessible name. Follow-ups: nested modals, scroll locking, animation, a portal.',
      starter: {
        lang: 'tsx',
        file: 'Modal.tsx',
        code: `import type { ReactNode } from 'react';

type ModalProps = { open: boolean; title: string; onClose: () => void; children: ReactNode };

export function Modal({ open, title, onClose, children }: ModalProps) {
  // your code
}`,
      },
      hints: [
        'The native dialog element with showModal gives focus trapping, Escape and an inert background.',
        'Open and close it from an effect that reacts to the open prop.',
        'The close event tells you when the platform closed it, so sync that back to the parent.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'Modal.tsx',
          code: `import { useEffect, useId, useRef, type ReactNode } from 'react';

type ModalProps = { open: boolean; title: string; onClose: () => void; children: ReactNode };

export function Modal({ open, title, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();   // focus trap, Escape and inert page come from the platform
    if (!open && dialog.open) dialog.close();        // focus returns to the element that opened it
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}                              // fires for Escape and for close(), keeping the parent in sync
      onClick={(event) => {
        if (event.target === ref.current) onClose();  // a click on the backdrop targets the dialog itself
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
      <button type="button" onClick={onClose}>
        Close
      </button>
    </dialog>
  );
}`,
        },
      ],
      explanation:
        'The native dialog does the hard accessibility work, so the component only synchronises the open prop and the platform state. A backdrop click targets the dialog element itself, which works when the dialog has no padding; wrap the content in an inner element if it does. Mention a portal and scroll locking as extensions.',
    },
    {
      title: '2. Star rating',
      prompt:
        'Build `StarRating({ value, onChange, max = 5, readOnly })` with hover preview. It must work with the keyboard and screen readers and submit inside a form. Follow-ups: half stars, clearing the value, different icons.',
      starter: {
        lang: 'tsx',
        file: 'StarRating.tsx',
        code: `type Props = { value: number; onChange?: (value: number) => void; max?: number; readOnly?: boolean; label?: string };

export function StarRating({ value, onChange, max = 5, readOnly = false, label = 'Rating' }: Props) {
  // your code
}`,
      },
      hints: [
        'Radio inputs share a name, so arrow keys and forms work without custom code.',
        'Keep the hover preview in separate state and display hover ?? value.',
        'Hide the star glyphs from screen readers and give each radio a text label.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'StarRating.tsx',
          code: `import { useId, useState } from 'react';

type Props = { value: number; onChange?: (value: number) => void; max?: number; readOnly?: boolean; label?: string };

export function StarRating({ value, onChange, max = 5, readOnly = false, label = 'Rating' }: Props) {
  const name = useId();
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value;                       // the preview wins while the pointer is over a star

  return (
    <fieldset disabled={readOnly} onMouseLeave={() => setHover(null)} style={{ border: 0, padding: 0 }}>
      <legend style={{ position: 'absolute', left: -9999 }}>{label}</legend>
      {Array.from({ length: max }, (_, index) => index + 1).map((star) => (
        <label key={star} onMouseEnter={() => !readOnly && setHover(star)}>
          <input
            type="radio"
            name={name}
            value={star}
            checked={value === star}
            onChange={() => onChange?.(star)}
            style={{ position: 'absolute', opacity: 0 }}
          />
          <span aria-hidden="true">{star <= shown ? '★' : '☆'}</span>
          <span style={{ position: 'absolute', left: -9999 }}>
            {star} {star === 1 ? 'star' : 'stars'}
          </span>
        </label>
      ))}
    </fieldset>
  );
}`,
        },
      ],
      explanation:
        'Radios give arrow-key movement, labels, a form value and screen reader semantics with no custom keyboard code. The visible glyphs are decoration, so the text label carries the meaning. Half stars would add a second radio per star with half values and change only the display calculation.',
    },
    {
      title: '3. Infinite scroll',
      prompt:
        'Build `useInfiniteScroll(loadPage)` returning `{ items, status, hasMore, sentinelRef, retry }`. Load the next page when a sentinel element nears the viewport, never load two pages at once, stop when there are no more pages and keep the loaded items when a request fails. Follow-ups: virtualisation, restoring scroll position, a "load more" button for accessibility.',
      starter: {
        lang: 'tsx',
        file: 'useInfiniteScroll.ts',
        code: `export function useInfiniteScroll<T>(
  loadPage: (page: number) => Promise<{ items: T[]; hasMore: boolean }>,
) {
  // your code
}`,
      },
      hints: [
        'IntersectionObserver on a sentinel at the end of the list tells you when to load.',
        'A ref flag prevents overlapping loads even before state updates.',
        'On error keep the items and stop auto-loading until the user retries.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'useInfiniteScroll.ts',
          code: `import { useCallback, useEffect, useRef, useState } from 'react';

export function useInfiniteScroll<T>(loadPage: (page: number) => Promise<{ items: T[]; hasMore: boolean }>) {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [hasMore, setHasMore] = useState(true);
  const page = useRef(0);
  const busy = useRef(false);                          // a ref blocks overlapping loads immediately
  const observer = useRef<IntersectionObserver | null>(null);

  const loadMore = useCallback(async () => {
    if (busy.current || !hasMore) return;
    busy.current = true;
    setStatus('loading');
    try {
      const next = page.current + 1;
      const result = await loadPage(next);
      page.current = next;
      setItems((current) => [...current, ...result.items]);
      setHasMore(result.hasMore);
      setStatus('idle');
    } catch {
      setStatus('error');                              // keep what we have; stop auto-loading until retry
    } finally {
      busy.current = false;
    }
  }, [loadPage, hasMore]);

  // A callback ref: re-observes when it changes, which also re-checks a sentinel that is still visible.
  const sentinelRef = useCallback(
    (node: HTMLElement | null) => {
      observer.current?.disconnect();
      if (!node) return;
      observer.current = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting && status !== 'error') void loadMore();
        },
        { rootMargin: '200px' },
      );
      observer.current.observe(node);
    },
    [loadMore, status],
  );

  useEffect(() => () => observer.current?.disconnect(), []);
  return { items, status, hasMore, sentinelRef, retry: loadMore };
}`,
        },
      ],
      explanation:
        'The ref flag stops two loads from racing because state updates are asynchronous. The sentinel is re-observed whenever its callback changes, so a sentinel that is still on screen after a short page triggers the next load. Error state pauses auto-loading, and a retry button calls loadMore. A "load more" button is also the accessible fallback.',
    },
    {
      title: '4. Typeahead',
      prompt:
        'Build `Typeahead({ search, onSelect })` where `search(query, signal)` returns a promise of strings. Debounce input, cancel stale requests, support arrow keys, Enter and Escape, and use the combobox pattern for accessibility. Follow-ups: caching, highlighting, empty and error states, virtualised results.',
      starter: {
        lang: 'tsx',
        file: 'Typeahead.tsx',
        code: `type Props = {
  search: (query: string, signal: AbortSignal) => Promise<string[]>;
  onSelect: (value: string) => void;
};

export function Typeahead({ search, onSelect }: Props) {
  // your code
}`,
      },
      hints: [
        'One effect on the query can debounce with a timer and cancel with an AbortController in its cleanup.',
        'Keep the active option as an index and use aria-activedescendant on the input.',
        'Use onMouseDown for options so the click happens before the input loses focus.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'Typeahead.tsx',
          code: `import { useEffect, useId, useState, type KeyboardEvent } from 'react';

type Props = {
  search: (query: string, signal: AbortSignal) => Promise<string[]>;
  onSelect: (value: string) => void;
};

export function Typeahead({ search, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(query, controller.signal)
        .then((items) => {
          setResults(items);
          setActive(-1);
        })
        .catch((error: Error) => {
          if (error.name !== 'AbortError') setResults([]);
        });
    }, 250);
    return () => {
      clearTimeout(timer);                              // debounce
      controller.abort();                               // and cancel a stale request, in one cleanup
    };
  }, [query, search]);

  function choose(value: string) {
    setQuery(value);
    setOpen(false);
    onSelect(value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  const expanded = open && results.length > 0;
  return (
    <div>
      <input
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? \`\${listId}-\${active}\` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {expanded ? (
        <ul id={listId} role="listbox">
          {results.map((item, index) => (
            <li
              key={item}
              id={\`\${listId}-\${index}\`}
              role="option"
              aria-selected={index === active}
              onMouseDown={() => choose(item)}
            >
              {item}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}`,
        },
      ],
      explanation:
        'The effect cleanup both clears the debounce timer and aborts the request, so stale results never arrive. The combobox roles with aria-activedescendant keep focus in the input while announcing the active option. Missing here, and worth naming: a result cache by query, loading and error messages and match highlighting.',
    },
    {
      title: '5. Pagination range',
      prompt:
        'Write the pure function `getPageRange(current, total, siblings = 1)` returning page numbers with `"…"` placeholders, always showing the first and last page and the same number of slots (`siblings * 2 + 5`) when there are many pages. Example: current 10 of 20 gives `[1, "…", 9, 10, 11, "…", 20]`. Follow-ups: the component, keyboard and ARIA for the nav.',
      starter: {
        lang: 'ts',
        file: 'pagination.ts',
        code: `export function getPageRange(current: number, total: number, siblings = 1): (number | '…')[] {
  // your code
}`,
      },
      hints: [
        'If total fits in the slot count, return every page.',
        'Decide whether the left and right ellipses are needed from the sibling window.',
        'When one ellipsis is missing, show a longer run on that side to keep the slot count constant.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'pagination.ts',
          code: `export function getPageRange(current: number, total: number, siblings = 1): (number | '…')[] {
  const totalSlots = siblings * 2 + 5;                 // first, last, current, two ellipses and the siblings
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (total <= totalSlots) return range(1, total);

  const left = Math.max(current - siblings, 1);
  const right = Math.min(current + siblings, total);
  const showLeftDots = left > 2;
  const showRightDots = right < total - 1;

  if (!showLeftDots) return [...range(1, 3 + siblings * 2), '…', total];
  if (!showRightDots) return [1, '…', ...range(total - (2 + siblings * 2), total)];
  return [1, '…', ...range(left, right), '…', total];
}`,
        },
      ],
      explanation:
        'Keeping the slot count constant stops the control from changing width as you page. Extracting this as a pure function makes the edge cases (first page, last page, few pages) testable without rendering. The component maps the result to buttons with aria-current on the active page.',
    },
    {
      title: '6. Tic-tac-toe logic',
      prompt:
        'Write the pure logic for tic-tac-toe: `calculateWinner(board)` returning the winner and winning line or `null`, `play(board, index)` returning a new board (ignoring taken squares and finished games, deriving whose turn it is from the board) and `isDraw(board)`. Follow-ups: undo history, bigger boards, a simple computer player.',
      starter: {
        lang: 'ts',
        file: 'ticTacToe.ts',
        code: `export type Cell = 'X' | 'O' | null;

export function calculateWinner(board: Cell[]): { winner: 'X' | 'O'; line: readonly number[] } | null {
  // your code
}

export function play(board: Cell[], index: number): Cell[] {
  // your code
}

export function isDraw(board: Cell[]): boolean {
  // your code
}`,
      },
      hints: [
        'List the eight winning lines as index triples.',
        'The current player can be derived from how many X and O are on the board.',
        'Return the same board when the move is not allowed, so React can skip a render.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'ticTacToe.ts',
          code: `export type Cell = 'X' | 'O' | null;

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
] as const;

export function calculateWinner(board: Cell[]): { winner: 'X' | 'O'; line: readonly number[] } | null {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a] as 'X' | 'O', line };
    }
  }
  return null;
}

export function play(board: Cell[], index: number): Cell[] {
  if (board[index] || calculateWinner(board)) return board;   // taken square or finished game: no change
  const xs = board.filter((cell) => cell === 'X').length;
  const os = board.filter((cell) => cell === 'O').length;
  const next = board.slice();
  next[index] = xs <= os ? 'X' : 'O';                          // whose turn is derived, not stored
  return next;
}

export function isDraw(board: Cell[]): boolean {
  return board.every(Boolean) && !calculateWinner(board);
}`,
        },
      ],
      explanation:
        'Deriving the current player removes a piece of state that could drift out of sync. Returning the same board for illegal moves keeps the function pure and cheap. The component stores only the board (or a history of boards for undo) and renders from these functions.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'All six builds completed against a 45 minute timer each, with the pure functions unit-tested and the components checked with the keyboard, then re-done after two days.',
    minutes: 360,
    steps: [
      'For each exercise, write the requirement checklist and the state shape in a comment, then build it in a fresh project against a 45 minute timer. Keep the page running at every step.',
      'Unit-test getPageRange and the tic-tac-toe functions with Vitest, including first and last page, few pages, a draw, a finished game and an illegal move.',
      'Test each component with Testing Library using roles and names, and by hand with the keyboard only. For the infinite scroll, simulate a failing request and confirm that items are kept.',
      'Compare with the solutions, log what you missed, and re-do two of the builds from scratch two days later. Record the time and the features you reached.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should you decide first in a machine-coding round?',
      [
        'The minimal state shape',
        'The colours and fonts of the design',
        'The folder structure of a large app',
        'Which animation library to install',
      ],
      0,
      'Everything follows from the state: what is stored, what is derived and where it lives. Styling and structure come later.',
    ),
    q(
      undefined,
      'Why is tic-tac-toe\'s current player better derived than stored?',
      [
        'Stored copies can fall out of sync',
        'Derived values render faster than any state',
        'React forbids storing strings in component state',
        'The board would otherwise lose its history',
      ],
      0,
      'Counting moves on the board gives the player with no extra state, so there is no way for the two to disagree.',
    ),
    q(
      'Spot the bug',
      'Stale results sometimes appear after typing quickly. What is missing?',
      [
        'Cancelling the previous request',
        'A longer timeout for the debounce',
        'A second state for the query text',
        'A key prop on the input element',
      ],
      0,
      'The effect clears the timer but not the in-flight request. Abort it in the cleanup so that old responses cannot update state.',
      `useEffect(() => {\n  const timer = setTimeout(() => search(query).then(setResults), 250);\n  return () => clearTimeout(timer);\n}, [query, search]);`,
    ),
    q(
      undefined,
      'Why do options in a typeahead list often use onMouseDown for selection?',
      [
        'It fires before the input blurs',
        'It works only with touch screens',
        'It prevents keyboard users from selecting',
        'It avoids needing an accessible name',
      ],
      0,
      'A click happens after the input loses focus, which can close the list first. mousedown runs earlier, so the selection is not lost.',
    ),
    q(
      'Which is better',
      'You are 25 minutes in and the core works. What is the best use of the next ten minutes?',
      [
        'Keyboard support and edge cases',
        'A custom theme and animations',
        'Rewriting the state into a store library',
        'Splitting the code into many tiny files',
      ],
      0,
      'Interviewers score correctness and accessibility above polish. Cover keyboard behaviour, loading and error states before visual extras.',
    ),
    q(
      undefined,
      'Why keep the pagination slot count constant?',
      [
        'The control does not change width',
        'It removes the need for ellipses',
        'It makes the first page disappear',
        'It lets the total be unknown',
      ],
      0,
      'A constant number of slots stops the buttons shifting as the user pages, which would be hard to click and visually jarring.',
    ),
  ],
};
