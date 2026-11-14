# JVM Path

An interactive curriculum for learning **Java** and all the backend systems needed to build and run a real service. Twelve tracks, 92 lessons (about 108,000 words), 466 quiz questions, 276 recall cards, 92 runnable labs, saved progress, spaced-repetition review, bookmarks, a light/dark theme, a four-week bridge plan and five projects placed between the tracks.

Reading is not enough to learn backend work, so every lesson ends in practice: a quiz of five questions written to be hard to guess, three recall cards, an exercise, and a **lab** in the companion repository `jvm-path-labs`, where you write code until JUnit tests go green. Most labs need only JDK 17 and Maven. The thirteen AWS labs in track 11 also need Docker and the free Floci AWS emulator (setup is in the first AWS lesson); the Grafana lab also needs Grafana in Docker (`monitoring/grafana.sh start` in the labs repo).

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
| 09 | System design | Interview method & estimation, performance & availability, edge layer, cache patterns, async & communication, consistency/CAP, partitioning & idempotency, resilience, OOD (LRU cache, parking lot), and nine worked designs: URL shortener, Pastebin, social timeline, web crawler, Mint, social graph, search query cache, sales rank, scaling on AWS |
| 10 | AI for backend engineers | How LLMs work & RAG, calling an LLM from Spring (streaming, structured output, tools), AI-assisted coding, agents & MCP |
| 11 | AWS hands-on (needs Docker) | Local AWS emulator setup and S3, SQS queues with dead letters, SNS fan-out, DynamoDB design and optimistic locking, Secrets Manager and Parameter Store, Redis on ElastiCache (leaderboards, rate limits, locks), Kafka on MSK (producers, offsets, lag), CloudWatch metrics, alarms, logs and error budgets, Grafana dashboards as code, and Cognito sign-up, login and tokens plus a Spring Boot API that verifies them |

Each lesson has objectives, a mental model, a step-by-step walkthrough of one worked example, a failure demo, callouts, takeaways, five quiz questions (at least one with code), three recall cards, an exercise with progressive hints and a reveal-able solution, and a lab. The system design lessons also have a **design it yourself first** prompt: the worked design stays folded until you have written your own sketch. Twelve lessons include step-through architecture diagrams.

## Works on any screen

The layout adapts from a 320px phone to an ultrawide monitor, and was checked at 320, 375, 768, 1024, 1440 and 2560px plus a landscape phone, across every page and lesson.

- **Phones and tablets:** the header collapses to a scrollable navigation row, the sidebar becomes a "Jump to lesson" menu covering every track, and the header scrolls away instead of covering the screen.
- **Touch:** 44px tap targets, 16px form fields (so iOS does not zoom on focus), and safe-area padding for notches.
- **Code and long identifiers:** code blocks scroll sideways inside their own box and long inline code wraps, so the page itself never scrolls sideways.
- **Large monitors:** the content column widens, and the interface scales up on 2200px+ screens so text stays readable.

## Study tools

- **Daily review (spaced repetition):** quiz questions, recall cards and solved exercises are all scheduled on one Leitner ladder. Right answers come back after 1, 3, 7, 21 and 60 days, wrong ones the next day. The `#/review` page interleaves due items from different lessons. The home page and Study badge show how many are due.
- **Recall cards:** a prompt, a space to think or type, then reveal and grade yourself honestly ("missed" or "got it").
- **Completion checklist:** a lesson is marked complete only after you have answered the quiz and attempted the exercise; the lab adds a separate "practised" mark. "Skip for now" moves on without marking it complete.
- **Labs:** the lab panel shows the command to run (`./lab <lesson-id>`), the steps, and a field for the completion code the lab prints when its tests pass.
- **Projects as milestones:** five projects sit between tracks on the roadmap, and the Today card puts the next project step ahead of new reading once its lessons are done.
- **Write before you reveal:** exercises have an attempt box; hints and solutions unlock once you have written something.
- **Coverage:** two tabs (roadmap.sh and the system design primer) listing every topic with links to its lessons.
- **Bookmarks, review list and theme:** star lessons, collect wrong answers until you get them right, and switch light/dark (follows your OS until you pick).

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
    types.ts          lesson/track/lab/quiz schema (a lesson is data)
    tracks.ts         track titles, descriptions, accents and prerequisites
    lessons/
      index.ts        assembles the tracks, in study order
      dsl.ts          q() helper for quiz questions
      <track>/<lesson-id>.ts   one file per lesson: prose, walkthrough, quiz, recall, exercise, lab
    index.ts          computed read/practice times, shuffling, search and navigation helpers
    prereqs.ts        lesson prerequisites
    coverage.ts       topic-to-lesson map for the Coverage page
    diagrams.ts       step-through architecture diagrams, keyed by lesson id
    projects.ts       the five projects and where they sit
  lib/                router, progress (localStorage), labCode, theme, RichText
  components/         Layout, Quiz, RecallCards, LabPanel, DesignFirst, Exercises, ...
  pages/              Home, LessonPage, Roadmap, ReviewPage, ProgressPage, ...
scripts/
  check-content.mjs   content lint, run by `npm run build`
```

The labs live in a sibling repository, `jvm-path-labs` (Maven, Java 17): modules `core`, `web`, `data` and `production`, a `./lab <lesson-id>` runner, and a `solutions/` tree. `tools/verify.sh` proves every lab fails on its skeleton and passes with the reference solution.

## Editing content

Add a lesson as `src/content/lessons/<track>/<id>.ts` exporting a `LessonSource`, then list it in `lessons/index.ts` in the track's order. Routes, sidebar, search, progress and the roadmap update automatically. Add the topics it teaches to `coverage.ts` and any prerequisites to `prereqs.ts`.

`npm run build` runs the content lint, which fails the build when: a lesson has under 800 words, no walkthrough, fewer than three recall cards, no lab, or too few code questions; the correct quiz answer is much longer than the other options (or is the longest in more than 35% of questions); two questions are near-duplicates; or a prerequisite, coverage or diagram entry points at a missing lesson. Run `node scripts/check-content.mjs --verbose` to see which questions to rebalance.

Progress is per-browser: clearing site data resets it. There is no server, so nothing is shared or tracked.

## Health page

`#/health` is a personal fitness tracker styled after Solo Leveling: a daily quest that grows with
your consistency, a 10-minute busy-day quest, dumbbell and core "dungeons", streak shields and a
penalty quest, a morning ritual, habit quests, skill paths, boss fights, a weekly report, titles,
and weight and waist charts. The page sits behind the owner's password (only a salted hash is in the source): the log is stored in this browser
encrypted with AES-GCM (`jvm-path:health:vault:v1` in localStorage, key derived from the passcode
with PBKDF2), and it has its own backup file.
