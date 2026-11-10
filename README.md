# JVM Path

An interactive curriculum for learning **Java** and all the backend systems needed to build and run a real service. Eleven tracks, 70 lessons, 140 quiz questions, 70 hands-on exercises, saved progress, bookmarks, a review list, a light/dark theme, a four-week bridge plan and a 16-step capstone brief.

It is aligned with two reference curricula, and the **Coverage** page maps every topic in both to the lesson that teaches it:

- [roadmap.sh/backend](https://roadmap.sh/backend): 65 of its 68 topics have a lesson (the rest are other languages, vendor-specific databases and LXC).
- [donnemartin/system-design-primer](https://github.com/donnemartin/system-design-primer): 32 of its 33 topics, including all eight interview designs.

Written for a frontend developer moving to full stack (or a Java beginner): the on-ramp maps what transfers from client-side work, then covers HTTP, DNS, the terminal and Git and a first Spring Boot endpoint before the deeper tracks begin.

## What it covers

| # | Track | Lessons |
|---|-------|---------|
| 00 | Start here | Frontend-to-backend bridge, HTTP and JSON, DNS and hosting, terminal and Git, the first Spring Boot endpoint |
| 01 | Java foundations | JVM toolchain, types & control flow, OOP & records, collections & generics, exceptions, streams & Optional, dates & time zones, concurrency & virtual threads, memory & GC diagnosis |
| 02 | Build tools & project layout | Maven/Gradle, dependency hygiene, layering and package structure |
| 03 | Spring Boot | IoC/DI, REST APIs, validation & error contracts, configuration and startup |
| 04 | Data & persistence | SQL joins & indexes, entity mapping, JDBC/JPA and N+1, transactions & isolation, NoSQL, scaling databases, migrations |
| 05 | APIs & web security | REST/gRPC/GraphQL/SOAP/OpenAPI, authentication methods (OAuth 2, OIDC, SAML), web servers & reverse proxies, HTTPS/CORS/CSP/OWASP, real-time (SSE, WebSockets) |
| 06 | Testing | JUnit 5 & test doubles, MockMvc controller slices, Testcontainers integration tests, test strategy & load tests |
| 07 | Production backend | JWT auth, Redis caching, Kafka, RabbitMQ & task queues, Elasticsearch, observability, containers & deploys, Kubernetes, CI/CD |
| 08 | Architecture & resilience | Monolith/microservices/serverless/twelve-factor, load shifting, throttling & graceful degradation |
| 09 | System design | Interview method & estimation, performance & availability, edge layer (DNS/CDN/load balancers), cache patterns, async & communication, consistency/CAP, partitioning & idempotency, resilience, OOD (LRU cache, parking lot), and eight worked designs: URL shortener, Pastebin, social timeline, web crawler, Mint, social graph, search query cache, sales rank, scaling on AWS |
| 10 | AI for backend engineers | How LLMs work & RAG, calling an LLM from Spring (streaming, structured output, tools), AI-assisted coding, agents & MCP |

Each lesson has objectives, real Java/SQL/YAML examples, callouts, key takeaways, a two-question quiz with explanations and a hands-on exercise with progressive hints and a reveal-able solution.

## Works on any screen

The layout adapts from a 320px phone to an ultrawide monitor, and was checked at 320, 375, 768, 1024, 1440 and 2560px plus a landscape phone, across every page and all 70 lessons.

- **Phones and tablets:** the header collapses to a scrollable navigation row, the sidebar becomes a "Jump to lesson" menu covering every track, and the header scrolls away instead of covering the screen.
- **Touch:** 44px tap targets, 16px form fields (so iOS does not zoom on focus), and safe-area padding for notches.
- **Code and long identifiers:** code blocks scroll sideways inside their own box and long inline code wraps, so the page itself never scrolls sideways.
- **Large monitors:** the content column widens, and the interface scales up on 2200px+ screens so text stays readable.

## Study tools

- **Daily review (spaced repetition):** every quiz answer is scheduled. Right answers come back after 1, 3, 7, 21 and 60 days, wrong ones the next day. The `#/review` page builds a session of up to 10 due questions, topped up from lessons you have finished. The home page and Study badge show how many are due.
- **Write before you reveal:** each exercise has an attempt box (pre-filled with the starter code). Hints and the solution unlock once you have written something of your own, and your attempt is saved on this device.
- **Five questions per lesson:** the original two plus three more, including predict-the-output, spot-the-bug and fill-the-blank questions with code.

- **Coverage:** two tabs (roadmap.sh and the system design primer) listing every topic with links to its lessons, and showing which you have finished.
- **Bookmarks:** star any lesson; saved lessons are listed on the Study page.
- **Review list:** quiz questions you answer wrong are collected on the Study page until you answer them correctly.
- **Exercises:** each lesson ends with a practice task. Hints unlock one at a time and you can tick "I solved it" to track progress.
- **Theme:** a light/dark toggle in the header. It follows your OS until you pick one, then remembers your choice.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # typecheck + production build into dist/
npm run preview  # serve the production build
```

Requires Node 18+ (developed on Node 26). No backend, database or account is needed: the app is fully static and progress is stored in `localStorage` under `jvm-path:progress:v1`.

## Deploy to Netlify

`netlify.toml` is already configured: build command `npm run build`, publish directory `dist`, long-lived caching for hashed assets and no SPA rewrite (the app uses hash routes).

**Option A — Netlify Drop (no CLI):** open <https://app.netlify.com/drop> and drag the generated `jvm-path-dist.zip` (or the `dist/` folder) onto the page. Netlify publishes it and gives you a URL.

**Option B — Git integration:** push this repository to GitHub, then in Netlify choose *Add new site → Import an existing project*. Netlify reads `netlify.toml`, so no settings need to be entered by hand.

**Option C — CLI:**

```bash
npm install -g netlify-cli
netlify login                                  # once, opens a browser
netlify deploy --build --prod --dir=dist       # from the repository root
```

For a non-interactive CI deploy, set `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` as secret environment variables and run the same command with `--prod`.

## Structure

```
src/
  content/
    types.ts        lesson/track/exercise schema
    start.ts        track 00
    java.ts         track 01
    spring.ts       tracks 02-03
    data.ts         tracks 04-05
    production.ts   tracks 06-07
    extra.ts        later-added lessons, spliced into their tracks
    more.ts         lessons added for roadmap.sh alignment (DNS, NoSQL, brokers, Kubernetes, CI/CD...)
    apis.ts         track 05 (APIs & web security)
    architecture.ts track 08 (architecture & resilience)
    sd-core.ts      system design primer topics (method, fundamentals, edge, cache, async, OOD)
    sd-designs.ts   the worked interview designs
    ai.ts           track 10 (AI for backend engineers)
    coverage.ts     topic-to-lesson map for the Coverage page
    exercises.ts    practice tasks for the original lessons, keyed by lesson id
    index.ts        aggregation, search, navigation helpers
  lib/
    router.ts       hash routing (#/, #/lesson/:id, #/roadmap, #/search?q=)
    progress.tsx    localStorage-backed progress context
    theme.ts        light/dark preference
    RichText.tsx    inline **bold**, `code` and [link](href) renderer
  components/       Layout, Sidebar, CodeBlock, Quiz, Exercises, TrackCard
  pages/            Home, LessonPage, Roadmap, SearchPage, StudyPage, CoveragePage
  styles.css        dark design system, responsive
```

## Editing content

Lessons live in the `src/content/*.ts` files and are typed by `Lesson`/`Track`. Add a lesson to a track's `lessons` array (or to `extra.ts` to insert it after a specific lesson); routes, sidebar, search, progress counts and the roadmap update automatically. Put its exercise in the lesson's `exercises` field (or in `exercises.ts` under the same lesson id). Add the topics it teaches to `coverage.ts`. Tracks assembled from several files can be ordered explicitly in `trackOrder` in `index.ts`. Code samples are plain strings rendered with a copy button, so any language works.

Progress is per-browser: clearing site data resets it. There is no server, so nothing is shared or tracked.
