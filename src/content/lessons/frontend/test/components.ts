import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const testComponents: LessonSource = {
  id: 'test-components',
  title: 'Testing components like a user: Testing Library',
  level: 'Intermediate',
  summary:
    'How to render a React component in a test, find elements the way a user or screen reader does, interact with realistic events, handle async updates, and test hooks and forms without depending on implementation details.',
  objectives: [
    'Render components with Testing Library and query by role, label and text in priority order',
    'Simulate user events with `user-event` and wait correctly for asynchronous changes',
    'Test forms and custom hooks, and know the limits of a jsdom environment',
  ],
  sections: [
    {
      heading: 'The guiding principle',
      paragraphs: [
        'React Testing Library follows one rule: **the more your tests resemble the way your software is used, the more confidence they give you**. So it does not expose component instances, state or props. You render the component into a simulated browser document (jsdom), look at the output the way a person would, and interact by clicking and typing. A test written this way keeps passing when you rename a variable or restructure the component, and fails only when what the user sees or can do actually changes.',
        'Set it up with `render` from `@testing-library/react`, the `screen` object for queries, the `@testing-library/jest-dom` matchers (`toBeInTheDocument`, `toBeDisabled`, `toHaveTextContent`) and the `jsdom` environment in your Vitest config. The cycle is always the same: render, find an element, act on it, and assert on what appears. Because everything goes through the rendered output, it also tests the pieces together, which is why this is the main layer of the testing trophy.',
      ],
    },
    {
      heading: 'Finding elements the way users do',
      paragraphs: [
        'Queries have an order of preference that mirrors how people perceive the page. First choice is **`getByRole`**, which finds elements by their accessibility role and name: `getByRole("button", { name: /save/i })`. It is how assistive technology sees the page, so a test that passes with `getByRole` also shows that your markup is accessible. Next is **`getByLabelText`** for form fields, then `getByPlaceholderText` and **`getByText`** for non-interactive content, then `getByDisplayValue`, `getByAltText` and `getByTitle`. The last resort is **`getByTestId`**, for things users cannot identify by anything visible. If you find yourself needing a test id for a button or an input, the markup probably lacks a proper name or label, which is itself a bug worth fixing.',
        'Each query comes in three variants, and picking the right one matters. **`getBy...`** returns the element or throws if it is missing, which is right when you expect it to be there. **`queryBy...`** returns `null` instead of throwing, which is what you need to assert that something is **absent**: `expect(screen.queryByRole("alert")).not.toBeInTheDocument()`. **`findBy...`** returns a promise that waits (up to a timeout) for the element to appear, which is right for content that arrives asynchronously. Multiple-element forms (`getAllBy`, `queryAllBy`, `findAllBy`) exist too. When a query fails, Testing Library prints the current accessible tree, which is a quick way to see what the user would see.',
      ],
    },
    {
      heading: 'Interacting and waiting',
      paragraphs: [
        'Simulate users with **`@testing-library/user-event`**, not the lower-level `fireEvent`. It performs the full sequence a browser would: typing a character fires keydown, keypress, input and keyup, and a click moves the pointer, presses and releases. Create an instance with `const user = userEvent.setup()` at the start of the test and `await` each call: `await user.type(input, "hello")`, `await user.click(button)`, `await user.selectOptions(select, "uk")`. Because the interactions are realistic, they surface bugs that `fireEvent` hides, such as a disabled button that still handles a click.',
        'Real components update **asynchronously**: after a click they may fetch data, then render it. Do not add arbitrary sleeps. Use **`await screen.findByText("Saved")`**, which polls until the element appears or a timeout passes, or `await waitFor(() => expect(...))` for assertions that need retrying. Prefer `findBy` for appearance and `waitForElementToBeRemoved` for disappearance. If you see a warning about an update "not wrapped in act", it usually means the test finished before an async update, so the fix is to **await the outcome** the user would wait for, not to wrap everything in `act` yourself.',
        'Keep tests focused on **observable outcomes**: text on the screen, whether a control is enabled, which callback prop was called with what. Use `vi.fn()` for callback props to check that the component reports the right event. Avoid snapshot tests of large trees, since they fail on every harmless change and train people to update them blindly, while a small, focused assertion says what matters.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Counter.test.tsx',
          code: `import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoginForm } from './LoginForm';

describe('LoginForm', () => {
  it('shows validation errors and does not submit invalid data', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<LoginForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: /sign in/i }));           // submit empty

    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInvalid();                        // aria-invalid is set
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the typed values', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<LoginForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText(/email/i), 'sana@example.com');
    await user.type(screen.getByLabelText(/password/i), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(onSubmit).toHaveBeenCalledWith({ email: 'sana@example.com', password: 'correct horse battery' });
  });

  it('disables the button while submitting', async () => {
    const user = userEvent.setup();
    render(<LoginForm onSubmit={() => new Promise(() => {})} />);                  // never resolves

    await user.type(screen.getByLabelText(/email/i), 'a@b.co');
    await user.type(screen.getByLabelText(/password/i), 'long enough password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();                   // absence: queryBy
  });
});`,
        },
      ],
      walkthrough: {
        title: 'What a failing test shows you',
        steps: [
          'You write `screen.getByRole("button", { name: /save/i })` and the test fails with "Unable to find an accessible element".',
          'Testing Library prints the accessible tree of what it rendered. You see a `div` with the text Save, and no button role at all.',
          'This is the bug the test was meant to find: the component uses a clickable `div`, which is inaccessible to keyboard and screen reader users.',
          'You change the markup to a real `button`. The query now succeeds, and the test also proves that the control has a role and a name.',
          'You add `await user.click(...)`. The click works, and a `findByText("Saved")` waits for the asynchronous confirmation.',
          'Later you rename the internal state variables and restyle the component. The test still passes, because it only knows about what the user sees.',
        ],
      },
    },
    {
      heading: 'Providers, hooks and the limits of jsdom',
      paragraphs: [
        'Components often need **providers**: a router, a query client, a theme. Write a small **custom render** function that wraps the component in them, and use it in every test, so each test starts with a fresh `QueryClient` (with retries turned off, so failures show at once) and the same wrappers the app uses. Test **custom hooks** with `renderHook`, which renders a tiny component that calls your hook and returns `result.current`. Call state-changing functions inside `act`, and assert on the new `result.current`. Test hooks only when they hold real logic, since a hook used by a component is already covered by that component\'s tests.',
        '**jsdom is not a browser.** It simulates the DOM but does no layout or painting, so `getBoundingClientRect` returns zeros, there is no real CSS, `IntersectionObserver` and `matchMedia` need stubs, and nothing is visible or hidden by CSS the way a user would see it. That is fine for behaviour, but not for layout, responsive design or real focus order. For those, run tests in a **real browser** with Vitest browser mode, or use Playwright component or end-to-end tests, covered in a later lesson. Also note the limits with the newest frameworks: **async Server Components** cannot be rendered by React Testing Library, so test their logic as plain functions and cover them with end-to-end tests.',
        'Finally, turn this into habit. Write the test for a bug **before** you fix it, so that it fails first and proves the fix. When an assistant writes component tests, read them with these principles in mind: are they querying by role, awaiting the right thing, asserting on user-visible outcomes, and not asserting on implementation details or snapshots of everything?',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'test-utils.tsx',
          code: `import { render, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';

export function renderWithProviders(ui: ReactElement, options?: RenderOptions & { route?: string }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },   // fail fast in tests
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[options?.route ?? '/']}>{ui}</MemoryRouter>
    </QueryClientProvider>,
    options,
  );
}

// hook test
import { act, renderHook } from '@testing-library/react';
import { useToggle } from './useToggle';

it('toggles the value', () => {
  const { result } = renderHook(() => useToggle(false));
  act(() => result.current[1]());
  expect(result.current[0]).toBe(true);
});

// vitest.config.ts
// test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], globals: true }
// src/test/setup.ts: import '@testing-library/jest-dom/vitest';`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Roles double as an accessibility check',
        body: 'A test that finds a control with `getByRole` and its accessible name proves the markup exposes a role and a name to assistive technology. Test ids can pass while a clickable `div` stays inaccessible, so use them last.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Testing Library docs explain the [guiding principles](https://testing-library.com/docs/guiding-principles), the [queries and their priority](https://testing-library.com/docs/queries/about), [user-event](https://testing-library.com/docs/user-event/intro) and the [React API including renderHook](https://testing-library.com/docs/react-testing-library/api#renderhook). Run the same tests in a real browser with [Vitest browser mode](https://vitest.dev/guide/browser/), and read Kent C. Dodds on [writing tests](https://kentcdodds.com/blog/write-tests) for the thinking behind them.',
      ],
    },
  ],
  takeaways: [
    'Test the way users use the software: render, find by what is visible, interact, assert on the outcome.',
    'Prefer `getByRole`, then label, text and finally test ids; roles also check accessibility.',
    'Use `getBy` for present, `queryBy` for absent and `findBy` for asynchronous elements.',
    'Use `user-event` with `await`, and wait for outcomes instead of sleeping or wrapping in `act` by hand.',
    'Wrap components in a custom render with fresh providers, and test only logic-heavy hooks with `renderHook`.',
    'jsdom has no layout, so use a real browser for layout, responsive and focus behaviour; test async Server Components differently.',
  ],
  recall: [
    {
      prompt: 'What is the order of preference for Testing Library queries?',
      answer: '`getByRole` first, then `getByLabelText`, `getByText` and similar, with `getByTestId` as the last resort.',
    },
    {
      prompt: 'How do you assert that an element is not on the screen?',
      answer: 'Use a `queryBy` query, which returns null instead of throwing, and expect it not to be in the document.',
    },
    {
      prompt: 'Why use `user-event` instead of `fireEvent`?',
      answer: 'It performs the complete sequence of events a browser would, so it behaves like a real user and catches bugs that single synthetic events hide.',
    },
    {
      prompt: 'Name two things jsdom cannot do.',
      answer: 'It does no layout or painting, so positions are zero and CSS visibility is not real, and observers and `matchMedia` need stubs.',
    },
  ],
  exercises: [
    {
      title: 'Write the component tests, and fix a bad one',
      prompt:
        'Write tests for a `TodoApp` with an input labelled "New todo", an "Add" button, a list, and a "Delete" button per item. Cover adding a todo, ignoring an empty one, and deleting. Then explain what is wrong with the test at the bottom and rewrite it.',
      starter: {
        lang: 'tsx',
        file: 'exercise.test.tsx',
        code: `// 1. tests for TodoApp here

// 2. what is wrong with this one?
it('adds a todo', () => {
  const { container } = render(<TodoApp />);
  fireEvent.change(container.querySelector('.todo-input')!, { target: { value: 'Buy milk' } });
  fireEvent.click(container.querySelector('.add-btn')!);
  expect(container.querySelectorAll('li').length).toBe(1);
  expect(container.firstChild).toMatchSnapshot();
});`,
      },
      hints: [
        'Query the input by its label and the buttons by role and name.',
        'Absence needs queryBy, and the empty add should leave the list empty.',
        'The bad test relies on class names, fireEvent and a big snapshot.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.test.tsx',
          code: `import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TodoApp } from './TodoApp';

describe('TodoApp', () => {
  it('adds a todo', async () => {
    const user = userEvent.setup();
    render(<TodoApp />);

    await user.type(screen.getByLabelText(/new todo/i), 'Buy milk');
    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(screen.getByRole('listitem')).toHaveTextContent('Buy milk');
    expect(screen.getByLabelText(/new todo/i)).toHaveValue('');          // the field is cleared
  });

  it('ignores an empty todo', async () => {
    const user = userEvent.setup();
    render(<TodoApp />);

    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('deletes a todo', async () => {
    const user = userEvent.setup();
    render(<TodoApp />);
    await user.type(screen.getByLabelText(/new todo/i), 'Buy milk');
    await user.click(screen.getByRole('button', { name: /add/i }));

    await user.click(screen.getByRole('button', { name: /delete buy milk/i }));

    expect(screen.queryByText('Buy milk')).not.toBeInTheDocument();
  });
});

// The bad test queries by CSS classes (invisible to users and fragile), uses fireEvent (single synthetic events),
// counts li elements through the container, and snapshots the whole tree, so it fails on every harmless change.`,
        },
      ],
      explanation:
        'The rewritten tests find elements by label and role, use realistic events, check absence with queryBy and assert on outcomes the user can see, so they survive refactors and also confirm accessible names.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A React feature covered by Testing Library tests that use roles and user-event, a custom render with providers, a hook test, and a refactor that leaves every test green.',
    minutes: 60,
    steps: [
      'Configure Vitest with the jsdom environment, the jest-dom matchers and a setup file. Write a smoke test for one component and run it in watch mode.',
      'Write tests for a form (empty submit, invalid input, valid submit, pending state) using only `getByRole`, `getByLabelText`, `user-event` and `findBy`. Note any element you could not find by role, and fix the markup instead of adding a test id.',
      'Create `renderWithProviders` with a fresh QueryClient (retries off) and a MemoryRouter, and use it for a component that fetches data. Add a `renderHook` test for one custom hook.',
      'Refactor the component: rename state, split it into two components and change class names. Confirm that every test still passes, then deliberately change a visible label and watch the right test fail.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which query should you try first to find a Save button?',
      [
        'getByRole, giving it the name',
        'getByTestId and a data attribute',
        'getByClassName with the CSS class',
        'querySelector with a selector string',
      ],
      0,
      '`getByRole` matches how assistive technology and users find the control, and a pass also shows the markup exposes a role and a name.',
    ),
    q(
      undefined,
      'How do you assert that an error message is NOT displayed?',
      [
        'Use queryBy and expect it not in the document',
        'Use getBy and wrap it in a try block',
        'Use findBy with a long timeout',
        'Check the CSS class names',
      ],
      0,
      '`queryBy` returns null instead of throwing when nothing matches, so it suits assertions that something is absent.',
    ),
    q(
      'Spot the bug',
      'The test sometimes fails because the success message is not there yet when it is checked. What is the fix?',
      [
        'Await findByText so it waits for the message',
        'Wrap the test in a longer timeout only',
        'Use getByTestId instead',
        'Remove the assertion',
      ],
      0,
      'The message appears after an asynchronous update. `findBy` retries until it shows up, while `getBy` checks only once, immediately.',
      `await user.click(screen.getByRole('button', { name: /save/i }));\nexpect(screen.getByText(/saved/i)).toBeInTheDocument();`,
    ),
    q(
      undefined,
      'Why prefer user-event to fireEvent?',
      [
        'It performs the full browser sequence',
        'It is able to run without having any DOM',
        'It skips every asynchronous behaviour',
        'It is the only one that never needs await',
      ],
      0,
      'A real click or keystroke involves several events. user-event reproduces that sequence, which makes tests behave like users and expose real bugs.',
    ),
    q(
      'Spot the bug',
      'A test checks that a modal is visible by CSS, but it always passes even when the modal is hidden by a stylesheet. Why?',
      [
        'jsdom does no real layout or styling',
        'The modal element uses a role attribute',
        'Testing Library simply ignores the whole DOM',
        'The test being written also uses user-event',
      ],
      0,
      'jsdom simulates the DOM but does no layout or full CSS rendering, so visual checks need a real browser, through browser mode or Playwright.',
      `expect(screen.getByRole('dialog')).toBeVisible();   // runs in jsdom with no real stylesheet`,
    ),
    q(
      'Which is better',
      'A small snapshot of an entire page fails on every restyle. What is the better approach?',
      [
        'Assert on specific visible outcomes',
        'Update the snapshot automatically each time',
        'Delete all other tests',
        'Snapshot even more of the page',
      ],
      0,
      'Focused assertions say what matters and survive harmless changes. Blindly updating large snapshots teaches people to ignore real failures.',
    ),
  ],
};
