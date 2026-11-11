import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const testStrategy: LessonSource = {
  id: 'test-strategy',
  title: 'A test strategy that survives deadlines',
  level: 'Intermediate',
  summary:
    'Which test catches which bug at what cost. The pyramid, why a mock in one service proves nothing about another, contract tests that catch breaking API changes before deploy, what a load test measures, and a pipeline ordered so the cheapest checks fail first.',
  objectives: [
    'Choose the cheapest test level that can catch a given bug, and say why higher levels cost more',
    'Use contract checks to detect breaking changes between a service and its callers',
    'Order a CI pipeline for fast feedback and read the results of a load test',
  ],
  sections: [
    {
      heading: 'Every test is a trade between confidence and cost',
      paragraphs: [
        'You now know four kinds of test: unit tests, controller slices, integration tests with a database, and (not yet covered) end-to-end tests that drive the whole system. They differ along two axes that pull against each other. **Confidence**: the further a test reaches into the real system, the more kinds of bug it can catch. **Cost**: the further it reaches, the slower it runs, the more it needs to set up, the more often it fails for reasons unrelated to the change, and the harder a failure is to diagnose.',
        'A unit test runs in a millisecond and points at one method when it fails, but it cannot see wiring or SQL. An end-to-end test proves the user\'s journey works, but takes seconds or minutes, breaks when anything in the chain hiccups, and when it fails the cause could be anywhere. A strategy is a decision about how many tests to place at each level, so that every kind of bug is caught at the **cheapest** level able to catch it.',
        'The usual shape is the **test pyramid**: many unit tests, fewer integration and slice tests, a handful of end-to-end tests. The exact ratio does not matter. The principle does: do not try to catch with a slow test what a fast one could, and do not rely on fast tests to catch what only a slow one can see. The failure patterns on each side are familiar. A team with only unit tests ships broken SQL and bad wiring. A team with only end-to-end tests has a forty-minute suite that people re-run until it goes green and eventually stop trusting.',
      ],
      code: [
        {
          lang: 'text',
          file: 'where to catch what',
          code: `Bug                                              Cheapest level that can catch it
discount rule applied at 9 units, not 10         unit test of the service (fake repository)
quantity 101 returns 200 instead of 400          controller slice test
unique constraint missing in the migration       integration test, real database
two requests oversell the last item              integration test with concurrency
service A sends a field service B now rejects    contract test between A and B
checkout button does nothing in the browser      end-to-end test (one critical journey)
page takes 8 s with 500 users                    load test`,
        },
      ],
      walkthrough: {
        title: 'The same bug, caught at three levels',
        steps: [
          'The bug: someone changes `>=` to `>` in the rule "ten or more units get 10% off". Orders of exactly ten now pay full price.',
          '**Unit level.** A test of the service with quantity 10 fails instantly, in milliseconds, naming `tenUnitsGetTheDiscount` and showing "expected 899 but was 999". The cause is one line away.',
          '**Slice level.** A controller test would pass: the controller returns whatever the mocked service says. The bug is invisible here, so no amount of slice tests would have found it.',
          '**End-to-end level.** A browser test placing an order for ten items would catch it, after launching a browser and a full stack, in thirty seconds, with a failure message such as "expected text 8.99 not found". It does not say which layer is wrong.',
          'All three can catch it, but only the first does so cheaply and precisely. The strategy lesson is to write the rule\'s tests at the unit level, with boundaries, and reserve the end-to-end test for "a customer can complete checkout", not for every rule of arithmetic.',
        ],
      },
    },
    {
      heading: 'Contract tests: your mock is a guess',
      paragraphs: [
        'When service A calls service B, A\'s tests mock B. The mock returns what A\'s author **believes** B returns. B is changed by another team, a field is renamed, and A\'s tests stay green, because they test A against the old belief. The two services pass their separate test suites and fail together in production. Mocking proves nothing about the other side, and integration tests with the real B across team boundaries are slow and brittle.',
        'A **contract test** checks the agreement itself. Two forms are common. **Schema validation**: the provider\'s responses are validated in its own tests against a checked-in description of the contract, usually the OpenAPI document, so it cannot ship a response that breaks the published shape. And **consumer-driven contracts** (Pact is the standard tool): each consumer records the requests it makes and the response fields it relies on; the provider\'s build replays those against the real service and fails if any consumer would break. Either way the check runs in the provider\'s pipeline **before deploy**, which is where the information is useful.',
        'The rules for what counts as breaking are the ones from the API lesson, now made executable. For **responses** (what callers read): removing a field, changing its type, or making a field that was always present optional is breaking; adding a field is safe. For **requests** (what callers send): making an optional field required, adding a new required field, or changing a type is breaking; accepting more is safe. A pipeline step that compares the new contract with the last released one and fails on a breaking change turns a production incident into a red build.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a breaking-change report',
          code: `GET /customers/{id}          response schema, v1.4 -> v1.5

  removed:        phone                          BREAKING  (clients still read it)
  type changed:   id  integer -> string          BREAKING
  no longer required: email                      BREAKING  (clients may now see null)
  added:          loyaltyTier (optional)         ok`,
        },
      ],
    },
    {
      heading: 'Load tests: what they measure',
      paragraphs: [
        'None of the tests so far says anything about **performance under load**: whether the service answers fast when many people use it at once. A **load test** (tools: k6, Gatling, JMeter) simulates many concurrent users running realistic requests against a production-like environment, and measures how the system behaves as the load rises.',
        'Look at the right numbers. **Throughput** is requests per second the system sustains. **Latency** must be read as **percentiles**, not as an average: the median (p50) is what a typical user sees, while p95 and p99 are what your unluckiest users see, and an average hides them. A service with an average of 80 ms and a p99 of 4 seconds is slow for one user in a hundred, and heavy users make many requests. **Error rate** under load matters as much as speed: a service that is fast because it is failing is not fast. Finally watch **saturation**: CPU, memory, connection-pool use, queue depth. They tell you which resource ran out first, and therefore what to fix.',
        'A useful test **ramps up** gradually and finds the knee: the load at which latency starts to climb and errors begin. Run it against realistic data volumes (an empty database lies about query speed), repeat after significant changes, and set a **budget** (for example p95 under 300 ms at 200 requests a second) that fails the pipeline when exceeded. Load tests are expensive to run, so they live in a nightly or pre-release stage, not on every commit.',
      ],
    },
    {
      heading: 'The pipeline: fast feedback first',
      paragraphs: [
        'A **CI pipeline** runs your checks automatically on every change. Order the stages by **cost**, cheapest first, and **stop at the first failure**: there is no point spending twenty minutes on integration tests for code that does not compile. A reasonable order: format and static analysis (seconds), compile and unit tests (a minute), slice and integration tests with containers (several minutes), build the deployable image, deploy to a staging environment and run a few smoke and end-to-end tests, and then, in a slower scheduled stage, the load and security scans.',
        'Keep the wall-clock time of the main stages **visible**, and defend it. A pipeline that takes forty minutes is one that people bypass, batch changes to avoid, or merge without waiting for. When it gets slow, parallelise independent stages and cache dependencies, and move the slowest checks to a later stage or a schedule, rather than delete them.',
        'Treat **flaky tests** as defects, not weather. A test that fails randomly teaches the team to ignore red builds, which defeats the whole mechanism. When one flakes, quarantine it (move it out of the blocking path), file a ticket with a deadline, and fix its cause: shared state, a sleep, an uncontrolled clock. Never fix a flaky test by re-running it until it passes.',
        'Finally, be honest about coverage. A coverage number tells you which code **no test touches**, which is a useful list of risks. It cannot tell you that tested code is checked well. Use it to find gaps, never as a target to hit.',
      ],
      callout: {
        tone: 'tip',
        title: 'When a bug escapes, ask which level should have caught it',
        body: 'After every production bug, write the test, and put it at the **cheapest level that would have caught it**. Over time your suite becomes a record of the failures your system has actually had, placed where they cost least to catch.',
      },
    },
  ],
  takeaways: [
    'Each test level trades confidence against cost: put every check at the cheapest level that can catch the bug.',
    'The pyramid: many unit tests, fewer slice and integration tests, a handful of end-to-end journeys.',
    'A mock in service A proves nothing about service B: use schema validation or consumer-driven contract tests.',
    'Removing or retyping a response field, or adding a required request field, is a breaking change a pipeline can detect.',
    'Load tests report throughput, percentile latency (p95, p99), error rate and saturation, against a budget.',
    'Order the pipeline cheapest first, stop at the first failure, and treat flaky tests as defects.',
  ],
  exercises: [
    {
      title: 'Place each check at the right level',
      prompt:
        'For each, name the cheapest level that can catch the problem: **unit**, **slice**, **integration**, **contract**, **end-to-end** or **load**. Then, for (g), decide whether the schema change is breaking.\n\n(a) A rounding error in the tax calculation. (b) A `PUT` with an invalid body returns 500 instead of 400. (c) A migration forgets the index and the "recent orders" query scans the table. (d) The payments team renames `amount` to `amountCents` in a response your service parses. (e) The checkout page cannot be completed in Safari. (f) The service holds up at 100 requests per second but errors at 400. (g) A response changes `total` from `integer` to `string`, and adds an optional `currency`.',
      hints: [
        'Where does the code that could be wrong actually live: in Java logic, in HTTP mapping, in SQL, at a service boundary, in the browser, or in resource limits?',
        'For (c), would any fake database show the missing index?',
        'For (g), apply the rules for response changes: one of the two changes breaks callers.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) unit          Pure logic: test boundaries and rounding with many cheap cases.
(b) slice         Validation and the advice that renders the error: HTTP-layer behaviour.
(c) integration   Only a real database and realistic data show the plan and the timing.
(d) contract      Your mock still returns "amount"; only a check against the real contract notices.
(e) end-to-end    A browser-level behaviour: one critical journey test, run in the target browsers.
(f) load          Concurrency and resource limits appear only under simulated traffic.
(g) breaking      The type change breaks callers that parse total as a number. Adding the optional currency is safe.`,
        },
      ],
      explanation:
        'In each case the bug lives in exactly one layer. The cheapest test is the one that exercises that layer and nothing more.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Three pieces of test infrastructure: a contract checker that validates a response against a schema, a breaking-change detector for request and response schemas, and a fail-fast pipeline runner that orders stages cheapest first.',
    minutes: 50,
    steps: [
      'Run `./lab test-strategy`. `Schema` is given: a map from field name to `(type, required)`, with types `string`, `integer`, `boolean` and `number`.',
      '`ContractChecker.violations(schema, response)`: report a `missing: <field>` for a required field that is absent or null, and `wrong type: <field>` for a present value of the wrong type. Extra fields are allowed (callers must tolerate them). Return the messages sorted.',
      '`BreakingChanges.forResponse(old, new)` and `forRequest(old, new)` apply the two rule sets from the lesson. Messages and the exact rules are in the Javadoc: sort the result.',
      '`PipelineRunner.run`: sort the stages by their duration, shortest first (stable for ties), run them in that order, and stop at the first failure. The result lists executed stages, the failed one if any, the skipped ones, and the minutes actually spent.',
      'The pipeline tests show how much time fail-fast saves when a cheap stage fails.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'The rule "orders of 10 or more get a discount" has an off-by-one bug. Which test finds it fastest and points at the exact cause?',
      [
        'A browser test placing a 10-item order',
        'A load test at 500 users',
        'A unit test of the service at 10',
        'A controller slice test with a mock',
      ],
      2,
      'A unit test at the boundary runs in milliseconds and its failure names the rule and the values. The browser test could also find it, but slowly and without saying which layer is wrong. A slice test mocks the service and cannot see it.',
    ),
    q(
      'Spot the bug',
      'Both services\' test suites are green, but after deploying the payments team\'s change, your service fails in production. What was missing?',
      [
        'More unit tests of your parser',
        'A contract check against the provider',
        'A larger mock of the payments service',
        'A faster build for your pipeline',
      ],
      1,
      'Your mock encodes your belief about the response. Only a check of the real contract (schema validation or a consumer-driven contract) in the provider\'s pipeline detects that `amount` was renamed.',
    ),
    q(
      'Predict the output',
      'Which of these schema changes to a RESPONSE is a breaking change for existing callers?',
      [
        'Adding an optional `currency` field',
        'Adding a new endpoint `/health`',
        'Changing `id` from integer to string',
        'Adding a field to the OpenAPI examples',
      ],
      2,
      'Callers parse `id` as a number, so a string breaks them. Adding optional fields or endpoints is backward compatible, because well-behaved clients ignore what they do not know.',
    ),
    q(
      undefined,
      'A load test reports an average latency of 90 ms. Why is that not enough to say the service is fast?',
      [
        'Averages hide the slow tail',
        'Averages ignore failed requests',
        'Load tools cannot measure averages',
        'Latency should be measured in seconds',
      ],
      0,
      'A few very slow requests barely move the average but are what the unluckiest users, and heavy users, experience. Read p95 and p99, together with the error rate and saturation.',
    ),
    q(
      undefined,
      'In which order should a CI pipeline run its stages?',
      [
        'Slowest stage first',
        'Alphabetical by stage name',
        'Cheapest first, stop on failure',
        'All stages at once, ignore errors',
      ],
      2,
      'Cheap checks (format, compile, unit tests) fail in seconds and spare the expensive stages from running on broken code. Stop at the first failure for fast feedback.',
    ),
    q(
      'Spot the bug',
      'Developers complain that a failing unit test is only reported after twenty minutes. What is wrong with this pipeline?',
      [
        'The stages should run in parallel',
        'The slowest stage runs first',
        'The lint stage is too short',
        'Unit tests need their own job',
      ],
      1,
      'Stages should run cheapest first so a cheap failure stops the pipeline early. Running the 18-minute end-to-end stage before the unit tests delays the quickest, most precise feedback.',
      `stages:
  - name: e2e          # 18 min
  - name: integration  #  9 min
  - name: unit         #  2 min
  - name: lint         #  1 min`,
    ),
    q(
      'Predict the output',
      'The response schema changes between releases as shown. How many changes are breaking for existing callers?',
      ['0', '1', '2', '3'],
      2,
      'Changing `id` from integer to string and making `email` optional (callers may now see null) both break callers. Adding the optional `currency` field is safe.',
      `v1:  id: integer (required)   email: string (required)
v2:  id: string  (required)   email: string (optional)   currency: string (optional)`,
    ),
  ],
  recall: [
    {
      prompt: 'Explain the test pyramid and the principle behind it.',
      answer:
        'Many fast unit tests, fewer slice and integration tests, a handful of end-to-end tests. Each level trades confidence against cost (speed, setup, flakiness, diagnosability), so every check should sit at the cheapest level that can catch the bug, and slow tests should not be used for what a fast one covers.',
    },
    {
      prompt: 'Why do mocks not protect against breaking changes between services, and what do contract tests do?',
      answer:
        'A mock returns what the consumer believes the provider returns, so it stays green when the provider changes. A contract test checks the agreement itself: the provider validates its real responses against the published schema, or replays the requests and fields each consumer relies on (consumer-driven contracts, such as Pact), in the provider\'s pipeline before deploy.',
    },
    {
      prompt: 'What do you read from a load test, and how do you treat flaky tests?',
      answer:
        'Throughput, latency percentiles (p50, p95, p99, never just the average), error rate, and saturation of CPU, memory, pools and queues, ramping up to find the knee and failing against a budget. A flaky test is a defect: quarantine it, find the cause (shared state, sleeps, uncontrolled time) and fix it, never rerun until green.',
    },
  ],
};
