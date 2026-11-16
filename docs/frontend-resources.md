# Frontend path: curated resources

Checked 2026-11-16. Every URL below returned HTTP 200 from a plain request, except where noted.
Descriptions are my own summary of what each resource is best for. This list is for lessons to link out to; lesson text itself will be original.

Notes on checks:
- greatfrontend.com returns 429 (rate limit) to scripted requests. The pages exist and loaded in Chrome, but are marked (GFE) and need a manual look.
- totaltypescript.com did not respond to scripted requests (timeout). Treat it as unchecked.
- Many GFE questions and Namaste episodes are paid. Link to the public course/curriculum pages only.

## 0. Start here: tooling and the big picture
| Resource | Use it for |
|---|---|
| https://roadmap.sh/frontend | The map of topics; marks recommended tools (Vite, Tailwind, Playwright, Vitest, Next.js) and has an AI section |
| https://github.com/kamranahmedse/developer-roadmap | Source repo of roadmap.sh |
| https://git-scm.com/book/en/v2 | Git, the official book |
| https://vite.dev/guide/ | Dev server and bundler basics |
| https://pnpm.io/motivation | Why pnpm and how node_modules is laid out |
| https://developer.chrome.com/docs/devtools | DevTools reference |
| https://eslint.org/docs/latest/use/getting-started | Linting setup |

## 1. JavaScript deep
| Resource | Use it for |
|---|---|
| https://javascript.info/ | Main text: language, DOM, events, network, storage (read in the order of its three parts) |
| https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide | Official guide and reference |
| https://github.com/getify/You-Dont-Know-JS | Scope, closures, `this`, types in depth (free on GitHub) |
| https://github.com/leonardomso/33-js-concepts | Checklist of concepts to self-test against |
| https://eloquentjavascript.net/ | Free book; good for exercises and projects |
| https://github.com/lydiahallie/javascript-questions | Predict-the-output questions |
| https://exercism.org/tracks/javascript | Practice with mentor-style feedback |
| https://www.youtube.com/playlist?list=PLlasXeu85E9cQ32gLCvAvr9vNaUccPVNP | Namaste JavaScript playlist: execution context, closures, event loop, V8 |
| https://roadmap.sh/javascript | JavaScript topic map |
| https://www.patterns.dev/ | Design and rendering patterns |

## 2. TypeScript
| Resource | Use it for |
|---|---|
| https://www.typescriptlang.org/docs/handbook/intro.html | Official handbook: narrowing, generics, mapped and conditional types |
| https://github.com/type-challenges/type-challenges | Type-level practice |
| https://basarat.gitbook.io/typescript/ | TypeScript Deep Dive (free book) |
| https://github.com/typescript-cheatsheets/react | Typing React components and hooks |
| https://effectivetypescript.com/ | Companion site for the book Effective TypeScript |
| https://zod.dev/ | Runtime validation and `z.infer` |
| https://roadmap.sh/typescript | Topic map |
| https://www.totaltypescript.com/ (unchecked) | Tutorials and workshops |

## 3. HTML, CSS and accessibility
| Resource | Use it for |
|---|---|
| https://web.dev/learn/html | Semantic HTML course |
| https://web.dev/learn/css | CSS course: cascade, layout, modern features |
| https://web.dev/learn/forms | Forms |
| https://web.dev/learn/design | Responsive design |
| https://developer.mozilla.org/en-US/docs/Learn_web_development | MDN structured learning path |
| https://css-tricks.com/snippets/css/a-guide-to-flexbox/ | Flexbox reference |
| https://css-tricks.com/snippets/css/complete-guide-grid/ | Grid reference |
| https://every-layout.dev/ | Layout primitives |
| https://moderncss.dev/ | Modern CSS solutions |
| https://www.joshwcomeau.com/css/ | CSS explained for JS developers |
| https://tailwindcss.com/docs | Tailwind reference |
| https://web.dev/learn/accessibility | Accessibility course |
| https://www.w3.org/WAI/ARIA/apg/ | ARIA Authoring Practices: dialog, combobox, keyboard patterns |
| https://developer.mozilla.org/en-US/docs/Web/Accessibility | MDN accessibility guides |
| https://www.a11yproject.com/ | Community checklist and guides |
| https://webaim.org/articles/ | WebAIM articles |
| https://inclusive-components.design/ | Worked accessible components |
| https://www.deque.com/axe/ | axe testing tools |

## 4. React core
| Resource | Use it for |
|---|---|
| https://react.dev/learn | Official tutorial and guides |
| https://react.dev/learn/you-might-not-need-an-effect | Effects, the most common source of bugs |
| https://react.dev/reference/react | Hook and API reference |
| https://react.dev/blog | Release notes and rationale |
| https://overreacted.io/ | Dan Abramov's essays on the mental model |
| https://www.joshwcomeau.com/react/ | Explanations with interactive demos |
| https://github.com/acdlite/react-fiber-architecture | Fiber, conceptually |
| https://www.patterns.dev/react/ | React patterns |
| https://github.com/enaqx/awesome-react | Ecosystem index |
| https://roadmap.sh/react | Topic map |
| https://tkdodo.eu/blog/practical-react-query | Server-state patterns |

