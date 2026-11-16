import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const behaviouralBank: LessonSource = {
  id: 'practice-behavioural',
  title: 'Practice set 7: the behavioural story bank',
  level: 'Advanced',
  summary:
    'Build a bank of eight reusable stories that answer most behavioural questions: how to pick them, structure them with STAR, make the result measurable, handle failure and conflict honestly, and rehearse until they sound natural.',
  objectives: [
    'Select eight real stories that cover the common themes and map each to several questions',
    'Write each story in the STAR shape with first-person actions, a measurable result and a lesson',
    'Rehearse and refine them using recordings and a mock interviewer, without sounding scripted',
  ],
  sections: [
    {
      heading: 'Why a story bank beats memorised answers',
      paragraphs: [
        'Behavioural questions ("tell me about a time you...") look endless, but they reduce to a small set of themes: **leadership and ownership, conflict and disagreement, failure and learning, ambiguity, deadlines and trade-offs, mentoring and collaboration, technical depth and impact.** If you prepare **eight strong stories** and know how each bends to fit several questions, you can answer nearly anything without memorising forty scripts. The goal is not a perfect speech but a set of well-understood experiences you can retell flexibly.',
        'Pick stories from the past two or three years, with **real stakes and your own contribution**. A good story has a problem that mattered (to users, the team or the business), a moment of choice where you could have done something else, an action that was clearly yours, and a result you can describe with a number or a concrete change. Include at least one **failure**, because interviewers trust a candidate who can describe a mistake without blaming others, and at least one story with **disagreement**, where you changed someone\'s mind or changed your own.',
        'Use the **STAR** shape: **Situation and Task** in two sentences (what was happening and what you were responsible for), **Action** in the bulk of the answer (what *you* did, why, and what you weighed), and **Result** (what changed, with a measurement) followed by one sentence on **what you learned or would do differently**. Two minutes is the target length. Say "I", not "we", for your own decisions, and name teammates fairly for theirs. Avoid long background, which loses the listener, and avoid ending without a result, which leaves the story unfinished.',
        'Make the result concrete. "It went well" proves nothing. "Largest contentful paint fell from 4.6 to 2.2 seconds and checkout conversion rose six percent over the next month" can be checked and remembered. If you do not have a number, use a before and after description ("support tickets about login dropped from about twenty a week to two"), a time saved, or a decision that stuck. Prepare the numbers in advance, with the method of measurement, because a follow-up question will ask how you knew.',
        'Finally, rehearse **out loud**, ideally with a recording or a friend. Reading a story silently feels fine and then falls apart when spoken, with missing context and long detours. Rehearse until you can tell each story in two minutes and in thirty seconds, so that you can adapt to the time you have. Do not memorise word for word, since memorised answers sound flat and break when interrupted. Memorise the **beats**: the problem, the choice, the action, the result, the lesson. Keep a one-line index of the stories on a card, with the theme and the headline number, so that under pressure you can pick the right story in a few seconds instead of searching your memory.',
      ],
      code: [
        {
          lang: 'md',
          file: 'story-template.md',
          code: `# Story: <short name>

Themes it covers: leadership | conflict | failure | ambiguity | deadline | mentoring | impact

Situation and task (2 sentences):
- What was happening, why it mattered, what I owned.

Action (the bulk, first person):
- The choice I faced and the options I weighed.
- What I did, in order, and why.
- Who I involved and how (disagreement handled?).

Result (measured):
- Before -> after, with the metric and how I measured it.
- What changed for users or the team.

Lesson (1 sentence):
- What I do differently now.

Likely follow-ups and my answers:
- What would you do differently?
- What did others think?
- How did you know it worked?`,
        },
      ],
      walkthrough: {
        title: 'Improving a weak answer',
        steps: [
          'Question: "Tell me about a time you disagreed with a teammate." First draft: "We disagreed about the design of the checkout form. In the end we talked and it worked out fine."',
          'The draft has no stakes, no actions and no result. You add the situation: a teammate wanted a single long checkout page, you wanted steps, and launch was two weeks away with an abandonment rate of 38 percent.',
          'You add your actions: you did not argue in the review. You proposed a quick prototype of both, ran five moderated tests and measured time to complete, and you asked the teammate to design the test with you.',
          'You add the result: the stepped version completed faster for four of five users, but the teammate\'s single page won on mobile, so you shipped steps on desktop and a single page on mobile. Abandonment fell from 38 to 29 percent in the first month.',
          'You add the lesson, honestly: "I learned to turn a disagreement into an experiment, and I changed my own view about mobile, which is why I now start those discussions with data."',
          'The new version takes about two minutes, uses "I" for your decisions, credits the teammate, and answers the follow-ups (what did you learn, how did you measure) before they are asked.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Memorise the beats, not the words',
        body: 'Know the problem, the choice, your action, the result and the lesson for each story. Natural telling adapts to interruptions, while a memorised script collapses at the first question.',
      },
    },
    {
      heading: 'Handling follow-ups and the hard questions',
      paragraphs: [
        'After your story, expect probing: "What would you do differently?", "What did your manager think?", "How did you know it worked?" Prepare one honest answer to each for every story. For "what would you do differently", name a real change, such as involving the designer earlier or measuring before building, not a fake weakness. For hard prompts such as "tell me about your biggest failure" or "a time you were wrong", pick a real example with a real cost, own your part in one sentence without excuses, and spend most of the answer on what you changed afterwards.',
        'If a question fits no prepared story, take a breath, ask for a moment and choose the closest story, then bend its framing to the question. Silence for five seconds is fine and looks thoughtful, while starting an unrelated story and trailing off is not. Finish by checking in: "Does that answer what you were asking?" Keep answers around two minutes, so the interviewer can steer with follow-ups.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [front end interview handbook](https://www.frontendinterviewhandbook.com/) has a section on behavioural interviews with example questions, and the [Tech Interview Handbook behavioural guide](https://www.techinterviewhandbook.org/behavioral-interview/) covers the STAR method and a question list. Use your own projects from the capstone track as raw material.',
      ],
    },
  ],
  takeaways: [
    'Eight good stories cover most behavioural questions through a few themes.',
    'Choose recent stories with real stakes, your own actions and at least one failure and one disagreement.',
    'Use STAR: brief situation and task, a detailed action, a measured result and one lesson.',
    'Make results concrete with numbers or before and after, and know how you measured them.',
    'Say "I" for your decisions and credit others fairly.',
    'Rehearse aloud and memorise the beats, not the words.',
  ],
  recall: [
    {
      prompt: 'What themes should a story bank cover?',
      answer: 'Leadership and ownership, conflict, failure, ambiguity, deadlines and trade-offs, mentoring and collaboration, and technical impact.',
    },
    {
      prompt: 'What does STAR stand for?',
      answer: 'Situation, Task, Action and Result, followed by a one-sentence lesson.',
    },
    {
      prompt: 'Why include a failure story?',
      answer: 'Interviewers trust candidates who describe a mistake honestly, take responsibility and show what changed afterwards.',
    },
    {
      prompt: 'How do you make a result convincing?',
      answer: 'Give a number or a before and after, and be ready to say how it was measured.',
    },
  ],
  exercises: [
    {
      title: 'Write your eight stories',
      prompt:
        'List eight experiences covering: a project you led, a disagreement, a failure, an ambiguous problem, a tight deadline with a trade-off, mentoring someone, a performance or quality improvement and a time you influenced without authority. For two of them, fill in the full template with a measured result, then tell each aloud in two minutes while recording.',
      starter: {
        lang: 'md',
        file: 'stories.md',
        code: `1. Led a project:
2. Disagreement:
3. Failure:
4. Ambiguity:
5. Deadline and trade-off:
6. Mentoring:
7. Performance or quality win:
8. Influence without authority:

Full template for stories 3 and 7:`,
      },
      hints: [
        'Which story shows the most of your own decisions?',
        'What was the number before and after, and how was it measured?',
        'Which story could answer three different questions?',
      ],
      solution: [
        {
          lang: 'md',
          file: 'sample.md',
          code: `3. Failure: I shipped a caching change without a rollback plan and users saw stale prices for two hours.
Situation/task: I owned the product page cache, and a campaign was starting.
Action: I rolled back by purging by tag, wrote the incident note the same day, added a staging test with a price change, a feature flag and an alert on price mismatch, and told the team what I got wrong.
Result: no stale price incidents in the next six months; the flag let us roll back in two minutes in a later release.
Lesson: every cache change gets a rollback path and a test of invalidation before launch.`,
        },
      ],
      explanation:
        'The failure story owns the mistake, shows concrete actions and a lasting process change, and ends with a result that can be checked. The same story can answer questions about failure, ownership and learning.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A written bank of eight stories with themes mapped to questions, two recorded two-minute tellings and one mock behavioural interview with feedback.',
    minutes: 150,
    steps: [
      'Write eight stories using the template. Mark which themes each covers, and make sure that at least one is a failure and one a disagreement.',
      'Collect the numbers and how each was measured. If a story has none, find a before and after description you can defend.',
      'Record two stories at two minutes each. Listen for filler, missing results, "we" where you mean "I" and long background, then re-record.',
      'Do a mock interview with a friend who asks ten behavioural questions at random. Note which stories you reused, which questions had no story and write a ninth story for the gap.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which part of a STAR answer should take the most time?',
      [
        'Action',
        'Situation',
        'Task',
        'Background on the company',
      ],
      0,
      'The action is where your own decisions and skills show, so it deserves the bulk of the answer, with a short situation and task before it.',
    ),
    q(
      undefined,
      'Why prepare eight stories instead of one answer per question?',
      [
        'Each story fits several questions',
        'Interviewers ask only eight questions',
        'Stories never need to change at all',
        'It removes the need to rehearse aloud',
      ],
      0,
      'Questions fall into a few themes, so a small set of well-understood stories can be bent to fit many of them.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this answer?',
      [
        'No actions, no result, no lesson',
        'It is a very short answer',
        'It mentions a teammate by role',
        'It uses the past tense',
      ],
      0,
      'The answer has no stakes, no personal action and no measurable result, so it proves nothing about how you work.',
      `"We had a disagreement about the design. We talked about it and in the end everything was fine."`,
    ),
    q(
      undefined,
      'What makes a result convincing?',
      [
        'A number and how it was measured',
        'The word "successful" repeated clearly',
        'A long description of the team mood',
        'A list of tools that were used',
      ],
      0,
      'A measured before and after can be checked and remembered, and a follow-up question will ask how you knew.',
    ),
    q(
      'Which is better',
      'When retelling a story, what should you memorise?',
      [
        'The beats of the story',
        'Every word of the script',
        'Only the final result sentence',
        'The names of all attendees',
      ],
      0,
      'Knowing the problem, choice, action, result and lesson lets you adapt to interruptions and time limits. Memorised scripts break easily.',
    ),
    q(
      undefined,
      'Why include a failure story in the bank?',
      [
        'It shows honesty and learning',
        'It lowers the bar for later questions',
        'It avoids the need for results',
        'It lets you blame the team',
      ],
      0,
      'Owning a mistake and showing what changed afterwards builds trust. Blaming others does the opposite.',
    ),
  ],
};
