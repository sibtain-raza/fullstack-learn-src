import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const aiCodingWorkflow: LessonSource = {
  id: 'ai-coding-workflow',
  title: 'Working with AI coding tools: brief, constrain, verify',
  level: 'Intermediate',
  summary:
    'How to get dependable results from AI coding assistants: give them context and a clear goal, keep changes small, make the checks automatic, and review the output for the specific mistakes these tools make, such as invented APIs and unsafe patterns.',
  objectives: [
    'Write a brief that names the goal, the constraints, the files involved and how success is checked',
    'Review generated code for invented APIs, outdated patterns, missing edge cases and security problems',
    'Set up tests, types and lint so that wrong output is caught by machines first, and keep the diff small enough for a person to review',
  ],
  sections: [
    {
      heading: 'The tool writes fast; you stay responsible',
      paragraphs: [
        'AI coding assistants can produce a component, a test or a refactor in seconds. What they cannot do is take responsibility for it. The code you merge is yours, with your name on the commit, and the production incident lands on your team. So the useful mental model is a **very fast, well-read junior colleague** who has never seen your codebase, never runs anything unless you let them, and sometimes states something false with complete confidence. You would not merge that colleague\'s work unread. You would give them context, a clear task, a way to check their work, and then review it.',
        'The skill that matters most in this era is therefore **judgement about correctness**, and the skills underneath it are the ones the rest of this path teaches: you can only spot a stale-closure bug, a missing `key`, an accessibility gap or an XSS hole if you know what they look like. Developers who skip the fundamentals and lean on the tool cannot review its output, and that is the point where the speed becomes a liability. Use the tool to move faster on things you understand, and to learn things by asking it to explain, then verify against the documentation.',
        'Know where the tools are strong and weak. They are strong at boilerplate, tests for existing behaviour, translating between formats, mechanical refactors, explaining unfamiliar code and first drafts of well-known patterns. They are weaker at anything that depends on **facts they cannot see**: your internal APIs, the exact version of a library you use, your product rules, performance on your real data. For those, they fill the gap with something plausible, which is the most dangerous kind of wrong.',
      ],
    },
    {
      heading: 'Brief it like a ticket',
      paragraphs: [
        'Output quality follows input quality. A good brief has five parts. The **goal** says what the user-visible result should be and why. The **context** points at the relevant files, the existing component to imitate and the conventions to follow. The **constraints** state what must not change: no new dependencies, keep the public props, support keyboard use, stay within the design tokens. The **definition of done** names the checks, such as "the new tests pass, `tsc` and lint are clean, and the existing snapshot is unchanged". And the **scope** says how much to do now, because "build the whole settings page" invites a large, hard-to-review diff, while "add the email field and its validation" does not.',
        'Put the stable facts in a **project instructions file** that the tool reads every time (many tools support one, for example a `CLAUDE.md` or similar): the stack and versions, how to run tests and the linter, folder layout, naming and styling rules, and things the team has decided against. Keep it short and factual, correct it when it drifts, and treat it like code. It replaces repeating the same paragraph in every prompt and it is the best defence against the tool "helpfully" using a library you removed last year.',
        'Work in **small steps with a plan first**. Ask the tool to read the code and propose an approach before it edits, and read that plan, because a wrong plan caught in thirty seconds is cheaper than a wrong diff reviewed in thirty minutes. Then take one step at a time, run the checks after each one, and commit when it is green so that you can always go back. When a conversation has gone in circles or filled with failed attempts, **start a fresh session** with a better brief instead of arguing with the history.',
      ],
      code: [
        {
          lang: 'md',
          file: 'CLAUDE.md (project instructions)',
          code: `# Shop frontend

Stack: Next.js (App Router), React 19, TypeScript strict, Tailwind. Do not add dependencies without asking.

Commands
- npm run test        # Vitest + Testing Library
- npm run lint && npx tsc --noEmit
- npm run e2e         # Playwright, only when asked

Conventions
- Server Components by default; add "use client" only for state, effects or browser APIs.
- Fetch data in server code; validate external data with Zod schemas in /src/schemas.
- Use components from /src/ui before writing new ones; spacing and colours come from design tokens.
- Every interactive element must work with the keyboard and have an accessible name.

Do not
- Use dangerouslySetInnerHTML.
- Put secrets in NEXT_PUBLIC_ variables.
- Disable lint rules to make the build pass.`,
        },
      ],
    },
    {
      heading: 'Review for the mistakes these tools actually make',
      paragraphs: [
        'Generated code looks tidy, which makes it easy to approve. Review it with a checklist built from the common failures. **Invented or outdated APIs**: a function, prop or option that does not exist, or one from an older version of the library. Check anything unfamiliar against the official docs, and let the compiler help, because a type error on a call you did not expect is often exactly this. **Plausible but wrong logic**: off-by-one errors, a dependency array that lies, an effect that should be an event handler, a missing cleanup. **Missing edge cases**: empty list, loading, error, very long text, slow network, double click, unmounted component.',
        'Then the quieter categories. **Accessibility**: a clickable `div`, a missing label, no focus management in a modal. **Security**: unescaped HTML, secrets in client code, trusting data from the URL or an API without validation, an auth check done only in the UI. **Scope creep**: unrelated edits, deleted tests, a lint rule switched off, a "temporary" mock left in. **Tests that prove nothing**: assertions that always pass, tests that only check that the mock was called, or a test rewritten to match a bug. Read the diff as if a stranger wrote it, because for your purposes one did.',
        'Make **machines catch what they can** so that your attention goes to what they cannot. Strict TypeScript, a linter with the React hooks and accessibility rules, a formatter, unit and component tests, and a CI run on every pull request all give the tool fast feedback, and the tool can run them itself and fix its own mistakes. Test-first works particularly well: write or approve the failing test, which states the behaviour in executable form, then let the tool make it pass. Keep each change **small enough to review in one sitting**, and be willing to throw a large generated diff away and ask for it in pieces.',
      ],
      walkthrough: {
        title: 'Reviewing one generated change',
        steps: [
          'You ask for a debounced search box that calls `/api/search` and shows results. The brief names the existing `Input` component, the Zod schema for results, and "tests must cover empty, loading and error states".',
          'The tool first proposes a plan: a `useDebouncedValue` hook, a TanStack Query call, and tests. You approve and tell it to use the query library the project already has.',
          'The diff arrives. Types and lint pass, but you notice `useDebounce` imported from `react`. There is no such hook, so the compiler would have flagged it if the import had not been wrapped in a stray `any`. You ask for the import and the `any` to be fixed.',
          'The effect that fires the request has no cleanup, so a slow earlier response can overwrite a newer one. You ask for an abort or a query key that includes the search text, and a test that proves ordering.',
          'The results render with `dangerouslySetInnerHTML` to "highlight the match". You reject that and ask for the match to be wrapped in a `mark` element built from text.',
          'You run the tests yourself, check the keyboard flow in the browser, and merge a diff of about sixty lines. The review found four real issues that the green checks alone did not.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Green checks are necessary, not sufficient',
        body: 'Passing tests only prove what the tests cover, and a tool can write tests that pass for the wrong reason. Run the feature yourself, read the diff, and look especially at deleted tests, disabled lint rules and new dependencies.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Anthropic\'s [Claude Code best practices](https://www.anthropic.com/engineering/claude-code-best-practices) cover context files, planning, test-driven loops and reviewing changes, and the [Claude Code overview](https://docs.anthropic.com/en/docs/claude-code/overview) explains the tool itself. The [prompt engineering guide](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview) and the [roadmap.sh prompt engineering map](https://roadmap.sh/prompt-engineering) help you write clearer briefs. Whatever tool you use, the same loop applies: brief, small step, automatic checks, human review.',
      ],
    },
  ],
  takeaways: [
    'You own what you merge; treat the tool as a fast junior colleague who needs context and review.',
    'Judgement about correctness is the key skill, and it comes from the fundamentals in the rest of this path.',
    'Brief with goal, context, constraints, definition of done and a small scope.',
    'Keep stable facts in a short project instructions file, and ask for a plan before edits.',
    'Review for invented APIs, wrong logic, missing edge cases, accessibility and security gaps, scope creep and weak tests.',
    'Let types, lint and tests catch what they can, keep diffs small and run the feature yourself.',
  ],
  recall: [
    {
      prompt: 'What are the five parts of a good brief for a coding assistant?',
      answer: 'Goal, context, constraints, definition of done and scope.',
    },
    {
      prompt: 'Name three mistakes to look for in generated code.',
      answer: 'Invented or outdated APIs, wrong logic or missing cleanup, and missing edge cases. Accessibility gaps, security holes, scope creep and weak tests also count.',
    },
    {
      prompt: 'Why ask for a plan before the tool edits files?',
      answer: 'A wrong plan is cheap to correct when it is a few lines of text, and expensive to unpick once it has become a large diff.',
    },
    {
      prompt: 'What belongs in a project instructions file?',
      answer: 'Stack and versions, commands for tests and lint, folder layout, conventions and things the team has decided not to do.',
    },
  ],
  exercises: [
    {
      title: 'Brief and review',
      prompt:
        'You must add a "copy order link" button to an order page using an AI tool. Write the brief using the five parts, naming concrete files, then list ten things you would check in the diff. Include at least two accessibility checks, two security checks and one check on the tests.',
      starter: {
        lang: 'text',
        file: 'brief.txt',
        code: `Goal:
Context (files, component to imitate):
Constraints:
Definition of done:
Scope:

Review checklist (10 items):
1.`,
      },
      hints: [
        'The Clipboard API can fail or be unavailable: what should the user see?',
        'What should a screen reader hear after the button is pressed?',
        'What might the tool do to the existing tests to make them pass?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Goal: a button on the order page copies the public order URL and confirms it, so customers can share it.
Context: follow components/ui/Button.tsx and the toast in components/ui/Toast.tsx; the page is app/orders/[id]/page.tsx.
Constraints: no new dependencies; keyboard operable; use design tokens; do not change the order data fetching.
Definition of done: component test covers success and failure of the copy; tsc, lint and existing tests pass.
Scope: this button and its test only.

Checks: the API exists in our target browsers and failure is handled; the confirmation is announced (live region or toast
with role status); the control is a real button with an accessible name; focus is not lost; the URL is built from the id
and not from untrusted input; no secrets or private tokens in the copied link; no dangerouslySetInnerHTML; no new
dependency; no existing tests deleted or weakened; the new test fails if the copy call is removed; the diff touches only
the expected files.`,
        },
      ],
      explanation:
        'A good brief names files and limits so the diff stays small. The review list covers the failure modes that automated checks miss: unavailable APIs, announcements, link contents and tests that prove nothing.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A project instructions file, a feature built with an AI tool in small reviewed steps, and a written review log showing what you caught.',
    minutes: 75,
    steps: [
      'Write a project instructions file for one of your own apps: stack, commands, conventions and a short "do not" list. Keep it under forty lines.',
      'Pick a small feature. Write the brief with the five parts, ask the tool for a plan first, then build it in at least three steps, running tests and lint after each.',
      'Review each diff with the checklist from this lesson. Keep a log of every problem you found, such as an invented API, a missing cleanup, an accessibility gap or a weakened test.',
      'Run the feature in the browser with the keyboard only, then add one test that would fail if the main behaviour broke. Summarise in a paragraph what the checks caught and what only your own reading caught.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Who is responsible for the quality of code produced by an AI assistant that you merge?',
      [
        'The developer who merged it',
        'The vendor of the tool',
        'Nobody, because the tool wrote it',
        'Whoever reads it last in the team',
      ],
      0,
      'The person who commits and merges is accountable for the result, so the tool\'s output must be reviewed like any other change.',
    ),
    q(
      undefined,
      'Which brief is most likely to give a good, reviewable result?',
      [
        'Add the email field to signup, reusing Input, with a test',
        'Build the entire account section, including billing and settings',
        'Make signup better and fix anything that looks wrong to you',
        'Rewrite the form using whatever library you happen to prefer',
      ],
      0,
      'A narrow task that names the component to follow and the checks needed yields a small diff with a clear definition of done. The others invite scope creep and guesswork.',
    ),
    q(
      'Spot the bug',
      'The tool added this import and the build passes. What should you suspect?',
      [
        'The hook does not exist and a cast hides it',
        'The import is fine because the build compiled successfully',
        'Hooks may only be imported inside server-only files',
        'The hook name is too long for the bundler to handle',
      ],
      0,
      'React has no useDebounce hook. A build that passes despite this usually means a type escape hatch hides the error, so check the official docs.',
      `import { useDebounce } from 'react' as any;\n\nconst debounced = useDebounce(query, 300);`,
    ),
    q(
      undefined,
      'A generated test passes, but removing the feature code does not make it fail. What does that show?',
      [
        'The test does not prove the behaviour',
        'The feature is already perfect',
        'The tool should be switched off',
        'Tests are not needed with AI tools',
      ],
      0,
      'A test that still passes when the behaviour is removed checks nothing useful. Good tests fail when the code they cover is broken.',
    ),
    q(
      'Which is better',
      'A long session has produced several failed attempts and confused code. What is the best next move?',
      [
        'Start a fresh session with a clearer brief',
        'Keep arguing with the tool in the same thread',
        'Disable the lint rules to get it through',
        'Merge it and fix problems later',
      ],
      0,
      'A cluttered history keeps steering the tool wrong. A new session with a better brief and the lessons learned is usually faster and cleaner.',
    ),
    q(
      'Spot the bug',
      'In review you notice this in a generated component. What is the problem?',
      [
        'Unsanitised HTML from data is rendered',
        'The prop is named wrongly',
        'The component uses a class',
        'The text is too short',
      ],
      0,
      'Rendering strings as HTML lets injected markup run in your page. Build highlights from text and elements instead.',
      `<p dangerouslySetInnerHTML={{ __html: result.title.replace(query, '<b>$&</b>') }} />`,
    ),
  ],
};
