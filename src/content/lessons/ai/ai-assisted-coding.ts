import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const aiAssistedCoding: LessonSource = {
  id: 'ai-assisted-coding',
  title: 'Using AI coding assistants without losing your judgement',
  level: 'Intermediate',
  summary:
    'How to get real value from coding assistants while staying the engineer: give them context and tests, review their output like a stranger\'s pull request, recognise their typical mistakes, and keep learning.',
  objectives: [
    'Prompt an assistant with enough context and a way to check its work',
    'Review generated code for the usual failure modes: plausible but wrong',
    'Use tests as the specification and the safety net',
    'Know what must never be pasted into an assistant and when not to use one',
  ],
  sections: [
    {
      heading: 'What an assistant is good and bad at',
      paragraphs: [
        'A coding assistant is a language model, so the first lesson in this track applies: it produces **plausible code**, not verified code. It is very good at things that look like code it has seen many times: boilerplate, mapping between formats, a first draft of a test, a regular expression you could write but would rather not, converting an API call from one library to another, explaining an unfamiliar stack trace. It is weak where the answer depends on **facts it cannot see**: your actual codebase conventions, your database schema, the exact version of a library you use, the business rule that is in a meeting note rather than in the repository.',
        'The failure mode to internalise is **confident and subtly wrong**. The code compiles, reads well, comes with an explanation, and fails on an edge case: an integer division that silently becomes zero, an off-by-one at the last page, a string-concatenated SQL query, a `HashSet` that destroys order, a method that mutates its argument, a library method that **does not exist** (a hallucinated API) or a dependency name that an attacker could have registered. Fluent output lowers your guard exactly when it should be raised.',
        'This changes what skill matters. Typing speed matters less. **Reading code critically, knowing the language and framework well enough to spot the bug, and writing the test that would catch it** matter more. You cannot review what you do not understand, which is why the earlier tracks of this path are the prerequisite for using an assistant well, not something an assistant replaces.',
      ],
    },
    {
      heading: 'Working with an assistant',
      paragraphs: [
        '**Give it context and constraints.** A vague request gets a generic answer. State the language and versions (Java 17, Spring Boot 3), the surrounding code or interfaces it must fit, the conventions to follow, what to avoid ("no new dependencies", "use constructor injection"), and the behaviour for edge cases. Paste the failing test, the stack trace or the schema rather than describing them. Ask for a **small, specific change** instead of a whole feature: small diffs are reviewable, large ones are not.',
        '**Make the test the specification.** The most reliable way to use an assistant is **test first**: write (or have it draft, then you review) tests that capture the behaviour, including the edge cases, and ask for an implementation that makes them pass. Now "correct" is something a machine can check, not a feeling. When it generates code and tests together, remember that **tests it wrote for its own code tend to confirm its own assumptions**, so review the tests at least as carefully, and add the cases you know matter: empty input, null, boundaries, large values, concurrency, failure of a dependency.',
        '**Review it like a stranger\'s pull request.** Read every line. Ask: does it handle the empty, null and boundary cases? Is any **input trusted** that should not be (SQL, shell, file paths, HTML)? Are resources closed and errors handled, or swallowed? Does it use **money, time or floating point** correctly? Does it mutate its inputs or share mutable state across threads? Does every method and dependency it calls **actually exist** in your version (check the docs or let the compiler tell you; a package you do not recognise needs a check before adding)? Is there a simpler way, or did it add an abstraction you did not ask for? Then **run it**, run the tests, and run the linter and static analysis you already have.',
        '**Know what to keep out.** Do not paste secrets, credentials, private keys, customer data or proprietary code into a tool that your organisation has not approved: prompts may be logged or retained, and the data leaves your control. Check licence and policy for generated code in your organisation. And be careful with **agents that run commands** on your machine: give them the narrowest permissions, review commands that delete, publish or spend, and never let one hold production credentials. Treat content the assistant reads (web pages, issues, files) as potentially hostile, since it can contain instructions aimed at the model (prompt injection).',
      ],
      walkthrough: {
        title: 'Reviewing a plausible discount function',
        steps: [
          'You ask an assistant: "Write `applyDiscount(long priceCents, int percentOff)` returning the discounted price." It returns `return (long) (priceCents * (1 - percentOff / 100));` with a friendly explanation.',
          '**Read it as a stranger.** `percentOff / 100` is **integer division**: for 15 it is 0, so the whole expression is `priceCents * 1`. The function never discounts anything below 100%, and for 100% it returns 0.',
          '**Find the missing cases**: no validation (a negative percent increases the price; 150% gives a negative price), and no stated rounding rule for money (cents must round predictably).',
          '**Write the tests that expose it**: `applyDiscount(1999, 15)` should be 1699 (the discount of 299.85 rounds to 300 cents); `applyDiscount(5, 10)` should be 4 (half rounds up); percent -1 and 101 throw; price 0 gives 0. The assistant\'s version fails the first two.',
          '**Fix with integer arithmetic**: compute the discount in cents as `(priceCents * percentOff + 50) / 100`, subtract it, validate the inputs. Run the tests.',
          'The lesson is the sequence, not the bug: the code **looked** right, the explanation was convincing, and only a critical read plus tests found the problem. Keep the tests; they now document the rule.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'A good loop',
        body: 'Write or review the test, ask for a small change, read the diff line by line, run everything, and commit only what you can explain. If you cannot explain a line, ask the assistant to explain it, then verify the explanation yourself.',
      },
    },
    {
      heading: 'Keeping your skills',
      paragraphs: [
        'An assistant that writes everything leaves you unable to judge anything. Protect your learning: attempt the problem yourself first, then compare (the design-first exercises in this path work this way for a reason); ask the assistant to **explain** and **quiz you** rather than only to produce; type out and modify code you do not understand until you do; and keep doing the labs without help, because the point of a lab is the understanding, not the green tests. Use the assistant most on work you could do and would rather not, and least on the concepts you are still building.',
        'Finally, be honest in team settings. You are responsible for code you submit, whoever or whatever wrote it. Say when a change was substantially generated if your team expects that, make sure it follows the team\'s conventions, and be especially careful in security-sensitive, financial and concurrency-heavy code, where a plausible bug costs the most.',
      ],
    },
  ],
  takeaways: [
    'Assistants produce plausible code: great for boilerplate and drafts, weak where facts are outside the prompt.',
    'The dangerous output is confident and subtly wrong: edge cases, injection, hallucinated APIs, mutation, order.',
    'Give context and constraints, ask for small changes, and paste the real test, schema or stack trace.',
    'Use tests as the specification; review tests an assistant wrote for its own code as hard as the code.',
    'Review like a stranger\'s pull request: edge cases, untrusted input, resources, money and time, existence of every API; then run it.',
    'Keep secrets and customer data out, limit what agents can run, and keep practising without help.',
  ],
  exercises: [
    {
      title: 'Review the generated code',
      prompt:
        'An assistant produced these four helpers for a shop: a discount function, a page counter, a user search query builder and a de-duplicator. In the lab you will find them with tests that fail. Before running anything, read each one and write down what you think is wrong and which inputs expose it. Then run the tests, fix the code, and add one extra test of your own per helper for a case the provided tests do not cover.',
      hints: [
        'Look for integer division, off-by-one errors and the last partial page.',
        'Any string concatenation inside an SQL string is a red flag.',
        'Which collection class does not keep insertion order?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `discount:   percentOff / 100 is integer division (0), so nothing is ever discounted; no validation; no rounding rule.
pageCount:  total / pageSize drops the last partial page; pageSize 0 divides by zero; page indexes mixed 0/1-based.
query:      SQL built by concatenating the name: injection. Use a placeholder and a parameter list.
dedupe:     HashSet loses order and removeIf mutates the caller's list; use LinkedHashSet and leave the input alone.
Your own extra tests: discount of 0 percent and 100 percent, pageCount(0, 10), empty IN list, dedupe of an empty list.`,
        },
      ],
      explanation:
        'Each bug is plausible, compiles and reads fine. Finding them is a skill you build by reading code critically and writing the test that would fail.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Review four plausible "AI-generated" helpers, find the bugs the tests expose, and fix them: integer-division discount, lost last page, SQL built by concatenation, and an order-destroying de-duplicator that mutates its input.',
    minutes: 45,
    steps: [
      'Run `./lab ai-assisted-coding`. Unlike other labs there is no TODO: the code is already written (as an assistant would write it) and it compiles, but the tests fail.',
      'Read `PriceCalculator`, `Pagination`, `UserQueries` and `ListUtil` first and write down what you think is wrong. Then read the failing tests to see which of your guesses were right.',
      'Fix the implementations, not the tests. `PriceCalculator.applyDiscount` works in integer cents and rounds half up; `Pagination` uses 1-based pages; `UserQueries` returns SQL with `?` placeholders and a separate parameter list; `ListUtil.dedupe` keeps first occurrences in order, skips nulls and never modifies its argument.',
      'Optional: add one test of your own to each test class for a case the provided tests miss. The reference solution passes the provided tests and yours should pass too.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'An assistant wrote the method below. For percentOff = 15, what does it return, and what is the real problem?',
      [
        'Price minus 15 cents, a rounding issue',
        'The full price, from integer division',
        'The price times 0.85, which is right',
        'A negative price from a sign error',
      ],
      1,
      'percentOff / 100 is integer division, which is 0 for any percent below 100, so the expression is price × 1 and no discount is applied. Using doubles or reordering the arithmetic would fix it, and a test would have caught it.',
      `static long applyDiscount(long priceCents, int percentOff) {
    return (long) (priceCents * (1 - percentOff / 100));
}`,
    ),
    q(
      'Which is better',
      'You need a feature implemented with an assistant. Which approach gives you the most reliable result?',
      [
        'Ask for the whole feature at once',
        'Write tests, then request a small change',
        'Accept it if the code compiles',
        'Ask it to also write all the tests',
      ],
      1,
      'Tests make correctness checkable, and small changes are reviewable. Tests an assistant writes for its own code tend to share its blind spots, so review them or write the key ones yourself.',
    ),
    q(
      'Predict the output',
      'An assistant\'s de-duplicator is `new ArrayList<>(new HashSet<>(items))`. For ["b", "a", "b", "c"], which statement is guaranteed?',
      [
        'The result is b, a, c',
        'The result has three elements',
        'The result is always a, b, c sorted',
        'The result keeps the last b',
      ],
      1,
      'A HashSet removes duplicates, so there are three elements, but it does not guarantee iteration order, so the order is unspecified. LinkedHashSet preserves first-occurrence order.',
    ),
    q(
      undefined,
      'An assistant suggests adding a dependency with a package name you have never heard of. What should you do?',
      [
        'Add it since the code needs it',
        'Verify it exists and is trustworthy',
        'Copy its source code into your project',
        'Ask the assistant if it is safe',
      ],
      1,
      'Assistants can hallucinate package names, and an attacker can register a plausible one. Check the real registry entry, its publisher and its popularity before adding anything.',
    ),
    q(
      undefined,
      'Which of these should never be pasted into an assistant your organisation has not approved?',
      [
        'A public library\'s documentation',
        'A failing stack trace with no data',
        'Customer records and API keys',
        'A generic algorithm question',
      ],
      2,
      'Prompts may be logged or retained outside your control, so secrets, credentials and customer data must stay out. Public, generic or data-free material is the safe category.',
    ),
  ],
  recall: [
    {
      prompt: 'What are assistants good and bad at, and what is the main failure mode?',
      answer:
        'Good at boilerplate, format mapping, first-draft tests, regexes, library conversions and explaining errors; weak where the answer depends on facts outside the prompt (your conventions, schema, versions, business rules). The main failure is code that is confident, compiles and reads well but is subtly wrong: edge cases, injection, hallucinated APIs, mutation, ordering.',
    },
    {
      prompt: 'List the review checklist for generated code.',
      answer:
        'Edge cases (empty, null, boundaries, large); untrusted input into SQL, shell, paths or HTML; resources closed and errors handled; money, time and floating point; mutation and shared state; does every API and dependency actually exist in your version; unnecessary abstraction. Then run it, the tests, the linter and static analysis.',
    },
    {
      prompt: 'How do you use assistants safely and keep your own skills?',
      answer:
        'Give context and constraints, ask for small changes, use tests as the specification, review tests the assistant wrote, keep secrets and customer data out, give agents narrow permissions and review destructive commands, treat content it reads as possibly hostile. Attempt problems yourself first, ask for explanations and quizzes, do labs unaided, and remember you are responsible for what you submit.',
    },
  ],
};
