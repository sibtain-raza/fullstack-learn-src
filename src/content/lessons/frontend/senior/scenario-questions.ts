import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const scenarioQuestions: LessonSource = {
  id: 'senior-scenario-questions',
  title: 'Senior scenario questions: debugging, migrations, reviews and triage',
  level: 'Advanced',
  summary:
    'The open scenario prompts senior loops use (a slow dashboard, an intermittent bug, a migration, a code review, a frontend versus backend bug, a failed release), each with a repeatable answer structure, model reasoning and the RFC format for proposing large changes.',
  objectives: [
    'Answer open scenarios with a structure: clarify, reproduce and measure, hypothesise, change one thing, verify and prevent',
    'Plan a safe migration with incremental steps, flags, measurement and rollback, and write it as a short RFC',
    'Review a pull request and triage a bug by evidence, with feedback that is specific and kind',
  ],
  sections: [
    {
      heading: 'How to answer an open scenario',
      paragraphs: [
        'Senior loops use questions with no single right answer: "How would you debug a slow dashboard?", "How would you migrate a large codebase from one pattern to another?", "How would you review a junior engineer\'s solution that works but is hard to maintain?", "How would you decide whether a bug belongs in frontend, backend, data or product logic?" Guides describe the marking clearly: **useful answers are specific**. Name the constraints, name the risk, make a trade-off and explain how you would **verify** the result. Reciting a list of techniques scores poorly, and saying "it depends, and here is on what" followed by a decision scores well.',
        'Use one structure for all of them. **Clarify**: ask what the user sees, how often, since when, how many users and what has changed. **Reproduce and measure**: get the failing case, and find numbers (a trace, a metric, an error rate) before theorising. **Hypothesise**: list likely causes ordered by probability and cost to test. **Change one thing** and measure again, so that you know what worked. **Verify and prevent**: confirm in production-like conditions, add a test, a budget or an alert so that it does not recur, and write down what you learned. Saying this out loud while applying it to the specific scenario is the core skill.',
        'Keep the **user and the business** in view. A senior engineer is expected to ask about the impact (how many users, which journey, what revenue), to choose the smallest safe change first, to communicate status while the issue is open and to balance fixing the symptom now with the cause later. Mention **trade-offs openly**: a quick patch behind a flag now and a real fix next sprint, or a short outage-risk window against a long migration. Interviewers read this as ownership.',
      ],
    },
    {
      heading: 'Model answers for the common scenarios',
      paragraphs: [
        '**A slow dashboard.** Clarify what is slow (first load, an interaction, a specific widget), for whom (all users, slow devices, large accounts) and since when. Measure: Lighthouse and field data for load, the Performance panel for interactions and the Network panel for waterfalls and large responses. Typical causes and fixes: a huge bundle (analyse and split), render-blocking requests in a chain (parallelise or move to the server), an oversized API response (paginate, select fields), unvirtualised long lists, expensive work in render (profile, memoise only the proven hot spot), and layout thrash. Change one thing, re-measure, add a performance budget and a real-user metric alert.',
        '**An intermittent bug.** Intermittent usually means timing, state or environment. Gather evidence first: logs, error tracking with breadcrumbs and session replay if available, the device and browser distribution, and the sequence of user steps. Hypotheses to test: a race between requests (stale response overwrote newer data), an effect with a missing dependency or cleanup, a cache serving old data, an unhandled edge case in data, or a flag state. Reproduce by controlling the timing (throttle the network, slow one request, double click), write a failing test, fix the cause and add the test. Say that you would not "fix" it by adding a retry or a timeout until you understand the cause.',
        '**Frontend, backend or product bug?** Decide by evidence at the boundary: inspect the network request and response. If the response is wrong, the bug is upstream (backend, data or contract); if the response is right and the UI is wrong, it is frontend; if both match the spec but the behaviour is unwanted, it is a product decision. Reproduce with the actual request, check the API contract and the schema, and bring the owning team the evidence (request id, payload, expected and actual), not a guess. Fix the contract mismatch at the boundary and add a contract test so that it cannot silently drift.',
        '**A large migration** (class components to hooks, a router change, a state library swap, Pages Router to App Router, a design system adoption). The pattern is **incremental, reversible and measured**. Write a short RFC; inventory the surface and rank by risk; create the new path next to the old one; migrate one low-risk slice first to learn; use a codemod or lint rule for the mechanical part and a rule that blocks new uses of the old pattern; put risky steps behind flags with a rollback; track progress with a visible metric (percentage migrated, remaining files); keep the product shipping throughout; and set an end date for removing the old code. Warn against the "big bang" rewrite and say why.',
        '**Reviewing a junior engineer\'s working but hard-to-maintain code.** Separate **blocking** issues (bugs, security, accessibility, missing tests for risky logic) from **suggestions** (naming, structure). Ask questions before making claims ("what happens when this list is empty?"), explain the reason behind each suggestion and point to a concrete example or a small refactor, praise what is good, and agree on what must change now versus a follow-up. Offer a short pairing session for the biggest structural point. The aim is the engineer\'s growth and the codebase\'s health, not winning the review.',
      ],
      code: [
        {
          lang: 'md',
          file: 'RFC-template.md',
          code: `# RFC: <title>

Status: draft | in review | accepted | superseded     Owner:     Reviewers:     Date:

## Problem
What hurts, for whom, with evidence (metrics, incidents, tickets). Why now?

## Goals and non-goals
- Goals: measurable outcomes.
- Non-goals: what this deliberately does not do.

## Proposal
The design in enough detail to review. Diagram if useful.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Do nothing | | | |
| Option B | | | |

## Migration and rollout
Steps, flags, order of teams, how old and new coexist, rollback plan, end date for removal.

## Risks and mitigations
Performance, accessibility, security, cost, team load.

## Success metrics
How we will know it worked, and when we will check.

## Open questions
Decisions needed from reviewers.`,
        },
      ],
      walkthrough: {
        title: 'Debugging "the dashboard is slow" in an interview',
        steps: [
          'Clarify: "Slow on first load or when interacting? For everyone, or accounts with a lot of data? Did it start after a release?" The interviewer says first load, mostly large accounts, since a recent release.',
          'Measure: "I would run Lighthouse on a throttled mobile profile and look at field data for LCP and INP, then a performance trace and the network waterfall for a large account."',
          'Hypotheses, by likelihood: a new heavy dependency in the main bundle, a large unpaginated API response for big accounts, a request waterfall created by the release. The bundle analyser and the network panel test each quickly.',
          'Change one thing: the trace shows a 1.1 MB charting library in the first chunk and a 4 MB response. Defer the chart and paginate the endpoint, re-measuring after each. LCP falls from 5.2 to 2.4 seconds.',
          'Prevent: add a bundle budget and an API response size alert, and a performance test for a large-account fixture in CI.',
          'Communicate: post the cause, the fix and the numbers to the team, and note the follow-up (virtualise the large table) with an owner.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Measure, change one thing, measure again',
        body: 'In any debugging scenario, show that you get numbers first, change one variable at a time and finish by preventing recurrence with a test, budget or alert.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'GreatFrontEnd\'s [guide to senior frontend skills](https://www.greatfrontend.com/blog/senior-frontend-developer-skills) lists the scenario prompts above, and their [frontend mock interview guide](https://www.greatfrontend.com/blog/frontend-mock-interview) shows how to run and score a practice session. Read web.dev on [debugging performance](https://web.dev/learn/performance) and the [React docs on you might not need an effect](https://react.dev/learn/you-might-not-need-an-effect) for the common bug patterns, and practise by writing an RFC for a migration in your own project.',
      ],
    },
  ],
  takeaways: [
    'Open scenarios reward specifics: constraints, risks, trade-offs and how you will verify.',
    'Use one structure: clarify, reproduce and measure, hypothesise, change one thing, verify and prevent.',
    'Decide frontend, backend or product by inspecting the network boundary and the contract.',
    'Migrations are incremental, reversible and measured, with an RFC, flags, a rollback and an end date.',
    'Reviews separate blocking issues from suggestions, ask questions and explain reasons.',
    'Always finish with prevention: a test, a budget or an alert, and communicate the result.',
  ],
  recall: [
    {
      prompt: 'What is the structure for answering any debugging scenario?',
      answer: 'Clarify, reproduce and measure, hypothesise, change one thing, then verify and prevent recurrence.',
    },
    {
      prompt: 'How do you decide whether a bug is frontend or backend?',
      answer: 'Inspect the network request and response: wrong response means upstream, right response with wrong UI means frontend, and both matching the spec points to a product decision.',
    },
    {
      prompt: 'What are the key properties of a safe migration?',
      answer: 'Incremental, reversible and measured: a new path beside the old, flags and rollback, progress metrics and a date to remove the old code.',
    },
    {
      prompt: 'What does a good code review separate?',
      answer: 'Blocking issues such as bugs, security and accessibility, from suggestions about style and structure.',
    },
  ],
  exercises: [
    {
      title: 'Write an RFC for a migration',
      prompt:
        'Your team has 400 class components and wants to move to function components with hooks while shipping features. Write an RFC using the template: problem with evidence, goals and non-goals, proposal, two alternatives, migration and rollout with a rollback plan, risks, success metrics and open questions.',
      starter: {
        lang: 'md',
        file: 'rfc.md',
        code: `# RFC: Move class components to function components

## Problem

## Goals and non-goals

## Proposal

## Alternatives considered

## Migration and rollout

## Risks and mitigations

## Success metrics

## Open questions`,
      },
      hints: [
        'What evidence shows that the class components cost the team something?',
        'How can new and old code coexist while features keep shipping?',
        'What stops people from adding new class components?',
      ],
      solution: [
        {
          lang: 'md',
          file: 'rfc.md',
          code: `# RFC: Move class components to function components

## Problem
400 class components block use of hooks-based libraries; new hires are slower (onboarding survey); 31% of recent bugs came from lifecycle misuse. React docs steer new work to function components.

## Goals and non-goals
Goals: no new class components within one month; 70% of components migrated in two quarters; no regression in errors or LCP.
Non-goals: rewrite state management; change visual design; migrate stable leaf components with no planned changes.

## Proposal
Migrate by touch: any file edited for a feature is converted if cheap. A codemod handles the mechanical cases; a lint rule blocks new class components. Prioritise by change frequency and bug history.

## Alternatives considered
Do nothing (cost keeps growing); big-bang rewrite (high risk, blocks features); migrate only by touch with no tooling (too slow, inconsistent).

## Migration and rollout
Pilot: five low-risk components in one team. Then codemod batches per owner, each behind existing tests; error boundaries unchanged. Rollback: revert the batch; one batch per pull request. End date: remaining classes tracked on a dashboard and removed by end of Q3.

## Risks and mitigations
Behaviour changes in lifecycle ordering (tests plus review checklist); merge conflicts (small batches); team load (budget 10% time).

## Success metrics
Share migrated, class count trend, lifecycle bug count, error rate and LCP unchanged.

## Open questions
Do we upgrade the test library first? Who owns the codemod?`,
        },
      ],
      explanation:
        'The RFC states evidence-backed problems and non-goals, uses a reversible migrate-by-touch plan with tooling and a lint rule, names risks and sets measurable metrics and an end date, which is the shape reviewers expect.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Four written scenario answers (slow dashboard, intermittent bug, frontend versus backend bug, migration RFC) and a recorded mock answer for each, scored against the structure.',
    minutes: 150,
    steps: [
      'For each scenario, write the answer in the clarify, measure, hypothesise, change one thing, verify and prevent structure, naming at least two concrete tools or metrics and one trade-off.',
      'Write a full RFC for a real migration in your own project, including alternatives, rollback and success metrics.',
      'Record each answer aloud in three minutes and score it: did you ask clarifying questions, give numbers, make a decision, say how to verify and mention prevention?',
      'Ask a friend to review a deliberately messy pull request with you, and write the review comments, separating blocking issues from suggestions.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should come first when asked how to debug a slow page?',
      [
        'Clarify and measure',
        'Rewrite the slowest component',
        'Add memoisation everywhere',
        'Upgrade the framework version',
      ],
      0,
      'Without measurements you are guessing. Clarify what is slow and for whom, then get numbers before changing anything.',
    ),
    q(
      undefined,
      'The API response is correct but the screen shows the wrong value. Where is the bug likely to be?',
      [
        'In the frontend',
        'In the database engine',
        'In the product requirements',
        'In the network cable',
      ],
      0,
      'A correct response with a wrong UI points to the frontend code that consumes or renders the data.',
    ),
    q(
      'Spot the bug',
      'A teammate fixes an intermittent failure like this. What is wrong with the approach?',
      [
        'It hides the cause with a retry',
        'It uses a promise',
        'It has a constant for the delay',
        'It names the function clearly',
      ],
      0,
      'Retries and delays can mask a race or state bug instead of fixing it. Find the cause, reproduce it and add a test.',
      `async function loadData() {\n  try {\n    return await fetchData();\n  } catch {\n    await sleep(1000);\n    return fetchData();   // "fixes" the flaky failure without understanding it\n  }\n}`,
    ),
    q(
      undefined,
      'Which migration approach is most appropriate for a large codebase?',
      [
        'Incremental, reversible and measured',
        'A single big-bang rewrite over a weekend',
        'Pause all feature work for a quarter',
        'Migrate only the files nobody uses',
      ],
      0,
      'Small reversible steps with measurement keep the product shipping and make problems cheap to undo.',
    ),
    q(
      'Which is better',
      'You review a junior engineer\'s working but messy code. What should you do?',
      [
        'Split blockers from suggestions and ask',
        'Rewrite it yourself and merge it without telling the author',
        'List every style issue as a blocker for the author to fix',
        'Approve it with no comments to keep the review moving fast',
      ],
      0,
      'Clear priorities, questions and reasons help the author learn while keeping the codebase healthy.',
    ),
    q(
      undefined,
      'What should every debugging answer end with?',
      [
        'A test, budget or alert to prevent recurrence',
        'A promise to be more careful in future',
        'A longer timeout on the failing call',
        'A note that the bug was rare',
      ],
      0,
      'Prevention turns a one-off fix into lasting protection and shows ownership.',
    ),
  ],
};
