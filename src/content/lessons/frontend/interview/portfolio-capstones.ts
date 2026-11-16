import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const portfolioCapstones: LessonSource = {
  id: 'interview-portfolio-capstones',
  title: 'Capstone projects and a portfolio that proves senior skill',
  level: 'Advanced',
  summary:
    'Three capstone projects that exercise the whole path (a product with Next.js, a performance and accessibility case study, an AI feature with evals), and how to present them with decisions, measurements and honest write-ups.',
  objectives: [
    'Choose capstone projects that demonstrate depth in rendering, data, quality, performance and AI, not a list of technologies',
    'Document each project with the problem, the decisions, the measurements and the trade-offs, using a short case study',
    'Present work in a portfolio and in interviews so a reviewer can verify it quickly',
  ],
  sections: [
    {
      heading: 'What a reviewer looks for',
      paragraphs: [
        'A reviewer skimming a portfolio has about two minutes and one question: **can this person ship and maintain real software?** Another to-do app or a weather clone with a pretty gradient does not answer it. What answers it is evidence of **decisions under constraints**: why this rendering strategy, how the data is cached and invalidated, how failures look, what the Lighthouse and accessibility results are, what the tests cover and what was cut. A small project with a clear write-up beats a big one that you cannot explain.',
        'At the intermediate-to-senior level the bar moves from "I used React" to "I can explain the trade-offs". That means choosing projects that **force trade-offs**: real data with loading and error states, authentication, a cache that can go stale, a list that is large enough to need virtualisation, a form with real validation, a feature that must work offline or on a slow phone. Pick problems where there is more than one defensible answer and write down why you chose yours.',
        'Make the work **verifiable**. A live URL that loads quickly, a repository with a clear README, a commit history that shows progress, CI that runs the tests, and a short case study. Remove broken links and abandoned half-projects, because a reviewer remembers the weakest thing they see. Two or three strong projects are better than ten shallow ones, and every one of them should be something you are comfortable being questioned about for twenty minutes.',
      ],
    },
    {
      heading: 'Three capstones that cover the path',
      paragraphs: [
        '**Capstone 1: a product with Next.js.** Build something with real users in mind, such as a booking tool, a small marketplace or a team knowledge base. Include authentication, a database, server components with deliberate caching and revalidation, a mutation flow with optimistic updates and error handling, validation with a shared schema on client and server, and a test suite (unit, component and a few Playwright journeys). Deploy it with preview environments, error tracking and basic analytics. The write-up covers **why each route is static, dynamic or streamed**, how cache invalidation works and what happens when the API fails.',
        '**Capstone 2: a performance and accessibility case study.** Take an existing slow, inaccessible site (your own old project or an open-source app), **measure first** with Lighthouse, the Performance panel and real-user metrics, then improve it in documented steps: image formats and sizes, font loading, code splitting, removing unused JavaScript, avoiding layout shift, improving interaction latency, fixing keyboard and screen reader problems. Record the numbers before and after for each change. The artefact is the **before and after table and the reasoning**, which proves you can diagnose instead of guessing.',
        '**Capstone 3: an AI feature with evals.** Add a model-powered feature to a product: a draft reply, a search assistant over documents, or a structured extractor. Build it the way the AI track taught: a server route that holds the key, streaming with Stop, validated structured output, safe markdown rendering, an eval set with adversarial cases and a score you improved, guardrails, fallbacks and a cost per successful task. The write-up shows **the eval table**, the failures you found and how you fixed them, which is rare and impressive because most AI demos have none.',
      ],
      code: [
        {
          lang: 'md',
          file: 'CASE-STUDY.md (template)',
          code: `# <Project name>: one-sentence outcome

## Problem
Who is it for, what was slow, broken or missing? (3-4 sentences)

## Constraints
Time, team, data, devices, budget, anything that limited the choices.

## Key decisions
| Decision | Options considered | Chosen | Why |
|---|---|---|---|
| Rendering | static / SSR / client | ... | ... |
| Data and caching | ... | ... | ... |

## Results (measured)
| Metric | Before | After | How measured |
|---|---|---|---|
| LCP (mobile, 4x slowdown) | 4.8 s | 2.1 s | Lighthouse + field data |
| Tests passing | - | 142 | CI |

## What went wrong
One real mistake or dead end and what you learned.

## What I would do next
Honest limits and the next two improvements.

Links: live site, repository, tests, short demo video.`,
        },
      ],
      walkthrough: {
        title: 'Turning a slow site into a case study',
        steps: [
          'You pick a site you built two years ago. Lighthouse on a simulated mid-range phone shows LCP of 4.8 seconds, a layout shift score of 0.31 and 1.2 MB of JavaScript.',
          'You record the baseline in a table with the exact test conditions, so that later numbers are comparable, and note which user journeys matter most.',
          'The performance trace shows the hero image is the LCP element and is a 1.6 MB PNG. You convert it to a sized AVIF with a `srcset` and preload it; LCP falls to 3.1 seconds. You record the change and the measurement.',
          'The bundle analysis finds a charting library loaded on every page. You load it only on the dashboard route, cutting 380 KB from the home page. Layout shift drops after reserving image space and fixing a late-loading font.',
          'An accessibility audit finds unlabeled form fields and a modal that traps nobody. You fix both, add keyboard tests and record the axe results before and after.',
          'The final write-up is one page: the table, three decisions with the alternatives you rejected, one change that did not help, and a link to the commits. A reviewer can verify every number in minutes.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Numbers beat adjectives',
        body: '"Optimised the site" says nothing. "LCP 4.8 s to 2.1 s on a throttled phone, measured with Lighthouse and field data" can be checked, questioned and trusted.',
      },
    },
    {
      heading: 'Presenting it: portfolio, repository and interview story',
      paragraphs: [
        'Keep the portfolio simple and fast: a short introduction, two or three projects each with a one-line outcome, a screenshot or short video, links to the live site and code, and a link to the case study. Make it accessible and performant, because a portfolio with a poor Lighthouse score contradicts its own claims. Put the **strongest project first**, and write for a reader who will not scroll: the result and your role in the first few lines.',
        'In the **repository**, the README is the front door. State what the project is, how to run it in three commands, the architecture in a diagram or a paragraph, the key decisions and links to the case study. Keep a clean history, a working CI badge and a few meaningful tests. Do not commit secrets, and pin your dependencies. If part of the project was built with AI assistance, say so plainly and be able to explain every part of it, since being unable to explain your own code is far worse than having used a tool.',
        'Prepare **stories**, not scripts. For each project be ready to tell, in about two minutes, the problem, one hard decision and its trade-offs, something that went wrong and what changed afterwards, and a measurable result. Interviewers will probe the weakest point, so choose it yourself and speak about it honestly. **Open-source contributions**, a technical post that explains something you actually learned and talks given at a meetup all add credible evidence, and a single merged pull request to a well-known project shows you can work in someone else\'s codebase.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Browse the [front end interview handbook](https://www.frontendinterviewhandbook.com/) for portfolio and resume advice, the [web.dev performance guides](https://web.dev/performance) for measuring methods, and the [Next.js learning course](https://nextjs.org/learn) for a starting point. Review [roadmap.sh frontend](https://roadmap.sh/frontend) to check your projects touch every area.',
      ],
    },
  ],
  takeaways: [
    'A reviewer wants evidence of decisions under constraints, not a list of technologies.',
    'Choose projects that force trade-offs: caching, failures, scale, accessibility and cost.',
    'The three capstones are a Next.js product, a measured performance and accessibility case study, and an AI feature with evals.',
    'Write a short case study: problem, constraints, decisions, measured results, what went wrong, what next.',
    'Make everything verifiable: live URL, clear README, CI, tests and a clean history.',
    'Prepare two-minute stories with a hard decision, a mistake and a result, and be honest about AI assistance.',
  ],
  recall: [
    {
      prompt: 'What do reviewers want from a portfolio project?',
      answer: 'Evidence of decisions under constraints, such as trade-offs, measurements, failures handled and tests, that shows you can ship and maintain software.',
    },
    {
      prompt: 'What should the performance case study contain?',
      answer: 'A measured baseline, each change with its before and after numbers and method, the reasoning, and changes that did not help.',
    },
    {
      prompt: 'What makes the AI capstone stand out?',
      answer: 'A real eval set with adversarial cases and a score you improved, plus guardrails, fallbacks and cost per successful task.',
    },
    {
      prompt: 'How should AI assistance be handled in a project?',
      answer: 'Say plainly that it was used and be able to explain every part of the code, because unexplained code is the real problem.',
    },
  ],
  exercises: [
    {
      title: 'Write the case study before the code',
      prompt:
        'Choose one capstone and fill in the case study template before building: problem, constraints, three decisions with options, the metrics you will measure and how, and the two riskiest unknowns. Then list what you will cut if you run out of time.',
      starter: {
        lang: 'md',
        file: 'plan.md',
        code: `# Capstone: 

## Problem

## Constraints

## Decisions to make (with options)

## Metrics and how I will measure them

## Riskiest unknowns

## What I will cut first`,
      },
      hints: [
        'Pick metrics you can actually measure on your own: LCP, test count, eval pass rate, cost per request.',
        'A decision with only one option is not a decision; write the alternative you rejected.',
        'What is the smallest version that still proves the main skill?',
      ],
      solution: [
        {
          lang: 'md',
          file: 'plan.md',
          code: `# Capstone: Team knowledge base (Next.js)

## Problem
Teams lose answers in chat. A searchable, permissioned knowledge base with fast pages and an AI answer box with sources.

## Constraints
Four weeks, solo, free hosting tier, mobile-first, must work with keyboard only.

## Decisions to make (with options)
Rendering: static with on-demand revalidation vs fully dynamic. Search: database full text vs a hosted index. Editor: markdown
textarea vs rich text. Auth: managed provider vs own sessions.

## Metrics and how I will measure them
Mobile LCP under 2.5 s (Lighthouse, throttled), 40 eval cases for the answer box with 90% pass, 0 axe violations on key pages,
30 tests, p95 answer time and cost per answer.

## Riskiest unknowns
Cache invalidation after edits; permission filtering in retrieval; streaming through the host.

## What I will cut first
Rich text editor, comments, notifications.`,
        },
      ],
      explanation:
        'Planning decisions, metrics and cuts first keeps the project small and turns the build into evidence. Each unknown becomes something worth writing about afterwards.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'One finished capstone with a live URL, a clear README, tests, measured results and a published case study, plus a two-minute spoken story for it.',
    minutes: 240,
    steps: [
      'Pick one of the three capstones and write the plan from the exercise. Cap the scope so that it is finished in the time you have.',
      'Build and deploy it with CI, tests and error tracking. Record measurements as you go, with the method, so that no number is made up later.',
      'Write the case study with the template, a README with a three-command start and a diagram, and a short demo video. Remove broken or unfinished projects from your profile.',
      'Record yourself telling the story in two minutes (problem, a hard decision, a mistake, a result). Ask one person to question the weakest point and note the answers you could not give.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which portfolio piece is most convincing for a senior role?',
      [
        'A small app with measured trade-offs',
        'Ten tutorial clones with gradients',
        'A long list of technology logos',
        'A large app with no write-up',
      ],
      0,
      'Reviewers look for decisions, measurements and verifiable results. A small, well-explained project shows that better than quantity.',
    ),
    q(
      undefined,
      'What is the first step of the performance case study?',
      [
        'Measure a baseline',
        'Rewrite the whole site',
        'Install a faster framework',
        'Compress every file at once',
      ],
      0,
      'Without a baseline you cannot show improvement or know what matters. Measure first, then change one thing at a time.',
    ),
    q(
      'Spot the bug',
      'What is the weakness of this claim in a project write-up?',
      [
        'It has no measurement or method',
        'It uses the word site',
        'It mentions the home page',
        'It is a short sentence',
      ],
      0,
      'A claim without numbers or a method cannot be checked. State the metric, the conditions and the before and after values.',
      `Optimised the website and made it much faster and more accessible for all users.`,
    ),
    q(
      undefined,
      'You used an AI tool to write part of a project. What is the best approach?',
      [
        'Say so, and be able to explain it',
        'Hide it and hope nobody asks',
        'Remove those files from the repository',
        'Avoid questions about that code',
      ],
      0,
      'Honesty is expected, and the real risk is being unable to explain code you present as yours.',
    ),
    q(
      'Which is better',
      'Which README opening works best for a reviewer with two minutes?',
      [
        'What it is, a screenshot and a three-command start',
        'A history of how the idea came about',
        'A full list of every dependency version',
        'Pages of unrelated personal background',
      ],
      0,
      'Reviewers want to understand and run the project quickly. Lead with purpose, a visual and a short start, then link deeper details.',
    ),
    q(
      undefined,
      'What does an eval table in an AI project show a reviewer?',
      [
        'Quality was measured and improved',
        'The model is very large',
        'The prompt is very long',
        'The UI uses a dark theme',
      ],
      0,
      'A scored eval set with before and after results is evidence of engineering discipline that most AI demos lack.',
    ),
  ],
};
