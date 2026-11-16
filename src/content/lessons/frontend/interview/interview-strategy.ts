import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const interviewStrategy: LessonSource = {
  id: 'interview-strategy',
  title: 'The interview loop: preparation plan, system design round and stories',
  level: 'Advanced',
  summary:
    'A realistic preparation plan for senior frontend interviews: what each round tests, how to practise the system design and behavioural rounds, how to use AI tools for practice without cheating yourself, and how to handle the offer.',
  objectives: [
    'Describe the typical rounds in a frontend loop and what each one is testing',
    'Follow a time-boxed practice plan that balances drills, UI builds, system design and stories',
    'Run a frontend system design answer with the RADIO structure and prepare behavioural stories with the STAR shape',
  ],
  sections: [
    {
      heading: 'The loop and what each round tests',
      paragraphs: [
        'A frontend loop usually has five kinds of round, and knowing which skill each one targets lets you prepare efficiently. The **recruiter and hiring manager screens** test motivation, scope of past work and fit. The **JavaScript or coding round** tests language depth through function questions and short problems, as in the drills lesson. The **UI coding round** tests whether you can build a component live with correct state, semantics and keyboard support. The **system design round** tests whether you can design a feature or app end to end, and for senior roles it carries the most weight. The **behavioural round** tests collaboration, ownership and judgement.',
        'Companies vary, so ask the recruiter exactly what each round covers, how long it is, whether you will use your own editor and whether a framework is allowed. Some include a **take-home project**, a **code review exercise** (read a diff and find problems, where your AI-review habits help) or a **debugging session** on a broken app. For each, practise under the same conditions: the same time limit, a plain editor, and talking aloud. Many failures are not lack of knowledge but unfamiliarity with performing it live.',
        'Seniority changes the evaluation. At senior level they look for **breadth and judgement** more than recall: can you pick between approaches and defend the choice, do you consider accessibility, performance and failure without prompting, do you simplify, and can you lead the conversation. A calm, structured answer to an open question usually beats a clever but unstructured one, and "it depends, here is on what" followed by a decision is a stronger answer than a list of facts.',
      ],
    },
    {
      heading: 'A practice plan, and the system design round',
      paragraphs: [
        'Plan for **six to eight weeks** at an hour or two a day, and divide the time by weakness instead of by habit. A workable split is **drills** (function questions and JavaScript fundamentals), **UI builds** (a component a few times a week, timed), **system design** (one case a week, spoken aloud), **stories** (prepared and rehearsed) and a **review** day where you redo what failed. Track what you got wrong in a notebook and revisit it, because spaced repetition beats rereading. Do at least two **mock interviews** with a person; nothing else reveals your habits as quickly.',
        'For **frontend system design**, use the **RADIO** structure from the design track so that you never freeze: **R**equirements (functional, non-functional, scale, devices), **A**rchitecture (components, rendering strategy, where state lives), **D**ata model (entities, normalisation, cache), **I**nterface (the API between client and server, and between components), and **O**ptimisations (performance, accessibility, offline, security, analytics). Spend the first minutes asking questions, draw boxes before details, name the **trade-offs** as you choose, and leave time to go deep on one or two areas the interviewer shows interest in.',
        'Practise on classic prompts: a news feed, autocomplete, a chat app, a collaborative editor, a photo gallery, a video player, a design system. For each, write a one-page outline: the requirements you would ask about, the architecture, the data and API shapes, and the three hardest problems with your answers. Then say it aloud in about 35 minutes. Use AI tools as a **sparring partner**: ask one to play the interviewer, to challenge your assumptions and to critique your outline afterwards, but write your own answer first, because reading a polished answer teaches far less than struggling toward your own.',
      ],
      walkthrough: {
        title: 'Spoken outline for "design autocomplete"',
        steps: [
          'Requirements: "Is it for products, people or addresses? How many suggestions? Mobile too? Is typo tolerance needed? What latency is acceptable, and must it work offline?" You agree on a product search box, ten suggestions, mobile and desktop.',
          'Architecture: an input component, a suggestion list and a data layer. Keyboard and screen reader behaviour follow the combobox pattern, and the list renders in the same tree for accessibility.',
          'Data model: a query string, a list of suggestions with ids and highlight ranges, a per-query cache and a request status. You say why the cache is keyed by the normalised query.',
          'Interface: a `GET /suggest?q=` endpoint returning ids, labels and highlights. You discuss debouncing, cancelling stale requests with AbortController and ignoring out-of-order responses.',
          'Optimisations: cache previous queries, prefetch popular ones, limit the result size, render with a virtualised list only if it grows, announce results to screen readers and handle slow or failing responses.',
          'You close by naming what you would measure (time to first suggestion, error rate, keystroke-to-render latency) and the next thing you would deepen if there were time.',
        ],
      },
    },
    {
      heading: 'Stories, AI practice and the offer',
      paragraphs: [
        'The **behavioural round** rewards preparation. Collect six to eight real stories and be able to bend each to several questions: a project you led, a disagreement you resolved, a failure and what you changed, a time you improved performance or quality with data, mentoring someone, working with unclear requirements, and a decision you reversed. Structure each with the **STAR** shape: the **S**ituation and **T**ask in two sentences, the **A**ctions you personally took (say "I", and name trade-offs), and the **R**esult with a number where you can, plus what you learned. Keep each to about two minutes and avoid blaming people.',
        'Be honest about **AI in interviews**. Using an assistant to practise, to explain a concept, to generate mock questions and to review your outline is smart. Using one during a live round where it is not allowed is not, and it also fails in practice because the follow-up questions expose it. Some companies now allow or even expect AI tools in a round, so **ask** what is permitted. If it is allowed, show your process: your brief, how you check the output and what you changed. That skill is what they are trying to see.',
        'When an **offer** arrives, slow down. Read the full package (base, bonus, equity and its vesting and strike or refresh terms, level, leave, remote policy), ask for the numbers in writing and take a couple of days. You can negotiate politely with evidence, such as other offers and market ranges, and with a focus on level and scope as well as money, because level sets future pay. Ask about the team, how success is measured and what the first ninety days look like, since you are choosing them as much as they are choosing you.',
      ],
      callout: {
        tone: 'tip',
        title: 'Practise out loud',
        body: 'Solving a problem silently and explaining it to a stranger under time pressure are different skills. Do mock interviews and speak your reasoning from the first practice session.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [front end interview handbook](https://www.frontendinterviewhandbook.com/) covers each round and has study plans. The [GreatFrontEnd system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook) explains the RADIO framework with worked cases, and the [awesome front-end system design list](https://github.com/greatfrontend/awesome-front-end-system-design) collects free case studies and talks. Use the [GreatFrontEnd study plans](https://www.greatfrontend.com/prepare/one-month) if you want a ready schedule (paid).',
      ],
    },
  ],
  takeaways: [
    'Know the rounds: screens, JavaScript coding, UI coding, system design and behavioural, and ask what each covers.',
    'Senior loops weigh judgement and breadth, so structure answers and name trade-offs.',
    'Practise under real conditions with a timer and out loud, and do real mock interviews.',
    'Use RADIO for system design and rehearse classic prompts with one-page outlines.',
    'Prepare six to eight STAR stories with numbers and lessons learned.',
    'Use AI to practise and review, ask what is allowed in rounds, and take time to evaluate an offer.',
  ],
  recall: [
    {
      prompt: 'What does RADIO stand for?',
      answer: 'Requirements, Architecture, Data model, Interface and Optimisations.',
    },
    {
      prompt: 'What does the STAR shape contain?',
      answer: 'Situation, Task, Action and Result, with the actions in the first person and the result measured where possible.',
    },
    {
      prompt: 'Why do mock interviews matter?',
      answer: 'They reveal how you perform under time pressure and when speaking aloud, which silent practice does not.',
    },
    {
      prompt: 'How can AI tools be used well during preparation?',
      answer: 'As a sparring partner to play interviewer, challenge assumptions and critique your outline, after you have written your own answer first.',
    },
  ],
  exercises: [
    {
      title: 'Write one system design outline and one story',
      prompt:
        'Choose a classic prompt (a news feed, chat app or photo gallery) and write a one-page RADIO outline with the three hardest problems and your answers. Then write one STAR story about a performance or quality improvement, with at least one number and one mistake.',
      starter: {
        lang: 'text',
        file: 'prep.txt',
        code: `Prompt:

R:
A:
D:
I:
O:

Three hardest problems:
1.

STAR story
S/T:
A:
R:
Learned:`,
      },
      hints: [
        'Which requirement questions would change your architecture?',
        'Where does state live, and what happens when it goes stale?',
        'Which action in your story was yours alone?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Prompt: photo gallery.
R: browse thousands of photos, mobile first, fast first view, share links, offline not required, accessible.
A: server-rendered shell with a client grid; images from a CDN with responsive sizes; routes for album and photo.
D: photo { id, width, height, thumbUrl, fullUrl, alt }; paged by cursor; cache by album and cursor.
I: GET /albums/:id/photos?cursor=; prefetch next page; photo route is shareable.
O: virtualise the grid, reserve aspect-ratio space, lazy-load below the fold, blur-up placeholders, keyboard navigation.
Hard problems: layout shift while loading; memory with thousands of images; deep links that open a photo in context.

STAR: S/T: our product page had a 4.6 s mobile LCP and conversion was falling. A: I measured with Lighthouse and field data,
found an unsized 1.4 MB hero image and a charting library on every route, converted the image, split the bundle and added
a performance budget in CI. R: LCP 2.2 s, conversion up 6%. Learned: I first tried a CDN change that did nothing, which is why
I now measure before I change.`,
        },
      ],
      explanation:
        'The outline follows RADIO and names concrete hard problems with answers. The story states a measured result and an honest dead end, which is what interviewers remember.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A written eight-week preparation plan, three recorded mock answers (one per round type), and a rehearsed set of stories.',
    minutes: 150,
    steps: [
      'Write an eight-week plan with weekly time for drills, UI builds, system design, stories and review, based on a self-assessment of your three weakest areas.',
      'Pick three system design prompts and write a one-page RADIO outline for each. Say one aloud in 35 minutes while recording yourself, then listen for gaps and filler.',
      'Write six STAR stories covering leadership, conflict, failure, performance or quality with numbers, mentoring and ambiguity. Trim each to two minutes.',
      'Book two mock interviews with other people (one UI build, one system design) and write down the three habits you most need to change afterwards.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which round carries the most weight for a senior frontend role?',
      [
        'System design',
        'A trivia quiz on syntax and obscure APIs that candidates must recall from memory',
        'A long take-home with no discussion afterwards',
        'The recruiter screen about availability and salary',
      ],
      0,
      'System design shows breadth, judgement and the ability to lead an open discussion, which is what senior roles require.',
    ),
    q(
      undefined,
      'What is the first step of a RADIO answer?',
      [
        'Requirements',
        'Optimising the rendering performance of the finished design',
        'Drawing the final component tree in great detail',
        'Choosing a library for every part of the system',
      ],
      0,
      'Clarifying requirements first prevents designing the wrong thing and shows structured thinking.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this behavioural answer?',
      [
        'No own actions, no result, blames others',
        'It is short enough for the interviewer to remember it',
        'It mentions a team instead of one single person',
        'It is told in the past tense rather than the present',
      ],
      0,
      'Good answers state your own actions, a measured result and a lesson, and avoid blaming colleagues.',
      `"The designers kept changing things so the project was late. We fixed it in the end and it went fine."`,
    ),
    q(
      undefined,
      'How should you treat AI tools during a live interview round?',
      [
        'Ask what is allowed first',
        'Use them quietly and hope it is fine, since interviewers rarely notice anything unusual',
        'Never mention them at any point',
        'Assume they are always permitted for every task in the round',
      ],
      0,
      'Rules differ by company. Ask, follow the answer, and if tools are allowed, show your brief and your checking process.',
    ),
    q(
      'Which is better',
      'You receive a job offer. What is the best response?',
      [
        'Ask for details in writing and take time',
        'Accept immediately to avoid losing the chance by waiting',
        'Reject it without asking any follow-up questions',
        'Negotiate only the start date and nothing else',
      ],
      0,
      'Reading the full package and comparing it calmly leads to a better decision, and level and scope matter as much as salary.',
    ),
    q(
      undefined,
      'Why record or mock-practise your answers aloud?',
      [
        'Speaking under pressure is a separate skill',
        'It lets you memorise exact sentences to repeat word for word in the real interview',
        'It removes the need to learn the material',
        'It makes the interview shorter for everyone',
      ],
      0,
      'Silent practice does not train explaining while thinking. Mock interviews reveal gaps, filler and pacing problems.',
    ),
  ],
};
