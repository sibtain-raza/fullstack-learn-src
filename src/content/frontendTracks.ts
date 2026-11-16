import type { Track } from './types';

/** The frontend path, in study order. Lessons live in lessons/frontend/ and are listed in lessons/frontend/index.ts. */
export const frontendTrackMeta: Omit<Track, 'lessons' | 'path'>[] = [
  {
    id: 'fe-start',
    title: 'Start here',
    kicker: 'Frontend 00',
    description:
      'How a page gets from a URL to pixels, the tooling every project assumes, and how to work with an AI assistant without handing it your judgement.',
    accent: 'sky',
    requires: [],
  },
  {
    id: 'fe-js',
    title: 'JavaScript in depth',
    kicker: 'Frontend 01',
    description:
      'Scope and closures, this and prototypes, the event loop, promises, modules and the DOM. The language underneath every framework.',
    accent: 'amber',
    requires: [],
  },
  {
    id: 'fe-ts',
    title: 'TypeScript',
    kicker: 'Frontend 02',
    description:
      'Narrowing, generics and the type operators that let you read library types and catch mistakes in generated code.',
    accent: 'blue',
    requires: ['fe-js'],
  },
  {
    id: 'fe-css',
    title: 'HTML, CSS & accessibility',
    kicker: 'Frontend 03',
    description:
      'Semantic HTML, layout with flexbox and grid, modern CSS, design tokens, and the keyboard and screen-reader behaviour that generated UI often gets wrong.',
    accent: 'violet',
    requires: [],
  },
  {
    id: 'fe-react',
    title: 'React core',
    kicker: 'Frontend 04',
    description:
      'Rendering, hooks and effects, custom hooks, external stores and the mental model that explains most React bugs.',
    accent: 'sky',
    requires: ['fe-js', 'fe-ts'],
  },
  {
    id: 'fe-patterns',
    title: 'Patterns',
    kicker: 'Frontend 05',
    description:
      'The patterns worth knowing from patterns.dev: JavaScript design patterns, React component and hook patterns, loading and performance patterns, and rendering architectures, plus how to choose and when to skip them.',
    accent: 'violet',
    requires: ['fe-react'],
  },
  {
    id: 'fe-next',
    title: 'Next.js & rendering',
    kicker: 'Frontend 06',
    description:
      'SSR, SSG and ISR, Server Components and Server Actions, streaming and caching: choosing where each piece of UI renders.',
    accent: 'lime',
    requires: ['fe-react'],
  },
  {
    id: 'fe-data',
    title: 'Data & networking',
    kicker: 'Frontend 07',
    description:
      'Server cache, state machines, REST and GraphQL clients, and real-time delivery with WebSocket and server-sent events.',
    accent: 'teal',
    requires: ['fe-react'],
  },
  {
    id: 'fe-perf',
    title: 'Browser performance',
    kicker: 'Frontend 08',
    description:
      'The rendering path, Core Web Vitals, layout cost, bundles, virtualization, workers and memory leaks, measured in DevTools.',
    accent: 'rose',
    requires: ['fe-js', 'fe-css'],
  },
  {
    id: 'fe-test',
    title: 'Testing & quality',
    kicker: 'Frontend 09',
    description:
      'Component and integration tests with Vitest, Testing Library and MSW, end-to-end tests with Playwright, and CI that gates a merge.',
    accent: 'lime',
    requires: ['fe-react'],
  },
  {
    id: 'fe-prod',
    title: 'Security & production',
    kicker: 'Frontend 10',
    description:
      'XSS, CSP, CSRF and CORS, authentication in the browser, error tracking and tracing, service workers and shipping safely.',
    accent: 'amber',
    requires: ['fe-react'],
  },
  {
    id: 'fe-design',
    title: 'Frontend system design',
    kicker: 'Frontend 11',
    description:
      'The RADIO method applied to a news feed, autocomplete, chat, an editor and a design system, with the trade-offs spelled out.',
    accent: 'violet',
    requires: ['fe-perf', 'fe-data'],
  },
  {
    id: 'fe-ai',
    title: 'AI-era frontend',
    kicker: 'Frontend 12',
    description:
      'Briefing and reviewing AI coding tools, spotting invented APIs and unsafe patterns, and building streaming chat interfaces that fail gracefully.',
    accent: 'blue',
    requires: ['fe-react'],
  },
  {
    id: 'fe-practice',
    title: 'Interview practice',
    kicker: 'Frontend 13',
    description:
      'A bank of timed problems with starters, hints and solutions: JavaScript utilities, async and DOM, machine-coding UI, data structures and algorithms, a rapid-fire question deck and behavioural stories.',
    accent: 'rose',
    requires: ['fe-js'],
  },
  {
    id: 'fe-senior',
    title: 'Senior interview depth',
    kicker: 'Frontend 14',
    description:
      'What senior and staff loops add: design patterns by name, micro-frontends, component API design, internationalisation and feature flags, build systems at scale, scenario questions and level-based behavioural signals. Built from current interview guides and primary docs.',
    accent: 'lime',
    requires: ['fe-react'],
  },
  {
    id: 'fe-interview',
    title: 'Interview & portfolio',
    kicker: 'Frontend 15',
    description:
      'Drills for JavaScript functions and UI coding, and capstone projects that show the whole path working together.',
    accent: 'rose',
    requires: ['fe-design'],
  },
];
