import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const radioMethod: LessonSource = {
  id: 'design-radio-method',
  title: 'Frontend system design: the RADIO method',
  level: 'Advanced',
  summary:
    'A repeatable way to design a frontend feature or application: clarify requirements, sketch the architecture, define the data model, specify the interfaces, and then optimise, with the trade-offs made explicit at every step.',
  objectives: [
    'Apply the five RADIO steps to turn a vague product idea into a design you can build and defend',
    'Separate functional from non-functional requirements and use constraints to choose between options',
    'Record decisions and trade-offs so that a team, or an interviewer, can follow and challenge them',
  ],
  sections: [
    {
      heading: 'What frontend system design is',
      paragraphs: [
        'Backend system design is about servers, databases and scale across machines. **Frontend system design** is about what happens on and around the user\'s device: how a feature is split into components, where state lives, how data is fetched and cached, what renders on the server and what in the browser, how it behaves on a slow phone, a bad network or a screen reader, and how it is tested, observed and shipped. It is the level at which a senior engineer works: deciding the shape of a feature before writing it, and being able to explain why that shape beats the alternatives.',
        'The skill is the same one used in real design reviews and in interviews that test it: take a vague request such as "build a news feed" or "build an autocomplete", ask the questions that matter, make a plan with clear boundaries, and talk through the trade-offs. There is rarely one right answer. A good design is one whose **reasons** are sound, whose **constraints** are stated, and whose **risks** are known. This matters more as assistants write more of the code, because the design is the part that you still own: a tool can produce components quickly, but it will not know that your users are on slow phones or that your feed must work offline.',
        'A structure keeps you from jumping straight to a favourite library or drawing boxes without knowing the goal. The **RADIO** framework, popularised in frontend interview preparation, gives five steps in order: **R**equirements, **A**rchitecture, **D**ata model, **I**nterface definition (the API) and **O**ptimisations. You will use it in the next lessons on a feed, an autocomplete, a chat, a collaborative editor and a design system.',
      ],
    },
    {
      heading: 'R and A: requirements and architecture',
      paragraphs: [
        '**Requirements** come first, and most designs go wrong because this step is skipped. Ask questions until the scope is clear. **Functional requirements** say what the feature does: what can the user see and do, on which pages, with what data? **Non-functional requirements** say how well: performance targets (LCP, INP), supported devices and browsers, accessibility level, internationalisation and right-to-left languages, offline behaviour, SEO needs, security and privacy constraints, expected data volume (ten items or ten thousand?), and update frequency. Write down what is **out of scope** too, so that it is not a surprise later. Constraints turn a vague design into a specific one: "works on 3G phones" and "indexed by search engines" lead to very different architectures from "an internal tool on office laptops".',
        '**Architecture** is the high-level shape. Draw the main **components** and how they relate, a parent and its children, shared providers, and the boundary between the client and the server. Decide the **rendering strategy** for each part (static, server-rendered, streamed, client-only, from the earlier Next.js lessons) and **where state lives**: local to a component, lifted to a parent, in the URL, in a server-state cache, or in a store. Mark the **data flow**: which component fetches, which passes down, which events travel up. Keep this view simple, a few boxes and arrows, and name the **key decisions** and the alternatives you considered. This is where you choose between a single-page app and server-rendered pages, between one component and several, between polling and a socket.',
        'At this stage, prefer **boring, well-understood choices** and spend your complexity budget only where the requirements demand it. A design that uses a server-state library, server rendering for the first view and a small amount of client state is easier to build, test and hand over than a clever one, and it leaves room to adapt.',
      ],
    },
    {
      heading: 'D and I: data model and interfaces',
      paragraphs: [
        'The **data model** describes the entities and how they are stored **on the client**. Name the main objects (a post, a user, a comment), their fields and relationships, and decide how to hold them: a **normalised** store keyed by id, so that a post that appears in two lists is updated in one place, or the nested response shape as it arrives. Separate **server state** (data owned by the backend and cached on the client), **client state** (UI state such as which menu is open), and **URL state** (filters, page and selected item, which makes views shareable). Consider what must be **persisted**, such as drafts in local storage or a queue of unsent messages, and what can be recomputed.',
        'The **interface** has two sides. The **server API**: the endpoints or operations the frontend needs, request and response shapes, **pagination** style (offset or cursor), error format, authentication, and whether data arrives by request or push. Propose it as you would want to consume it, and note what you would negotiate with the backend team. The **component API**: the props, events and slots of the main reusable components, with sensible defaults and the states they must support (loading, empty, error, disabled). Good component interfaces are small, controlled by the parent where needed, and accessible by default. Showing both makes the contract between frontend and backend, and between components, explicit.',
        'Pay attention to **errors and edge cases** here: what the API returns when something fails, how partial failures are shown, what happens on a retry, how stale data is invalidated. A design that only describes the happy path is not finished.',
      ],
    },
    {
      heading: 'O: optimisations, and showing your trade-offs',
      paragraphs: [
        'The last step is where you test the design against the non-functional requirements. Walk through the quality areas deliberately. **Performance**: rendering strategy, code splitting, caching, image and font loading, virtualisation for long lists, debouncing, prefetching, and the Core Web Vitals impact. **Accessibility**: semantic markup, keyboard operation, focus management, announcements for live changes, contrast, reduced motion. **Resilience and UX**: loading, empty and error states, retries, offline and slow-network behaviour, optimistic updates and rollback. **Security and privacy**: escaping, CSP, authentication, what is stored on the device. **Internationalisation**: text direction, locale formatting, long translations. **Observability and testing**: what you would measure, log and test, and how you would roll it out safely with flags.',
        'Throughout, make **trade-offs explicit**. Every choice costs something: cursor pagination is stable but cannot jump to a page, server rendering improves first paint but adds server work, optimistic updates feel instant but need rollback logic, a WebSocket is real-time but costs infrastructure. Say it as "I choose X because the requirement is A, accepting the cost B, and I would revisit if C changes." In a real team, record important decisions as short **architecture decision records (ADRs)**: the context, the options considered, the decision and its consequences. They save the next person, or your future self, from reopening settled questions.',
        'Manage your time. In a 45-minute design discussion, a reasonable split is about **5 to 10 minutes for requirements**, 10 for architecture, 5 for the data model, 10 for the interface and 10 for optimisations, with a short summary at the end. In a real project the proportions differ, but the order helps: do not optimise before you know the requirements, and do not draw architecture before you know the constraints.',
      ],
      code: [
        {
          lang: 'text',
          file: 'radio-template.md',
          code: `# Design: <feature>

## R: Requirements
Functional:   what the user can see and do
Non-functional: performance (LCP, INP), devices, a11y level, i18n, offline, SEO, security, data volume
Out of scope: ...
Open questions / assumptions: ...

## A: Architecture
Diagram: components, client and server boundary
Rendering strategy per part: static / SSR / streamed / client
State ownership: local / lifted / URL / server cache / store
Key decisions and alternatives: ...

## D: Data model
Entities and relationships: ...
Server state vs client state vs URL state
Normalisation, cache keys, persistence: ...

## I: Interface
Server API: endpoints, request and response, pagination, errors, real-time
Component API: props, events, states (loading, empty, error)

## O: Optimisations and quality
Performance, accessibility, resilience, security, i18n, observability, testing, rollout
Trade-offs: "I chose X because A, accepting B; revisit if C."`,
        },
      ],
      walkthrough: {
        title: 'Applying RADIO to a notifications dropdown',
        steps: [
          'Requirements: a bell icon shows an unread count, opens a list of recent notifications, lets the user mark them read and updates live. Non-functional: usable by keyboard and screen reader, works on mobile, loads in the shell of every page, handles up to 50 recent items.',
          'Architecture: a small client component in the header, with the count fetched on page load and kept fresh, and the list loaded only when the dropdown opens. Server state in a query cache, UI state (open or closed) local.',
          'Data model: a notification has an id, type, text, link, createdAt and read flag. The unread count is derived from the list, not stored separately, so the two cannot disagree.',
          'Interface: GET `/notifications?cursor=` returns a page, POST `/notifications/read` marks ids read. The component takes no required props, emits `onNavigate`, and supports loading, empty and error states.',
          'Optimisations: server-sent events push new notifications, the count updates optimistically with rollback on failure, the dropdown is a proper disclosure with focus management and an announcement for new items, and the list is paginated by cursor.',
          'Trade-offs: SSE over a WebSocket because updates flow one way; cursor pagination because items arrive while the user scrolls; revisit if notifications need to be actionable in real time with replies.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Ask before you draw',
        body: 'Spend the first minutes on questions: who uses it, on what devices, how much data, how fresh, what must work offline. Two different answers to those questions can lead to two completely different architectures.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The GreatFrontEnd [Front End System Design Playbook](https://www.greatfrontend.com/front-end-system-design-playbook) introduces the RADIO framework, and the [Front End Interview Handbook](https://www.frontendinterviewhandbook.com/front-end-system-design) has a free overview with practice questions. The community list [awesome-front-end-system-design](https://github.com/greatfrontend/awesome-front-end-system-design) gathers case studies and talks, and [patterns.dev](https://www.patterns.dev/) catalogues rendering and design patterns. For recording decisions, see [architecture decision records](https://adr.github.io/), and for a large-scale option, Martin Fowler\'s article on [micro frontends](https://martinfowler.com/articles/micro-frontends.html).',
      ],
    },
  ],
  takeaways: [
    'Frontend system design covers components, state, data fetching, rendering, device constraints, accessibility, testing and rollout.',
    'RADIO stands for requirements, architecture, data model, interface and optimisations, in that order.',
    'Requirements include non-functional constraints and what is out of scope, and they decide the architecture.',
    'Separate server state, client state and URL state, and derive values instead of storing them twice.',
    'Define both the server API and the component API, including loading, empty and error states.',
    'State trade-offs explicitly, record important decisions, and prefer boring choices unless a requirement demands more.',
  ],
  recall: [
    {
      prompt: 'What do the letters in RADIO stand for?',
      answer: 'Requirements, Architecture, Data model, Interface definition and Optimisations.',
    },
    {
      prompt: 'Give three examples of non-functional requirements for a frontend feature.',
      answer: 'Performance targets such as LCP and INP, accessibility level, supported devices, offline behaviour, SEO, internationalisation or security constraints.',
    },
    {
      prompt: 'What is the difference between server state, client state and URL state?',
      answer: 'Server state is data owned by the backend and cached on the client, client state is UI state such as an open menu, and URL state holds shareable view settings like filters and page.',
    },
    {
      prompt: 'What does an architecture decision record contain?',
      answer: 'The context, the options considered, the decision made and its consequences, so that later readers understand why a choice was made.',
    },
  ],
  exercises: [
    {
      title: 'Write a RADIO design for a comment section',
      prompt:
        'Design the comment section under an article: users can read comments, add one, reply to a comment and like it, with new comments appearing live. Fill in the RADIO template: at least six requirements (functional and non-functional), an architecture sketch with rendering and state decisions, the data model, the server and component APIs, and at least six optimisations with the trade-off for each. List the questions you would ask first.',
      starter: {
        lang: 'text',
        file: 'exercise.md',
        code: `Questions to ask first:
R:
A:
D:
I:
O:`,
      },
      hints: [
        'How many comments can there be, and how deep can replies nest?',
        'Which parts must be in the first HTML for search engines, and which can load later?',
        'What happens to the like count when two people like at once, and when a request fails?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.md',
          code: `Questions: how many comments per article (tens or thousands)? reply depth? must comments be indexed? logged-in only to post?
moderation? edit and delete? live updates for everyone or only the author? mobile share? languages and RTL?

R: Functional: read, post, reply (two levels), like, delete own, live new comments. Non-functional: article LCP unaffected,
INP under 200 ms, keyboard and screen reader operable, mobile first, 5,000 comments worst case, SEO for the first page of
comments, spam and XSS safe. Out of scope: rich media, editing history.
A: Article page server-rendered with the first 20 comments in the HTML (SEO, fast paint). A client "Comments" island loads more
by cursor, handles posting, replies and likes, with a server-state cache. Reply form is local UI state. Live updates via
server-sent events appended to the cache.
D: Comment { id, parentId, authorId, text, createdAt, likeCount, likedByMe }, stored normalised by id with child id lists.
Count of replies derived. Draft text persisted in sessionStorage. Sort order in the URL.
I: GET /articles/:id/comments?cursor=&sort= ; POST /comments ; POST /comments/:id/like (idempotent toggle); DELETE.
SSE /articles/:id/stream. Component: <Comments articleId initialPage /> with states loading, empty, error, locked.
O: virtualise or paginate beyond 200 comments; optimistic like and post with rollback and an error message; sanitise text
and render as text; rate limit and spam checks on the server; a11y: list semantics, labelled forms, focus to the new
comment, polite live region for arrivals; i18n: relative times with Intl, RTL support; observability on post failure rate.
Trade-offs: cursor pagination (stable under new comments, no page jumps); SSE over WebSocket (one-way updates, simpler);
optimistic UI (instant feel, needs rollback code).`,
        },
      ],
      explanation:
        'The design starts from questions, then moves from requirements to architecture, data, interfaces and optimisations, stating a trade-off for each key choice.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A written RADIO design with a component diagram and an architecture decision record for one feature of a project you know, reviewed against a checklist of non-functional requirements.',
    minutes: 60,
    steps: [
      'Choose a feature in a project of yours (search, a dashboard widget, a checkout step). Write ten clarifying questions, and answer them with assumptions. List functional and non-functional requirements and the items out of scope.',
      'Draw the architecture on paper or in a diagram tool: components, client and server boundary, rendering strategy for each part and where each piece of state lives. Mark the data flow.',
      'Define the data model (entities, normalisation, server, client and URL state) and both interfaces, the server API with errors and pagination and the component API with its states.',
      'Walk through the optimisation checklist (performance, accessibility, resilience, security, i18n, observability, testing, rollout), write one ADR for the most important trade-off, and explain the design aloud to a colleague for ten minutes, noting the questions they raise.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should you do first when given a vague design request?',
      [
        'Clarify the requirements and constraints',
        'Choose a favourite library',
        'Draw the component tree',
        'List every possible optimisation',
      ],
      0,
      'Requirements and constraints decide the architecture. Skipping them leads to designs that solve the wrong problem or ignore devices and data volume.',
    ),
    q(
      undefined,
      'Which of these is a non-functional requirement?',
      [
        'The page reaches an LCP under 2.5 s on phones',
        'A signed-in user can add a new comment to a post',
        'The user can like a post that another user wrote',
        'The page header shows a notification bell icon',
      ],
      0,
      'Non-functional requirements describe how well the system behaves, such as speed, accessibility and offline support, while functional ones describe what it does.',
    ),
    q(
      'Spot the bug',
      'The unread badge sometimes disagrees with the list. What design choice caused it?',
      [
        'The count is stored separately from the list',
        'The list is paginated by cursor',
        'The data is fetched on the server',
        'The component handles loading states',
      ],
      0,
      'Storing a value that can be derived creates two sources of truth that drift apart. Derive the unread count from the list of notifications.',
      `const [items, setItems] = useState<Notification[]>([]);\nconst [unread, setUnread] = useState(0);   // updated in a different handler`,
    ),
    q(
      undefined,
      'Where does filter and page information belong so that a view can be shared?',
      [
        'In the URL',
        'In a private component variable',
        'In a cookie only',
        'In the server log',
      ],
      0,
      'URL state makes views shareable, bookmarkable and restorable with the back button, and it is easy to include in cache keys.',
    ),
    q(
      'Which is better',
      'You choose server-sent events over WebSockets for notifications. How should you present that choice?',
      [
        'Name the trade-off and when you would revisit it',
        'Say that it is simply the more modern option today',
        'Avoid any explanation so that the design looks sure',
        'Mention that one of the libraries is very popular',
      ],
      0,
      'A good design explains the requirement that drove the choice, the cost accepted and the condition under which you would change it.',
    ),
    q(
      undefined,
      'What is the purpose of an architecture decision record?',
      [
        'To explain why a choice was made',
        'To list every single file in the whole repository',
        'To replace the automated tests that the team runs',
        'To measure how fast the page loads for real users',
      ],
      0,
      'An ADR captures context, options, the decision and its consequences, so future readers do not have to reopen settled questions without knowing why.',
    ),
  ],
};
