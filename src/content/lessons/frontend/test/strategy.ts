import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const testStrategy: LessonSource = {
  id: 'fe-test-strategy',
  title: 'Testing strategy: what to test, at which level, and with Vitest',
  level: 'Intermediate',
  summary:
    'How to decide what deserves a test, how unit, integration and end-to-end tests trade speed for confidence, how to write clear tests with Vitest, and why tests matter more when code is generated.',
  objectives: [
    'Choose between unit, integration and end-to-end tests using the testing trophy',
    'Write readable Vitest tests with arrange-act-assert, test doubles and good names',
    'Explain why tests should check behaviour, not implementation, and how to avoid flaky tests',
  ],
  sections: [
    {
      heading: 'Why test, and what to test',
      paragraphs: [
        'Tests exist to let you **change code without fear**. A good suite answers one question quickly: did my change break something that used to work? That is worth more as a codebase grows and as more of it is written by tools you do not fully control, because a generated change can look correct and silently break a neighbouring feature. Tests are the cheapest reviewer that never gets tired, which is why the AI-era habit of writing or reviewing tests before accepting code is so valuable.',
        'You cannot test everything, and trying to wastes time on tests that guard nothing. Test what is **valuable and risky**: business rules (pricing, permissions, validation), logic with many branches, bugs you have already fixed, and the main user journeys such as signing up and checking out. Spend less on trivial code, framework wiring and visual details that change often. Coverage numbers measure which lines ran, not whether the behaviour was checked, so a test that executes code but asserts nothing raises coverage and protects nothing. Use coverage to find untested areas, not as a target.',
        'The most important principle is to test **behaviour from the user\'s point of view**, not implementation. A test that clicks a button and checks that a message appears survives a refactor of the component. A test that asserts a state variable changed, or that a private function was called, breaks whenever you restructure the code, even when nothing is wrong, and soon teams stop trusting and stop maintaining tests.',
      ],
    },
    {
      heading: 'Unit, integration and end-to-end: the trophy',
      paragraphs: [
        'Tests differ in **scope**, and scope trades speed for realism. A **unit test** checks one small piece, such as a pure function or a reducer, in isolation. It runs in milliseconds and pinpoints failures, but it proves little about how pieces fit together. An **integration test** renders several units together, such as a form, its validation and a fake API, and checks the behaviour as a user would see it. It is slower but far closer to reality. An **end-to-end (E2E) test** drives a real browser against the real app and a real backend or test environment. It gives the most confidence about the whole system and is the slowest and most fragile.',
        'The old advice was a **pyramid**, mostly unit tests with fewer integration and few E2E tests. For frontend work, many teams prefer the **testing trophy**: a base of **static analysis** (TypeScript and lint, which catch a whole class of mistakes for free), a few unit tests for pure logic, **mostly integration tests** of components with their real children and a faked network, and a **small number of E2E tests** covering the critical journeys. The reason is that most frontend bugs are in how parts connect, which unit tests of isolated pieces do not see.',
        'In practice, choose the **lowest level that gives real confidence**. Pure logic, like price calculation, belongs in unit tests. A form with validation and a submit belongs in an integration test. "A user can sign up, pay and see their order" belongs in one E2E test. Avoid testing the same thing at three levels, since each copy costs time to run and maintain.',
      ],
    },
    {
      heading: 'Writing clear tests with Vitest',
      paragraphs: [
        '**Vitest** is the test runner that fits Vite projects: it uses the same configuration, understands TypeScript and ESM natively, runs tests in parallel and in watch mode, and has an API compatible with Jest (`describe`, `it`, `expect`, `vi`). A test file sits next to the code, named `*.test.ts`. Run it with `vitest` in watch mode while you work and `vitest run` in CI.',
        'Structure each test as **arrange, act, assert**: set up the input, perform the action, and check the result, with a blank line between the three. Give tests names that read as sentences describing behaviour, such as "applies a 10 percent discount to orders over 100", not "test1" or "calculateTotal works". Keep each test **independent**: it must not rely on another test having run, and it should clean up what it changed. One logical thing per test makes failures easy to read. Table-driven tests with `it.each` check many inputs with one body.',
        '**Test doubles** replace collaborators you do not want in the test. A **stub** returns canned data, a **fake** is a simple working substitute (an in-memory store), and a **mock** records how it was called. Vitest\'s `vi.fn()` and `vi.mock()` create them, and `vi.useFakeTimers()` controls time so a debounce test does not wait. Use doubles at **boundaries**, the network, the clock and randomness, not between your own modules, and prefer faking the network (the next lessons) over mocking `fetch` by hand. Over-mocking produces tests that pass while the real code is broken.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'pricing.test.ts',
          code: `import { describe, expect, it, vi, afterEach } from 'vitest';
import { applyDiscount, debounce } from './pricing';

describe('applyDiscount', () => {
  it('applies 10 percent to orders over 100', () => {
    const total = applyDiscount({ subtotal: 200, coupon: null });   // arrange and act

    expect(total).toBe(180);                                        // assert
  });

  it('never returns a negative total', () => {
    expect(applyDiscount({ subtotal: 5, coupon: 'FLAT20' })).toBe(0);
  });

  it.each([
    [0, 0],
    [99.99, 99.99],
    [100, 100],            // the boundary: no discount at exactly 100
    [100.01, 90.01],
  ])('subtotal %f gives total %f', (subtotal, expected) => {
    expect(applyDiscount({ subtotal, coupon: null })).toBeCloseTo(expected, 2);
  });
});

describe('debounce', () => {
  afterEach(() => vi.useRealTimers());

  it('calls the function once after the quiet period', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const debounced = debounce(fn, 300);

    debounced('a'); debounced('b'); debounced('c');
    vi.advanceTimersByTime(300);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('c');
  });
});`,
        },
      ],
      walkthrough: {
        title: 'Writing a test before the code (test-first)',
        steps: [
          'You are asked for a rule: orders over 100 get 10 percent off. You write the test for the boundary first, "no discount at exactly 100".',
          'You run Vitest and watch the test fail because `applyDiscount` does not exist yet. A test that never failed proves nothing.',
          'You write the smallest implementation that passes, using `subtotal > 100` for the condition.',
          'You add the cases around it (99.99, 100.01, zero) with `it.each`, run again and fix the rounding bug the new cases reveal.',
          'You refactor the function for clarity. The tests still pass, so you know the behaviour is unchanged.',
          'When an assistant later rewrites the function, the same tests judge the result, instead of your reading its diff and hoping.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Flaky tests destroy trust',
        body: 'A test that sometimes fails for no reason teaches the team to ignore red builds. Common causes are real timers, shared state between tests, random data, dependence on order, and race conditions with the network. Fix or delete a flaky test quickly instead of re-running it until it passes.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Vitest guide](https://vitest.dev/guide/) and its page on [mocking](https://vitest.dev/guide/mocking) cover the API, and [Vitest browser mode](https://vitest.dev/guide/browser/) runs tests in a real browser. Read Kent C. Dodds on [the testing trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications) and [writing tests](https://kentcdodds.com/blog/write-tests), Martin Fowler on [the practical test pyramid](https://martinfowler.com/articles/practical-test-pyramid.html), and the Testing Library [guiding principles](https://testing-library.com/docs/guiding-principles), which the next lesson builds on.',
      ],
    },
  ],
  takeaways: [
    'Tests let you change code safely, and matter more when code is generated.',
    'Test valuable and risky behaviour; coverage shows what ran, not what was verified.',
    'Test behaviour from the user\'s view, not implementation details.',
    'Static analysis at the base, mostly integration tests, few end-to-end tests: the testing trophy.',
    'Use arrange, act, assert, descriptive names, independent tests and `it.each` for tables.',
    'Fake boundaries (network, clock, randomness) and keep tests free of flakiness.',
  ],
  recall: [
    {
      prompt: 'What is wrong with testing implementation details?',
      answer: 'Such tests break when you refactor even though behaviour is unchanged, so they cost maintenance and teach people to distrust the suite.',
    },
    {
      prompt: 'How does the testing trophy differ from the pyramid?',
      answer: 'It puts static analysis at the base, mostly integration tests above it, and only a few unit and end-to-end tests, since most frontend bugs are in how parts connect.',
    },
    {
      prompt: 'What are arrange, act and assert?',
      answer: 'Set up the input, perform the action under test, and check the result, kept in that order within each test.',
    },
    {
      prompt: 'Name three common causes of flaky tests.',
      answer: 'Real timers, shared state between tests, random data, order dependence and network race conditions.',
    },
  ],
  exercises: [
    {
      title: 'Test a function you have not written yet',
      prompt:
        'Write Vitest tests first for `formatDuration(seconds)`: it returns "0:00" for 0, "0:59" for 59, "1:00" for 60, "1:01:01" for 3661 and throws a RangeError for negative or non-integer input. Use `it.each` for the table. Then write the implementation. Finally decide which of the three tests in the second block test implementation details, and fix them.',
      starter: {
        lang: 'ts',
        file: 'exercise.test.ts',
        code: `// 1. tests for formatDuration here

// 2. which of these checks implementation details?
it('sets the isOpen state to true', () => { expect(component.state.isOpen).toBe(true); });
it('shows the dialog after clicking Open', async () => { /* click, then expect a dialog role */ });
it('calls the private _render method once', () => { expect(spy).toHaveBeenCalledTimes(1); });`,
      },
      hints: [
        'List the boundary values first: 0, 59, 60, 3599, 3600, 3661.',
        'Throwing cases use expect(() => fn(-1)).toThrow(RangeError).',
        'Ask of each test whether a user could observe what it asserts.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'exercise.test.ts',
          code: `import { describe, expect, it } from 'vitest';
import { formatDuration } from './formatDuration';

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [59, '0:59'],
    [60, '1:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3661, '1:01:01'],
  ])('formats %i seconds as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it.each([-1, 1.5, Number.NaN])('rejects %s', (bad) => {
    expect(() => formatDuration(bad)).toThrow(RangeError);
  });
});

// formatDuration.ts
export function formatDuration(seconds: number): string {
  if (!Number.isInteger(seconds) || seconds < 0) throw new RangeError('Expected a whole number of seconds');
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
}

// Implementation-detail tests: the first (internal state) and the third (a private method call).
// Keep the second: it checks what the user sees. Rewrite as: click Open, expect getByRole('dialog').`,
        },
      ],
      explanation:
        'The table covers boundaries and bad input, written before the implementation. The state and private-method checks are invisible to users, while the dialog check survives refactoring.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A project with Vitest configured, a utility module developed test-first with boundary cases, a deliberately flaky test diagnosed and fixed, and a short note on what you chose not to test.',
    minutes: 50,
    steps: [
      'Add Vitest to your Vite project (`pnpm add -D vitest`), add `test` and `test:run` scripts, and write one passing test to confirm that the setup works.',
      'Build `formatDuration` (or a similar utility) test-first: write the table of cases, watch them fail, implement, and add the bad-input cases. Run coverage and read the report.',
      'Write a debounce or timer test with real timers so that it is slow and sometimes fails under load. Fix it with fake timers and confirm it is now instant and stable.',
      'Look at a component or module in your codebase and list three things you would test and three you would not, with a one-line reason for each.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A test asserts that a private method was called once. What is the main problem?',
      [
        'It breaks on refactors that change nothing',
        'It makes the whole test run far too fast',
        'It ends up testing much too much behaviour',
        'It cannot be written using TypeScript at all',
      ],
      0,
      'Implementation-detail tests fail when you restructure code even if behaviour is unchanged, so they create maintenance work without protecting users.',
    ),
    q(
      undefined,
      'In the testing trophy, which kind of test forms most of the suite for frontend code?',
      [
        'Integration tests with a fake network',
        'End-to-end tests covering every single page',
        'Snapshot tests of every file in the project',
        'Unit tests of each and every function',
      ],
      0,
      'Most frontend bugs are in how parts connect, so integration tests that render real components with a faked network give the best confidence for the cost.',
    ),
    q(
      'Predict the output',
      'What does `fn` receive after the timers advance?',
      ['One call with "c"', 'Three calls, one each for a, b and c', 'No calls at all', 'One call with "a"'],
      0,
      'Each call cancels the previous timer, so only the last value survives the quiet period, and the function runs once with "c".',
      `vi.useFakeTimers();\nconst fn = vi.fn();\nconst d = debounce(fn, 300);\nd('a'); d('b'); d('c');\nvi.advanceTimersByTime(300);`,
    ),
    q(
      undefined,
      'What does a high coverage number tell you?',
      [
        'Which lines ran, not what was verified',
        'That the code contains absolutely no bugs',
        'That every single user journey really works',
        'That all of the tests run quickly enough',
      ],
      0,
      'Coverage counts executed lines. A test that runs code without meaningful assertions raises coverage and still protects nothing.',
    ),
    q(
      'Spot the bug',
      'The test passes locally but fails now and then in CI. What is the likely cause?',
      [
        'It waits on a real timer, so timing varies',
        'It uses the it function',
        'It has a descriptive name',
        'It lives next to the source file',
      ],
      0,
      'Real timers depend on machine speed and load. Fake timers make time deterministic, so the test is fast and stable everywhere.',
      `it('saves after a pause', async () => {\n  type('hello');\n  await new Promise((r) => setTimeout(r, 300));\n  expect(save).toHaveBeenCalled();\n});`,
    ),
    q(
      'Which is better',
      'You need to check a pure price calculation with many boundary cases. What fits best?',
      [
        'A table-driven unit test',
        'An end-to-end browser test',
        'A manual check by a teammate',
        'A snapshot of the whole page',
      ],
      0,
      'Pure logic is fastest and clearest to test as a unit with `it.each`. Browser tests are slow and not needed for a calculation.',
    ),
  ],
};
