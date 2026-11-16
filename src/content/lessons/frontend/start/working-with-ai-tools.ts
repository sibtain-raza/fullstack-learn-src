import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const workingWithAiTools: LessonSource = {
  id: 'working-with-ai-tools',
  title: 'Working with AI coding tools without losing your judgement',
  level: 'Intermediate',
  summary:
    'How to brief an assistant, split work into reviewable steps, and read a generated diff for the mistakes assistants make most: invented APIs, unsafe patterns, inaccessible markup and missing tests.',
  objectives: [
    'Write a brief that gives an assistant the context, the constraint and a way to check its own work',
    'Split a feature into steps small enough to review and revert one at a time',
    'Review a generated diff for invented APIs, unsafe sinks, accessibility gaps and untested behaviour',
  ],
  sections: [
    {
      heading: 'The tool writes fast; you decide what is correct',
      paragraphs: [
        'An assistant turns a sentence into a hundred lines in seconds. That changes where your time goes, not whether your judgement is needed. Typing is now cheap. Deciding what to build, noticing that the result is wrong, and being able to explain every line you merge are the expensive parts, and they are yours.',
        'It helps to remember what the tool is. It predicts plausible code from your prompt and the files it can see. Plausible is not the same as correct. It can call a function that does not exist with total confidence, use an API as it worked two versions ago, or solve a slightly different problem from the one you meant. It does not feel the page load slowly or hear a screen reader skip a button. Everything it cannot observe, you have to check.',
        'Because of that, the fundamentals in this path matter more than before, not less. You cannot catch a stale closure, a blocking script or an unlabeled input in generated code if you do not know what they look like. The rest of the path teaches you to recognise those problems. This lesson is about the working habits around them.',
      ],
    },
    {
      heading: 'Brief it like a colleague who has never seen the repository',
      paragraphs: [
        'Most bad output comes from a thin brief. "Add a search box" leaves the assistant to guess the framework conventions, where the data comes from, how errors should look and what counts as done. A good brief has four parts. The **goal**: what the user should be able to do. The **context**: which files and patterns already exist, so the new code matches them. The **constraints**: what must not change, which libraries to avoid, accessibility and performance requirements. And the **check**: how you and the tool will know it works, ideally a test or a command.',
        'Planning before coding pays off. Ask for a short plan first, read it, and correct it. Fixing a wrong approach in a paragraph costs you seconds. Fixing it after three hundred generated lines costs you an hour, and you will be tempted to keep code you do not understand because it already exists. Anthropic\'s own guidance on [Claude Code best practices](https://www.anthropic.com/engineering/claude-code-best-practices) makes the same point: give context, plan first, and give the tool a way to verify its work.',
        'The strongest check is a failing test you wrote or reviewed before the implementation exists. It turns "does this look right" into "does this pass", and it stops the tool from quietly changing the requirement to fit what it wrote. If you cannot say what the right behaviour is, you are not ready to ask for the code yet.',
      ],
    },
    {
      heading: 'Work in small steps you can revert',
      paragraphs: [
        'Ask for one reviewable change at a time: a component, then its states, then its tests, then its wiring. After each step, run the build, lint, type check and tests, read the diff, and commit. A commit that does one thing can be reverted on its own. A single commit with forty files of generated code can only be accepted or thrown away whole.',
        'Reading a diff is a skill with a method. First read the files list: did it touch something you did not mention? Then read the changes top-down for intent before you read for bugs. Delete nothing you do not understand and keep nothing you cannot explain. When the tool changes a test to make it pass, treat that as a red flag and ask why the test was wrong.',
        'Context also decays. In a long session the tool forgets constraints from the start, repeats a mistake you already corrected, or drifts in style. When that happens, do not argue with it. Summarise the decisions so far, start a fresh session with that summary and the next small task, and carry on.',
      ],
      walkthrough: {
        title: 'One feature, reviewed in four steps',
        steps: [
          'You write the brief: goal, the existing `SearchBar` component to match, a constraint to use no new packages, and the check, "the three tests I listed pass".',
          'The assistant proposes a plan. You read it, notice it plans to fetch on every keystroke, and ask for debouncing and cancellation before any code.',
          'It writes the first step. You run `tsc`, ESLint and the tests, read the diff for files you did not expect, and commit that one step.',
          'In review you catch an input with a placeholder but no label, and a result list using the array index as `key`. You ask for fixes in a second small commit.',
          'You run the app, search quickly, and watch the Network panel to confirm the old requests are cancelled. Only then do you open the pull request, and you can explain every line in it.',
        ],
      },
    },
    {
      heading: 'What generated frontend code gets wrong most often',
      paragraphs: [
        'There is a short list of mistakes worth scanning for every time. **Invented or outdated APIs**: a hook that is not in React, a prop a component library does not have, a method removed two major versions ago. When something looks unfamiliar, check the official docs, not the tool\'s explanation of itself. **Unsafe sinks**: `innerHTML`, `dangerouslySetInnerHTML`, `eval`, or building a URL from user input, all of which can turn user text into running code. **Inaccessible markup**: a `div` with a click handler instead of a button, an input with no label, a modal that does not trap focus, colour as the only signal.',
        'Next are **effects and state bugs**: an effect with a missing dependency, a fetch with no cleanup that can set state after the component has gone, state copied from props and then left stale. And **missing states**: the happy path renders, but loading, empty and error screens do not exist. Finally, watch for **needless dependencies and weight**: a whole library added for one function, or an image with no dimensions. None of these show up when the tool says "done". They show up when you read with the questions above in mind.',
      ],
      callout: {
        tone: 'warn',
        title: 'Confident wording is not evidence',
        body: 'An assistant explains a wrong answer in the same calm tone as a right one. Verify claims about APIs, security and performance against the official documentation or a measurement, and treat "this is the recommended way" as a claim to check.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For the tooling itself, read the [Claude Code documentation](https://docs.anthropic.com/en/docs/claude-code/overview) and the [prompt engineering overview](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview). The [roadmap.sh prompt engineering map](https://roadmap.sh/prompt-engineering) lists related topics. The later AI-era track returns to this with deeper reviewing and with building AI features into a UI.',
      ],
    },
  ],
  takeaways: [
    'You stay responsible for every line you merge, whoever or whatever wrote it.',
    'A good brief states the goal, the context, the constraints and a way to check the result.',
    'Plan before code, and fix a wrong approach while it is still a paragraph.',
    'Take small steps and commit each one so any step can be reverted alone.',
    'Scan generated code for invented APIs, unsafe sinks, inaccessible markup, effect bugs and missing states.',
    'A test written before the implementation is the best way to keep the tool honest.',
  ],
  recall: [
    {
      prompt: 'What are the four parts of a good brief for an assistant?',
      answer: 'The goal, the context (existing files and patterns), the constraints, and a check such as a test or command that shows it works.',
    },
    {
      prompt: 'Why ask for a plan before any code?',
      answer: 'A wrong approach is cheap to correct while it is a paragraph, and expensive to undo once hundreds of generated lines exist.',
    },
    {
      prompt: 'Name five things to scan for in a generated frontend diff.',
      answer: 'Invented or outdated APIs, unsafe sinks, inaccessible markup, effect and state bugs, and missing loading, empty or error states.',
    },
    {
      prompt: 'What should you do when the assistant edits a test to make it pass?',
      answer: 'Treat it as a red flag. Ask why the test was wrong, and keep the original requirement unless you decide it should change.',
    },
  ],
  exercises: [
    {
      title: 'Review a generated component',
      prompt:
        'An assistant produced this component for a user-search feature. Find as many problems as you can (there are at least six) and say how you would fix each one.',
      starter: {
        lang: 'tsx',
        file: 'UserSearch.tsx',
        code: `import { useState, useEffect, useFetch } from 'react';

export function UserSearch() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);

  useEffect(() => {
    fetch('/api/users?q=' + query)
      .then((res) => res.json())
      .then(setUsers);
  }, []);

  return (
    <div>
      <input placeholder="Search users" onChange={(e) => setQuery(e.target.value)} />
      <div onClick={() => setQuery('')}>Clear</div>
      {users.map((u, i) => (
        <p key={i} dangerouslySetInnerHTML={{ __html: u.bio }} />
      ))}
    </div>
  );
}`,
      },
      hints: [
        'Check every import against the React documentation. Is each one real?',
        'What does the empty dependency array do when `query` changes?',
        'Read the markup as a keyboard and screen reader user would.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'UserSearch.tsx',
          code: `// 1. useFetch is not exported by React. It was invented. Remove the import.
// 2. [] means the effect runs once, so typing never searches. Depend on query.
// 3. No cleanup: slow earlier responses can overwrite newer ones. Use an AbortController.
// 4. The query is concatenated into the URL. Use encodeURIComponent or URLSearchParams.
// 5. The input has a placeholder but no label. Add <label htmlFor> or aria-label.
// 6. A div with onClick is not keyboard accessible. Use <button type="button">.
// 7. key={i} breaks when the list changes. Use a stable id such as u.id.
// 8. dangerouslySetInnerHTML with user content is an XSS hole. Render text, or sanitise.
// 9. There are no loading, empty or error states, and state is typed as never[].

useEffect(() => {
  const controller = new AbortController();
  fetch('/api/users?' + new URLSearchParams({ q: query }), { signal: controller.signal })
    .then((res) => res.json())
    .then(setUsers)
    .catch(() => {});
  return () => controller.abort();
}, [query]);`,
        },
      ],
      explanation:
        'Each problem is a category from the lesson: an invented API, an effect bug, an unsafe sink, inaccessible markup and missing states. Knowing the categories makes a review quick.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'One small feature built with an assistant using a written brief and a test first, with a list of every mistake you caught in review.',
    minutes: 40,
    steps: [
      'Pick a small feature, such as a debounced search box over a local list. Write the brief with goal, context, constraints and the check, before you open the assistant.',
      'Write two or three tests first, or have the assistant draft them and review them yourself. Run them and confirm they fail for the right reason.',
      'Ask for a plan and read it. Change at least one thing in it before approving.',
      'Let it implement one step at a time. After each step run build, lint, type check and tests, read the diff, and commit.',
      'Write a list of every mistake you caught: invented APIs, missing labels, unsafe sinks, missing states. If you caught none, review again using the five categories from the lesson.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the best reason to ask an assistant for a plan before code?',
      [
        'A wrong approach is cheapest to fix early',
        'Plans make generated code run faster',
        'The assistant cannot write code without one',
        'It removes the need for tests',
      ],
      0,
      'Correcting an approach while it is a paragraph is quick. After hundreds of generated lines exist, people tend to keep code they do not understand because it is already there.',
    ),
    q(
      'Spot the bug',
      'An assistant wrote this import. What is the likely problem?',
      [
        'useFetch is not a React export, so it was invented',
        'useState must be imported last',
        'React hooks cannot be imported together',
        'The import needs a default export',
      ],
      0,
      'React does not ship a `useFetch` hook. Assistants sometimes invent plausible names, so check unfamiliar APIs in the official documentation before trusting them.',
      `import { useState, useFetch } from 'react';`,
    ),
    q(
      undefined,
      'A test fails after the assistant\'s change, and it edits the test so it passes. What should you do?',
      [
        'Ask why the test was wrong before accepting it',
        'Accept it, because the tests now pass again and look green',
        'Delete the test file so it cannot fail',
        'Ignore it as long as the page looks fine'
      ],
      0,
      'Changing a test to fit new code can quietly change the requirement. Keep the original expectation unless you have decided the behaviour should change.',
    ),
    q(
      'Predict the output',
      'What is rendered if `bio` is `<img src=x onerror=alert(1)>` from another user?',
      [
        'The handler runs, as the HTML is inserted raw',
        'Only the literal text of the tag is shown on screen',
        'Nothing at all, because React sanitises all HTML',
        'An empty paragraph with the broken image removed',
      ],
      0,
      '`dangerouslySetInnerHTML` inserts the string as real HTML, so event handlers on injected elements run. This is an XSS hole when the content comes from users.',
      `<p dangerouslySetInnerHTML={{ __html: user.bio }} />`,
    ),
    q(
      undefined,
      'Which habit makes a generated change easiest to undo?',
      ['One small commit per reviewed step', 'One commit for the whole finished feature', 'Committing everything once, on Fridays', 'Never committing any generated code'],
      0,
      'Small commits that each build and pass the checks can be reverted individually. One giant commit can only be accepted or discarded as a whole.',
    ),
    q(
      'Which is better',
      'You need to know whether generated code meets the requirement. Which check is strongest?',
      ['A test written before the implementation', 'The assistant telling you very clearly that it works', 'A quick look through the diff', 'Running it once by hand in the browser'],
      0,
      'A prior test states the requirement independently of the code, so the tool cannot quietly redefine success. Confidence from the assistant and a quick look are not evidence.',
    ),
  ],
};
