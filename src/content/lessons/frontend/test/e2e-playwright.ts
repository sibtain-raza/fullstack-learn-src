import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const testE2ePlaywright: LessonSource = {
  id: 'test-e2e-playwright',
  title: 'End-to-end tests with Playwright',
  level: 'Advanced',
  summary:
    'What to cover with browser tests, how Playwright locates elements and waits automatically, how to handle login and test data, how to debug failures with the trace viewer, and how to keep the suite fast and trustworthy in CI.',
  objectives: [
    'Choose the few journeys worth an end-to-end test and write them with role-based locators and web-first assertions',
    'Reuse authentication, control test data and isolate tests from each other',
    'Debug and stabilise failures with traces, retries and screenshots, and run the suite in CI',
  ],
  sections: [
    {
      heading: 'What end-to-end tests are for',
      paragraphs: [
        'An end-to-end (E2E) test drives a **real browser** against your **running app**, usually with a real backend or a test environment, and checks what a user would check: she can sign up, add an item to the cart, pay and see her order. It is the only layer that proves the **whole system works together**, including the parts the lower layers fake: the real server, the real database, the real routing, the real CSS and focus behaviour. That is also why it is the slowest and most fragile layer, so you use it sparingly, as the testing trophy says.',
        'Spend E2E tests on the **critical journeys** that would hurt most if broken: authentication, the main purchase or creation flow, payments, and one smoke test per major area. Do not use them to test every validation message or every edge case, which integration tests cover faster and with far less flakiness. A suite of twenty reliable E2E tests that runs in a few minutes is worth more than two hundred that fail at random and that nobody trusts.',
        '**Playwright** is the leading tool. It drives Chromium, Firefox and WebKit, runs tests **in parallel** in isolated browser contexts, **waits automatically** for elements to be ready, records **traces** for debugging, and has a test runner, assertions and a code generator built in. It controls a browser from outside, so it can test things that jsdom cannot: real layout, real navigation, multiple tabs, file downloads, and responsive behaviour.',
      ],
    },
    {
      heading: 'Locators, auto-waiting and assertions',
      paragraphs: [
        'Playwright follows the same philosophy as Testing Library: find elements **the way users and assistive technology do**. Use **`page.getByRole("button", { name: "Add to cart" })`** first, then `getByLabel`, `getByText`, `getByPlaceholder` and `getByTestId` as a last resort. A **locator** is not an element but a recipe to find one, evaluated **fresh each time it is used**, so it survives re-renders, and it fails if it matches more than one element, which catches ambiguous selectors. Avoid CSS and XPath selectors tied to the DOM structure, since they break with every refactor.',
        'The feature that removes most flakiness is **auto-waiting**. Before an action such as `click()` or `fill()`, Playwright waits until the element is attached, visible, stable (not animating), enabled and able to receive events. You do not write sleeps. For checks, use **web-first assertions**: `await expect(locator).toBeVisible()`, `toHaveText`, `toHaveURL`, `toBeEnabled`. They **retry** until the condition holds or a timeout passes, so they handle asynchronous updates naturally. Never use `page.waitForTimeout()` to "give it a moment": it makes tests slow when the app is fast and flaky when it is slow.',
        'Structure tests around **user outcomes**, one journey per test, with a clear name. Write **independent** tests: each runs in a fresh browser context with its own cookies and storage, so one test cannot depend on another\'s leftovers, and they can run in parallel. For repeated steps, extract a **fixture** or a small helper (the page object pattern, kept thin) rather than copying code.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'tests/checkout.spec.ts',
          code: `import { test, expect } from '@playwright/test';

test('a signed-in user can buy a mug', async ({ page }) => {
  await page.goto('/products');

  await page.getByRole('link', { name: 'Blue mug' }).click();
  await expect(page).toHaveURL(/\\/products\\/blue-mug/);
  await expect(page.getByRole('heading', { name: 'Blue mug' })).toBeVisible();

  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('status')).toHaveText('Added to cart');       // retries until true

  await page.getByRole('link', { name: 'Cart (1)' }).click();
  await page.getByLabel('Card number').fill('4242 4242 4242 4242');          // the provider's test card
  await page.getByRole('button', { name: 'Pay now' }).click();

  await expect(page.getByRole('heading', { name: 'Thank you for your order' })).toBeVisible();
});`,
        },
      ],
    },
    {
      heading: 'Authentication, data and isolation',
      paragraphs: [
        'Logging in through the UI before every test is slow and makes login failures break every test. Playwright lets you **sign in once** and reuse the result: a setup step logs in (or calls the login API directly), saves the cookies and local storage to a file with **`storageState`**, and every test then starts already authenticated. For different roles, such as admin and customer, save one state file for each. Test the login flow itself in one dedicated test, and use the saved state for everything else.',
        '**Test data** is the other source of pain. Tests need known data, and they must not interfere with each other when run in parallel. Create the data a test needs through an **API call or a seeding script** in a fixture, not through the UI, use **unique values** (a random suffix on emails and names) so parallel tests do not collide, and **clean up** afterwards or use a throwaway database. Never depend on data left by a previous test or by hand in a shared environment. Never run E2E tests that change data against production.',
        'Control what you do not own. **`page.route()`** intercepts requests, so you can stub a slow or paid third-party service, simulate a failure of your own API, or block analytics, while the rest of the stack stays real. You can also wait for a specific response with `page.waitForResponse` when a test must be sure that a request completed. Mock sparingly in E2E: every stub is something the test no longer proves.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'playwright.config.ts',
          code: `import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,                       // retry only in CI, and track retried tests
  workers: process.env.CI ? 2 : undefined,
  reporter: [['html'], ['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',                             // record a trace when a retry happens
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run start',           // test the production build
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'setup', testMatch: /auth\\.setup\\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: 'playwright/.auth/user.json' },
      dependencies: ['setup'],                           // log in once, then reuse the state
    },
    { name: 'mobile', use: { ...devices['Pixel 7'], storageState: 'playwright/.auth/user.json' }, dependencies: ['setup'] },
  ],
});

// tests/auth.setup.ts
// import { test as setup } from '@playwright/test';
// setup('sign in', async ({ page }) => {
//   await page.goto('/login');
//   await page.getByLabel('Email').fill(process.env.E2E_EMAIL!);
//   await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
//   await page.getByRole('button', { name: 'Sign in' }).click();
//   await page.waitForURL('/dashboard');
//   await page.context().storageState({ path: 'playwright/.auth/user.json' });
// });`,
        },
      ],
    },
    {
      heading: 'Debugging, visual checks and CI',
      paragraphs: [
        'When a test fails, the **trace viewer** is the tool. A trace records every action with a **DOM snapshot** before and after, the network requests, the console, and a timeline, so you can step through the failing test and inspect the page at each step, locally or from a CI artifact. Set `trace: "on-first-retry"` so that failures in CI come with one. For writing tests, `npx playwright codegen` records your clicks as code, and **UI mode** (`--ui`) lets you run tests with time travel. Treat generated code as a draft, and replace brittle selectors with roles.',
        '**Visual regression** tests use `expect(page).toHaveScreenshot()` to compare against a stored image. They catch unintended visual changes, but are sensitive: fonts and antialiasing differ between operating systems, so generate and compare screenshots **in the same environment**, such as the CI container, **mask** dynamic regions (dates, ads, avatars) and disable animations. Use them for a few stable, important views, not for every page, and review diffs carefully so that updating the baseline is a conscious choice.',
        'In **CI**, run against a **production build** with `webServer`, upload the HTML report and traces as artifacts, and run in a pinned Docker image so browsers match. Use retries sparingly: they hide flakiness, so track tests that needed a retry and fix or remove them. **Shard** across machines when the suite grows. Combine with the accessibility checks from the earlier track, running axe inside the same journeys, so a single pass gives functional and accessibility confidence. And remember the cost: every E2E test has a maintenance price, so delete the ones that no longer protect a journey that matters.',
      ],
      walkthrough: {
        title: 'Investigating a failure that appears only in CI',
        steps: [
          'The checkout test passes locally but fails in CI. The HTML report shows the failing step: clicking "Pay now" timed out.',
          'You download the trace from the CI artifacts and open it in the trace viewer. It shows the DOM snapshot just before the click.',
          'The snapshot shows a cookie banner covering the button. In CI the banner appears because there is no stored consent.',
          'Playwright\'s auto-waiting reported that another element intercepted the click, which is why it timed out instead of clicking blindly.',
          'You set the consent cookie in the test fixture, as a real user\'s earlier choice would have, rather than clicking through the banner in every test.',
          'The test now passes in CI, the trace is kept for the next failure, and you add a separate small test that covers the banner itself.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Retries are a smoke alarm, not a fix',
        body: 'A test that passes only on the second attempt is flaky. Keep retries to protect the pipeline from rare infrastructure noise, but report which tests used them, and fix the cause: a missing wait on a condition, shared data between tests, or an animation. Never sprinkle fixed sleeps.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Playwright docs cover [locators](https://playwright.dev/docs/locators), [authentication](https://playwright.dev/docs/auth), [network mocking](https://playwright.dev/docs/network), the [trace viewer](https://playwright.dev/docs/trace-viewer), [visual snapshots](https://playwright.dev/docs/test-snapshots), [CI setup](https://playwright.dev/docs/ci), [retries](https://playwright.dev/docs/test-retries) and a list of [best practices](https://playwright.dev/docs/best-practices). Combine it with the [axe accessibility integration](https://playwright.dev/docs/accessibility-testing) from the earlier track.',
      ],
    },
  ],
  takeaways: [
    'E2E tests prove the whole system works, so use few, for the critical journeys.',
    'Use role-based locators and web-first assertions that retry; never fixed sleeps.',
    'Auto-waiting checks that elements are visible, stable and enabled before acting.',
    'Reuse login through `storageState`, create data through APIs with unique values, and keep tests independent.',
    'Debug with traces from CI; use `page.route` sparingly for third parties.',
    'Run on a production build in a pinned environment, treat retries as a warning, and keep visual tests few.',
  ],
  recall: [
    {
      prompt: 'Why are web-first assertions better than manual waits?',
      answer: 'They retry until the condition is true or a timeout passes, so they handle asynchronous updates without slowing fast runs or flaking on slow ones.',
    },
    {
      prompt: 'How do you avoid logging in through the UI in every test?',
      answer: 'Log in once in a setup project, save the cookies and storage with `storageState`, and start every test with that state.',
    },
    {
      prompt: 'What does the Playwright trace viewer give you?',
      answer: 'A step-by-step record of a test with DOM snapshots, network, console and timeline, so you can inspect the page at each action, including from CI.',
    },
    {
      prompt: 'Why can visual regression tests fail only on another machine?',
      answer: 'Fonts and antialiasing differ between operating systems, so screenshots should be created and compared in the same environment, with dynamic areas masked.',
    },
  ],
  exercises: [
    {
      title: 'Stabilise and complete the suite',
      prompt:
        'The test below is flaky and slow. List what is wrong (at least six) and rewrite it with proper locators, assertions and test data. Then write a `storageState` setup test and a test that checks the checkout when the payment API returns a 500, using `page.route`.',
      starter: {
        lang: 'ts',
        file: 'exercise.spec.ts',
        code: `test('checkout', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'test@example.com');
  await page.fill('#pw', 'secret');
  await page.click('.btn-primary');
  await page.waitForTimeout(3000);
  await page.click('div.product:nth-child(2) > button');
  await page.waitForTimeout(1000);
  const text = await page.textContent('.toast');
  expect(text).toBe('Added');
  await page.click('text=Pay');
  await page.waitForTimeout(5000);
  expect(await page.isVisible('.thanks')).toBe(true);
});`,
      },
      hints: [
        'Which lines depend on CSS structure, and which on fixed sleeps?',
        'What does the test rely on that is created outside it, like a shared account?',
        'Use page.route to fulfil the payment request with status 500.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'exercise.spec.ts',
          code: `import { test as setup, test, expect } from '@playwright/test';

// auth.setup.ts: sign in once and save the state
setup('sign in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL!);
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/dashboard');
  await page.context().storageState({ path: 'playwright/.auth/user.json' });
});

// checkout.spec.ts (runs already signed in)
test('a user can buy a product', async ({ page }) => {
  await page.goto('/products');
  await page.getByRole('article', { name: 'Blue mug' }).getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('status')).toHaveText('Added to cart');

  await page.getByRole('link', { name: /cart/i }).click();
  await page.getByRole('button', { name: 'Pay now' }).click();
  await expect(page.getByRole('heading', { name: 'Thank you for your order' })).toBeVisible();
});

test('shows a clear error when payment fails', async ({ page }) => {
  await page.route('**/api/payments', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Declined' }) }));

  await page.goto('/cart');
  await page.getByRole('button', { name: 'Pay now' }).click();

  await expect(page.getByRole('alert')).toContainText(/payment failed/i);
  await expect(page.getByRole('button', { name: 'Pay now' })).toBeEnabled();     // the user can retry
});

// Problems fixed: CSS and nth-child selectors, fixed sleeps, UI login on every test, a text locator that
// matches anything, isVisible without waiting (use web-first expect), a shared account and no data setup,
// and no error-path coverage.`,
        },
      ],
      explanation:
        'Role-based locators and retrying assertions replace selectors and sleeps, login is done once with saved state, and the error path is covered by stubbing only the payment call.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A Playwright suite with a setup login, three critical journeys, a stubbed failure, a trace-based diagnosis of a deliberately flaky test and a GitHub Actions workflow that publishes the report.',
    minutes: 70,
    steps: [
      'Install Playwright with `npm init playwright@latest`, configure `webServer` to run your production build, and write one journey test for your app using only role-based locators and `expect` assertions.',
      'Add an `auth.setup.ts` that saves `storageState`, add the project dependency, and confirm tests start signed in. Add a second journey and a test that stubs an API failure with `page.route`.',
      'Write a test with `waitForTimeout` that sometimes fails, run it 20 times with `--repeat-each`, then fix it with web-first assertions. Open a failing run in the trace viewer and describe what the trace showed.',
      'Add a GitHub Actions workflow that installs the browsers, runs the suite with retries and uploads the HTML report and traces as artifacts. Add one `toHaveScreenshot` test with a masked dynamic region.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which locator should you prefer for a Save button?',
      [
        'getByRole with the button name',
        'A CSS nth-child selector',
        'An XPath from the document root',
        'A class name like btn-primary',
      ],
      0,
      'Role and name match how users and assistive technology find the control, and they survive DOM and styling refactors that break structural selectors.',
    ),
    q(
      'Spot the bug',
      'This test is slow when the app is quick and fails when it is slow. What is wrong?',
      [
        'It waits a fixed time, not a condition',
        'It uses the page fixture to drive the browser',
        'It starts the journey on the home route',
        'It imports expect from the Playwright package',
      ],
      0,
      'A fixed sleep wastes time on fast runs and is too short on slow ones. A web-first assertion waits exactly until the condition holds.',
      `await page.getByRole('button', { name: 'Save' }).click();\nawait page.waitForTimeout(3000);\nexpect(await page.isVisible('.saved')).toBe(true);`,
    ),
    q(
      undefined,
      'How should most tests start signed in?',
      [
        'By reusing saved storageState from one setup login',
        'By typing credentials into the login page each time',
        'By disabling authentication in the app',
        'By sharing one browser tab across all tests',
      ],
      0,
      'A setup step logs in once and saves cookies and storage, so each test begins authenticated without the cost and fragility of repeated UI logins.',
    ),
    q(
      undefined,
      'What does Playwright check before it clicks an element?',
      [
        'That it is visible, stable and enabled',
        'That it has a test id attribute',
        'That it is the first element on the page',
        'That it was added in the last second',
      ],
      0,
      'Auto-waiting confirms that the element is attached, visible, not animating, enabled and able to receive the click, which removes most timing flakiness.',
    ),
    q(
      'Spot the bug',
      'A visual test passes on the developer\'s Mac but fails in CI on a pixel difference. What is the likely cause?',
      [
        'Baselines came from a different environment',
        'The test finds the page with a role locator',
        'The application is built in production mode',
        'The whole suite simply has too few tests in it',
      ],
      0,
      'Fonts and antialiasing differ between operating systems. Generate and compare baselines in the same pinned environment, and mask dynamic areas.',
      `await expect(page).toHaveScreenshot('home.png');   // baseline was created on macOS`,
    ),
    q(
      'Which is better',
      'A test passes only on its second attempt in CI. What is the right response?',
      [
        'Find and fix the cause of the flakiness',
        'Raise the retry count to five',
        'Delete the CI job',
        'Add a three second sleep',
      ],
      0,
      'Retries hide flakiness but do not fix it. Use the trace to find the real cause, such as a missing wait or shared data, and correct it.',
    ),
  ],
};
