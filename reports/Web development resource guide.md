# Official docs first, one hands-on curriculum, paid only for depth

The best-supported route to web-development expertise is a free spine of maintained, official sources: [MDN](https://developer.mozilla.org/en-US/docs/Learn_web_development), [web.dev](https://web.dev/learn), [javascript.info](https://javascript.info), [react.dev](https://react.dev/learn), the [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html), the [PostgreSQL docs](https://www.postgresql.org/docs/current/), [OWASP](https://owasp.org/Top10/2025/) and the [IETF RFCs](https://www.rfc-editor.org/info/rfc9110/). Add one exercise-heavy curriculum, which for someone who can already program is [Full Stack Open](https://fullstackopen.com/en). Paid products add depth and structure, not coverage. If I could buy one thing for a backend-leaning SDE-2 goal, it would be the second edition of *Designing Data-Intensive Applications*. **No source makes anyone an expert.** The only expertise evidence in the notes says deliberate practice is necessary but not sufficient, so the sources below set the order and quality of what you practise on, and the practising is yours. **This is not "every article".** That is impossible, since the web holds billions of pages and most "best resources" posts copy one another. What follows is about 160 web searches across 12 categories, 35 GitHub lookups and one page fetch, because the sandbox blocked page fetching. Nearly every claim rests on a search summary, not a page I read in full, and prices and version numbers conflict across sources. Section 1 gives the method and tags, section 2 where the request's assumptions need adjusting, section 3 the ranked short list, section 4 the facts confirmed at official sources, section 5 the staged guide, section 6 paid items, section 7 what to skip, section 8 what to recheck, section 9 a suggested order, and section 10 the verification log and gaps.

## 1. How this was researched, and what the tags mean

Each row below carries a provenance tag. **[O]** means a search restricted to the official domain returned that site's own page, and the search summary supports the claim. **[S]** means an unrestricted search summary says so. **[G]** means GitHub API metadata (stars, licence, last push) read on 2026-11-25. **[F]** means the page was fetched, and only one was (nodejs.org/en/learn). **[M]** means my memory, never checked this session. Even [O] and [S] are second-hand, because the search tool returns a model-written summary of pages, not their text. A web-fetch agent got DNS failures for roadmap.sh, theodinproject.com, fullstackopen.com, javascript.info, web.dev and developer.mozilla.org, so no article was read in full. About 35 of the searches were restricted to one official domain, and that is the strongest evidence here.

The ranking and the "why it ranks here" text are my judgment, applying five criteria: maintained within roughly the last year ([G] or [O] evidence), authoritative author or publisher, free over paid when otherwise equal, exercises or labs over video-only, and transfer value for an SDE-2 target at Indian product companies. The evidence supports the facts inside each row, not the ordering.

## 2. Where the request's assumptions need adjusting

- **"Touch every article."** Not achievable, so I covered categories (languages, frameworks, browser and performance, accessibility, security, backend and data, infrastructure, architecture, interviews, other stacks, specialist corners, community and news) and ranked by authority, maintenance and fit. Section 10 lists what I did not reach.
- **"The best source."** There isn't one. Sources sit at different layers: reference (MDN), curriculum (Full Stack Open), depth (books and deep dives), practice (projects and labs) and currency (news). Choose one per layer.
- **"Sources make an expert."** The deliberate-practice literature says practice, reflection and planning are necessary but not sufficient, and the 10,000-hour rule is contested [S]. One study of programming instruction (abstract only) found practice-based teaching beat lectures, and that video plus code tracing produced overconfidence [S]. So I favour sources with exercises or labs and treat video-only courses as the weakest layer. That last step is inference.
- **"Web development" is three jobs.** Frontend, backend and platform have different best sources. The companion report [System design interview prep SDE2 India](System%20design%20interview%20prep%20SDE2%20India.md) finds that for SDE-2 backend roles, HLD and machine coding dominate the reported rounds, while frontend loops exist too (Razorpay and Groww use machine coding in React [S]).
- **Expertise and offer-readiness are different goals.** For SDE-2 backend loops, that report's evidence points to HLD, machine coding and concurrency, where accessibility, CSS craft and bundler knowledge rarely come up (inference from a report that is itself anecdotal). If an offer is the near-term goal, most of sections 5.3 and 5.4 is lower-yield than timed interview-format practice, and the opportunity cost is real. Frontend-focused roles reverse this.
- **AI help is not free for learners.** METR's study of experienced open-source developers found them about 19% slower with AI tools while they expected to be faster [S, secondary summaries]. An Anthropic study of learning a Python library reported about 17% lower understanding scores for AI users, but I saw it only through LinkedIn, so verify it at anthropic.com. The implication, which is inference, is to write first and use AI to review or explain.
- **Market context cuts both ways.** A Stack Overflow blog (Oct 2026) reports junior postings down about 64% from 2022 to 2025/26, and Pave reports the web-developer new-hire rate falling from 0.19% to 0.06% [S]. Those describe juniors and all web developers in the US-biased data, not SDE-2 in India, so they do not transfer directly. I found no reliable India web-hiring data and did not use the salary figures, which conflicted and were not web-specific.

## 3. The short list: 15 sources, in the order I would start

| # | Source | Cost | Why it ranks here (judgment) | Evidence |
|---|---|---|---|---|
| 1 | [MDN Learn web development](https://developer.mozilla.org/en-US/docs/Learn_web_development) plus the MDN reference | Free | Syllabus and reference in one place; official; mdn/content was pushed 2026-11-25 | [O][G] |
| 2 | [Full Stack Open](https://fullstackopen.com/en) | Free | Broadest free path I found for someone who can already program: React, Node, GraphQL, TypeScript, CI/CD, containers; free certificate. The exercise format is from my memory | [O][M] |
| 3 | [javascript.info](https://javascript.info), then [You Don't Know JS Yet](https://github.com/getify/You-Dont-Know-JS) | Free | Practical JS and browser APIs first; YDKJS for internals once the basics hold | [O][G] |
| 4 | [react.dev/learn](https://react.dev/learn) and [Next.js Learn](https://nextjs.org/learn/dashboard-app) | Free | Official; Next's course builds a dashboard app end to end | [O] |
| 5 | [web.dev Learn](https://web.dev/learn) and [Core Web Vitals](https://web.dev/articles/vitals) | Free | CSS, Performance, Accessibility, Forms, PWA courses | [O] |
| 6 | [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html) plus [Total TypeScript Essentials](https://www.totaltypescript.com) | Free | Narrowing, generics, conditional types; Essentials is a free online book | [O][S] |
| 7 | [PortSwigger Web Security Academy](https://portswigger.net/web-security), [OWASP Top 10:2025](https://owasp.org/Top10/2025/), [ASVS 5.0](https://asvs.owasp.org/) | Free | A learning path plus the two standards teams audit against | [S][O] |
| 8 | [Use The Index, Luke](https://use-the-index-luke.com) plus the [PostgreSQL docs](https://www.postgresql.org/docs/current/) | Free | Indexing and EXPLAIN are the highest-yield database skill for backend loops (judgment) | [S][O] |
| 9 | [Designing Data-Intensive Applications, 2nd ed.](https://martin.kleppmann.com/2026/03/24/designing-data-intensive-applications-2e.html) | Paid | Published Feb or Mar 2026 (sources disagree on the date); the first paid book I would buy | [S] |
| 10 | [Playwright docs](https://playwright.dev/docs/best-practices) plus [the Testing Trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications) | Free | Role-based locators, web-first assertions, test strategy | [O] |
| 11 | [Docker docs](https://docs.docker.com/get-started/), [Pro Git](https://git-scm.com/book), [Learn Git Branching](https://learngitbranching.js.org) | Free | Delivery and version-control basics with interactive practice | [O][S][G] |
| 12 | [MDN HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching) plus [RFC 9110](https://www.rfc-editor.org/info/rfc9110/) and [RFC 9111](https://www.rfc-editor.org/info/rfc9111/) | Free | Every layer rests on HTTP semantics | [O] |
| 13 | [Hello Interview: System Design in a Hurry](https://www.hellointerview.com/learn/system-design/in-a-hurry) plus [system-design-primer](https://github.com/donnemartin/system-design-primer) | Free tier | A delivery framework plus breadth; for SDE-2 loops read the companion report next | [S][G] |
| 14 | [Patterns.dev](https://www.patterns.dev) | Free | Rendering, performance and design patterns beyond tutorials | [S] |
| 15 | [GreatFrontEnd](https://www.greatfrontend.com) | Paid | Only if frontend rounds are in scope | [S] |

## 4. What the official pages confirm

These are the facts I could check at the source, and the ones worth knowing cold.

- **Core Web Vitals.** Good means LCP at or under 2.5 s, INP at or under 200 ms and CLS at or under 0.1, each at the 75th percentile of field data. INP replaced FID on 12 March 2024 [O]. A vendor blog claimed a March 2026 update tightened these to 2.0 s and 150 ms, and the official pages do not support that.
- **OWASP Top 10:2025.** A01 Broken Access Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures, A04 Cryptographic Failures, A05 Injection, A06 Insecure Design, A07 Authentication Failures, A08 Software or Data Integrity Failures, A09 Security Logging and Alerting Failures, A10 Mishandling of Exceptional Conditions (new). SSRF was folded into A01 [O].
- **ASVS 5.0.0** was released on 30 May 2025 with Levels 1, 2 and 3. Level 2 is the baseline for most applications, and the Cheat Sheet Series has an ASVS index mapping cheat sheets to chapters [O].
- **OAuth.** RFC 9700 (BCP 240, Jan 2025) says use the authorization-code flow with PKCE (S256), no implicit grant, no password grant, audience-restricted and ideally sender-constrained tokens. A browser-apps BCP is cited as RFC 10017, but verify the number [O].
- **HTTP caching (MDN).** `no-cache` still stores and revalidates, `no-store` does not store. Hashed static assets take `max-age=31536000, immutable`. `stale-while-revalidate` applies after `max-age`, and `must-revalidate` cancels it [O].
- **Playwright.** Prefer role-based locators and web-first assertions, rely on auto-waiting, avoid CSS, XPath and nth selectors, and use the trace viewer on first retry in CI [O].
- **PostgreSQL.** Run `ANALYZE` first, indexes carry write overhead, the planner may rightly prefer a sequential scan, and `CREATE INDEX CONCURRENTLY` avoids blocking writes. The "current" docs page showed version 19 [O].
- **Payments (Stripe, with Razorpay agreeing).** A redirect alone is unreliable, so webhooks are the source of truth. Fulfilment code may run several times, even concurrently, so make it idempotent. Stripe idempotency keys can be up to 255 characters and are pruned after at least 24 hours [O][S].
- **Redis University** courses are all free, and RU101 was replaced by "Get Started with Redis" [O].
- **Accessibility testing.** The web.dev Learn Accessibility course includes automated, manual and assistive-technology testing modules [O]. Vendor data from Deque says automated testing found 57.38% of issues by volume in its audits, against the "20 to 30%" figure often quoted, and only 16 of the 50 WCAG 2.1 AA criteria produced automated findings [S]. Treat the percentages as indicative, and pair axe or Lighthouse with keyboard and screen-reader checks.

## 5. The staged guide

### 5.1 Foundations and structured curricula

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [MDN Learn web development](https://developer.mozilla.org/en-US/docs/Learn_web_development) | Free | Core has 9 modules (web standards, semantic HTML, CSS fundamentals, CSS text styling, CSS layout, JavaScript fundamentals, accessibility, design for developers, version control) and Extensions has 9 more (CSS animation, custom JS objects, Web APIs, performance, security and privacy, testing, JS frameworks, CSS tooling, other tooling). Older copies list only 4 extensions | [O] |
| [web.dev Learn](https://web.dev/learn) | Free | HTML, CSS, Performance, Accessibility, PWA, Forms, Responsive Design, Images, Design, JavaScript. Learn CSS was refreshed with nine new modules, with 2025 updates by OddBird | [O] |
| [javascript.info](https://javascript.info) | Free online, paid PDF or EPUB | Part 1 language, Part 2 browser, Part 3 extras such as network and regex | [O] |
| [Eloquent JavaScript, 4th ed.](https://eloquentjavascript.net) | Free online (CC BY-NC 3.0), print from No Starch | Programming-first JavaScript. Sources disagree on whether the edition year is 2024 or 2025 | [S] |
| [Pro Git](https://git-scm.com/book) and [Learn Git Branching](https://learngitbranching.js.org) | Free | The Git model, then visual branching and interactive-rebase practice. Learn Git Branching has 34,257 stars, MIT licence, pushed 2026-11-23 | [S][G] |
| [The Missing Semester](https://missing.csail.mit.edu/) | Free | Shell, debugging and profiling, version control; the 2026 IAP edition is current | [S] |
| [HTML spec, Edition for Web Developers](https://html.spec.whatwg.org/dev/) | Free | Reading the spec once tutorials stop answering; friendlier than the full spec | [O] |

Pick one structured path.

| Path | Best for | Covers | Caveats | Evidence |
|---|---|---|---|---|
| [Full Stack Open](https://fullstackopen.com/en) | You can already program | React SPAs, REST and GraphQL on Node, TypeScript, CI/CD, containers (parts 0 to 13) | Free certificate and ECTS credits. Part 3 uses MongoDB, so add PostgreSQL separately (my inference) | [O] |
| [The Odin Project](https://www.theodinproject.com/paths) | Beginners who want projects | Shared Foundations (HTML, CSS, JS, Git), then Full Stack JavaScript or Ruby on Rails | No certificate. Course counts vary between pages. Curriculum repo has 13,291 stars, pushed 2026-11-25 | [O][G] |
| [CS50W](https://cs50.harvard.edu/web) | Python, Django and SQL | 9 weeks plus a final project, including testing, CI/CD, scalability and security | The 2018 version used Flask | [O] |
| [freeCodeCamp](https://www.freecodecamp.org/learn) | Certificates and community | Certified Full Stack Developer: six certificates, a capstone and a final exam | Only 42 of 64 workshops were live at the Dec 2025 launch. Legacy certificates expire 31 Dec 2027. 459,633 stars, BSD-3-Clause | [O][G] |
| [Microsoft Web-Dev-For-Beginners](https://github.com/microsoft/Web-Dev-For-Beginners) | Absolute beginners | Contents not checked this session; I recall a 12-week curriculum | 97,168 stars, MIT, pushed 2026-11-18 | [G][M] |
| [roadmap.sh](https://roadmap.sh) | A map, not a course | Frontend, Backend, Full Stack and beginner variants | Use the official site, not forks. Its star count was not verifiable here | [S] |

### 5.2 JavaScript and TypeScript depth

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [You Don't Know JS Yet](https://github.com/getify/You-Dont-Know-JS) | Free | Scope, closures, prototypes; dense, so read it after the basics. 184,856 stars, pushed 2026-10-31 | [G][S] |
| [Jake Archibald: Tasks, microtasks, queues and schedules](https://jakearchibald.com/2015/tasks-microtasks-queues-and-schedules/) | Free | Event-loop ordering; his talk "In The Loop" (JSConf.Asia 2018) covers the same ground | [S] |
| [Namaste JavaScript](https://namastedev.com) | Free (YouTube) | Closures, prototypes, event loop, async/await; popular in India. The same site's React and Node courses are paid | [S] |
| JavaScript: The Hard Parts v3 (Frontend Masters) | Subscription | 9h43m on closure, async, OOP and metaprogramming | [S] |
| [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html) | Free | Everyday types, narrowing (discriminated unions, `never` exhaustiveness), generics with constraints, conditional types | [O] |
| [Total TypeScript Essentials](https://www.totaltypescript.com) | Free book online; Pro courses paid | Matt Pocock's material; best after you know the basics | [S] |
| [Effective TypeScript, 2nd ed.](https://www.oreilly.com/library/view/effective-typescript-2nd/9781098155056/) | Paid | 83 items, TypeScript 5, new chapters on type-level programming and recipes; best with practical JS or TS experience | [S] |
| [TC39 finished proposals](https://github.com/tc39/proposals/blob/HEAD/finished-proposals.md) | Free | What each ECMAScript edition contains. ES2026 was ratified 30 Jun 2026 per search summaries, and sources disagree on which edition Temporal lands in, so read this list | [O][S] |

### 5.3 Frameworks and frontend architecture

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [react.dev/learn](https://react.dev/learn) | Free | Describing the UI, Managing State, Thinking in React, the tic-tac-toe tutorial, Using TypeScript, and Escape hatches (Synchronizing with Effects) | [O] |
| [Next.js Learn: dashboard app](https://nextjs.org/learn/dashboard-app) | Free | About 15 chapters from CSS to auth and metadata; needs Node 20.9+ and GitHub and Vercel accounts | [O] |
| Next.js caching docs | Free | Read the page that matches your version: the Cache Components model (`cacheComponents: true`) and the earlier model are documented separately | [S] |
| [Josh Comeau: Making Sense of React Server Components](https://joshwcomeau.com/react/server-components) | Free | An explainer updated Nov 2024; I saw it only in search results | [S] |
| [Epic React](https://epicreact.dev) | Paid | Intermediate to advanced workshops (patterns, performance, testing, Suspense); not for novices; price not captured | [S] |
| [Build your own React (Didact)](https://github.com/pomber/didact) | Free | createElement, render, fibers and hooks, written against React 16.8; 6,767 stars | [G][S] |
| [Patterns.dev](https://www.patterns.dev) | Free | Design, rendering and performance patterns in vanilla JS, React and Vue | [S] |
| [bulletproof-react](https://github.com/alan2207/bulletproof-react) | Free | Project structure for scalable React apps; 36,085 stars, MIT, last push 2026-05-14 | [G] |
| [Vue](https://vuejs.org), [Svelte 5](https://svelte.dev), [Angular signals tutorial](https://angular.dev/tutorials/signals) | Free | Official docs and tutorials; Svelte 5 runes (`$state`, `$derived`, `$effect`); Angular standalone is the default since v19 | [S] |
| [TkDodo's blog](https://tkdodo.eu) | Free | Practical React Query series, linked from the TanStack docs | [S] |

### 5.4 Quality: performance, accessibility, security, testing, craft

| Area | Source | Cost | Use it for | Evidence |
|---|---|---|---|---|
| Performance | [Core Web Vitals](https://web.dev/articles/vitals), [Learn Performance](https://web.dev/learn/performance), [most effective ways to improve CWV](https://web.dev/articles/top-cwv), [Optimize LCP](https://web.dev/articles/optimize-lcp) | Free | Thresholds, images, resource loading, JS, prefetching. Learn Performance pages are more than 1,000 days old by their metadata and its module lists differ between pages, so use it with the articles | [O] |
| Performance | [Inside look at modern web browser](https://developer.chrome.com/blog/inside-browser-part3) | Free | A four-part series by Mariko Kosaka on browser internals (this link is part 3) | [S] |
| Performance | [Chrome DevTools Performance](https://developer.chrome.com/docs/devtools/performance) | Free | Profiling workflow; the tutorial was based on Chrome 129 | [S] |
| Performance | [CSS Wizardry (Harry Roberts)](https://csswizardry.com) | Free blog, paid masterclass | A performance consultant, sceptical of the Critical CSS pattern | [S] |
| Networking | [High Performance Browser Networking](https://hpbn.co) | Free online per my memory | TCP, TLS, HTTP and WebSocket fundamentals; print editions are 2013 and 2015 and predate HTTP/3, so pair it with [RFC 9114](https://www.rfc-editor.org/info/rfc9114/) | [S][M] |
| Accessibility | [web.dev Learn Accessibility](https://web.dev/learn/accessibility) | Free | Keyboard focus, ARIA, forms, patterns and testing; by Carie Fisher | [O] |
| Accessibility | [Understanding WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/) and the [A11y Project checklist](https://www.a11yproject.com/checklist/) | Free | Reference, then a practical checklist where each item maps to one WCAG success criterion | [S][O] |
| Accessibility | [Practical Accessibility (Sara Soueidan)](https://practical-accessibility.today) | Paid | 15+ hours, 40+ lessons, technical rather than visual; price not captured | [S] |
| Accessibility | [Inclusive Components](https://inclusive-components.design) | Site free, book paid | 12 patterns such as accordions, tables, modals, tabs and toggles | [S] |
| Security | [PortSwigger Web Security Academy](https://portswigger.net/web-security) | Free | Learning paths including XSS with CSP and CSRF; the hands-on labs are from my memory | [S][M] |
| Security | [OWASP Top 10:2025](https://owasp.org/Top10/2025/), [ASVS 5.0](https://asvs.owasp.org/), [Cheat Sheet ASVS index](https://cheatsheetseries.owasp.org/IndexASVS.html) | Free | A risk list, then a verification checklist mapped to cheat sheets | [O] |
| Security | MDN security guides, [RFC 9700](https://www.rfc-editor.org/info/rfc9700), [passkeys.dev](https://passkeys.dev) | Free | CSP in report-only mode, HTTP Observatory, cookie attributes (`SameSite`, `Secure`, `HttpOnly`, `__Host-` prefix), HSTS, OAuth BCP, passkey registration and conditional UI | [O] |
| Testing | [Playwright best practices](https://playwright.dev/docs/best-practices), [Testing Trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications) | Free | Tool habits, plus test strategy (Kent C. Dodds: "Write tests. Not too many. Mostly integration.") | [O] |
| Testing | Vitest, Testing Library, Playwright and MSW | Free | The common 2026 stack per summaries; State of JS 2025's testing page recommends Steve Kinney's Testing Fundamentals | [S] |
| Craft | [Refactoring UI](https://www.refactoringui.com), [Laws of UX](https://lawsofux.com) | Paid book, free site | Visual design for developers; psychology behind UI decisions | [S][O] |
| Craft | [CSS for JavaScript Developers](https://css-for-js.dev), [Every Layout](https://every-layout.dev), [Ahmad Shadeed](https://ishadeed.com) | Paid courses and books, free articles | Mental models for CSS, layout primitives, defensive CSS and debugging; Kevin Powell's YouTube channel is the free video route (its ">1M subscribers" claim is unverified) | [S] |

### 5.5 Backend, data and APIs

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [Learn Node.js](https://nodejs.org/en/learn) | Free | Index of getting started, command line, HTTP, async work, TypeScript, diagnostics, test runner; no date or version shown | [F] |
| [nodebestpractices](https://github.com/goldbergyoni/nodebestpractices) | Free | 102+ practices; 105,774 stars, CC-BY-SA-4.0, pushed 2026-06-15 | [G][S] |
| [SQLBolt](https://sqlbolt.com), then a PostgreSQL tutorial, then [Use The Index, Luke](https://use-the-index-luke.com) | Free | The order is mine; Use The Index, Luke was tested on PostgreSQL 9.0 to 17 | [S] |
| [CMU 15-445 (Andy Pavlo)](https://15445.courses.cs.cmu.edu/fall2025/faq.html) | Free | Database internals lectures on YouTube; Spring 2026 lectures are not public, so use Fall 2025 | [S] |
| [Zalando REST API guidelines](https://opensource.zalando.com/restful-api-guidelines/) | Free | API design rules; Microsoft's `microsoft/api-guidelines` is a second reference | [S] |
| [graphql.org/learn](https://graphql.org/learn/) | Free | Schemas, execution, cursor (Relay) pagination, performance, and security (depth and batch limits, complexity analysis) | [O] |
| [Redis University](https://redis.io/tutorials/university/) | Free | Data structures and commands; the courses are free | [O] |
| MongoDB University | Free, self-paced | Node.js, Python, Java and C# paths | [S] |
| [Stripe fulfilment](https://docs.stripe.com/checkout/fulfillment) and [idempotent requests](https://docs.stripe.com/api/idempotent_requests) | Free | Webhook-driven fulfilment and retry-safe writes | [O] |
| Razorpay docs | Free | Webhooks as the source of truth, signature verification, at-least-once delivery, idempotency header on refunds | [S] |
| ORMs (Prisma, Drizzle, SQLAlchemy, Hibernate) | Free | I found no authoritative N+1 source, so read each ORM's own loading and fetching docs. Keep a raw-SQL escape hatch. The Prisma-versus-Drizzle pages are vendor-written | [S] |

### 5.6 Delivery and infrastructure

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [Docker get started](https://docs.docker.com/get-started/) | Free | Multi-stage builds (a React and Node example shrinks from 1.87 GB to about 400 MB) and a Compose workshop; some pages are about two years old | [O] |
| GitHub Actions with Vercel, per-PR preview deployments | Free | `vercel pull`, `build` and `deploy --prebuilt` in CI | [S] |
| [Kubernetes basics](https://kubernetes.io/docs/tutorials/kubernetes-basics/) | Free | Minikube and kubectl; versioned docs | [S] |
| [AWS Well-Architected](https://docs.aws.amazon.com/wellarchitected/latest/framework/) | Free | Six pillars (operational excellence, security, reliability, performance efficiency, cost optimisation, sustainability), recently reorganised into Cloud Foundations and Cloud Workloads; the Well-Architected Tool is free | [O] |
| Cloud Resume Challenge (Forrest Brazeal) | Free; cloud charges possible | About 16 steps (static site, HTTPS, DNS, a JS visitor counter, a database, an API, IaC, CI/CD) with AWS, Azure and GCP variants; the official site was not returned | [S] |
| Observability | Free | Sentry on the frontend, OpenTelemetry on the backend, structured JSON logs with trace IDs | [S] |
| Bundlers and monorepos | Free | Vite is gaining on webpack in State of JS 2025. The "Vite 8 with Rolldown 1.0 on 12 Mar 2026" claim has a single source | [S] |

### 5.7 Architecture and interviews (India)

Evidence on Indian SDE-2 rounds lives in the companion report; this section only adds what a web-dev guide needs.

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [system-design-primer](https://github.com/donnemartin/system-design-primer) | Free | Breadth; 379,241 stars, pushed 2026-09-15, licence not detected | [G] |
| [Hello Interview: System Design in a Hurry](https://www.hellointerview.com/learn/system-design/in-a-hurry) | Free tier, Premium paid | A delivery framework that starts with about five minutes of requirements, plus problem breakdowns | [S] |
| [Arpit Bhayani's System Design Masterclass](https://arpitbhayani.me/course) | Paid | Aimed at SDE-2, SDE-3 or two-plus years of experience, with a prerequisite playlist; 50+ hours, about 28 systems; price not captured; the enrolment counts (1,500+ vs 3,000+) conflict | [S] |
| [awesome-low-level-design](https://github.com/ashishps1/awesome-low-level-design) | Free | LLD problems (parking lot, vending machine, chess); 28,257 stars, GPL-3.0, pushed 2026-08-19 | [G][S] |
| [GreatFrontEnd](https://www.greatfrontend.com) | Paid | GFE75, study plans, frontend system design with the RADIO framework; coding in vanilla JS, React, Vue, Angular and Svelte | [S] |
| [front-end-interview-handbook](https://github.com/yangshun/front-end-interview-handbook) | Free | 44,000 stars, MIT, pushed 2026-10-05 | [G] |
| [h5bp Front-end Developer Interview Questions](https://github.com/h5bp/Front-end-Developer-Interview-Questions) | Free | Screening questions rather than a curriculum; 60,837 stars, MIT, pushed 2026-11-13 | [G] |
| Machine-coding experience reports | Free | Razorpay: machine coding in React, then JS and web fundamentals, then a hiring-manager round. Groww: JS, React, machine coding. MakeMyTrip SSE1: machine coding, DSA and system design. All anecdotal | [S] |

### 5.8 Other stacks

| Stack | Start here | Caveat | Evidence |
|---|---|---|---|
| Java and Spring Boot | [spring.io guides](https://spring.io/guides): the REST service tutorial (Spring Web, Data JPA, H2, HATEOAS), Accessing Data with JPA, Spring Data REST | Several guide pages are old, and `WebSecurityConfigurerAdapter` is deprecated, so match your Spring Boot and Security versions | [O] |
| Python and Django | [Django tutorial](https://docs.djangoproject.com/en/6.1/intro/tutorial01/) parts 1 to 7 and the reusable-apps tutorial | Docs exist for 6.1, 6.0 and dev; match your installed version | [O] |
| Python and FastAPI | [FastAPI tutorial](https://fastapi.tiangolo.com/tutorial/) (path parameters, Pydantic bodies, `Depends()`, OAuth2 with JWT) | Pages looked old by metadata; check them against the current release | [O] |
| PHP and Laravel | [Laravel docs](https://laravel.com/docs), Laracasts "Laravel From Scratch (2026 Edition)" (43 episodes, about 9h40m), the free Laravel Bootcamp | Sources disagree whether Laravel 12 or 13 is current | [S] |
| Ruby on Rails | [Rails Guides](https://guides.rubyonrails.org) (stable, not edge); the revamped Getting Started tutorial (Dec 2024) | Rails 8.1 was stable per the search | [S] |
| .NET | Microsoft Learn path "Create web apps and services with ASP.NET Core, minimal API, and .NET" | | [S] |
| Go | [go.dev REST tutorial with Gin](https://go.dev/doc/tutorial/web-service-gin) and the `net/http` docs | The tutorial page is about 1,270 days old. Go 1.22 added method-in-pattern routes such as `GET /tasks/{id}` (community example; verify in the docs) | [O][S] |
| Rust | [tokio-rs/axum](https://github.com/tokio-rs/axum), the Leanpub book "Modern Web Development with Rust and Axum" (complete, updated 2026-10-17), Jeremy Chone's free YouTube course | *Zero To Production in Rust* was not verified | [S] |
| WordPress | [Block Editor Handbook](https://developer.wordpress.org/block-editor/), [Theme Handbook](https://developer.wordpress.org/themes/) (block themes since 5.9), `theme.json`, `wp-env`, [learn.wordpress.org](https://learn.wordpress.org) | Pages carry older dates. A Web Almanac summary says CMS-driven sites are a majority of pages, but I did not verify the figure | [O][S] |
| Hypermedia | [Hypermedia Systems](https://hypermedia.systems) (htmx and Hyperview) | Free online, CC BY-NC-SA 4.0; a copied "complete" version on GitHub Gist may be unauthorised | [S] |
| Elixir and Phoenix | Not verified | Nothing was returned for Phoenix LiveView | none |

### 5.9 Specialist corners

| Corner | Start here | Caveat | Evidence |
|---|---|---|---|
| PWA and offline | [web.dev Learn PWA](https://web.dev/learn/pwa): service workers, Workbox, offline data | Needs HTML, CSS and JS grounding | [S] |
| Realtime | SSE for one-way, WebSockets for two-way, WebRTC for peer-to-peer media (needs STUN or TURN and a signalling channel) | Sources are vendor blogs; confirm protocol facts at MDN [M] | [S] |
| Web Components | [Lit](https://lit.dev) and MDN's Web Components guides | Several tutorials date from 2021 | [S] |
| Animation | CSS and the View Transitions API for simple cases, GSAP ScrollTrigger for complex scroll, Motion (formerly Framer Motion) for gestures | Tool guidance is from vendor and blog posts | [S] |
| WebAssembly and graphics | MDN "Compiling from Rust to WebAssembly", WebGPU Fundamentals | three.js Journey and WebGL Fundamentals were not returned | [S] |
| SEO | [Google SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) (revamped Feb 2024), plus its JavaScript SEO, structured data and sitemap pages | | [S] |
| Internationalisation | [W3C Internationalization](https://www.w3.org/international/) and the ECMAScript Intl API guide | `Intl` output is best-effort, so do not snapshot exact strings | [S] |
| Headless CMS and static sites | Astro, Eleventy, Hugo, Sanity, Contentful, Strapi | The guides found are vendor-written | [S] |
| AI features in web apps | [AI SDK chatbot docs](https://sdk.vercel.ai/docs/ai-sdk-ui/chatbot) (`useChat` in the UI, `streamText` in a route) and Vercel Academy's Basic Chatbot | Docs span several major versions, so match your installed `ai` package. This repo's [AI learning path guide](AI%20learning%20path%20resource%20guide.md) covers the rest | [S] |

### 5.10 Practice and projects

| Source | Cost | Use it for | Evidence |
|---|---|---|---|
| [build-your-own-x](https://github.com/codecrafters-io/build-your-own-x) | Free | Rebuild a tool to learn how it works; 565,536 stars, no licence, pushed 2026-11-19 | [G] |
| [project-based-learning](https://github.com/practical-tutorials/project-based-learning) and [public-apis](https://github.com/public-apis/public-apis) | Free | Project lists and free APIs to build against; 290,490 and 501,437 stars, both MIT | [G] |
| [Frontend Mentor](https://www.frontendmentor.io) | Free tiers, Pro paid (about $12 a month per a third party) | Design-to-code challenges in Free, Free+ and Premium tiers | [S] |
| [Exercism](https://exercism.org) | Free | Mentored practice; I did not verify the JavaScript or TypeScript tracks | [S] |
| CodeCrafters | Limited free plan, paid membership | Guided build-your-own-X challenges; price not confirmed | [S] |
| Open source | Free | Search GitHub for `good first issue` (add `/contribute` to a repo URL), read CONTRIBUTING and the licence, comment to claim an issue. "One merged PR beats several solo projects" is opinion | [S] |
| Portfolio advice | Free | Sources agree on a few polished, deployed, mobile-friendly projects and on avoiding tutorial clones. The "3 to 5 projects" and "73%" statistics are unverifiable | [S] |

### 5.11 Staying current

| Type | Pick | Evidence |
|---|---|---|
| Platform news | web.dev Baseline monthly digests; Interop 2026 (20 focus areas, including dialog and popover, container style queries, cross-document view transitions, WebRTC and WebTransport); the [web-features](https://github.com/web-platform-dx/web-features) data (966 stars, Apache-2.0, pushed 2026-11-24) | [S][G] |
| Surveys and data | [State of JS 2025](https://2025.stateofjs.com), State of CSS, [Web Almanac 2025](https://almanac.httparchive.org/en/2025/) (sixth edition, 16 chapters, July 2025 crawl), [Stack Overflow 2025](https://survey.stackoverflow.co/2025/) (JavaScript the most used language at about 66%, PostgreSQL the most used database at about 55.6%, per a secondary source). State of JS respondent counts conflict (13,002 vs 25,000), so quote no totals | [S] |
| Newsletters | Cooper Press titles (JavaScript Weekly, Frontend Focus, Node Weekly, React Status), CSS Weekly, Smashing Newsletter, bytes.dev. Subscriber counts in the lists date from 2018 to 2024 | [S] |
| Podcasts | Syntax, JS Party, The Changelog, ShopTalk Show | [S] |
| Writers | Josh Comeau, Kent C. Dodds, Jake Archibald, Harry Roberts, Ahmad Shadeed, Addy Osmani, TkDodo; [Dan Abramov's overreacted](https://github.com/gaearon/overreacted.io) (7,275 stars, pushed 2026-09-18). Evidence for each is a search hit or a repo, not a quality test. Publications: Smashing Magazine, CSS-Tricks, A List Apart | [S][G][O] |
| Conferences | The 2026 editions found (SmashingConf Amsterdam in April, JSNation in June, others) have already happened, so use their recorded talks. Dates conflicted for CSS Day | [S] |
| Specs | [WHATWG HTML dev edition](https://html.spec.whatwg.org/dev/), [TC39 process and finished proposals](https://tc39.es/process-document), IETF RFCs | [O] |
| Curated lists | [awesome](https://github.com/sindresorhus/awesome) (542,806 stars, CC0), [free-programming-books](https://github.com/EbookFoundation/free-programming-books) (402,287 stars, CC-BY-4.0) | [G] |
| Communities | Discord servers (Reactiflux, Coding Den, TypeScript Community); Reddit and Hacker News were not covered | [S] |

### 5.12 Quick choices where blogs agree (opinion, not evidence)

These come from 2024 to 2026 blog posts and vendor pages, so treat them as opinion.

- **Meta-framework.** Next.js has the largest market share and hiring pool but real complexity. Astro suits content sites, ships zero JS by default and had the highest satisfaction among meta-frameworks in State of JS 2025. React Router v7 framework mode is the Remix lineage [S]. "React is the safe hiring default" is my inference from usage, not from Indian job data.
- **State.** Use a server-state library (TanStack Query or SWR) plus a small client store (Zustand, Jotai, Context or `useState`), and reach for Redux Toolkit on large teams. Bundle-size claims conflict, for example Zustand at about 1 KB or 3 KB [S].
- **API style.** REST by default for public APIs, tRPC for a TypeScript-only full stack, GraphQL for multi-client graphs [S]. The official GraphQL docs recommend cursor connections for lists that can grow [O].
- **Monorepo.** pnpm workspaces first, add Turborepo for caching, consider Nx for large or mixed repos. The Nx comparison pages are vendor-authored [S].
- **Edge and serverless.** Cloudflare Workers run V8 isolates with Web APIs only, while Lambda gives a full runtime. A "Vercel Edge Functions deprecated" label appeared in their docs, which I did not verify [S].

## 6. Paid items: what I saw and what I would consider

| Item | Price seen | Conflict or note |
|---|---|---|
| GreatFrontEnd | Lifetime $180 one-time (was $500) on its pricing page at search time | An unofficial mirror showed $140 or $29 a month |
| Frontend Masters | $39 a month or $390 a year (G2); $39 monthly (softwares.com, Oct 2026) | Subscription only; no free trial advertised per one source |
| Josh Comeau | Joy of React Pro $399, Ultimate $599; a JS-developer bundle listed at $498 (50% off) against $898 at checkout | Regional pricing exists |
| Total TypeScript | Pro Essentials about $200 (announced); full bundle $500 ($400 on sale then); Pro Complete about $349+ (third party) | Volatile |
| Vue Mastery | $19 a month or $195 a year | Quoted by Scrimba, a competitor |
| Meta Front-End certificate | About $49 a month on Coursera | |
| Every Layout | $69 listed | |
| Inclusive Components | About €18 e-book, $44 print plus e-book | |
| Frontend Mentor Pro | About $12 a month, $8 on annual billing | Third-party figure |
| Epic React, Practical Accessibility, Arpit Bhayani, Hello Interview Premium, CodeCrafters, Namaste React and Node, Chai aur Code | Not captured | Check at the vendor |

My judgment, in order of expected payoff for a backend-leaning SDE-2 goal: first *DDIA* 2nd edition; second a system-design course after the free material, either Hello Interview Premium or the Arpit Bhayani cohort; third GreatFrontEnd only if frontend loops are in scope; fourth a craft course (Total TypeScript, Epic React, CSS for JavaScript Developers or Practical Accessibility), bought when you hit a specific wall; fifth a Frontend Masters subscription if you learn best from video. **Nothing in the notes shows paid options outperform the free spine**, so treat these as accelerators, not prerequisites. I found no independent outcome data for Indian bootcamps. Placement rates such as "90%+" come from marketing and unsourced tables, and the income-share terms quoted (about 15 to 17% of salary for 2 to 3 years above a Rs 5 LPA threshold) were not checked at the providers, so read any ISA's payment trigger before signing.

Free Hindi video options seen: Namaste JavaScript (free on YouTube), CodeWithHarry's Sigma Web Development course (a free numbered playlist of 100+ tutorials), and Chai aur Code (mostly paid, free playlists unverified) [S]. I did not assess teaching quality, and popularity is not depth.

## 7. Skip, or handle with care

| Item | Why | Evidence |
|---|---|---|
| [ByteByteGo system-design-101](https://github.com/ByteByteGoHq/system-design-101) repo | No push since 2025-04-04, about 19 months; the paid ByteByteGo courses were not evaluated | [G] |
| [javascript-testing-best-practices](https://github.com/goldbergyoni/javascript-testing-best-practices) | Last push 2024-06-27, so read it for principles, not tool choices (inference) | [G] |
| awesome-interview-questions (Doppler) | Last push 2024-07-29 | [G] |
| app-ideas | Last push 2025-10-11; ideas age slowly, so this one is a mild flag | [G] |
| High Performance Browser Networking | Predates HTTP/3 and QUIC; use it for fundamentals | [S][M] |
| Old official tutorials | The Go Gin tutorial (about 1,270 days), Spring Security snippets using `WebSecurityConfigurerAdapter`, FastAPI pages and web.dev Learn Performance all looked old by metadata. Age is not proof of error, but verify against current releases | [O] |
| Vendor-authored comparisons | Prisma versus Drizzle (Prisma's docs), Nx versus Turborepo (nx.dev), Deque's accessibility coverage numbers, Auth0 and Okta e-books, Scrimba's comparison articles | [S] |
| "Best X in 2026" posts on DEV and Medium | Benchmarks and version numbers conflict; one post had a made-up-looking adoption forecast | [S] |
| roadmap.sh forks and mirrors | Outdated; use the official site | [S] |
| The Core Web Vitals "2.0 s and 150 ms" claim | Contradicted by web.dev | [O] |
| Hiring and portfolio statistics | "73%" and "3 to 5 projects" are unverifiable; Indian bootcamp placement rates are unsourced | [S] |
| The 10,000-hour rule | Contested | [S] |

## 8. Check before you use anything

- **Versions.** Sources conflict on Next.js 15 versus 16 (the Cache Components model changes caching), React Router 7 versus 8, Astro 5, 6 or 7, Laravel 12 versus 13, and whether Vite 8 with Rolldown shipped on 12 Mar 2026. Node 24 LTS for 2026 was not verified. PostgreSQL docs showed 19, Django 6.1 and Rails 8.1 [S][O].
- **Standards.** ES2026 was ratified 30 Jun 2026, and Temporal's edition is disputed, so read `finished-proposals.md`. OWASP Top 10:2025 and ASVS 5.0 are current as seen. WCAG 2.2 is the reference [S][O].
- **Licences.** If you copy text or code into your own lessons or product, check the licence. Eloquent JavaScript is CC BY-NC 3.0, Hypermedia Systems CC BY-NC-SA 4.0, nodebestpractices CC-BY-SA-4.0, ASVS CC BY-SA 4.0, awesome-low-level-design and awesome-system-design-resources GPL-3.0, and build-your-own-x has no licence. Linking is always fine [G][S][O].
- **Prices and dates.** Every price in section 6 is a search-time snapshot, and subscriber and user counts in newsletter and course lists are stale.

## 9. A suggested order for you

This assumes a Java and Spring backend with a React and TypeScript frontend, which I inferred from this repo, and that takeUforward already covers DSA, SQL practice and LLD. If the backend assumption is wrong, swap that step for Node, Django or Go from section 5.8. It is an order, not a schedule, because I have no evidence for durations.

1. **Platform fluency.** MDN Core and the Extensions on Web APIs, performance and security, javascript.info parts 2 and 3, web.dev Learn CSS and Accessibility. Build one small app with no framework.
2. **TypeScript, then React.** The TypeScript Handbook, react.dev, then Full Stack Open's React, state, testing and TypeScript parts. Add Next.js Learn if you will use Next.
3. **Data and backend depth.** Use The Index, Luke, the PostgreSQL docs on `EXPLAIN` and indexes, MDN caching, auth per RFC 9700 and passkeys, and a Stripe or Razorpay webhook lab with idempotent handlers. Use Spring's guides, matched to your versions.
4. **Quality gates on one real app.** Playwright tests, a keyboard and screen-reader accessibility pass on top of axe, a Core Web Vitals check against field data, PortSwigger paths, and an ASVS Level 1 pass.
5. **Architecture and delivery.** DDIA chapters, Docker and CI/CD, OpenTelemetry on the backend, the AWS Well-Architected pillars, then the HLD material in the companion report.
6. **Interview formats.** Timed machine coding as in the companion report; frontend interview material only if the target roles need it.
7. **Standing habit.** One newsletter, one podcast, the Baseline digests, and the annual State of JS, Web Almanac and Stack Overflow surveys.

One capstone worth considering, as my proposal rather than a finding: a single deployed app with auth, test-mode payments, CI/CD, error tracking, an accessibility pass, a performance budget, a load test and a short threat model against ASVS Level 1. It touches every layer above, which no single course does.

## 10. Verification log and gaps

**What was done.** About 160 web searches in 18 batches covering the categories in section 2. Roughly 35 were restricted to a single official domain ([O]). 35 GitHub repository lookups for stars, licence and last push, of which 32 returned data and 3 did not (two roadmap.sh repositories outside the search scope, and one empty result). One page fetched in full. All of it was read as search summaries, so quotes and counts may be paraphrased.

**What was not verified.** No article was read in full. The roadmap.sh star counts, every price, the contents of Microsoft's Web-Dev-For-Beginners, the PortSwigger labs, HPBN's online availability, Namaste JavaScript's playlists, and the Anthropic study (seen only through LinkedIn) are unchecked or from memory. Names that came up or that I know but could not confirm: *Zero To Production in Rust*, Phoenix LiveView resources, Let's Go by Alex Edwards, Baeldung, Gaurav Sen, Asli Engineering, *Node.js Design Patterns*, the tRPC and Apollo docs, the Exercism JavaScript and TypeScript tracks, the Cloud Resume Challenge's official site, the MCP specification and opensource.guide. Treat them as leads, not recommendations.

**Corners not reached.** Reddit, Hacker News, X and LinkedIn discussions comparing resources; Udemy and Coursera ratings and catalogues; YouTube view counts and channel quality beyond a few names; Hindi and other regional-language content beyond three channels; mobile (React Native, Flutter); game and graphics development beyond one search each; Shopify, Salesforce and low-code platforms; IAAP certification; and India job-demand data by framework. The ranking would likely shift if those were added.