## 4b. Patterns (the Patterns track)
| Resource | Use it for |
|---|---|
| https://www.patterns.dev/ | Catalogue of JavaScript, React, performance and rendering patterns |
| https://www.patterns.dev/vanilla/rendering-patterns/ | CSR, SSR, SSG and friends compared |
| https://www.patterns.dev/vanilla/loading-sequence/ | Loading order and priorities |
| https://web.dev/articles/rendering-on-the-web | Rendering strategies overview |

## 5. Next.js and rendering
| Resource | Use it for |
|---|---|
| https://nextjs.org/learn | Official course |
| https://nextjs.org/docs/app | App Router docs |
| https://nextjs.org/docs/app/building-your-application/caching | Caching (version-sensitive: check the docs version) |
| https://react.dev/reference/rsc/server-components | Server Components, from React |
| https://github.com/vercel/next-learn | Course source code |
| https://tanstack.com/query/latest/docs/framework/react/overview | Server cache |
| https://authjs.dev/ | Authentication |

## 6. Data and networking
| Resource | Use it for |
|---|---|
| https://stately.ai/docs | State machines (XState) |
| https://graphql.org/learn/ | GraphQL basics |
| https://developer.mozilla.org/en-US/docs/Web/API/WebSocket | WebSocket |
| https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events | Server-sent events |
| https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams | Streaming a response |

## 7. Browser performance
| Resource | Use it for |
|---|---|
| https://web.dev/performance | Performance hub |
| https://web.dev/articles/critical-rendering-path | Rendering path |
| https://web.dev/vitals | Core Web Vitals |
| https://web.dev/articles/optimize-lcp | Fixing LCP |
| https://web.dev/articles/optimize-inp | Fixing INP |
| https://developer.chrome.com/docs/devtools/performance | Performance panel |
| https://developer.mozilla.org/en-US/docs/Web/Performance | MDN performance |
| https://github.com/GoogleChrome/web-vitals | Field measurement library |

## 8. Testing
| Resource | Use it for |
|---|---|
| https://vitest.dev/guide/ | Test runner |
| https://testing-library.com/docs/react-testing-library/intro/ | Testing components by behaviour |
| https://mswjs.io/docs/ | Mocking the network |
| https://playwright.dev/docs/intro | End-to-end tests |
| https://kentcdodds.com/blog/write-tests | Testing philosophy |
| https://testingjavascript.com/ | Paid course (link only) |

## 9. Security and production
| Resource | Use it for |
|---|---|
| https://owasp.org/www-project-top-ten/ | Top ten risks |
| https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html | XSS prevention |
| https://cheatsheetseries.owasp.org/cheatsheets/Web_Frontend_Security_Cheat_Sheet.html | Browser-side security checklist |
| https://web.dev/articles/strict-csp | Strict CSP with nonces |
| https://web.dev/articles/samesite-cookies-explained | SameSite cookies |
| https://developer.mozilla.org/en-US/docs/Web/Security | MDN security |
| https://portswigger.net/web-security | Free labs to practise attacks |
| https://web.dev/learn/pwa | Service workers and PWAs |
| https://opentelemetry.io/docs/languages/js/ | Tracing |
| https://docs.sentry.io/ | Error tracking and source maps |

## 10. Frontend system design and interviews
| Resource | Use it for |
|---|---|
| https://www.greatfrontend.com/front-end-system-design-playbook (GFE) | Playbook, free to read |
| https://www.greatfrontend.com/front-end-system-design-playbook/framework (GFE) | RADIO framework |
| https://github.com/greatfrontend/awesome-front-end-system-design | Free case studies and talks |
| https://github.com/yangshun/front-end-interview-handbook | Free interview handbook |
| https://www.frontendinterviewhandbook.com/ | Handbook site |
| https://www.greatfrontend.com/prepare/system-design (GFE) | System design questions (some paid) |
| https://www.greatfrontend.com/questions/formats/javascript (GFE) | JS function questions (some paid) |
| https://www.greatfrontend.com/prepare/one-month (GFE) | Study plan (paid) |

## 11. AI-era frontend
| Resource | Use it for |
|---|---|
| https://www.anthropic.com/engineering/claude-code-best-practices | Context, planning, test-first loops, reviewing changes |
| https://docs.anthropic.com/en/docs/claude-code/overview | Claude Code docs |
| https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview | Prompting |
| https://modelcontextprotocol.io/introduction | MCP |
| https://ai-sdk.dev/docs/introduction | Vercel AI SDK |
| https://ai-sdk.dev/docs/ai-sdk-ui/chatbot | Chat UI with streaming |
| https://roadmap.sh/prompt-engineering | Topic map |

## Paid, public pages only
- Namaste React: https://namastedev.com/learn/namaste-react
- Namaste JavaScript: https://namastedev.com/learn/namaste-javascript
- Namaste Frontend System Design: https://namastedev.com/learn/namaste-frontend-system-design
