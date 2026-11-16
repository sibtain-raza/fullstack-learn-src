import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const seniorBehavioural: LessonSource = {
  id: 'senior-behavioural-signals',
  title: 'Senior and staff behavioural signals: what interviewers score and how levels differ',
  level: 'Advanced',
  summary:
    'How structured behavioural rounds are scored (collaboration, driving results, growth mindset, adaptability), how expectations change from senior to staff, how to choose and rotate stories so they carry the right level, and answers for the prompts senior frontend loops use.',
  objectives: [
    'Explain the typical evaluation categories and how interviewers rate answers against level expectations',
    'Select three to five stories that match the target level, rotate them across the loop and prepare the follow-ups',
    'Answer senior-specific prompts: influencing without authority, leading a migration, mentoring, handling disagreement and building a design system',
  ],
  sections: [
    {
      heading: 'How structured behavioural rounds are scored',
      paragraphs: [
        'At companies that run structured loops, interviewers are trained to score behavioural answers against **fixed categories** and against **level expectations**, and the rating is adjusted for the **complexity of the situation**: a hard problem handled well rates higher than an easy one handled well. A typical set of categories is **collaboration** (handling disagreement, working with different people, explaining complex ideas simply, giving constructive feedback, listening), **driving results and problem solving** (impact orientation, proactivity through obstacles, influencing others, balancing analysis with decisive action, identifying the right problem and trade-offs, measuring results), **growth mindset** (self-awareness, seeking feedback, owning failures, applying lessons) and **adaptability** (staying calm and effective in uncertainty).',
        'Several consequences follow. Interviewers try to ask **at least one question from each category**, so a long, rambling answer can leave a category unscored, which reads as "insufficient signal" and can look like a weak result. Keep answers under about three minutes. They are also encouraged to ask **follow-ups** that probe motivation and alternatives: why did you do that, why did you not do the other thing, what would you do differently now? So for every story, prepare the options you rejected and the reasons. And because interviewers compare notes afterwards, **using the same story in every round** reads as narrow experience. Plan three to five stories and spread them across the loop.',
        'Describe each situation as if the interviewer knows **nothing** about your domain. Many candidates lose points by assuming context, especially in specialised areas, and an interviewer who cannot follow the problem cannot judge the solution. Spell out the product, the stakeholders and the stakes in a sentence or two before the action. And speak the story naturally instead of reciting it: rehearsed word-for-word answers sound flat and fall apart when interrupted. Prepare the bones (situation, actions, result, lesson) and tell them fresh each time.',
      ],
    },
    {
      heading: 'What changes at senior and staff level',
      paragraphs: [
        'Level expectations are the part most candidates ignore. A **senior** engineer is expected to **lead development on complex, ambiguous projects within the team**, break solutions into smaller pieces and delegate some of them, proactively look for better directions for the product, mentor several junior engineers and work across functions independently, driving complex discussions. A **staff** engineer is expected to understand business goals and advise leaders, **lead or strongly influence the direction of a team of engineers**, do long-term planning **across teams** and drive consensus, be a recognised domain expert, mentor tech leads and work on projects that span many teams. Years of experience do not decide the level by themselves: the **stories you tell** do.',
        'So choose stories that **show your target level**. For senior, pick projects where you owned a complex piece end to end, handled ambiguity, led others on the work, and mentored someone to a result. For staff, pick stories with **cross-team influence**: an RFC adopted by several teams, a platform or design-system change, a migration you drove across groups, a decision where you aligned people who disagreed, or a measurable improvement to performance, accessibility or developer experience at organisation scale. State the **scope** (how many teams, users or engineers), your **role** (what you decided versus what you influenced) and the **outcome** with numbers. Under-claiming scope or hiding behind "we" can lower the level assessed, while inflated claims collapse under follow-up questions.',
        'Prepare **specific senior frontend prompts**. *Influencing without authority:* describe building a case with data, a small prototype, an RFC, early involvement of the people affected and a pilot, rather than mandating. *Leading a migration:* the RFC, the incremental plan, the tooling, the metric and how you kept people motivated. *Mentoring:* a concrete person, what they struggled with, what you did and how they grew, with a result. *Disagreement:* how you sought the other person\'s reasoning, used evidence or an experiment, and committed to the decision even if it was not yours, or changed your mind. *Building or scaling a design system:* the problem (inconsistency, duplicated work), adoption strategy, governance, versioning, and metrics such as adoption and time saved. *Convincing a team member to change a habit, such as writing tests:* start from their pain, show a low-cost win, pair, and make the better path the easy one.',
        'Finally, handle the "tell me about a failure" and "a time you were wrong" prompts with maturity. Choose a real failure with a real cost, **own your part in one sentence without excuses**, explain what you changed in your process, and show that it held (for example, a rollback plan now precedes every cache change). Avoid fake weaknesses and avoid blaming people. Interviewers rate accountability and the ability to turn setbacks into systems, which is exactly what senior and staff roles are for.',
      ],
      code: [
        {
          lang: 'md',
          file: 'senior-story.md',
          code: `# Story: <name>      Target level: senior | staff

Scope: teams / engineers / users affected = ...
My role: what I decided | what I influenced | what I delegated

Situation (assume zero context, 2 sentences):
Task (what I was accountable for):

Actions (first person, with reasons and rejected alternatives):
1. I framed the problem with data: ...
2. I considered A and B; I chose A because ...
3. I aligned people by: RFC / prototype / pilot / 1:1s ...
4. I delegated ... and mentored ... to ...

Result (numbers + how measured):
Second-order effects (adoption, onboarding time, incidents):
What I would do differently:

Likely follow-ups: Why not the other option? Who disagreed and how did you handle it? What was your exact contribution?`,
        },
      ],
      walkthrough: {
        title: 'Raising a story from senior to staff level',
        steps: [
          'First draft: "I migrated our app to a new router. It took three months and went well." It has no scope, no decisions and no result, so it signals nothing beyond effort.',
          'Add scope and stakes: four teams and 120 routes were stuck on an unsupported router, security patches were blocked and builds took 14 minutes. You proposed the migration.',
          'Add influence: you wrote an RFC with two alternatives, ran a pilot on one low-risk team and brought the other three leads in before the decision, so the plan reflected their constraints.',
          'Add leadership: you built a codemod and a lint rule to block new uses of the old API, defined a progress dashboard and delegated two of the four team migrations to tech leads you coached.',
          'Add the result with numbers: all four teams moved in two quarters with no increase in errors, build time fell from 14 to 6 minutes and onboarding material shrank to one page.',
          'Add the honest lesson: an early plan underestimated one team\'s test gaps; you now start every migration with a test coverage audit. The story now shows cross-team influence, ownership and learning.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Match the story to the level',
        body: 'Senior stories show ownership of complex, ambiguous work and mentoring. Staff stories show cross-team influence and long-term direction. State scope, your role and measured outcomes so the interviewer can level you correctly.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'GreatFrontEnd\'s [behavioural interview playbook](https://www.greatfrontend.com/behavioral-interview-playbook/introduction) describes the evaluation categories and level expectations summarised here, and the [Tech Interview Handbook behavioural guide](https://www.techinterviewhandbook.org/behavioral-interview/) has question lists. Review your stories against the level you are targeting and rewrite any that lack scope or numbers.',
      ],
    },
  ],
  takeaways: [
    'Structured rounds score collaboration, driving results, growth mindset and adaptability, adjusted for situation complexity.',
    'Keep answers tight so every category gets covered, and rotate three to five stories across the loop.',
    'Prepare the alternatives you rejected, because follow-ups probe motivation and trade-offs.',
    'Describe context as if the interviewer knows nothing, and tell stories fresh instead of reciting.',
    'Senior means owning complex ambiguous work and mentoring; staff means cross-team influence and long-term direction.',
    'State scope, your role and measured outcomes, and handle failures with ownership and a lasting change.',
  ],
  recall: [
    {
      prompt: 'What are the common behavioural evaluation categories?',
      answer: 'Collaboration, driving results and problem solving, growth mindset, and adaptability and flexibility.',
    },
    {
      prompt: 'Why can rambling hurt in a structured behavioural round?',
      answer: 'It may leave other categories unasked, and an unscored category shows up as insufficient signal.',
    },
    {
      prompt: 'How does a staff story differ from a senior story?',
      answer: 'A staff story shows influence across teams and long-term direction, while a senior story shows ownership of complex work within a team and mentoring.',
    },
    {
      prompt: 'How should you answer a failure question?',
      answer: 'Pick a real failure, own your part briefly without excuses, and show the process change that prevented a repeat.',
    },
  ],
  exercises: [
    {
      title: 'Build a leveled story set',
      prompt:
        'Write four stories at your target level using the senior story template: one cross-team or influence story, one migration or design-system story, one mentoring story and one failure. For each, state scope, your exact role, the alternatives you rejected and a measured result. Then rank them by how well they show your level and say which category each covers.',
      starter: {
        lang: 'md',
        file: 'stories.md',
        code: `Story 1 (influence):
Story 2 (migration or design system):
Story 3 (mentoring):
Story 4 (failure):

Level ranking and categories covered:`,
      },
      hints: [
        'How many teams, users or engineers did each story touch?',
        'What did you decide yourself, and what did you only influence?',
        'Which two stories would you use most in a loop, and which two would you hold back?',
      ],
      solution: [
        {
          lang: 'md',
          file: 'sample.md',
          code: `Story 2 (design system, staff target)
Scope: 6 product teams, about 40 engineers, 3 duplicated button and modal implementations, 11 accessibility defects in a quarter.
My role: I proposed and led the design system; decided the API and versioning approach; influenced team leads on adoption; delegated the form components to two engineers I mentored.
Actions: measured duplication and defects; wrote an RFC with two alternatives (shared library vs copy-paste guidelines); piloted with one team; set a release cadence and a migration guide; built a codemod; tracked adoption.
Result: 5 of 6 teams adopted in two quarters; accessibility defects fell from 11 to 2 per quarter; new screens took about 30% less time (team survey).
Rejected alternative: guidelines only - cheaper but would not have fixed behaviour consistency.
Categories: collaboration, driving results. Level: strong staff signal because of cross-team scope.`,
        },
      ],
      explanation:
        'The story states scope, role, rejected alternatives and measured outcomes, which lets an interviewer level it correctly and gives answers to the usual follow-ups.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A set of four leveled stories with scope, role and numbers, a story-to-category map across your whole loop, and one recorded mock behavioural round with feedback.',
    minutes: 150,
    steps: [
      'Write four stories with the senior story template, aimed at the level you are interviewing for. Add the alternatives you rejected and one honest lesson to each.',
      'Map every story to the four evaluation categories and to the rounds where you will use it, so that no story repeats more than once across the loop.',
      'Prepare the senior prompts: influencing without authority, leading a migration, mentoring, disagreement, a design system and convincing someone to change a habit.',
      'Do a mock behavioural round with a friend who asks one question per category plus follow-ups. Time each answer to under three minutes and note where you lacked scope, numbers or context.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why should behavioural answers stay under about three minutes?',
      [
        'Other categories may go unasked',
        'Interviewers dislike stories about code',
        'Long answers use more speaking time than allowed',
        'Short answers are always scored higher',
      ],
      0,
      'Interviewers try to cover each category, and a rambling answer can leave one unscored, which counts as insufficient signal.',
    ),
    q(
      undefined,
      'What best distinguishes a staff-level story from a senior-level one?',
      [
        'Influence across several teams',
        'A longer project duration',
        'More lines of code written',
        'A bigger set of tools used',
      ],
      0,
      'Staff expectations include cross-team influence and long-term direction, while senior stories centre on owning complex work within a team.',
    ),
    q(
      'Spot the bug',
      'What weakens this answer for a senior or staff loop?',
      [
        'No scope, role or measured result',
        'It mentions a router migration',
        'It is told in the first person',
        'It covers a three month period',
      ],
      0,
      'Without scope, your decisions or outcomes, the interviewer cannot judge the level of the work.',
      `"We moved the app to a new router. It took a few months, there were some problems, but it went well in the end."`,
    ),
    q(
      undefined,
      'Why prepare the alternatives you rejected for each story?',
      [
        'Follow-ups probe motivation and trade-offs',
        'Interviewers require three alternatives each',
        'Rejected options make the story longer',
        'They replace the need for a result',
      ],
      0,
      'Interviewers ask why you chose one path and not another, so knowing the rejected options and reasons shows judgement.',
    ),
    q(
      'Which is better',
      'You are asked about a time you were wrong. What is the best approach?',
      [
        'Own your part and show the lasting change',
        'Describe a minor mistake that cost nothing',
        'Explain how others caused the problem',
        'Say you cannot think of an example',
      ],
      0,
      'Accountability plus a durable process change is what interviewers rate. Fake weaknesses and blame lower the rating.',
    ),
    q(
      undefined,
      'How should you reuse stories across a full interview loop?',
      [
        'Rotate three to five stories',
        'Use the same one in every round',
        'Write a new one for every question',
        'Avoid repeating any theme at all',
      ],
      0,
      'Interviewers compare notes, so repeating one story reads as narrow experience. A small set rotated across rounds shows breadth.',
    ),
  ],
};
