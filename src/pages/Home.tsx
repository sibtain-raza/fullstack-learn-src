import { findLesson } from '../content';
import { usePath } from '../lib/path';
import { AiHome } from './AiHome';
import { FrontendHome } from './FrontendHome';
import { MarketHome } from './MarketHome';
import { GoHome } from './GoHome';
import { TodayCard } from '../components/TodayCard';
import { TrackCard } from '../components/TrackCard';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

const stack = [
  {
    zone: 'Edge',
    title: 'Client & CDN',
    desc: 'Cache headers, static assets, TLS at the boundary.',
    lesson: 'scaling-load-balancing',
  },
  {
    zone: 'Gateway',
    title: 'Load balancer & limits',
    desc: 'Health checks, timeouts, rate limits, circuit breakers.',
    lesson: 'resilience',
  },
  {
    zone: 'Service',
    title: 'Spring Boot API',
    desc: 'Wiring, REST, validation, configuration, transactions.',
    lesson: 'rest-api',
  },
  {
    zone: 'State',
    title: 'Postgres · Redis · Kafka',
    desc: 'Schema and indexes, cache-aside, events and consumers.',
    lesson: 'transactions',
  },
  {
    zone: 'Ops',
    title: 'Metrics, traces, containers',
    desc: 'See what is happening, deploy without downtime.',
    lesson: 'observability',
  },
];

const weeks = [
  {
    label: 'Week 1',
    title: 'The server mental model',
    blurb: 'What transfers from three years of frontend, and what the JVM adds.',
    lessons: ['frontend-to-backend', 'jvm-toolchain', 'types-control-flow'],
  },
  {
    label: 'Week 2',
    title: 'Java for frontend developers',
    blurb: 'Real types, collections that are not array methods, errors without promises.',
    lessons: ['oop-interfaces', 'collections-generics', 'exceptions-resources', 'streams-lambdas', 'java-time'],
  },
  {
    label: 'Week 3',
    title: 'Ship an API',
    blurb: 'The backend equivalent of a page: routing, validation, error states.',
    lessons: ['first-spring-app', 'maven-gradle', 'di-ioc', 'rest-api'],
  },
  {
    label: 'Week 4',
    title: 'Own the data',
    blurb: 'Schema, queries and transactions — the part fetch hid from you.',
    lessons: ['sql-indexes', 'entity-mapping', 'jpa-n-plus-one', 'transactions', 'migrations'],
  },
];

export function Home() {
  const { path } = usePath();
  if (path === 'market') return <MarketHome />;
  if (path === 'go') return <GoHome />;
  if (path === 'ai') return <AiHome />;
  return path === 'frontend' ? <FrontendHome /> : <BackendHome />;
}

function BackendHome() {
  const { completedCount, percent, isComplete, state } = useProgress();
  const { lessons, tracks, minutes: totalMinutes } = usePath();
  const total = lessons.length;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id)) ?? lessons[0];
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === 'backend' ? last : undefined;
  const hours = Math.round((totalMinutes / 60) * 10) / 10;
  const circumference = 2 * Math.PI * 52;

  return (
    <>
      <TodayCard />

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">The backend curriculum</p>
          <h1>
            Learn Java. Then learn what it takes to <span className="accent-word">run</span> it.
          </h1>
          <p className="hero-lede">
            A working engineer's path through the language, Spring Boot, SQL and JPA, testing,
            security, messaging and the system-design decisions behind every production backend.
            Read a lesson, pass the quiz, then build the capstone.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary" href={lessonHref(nextLesson.id)}>
              {completedCount === 0
                ? 'Start with: what transfers from frontend'
                : `Continue: ${nextLesson.title}`}
            </a>
            <a className="btn btn-ghost" href="#/roadmap">
              See the roadmap
            </a>
          </div>
          <p className="hero-note">
            Coming from frontend? HTTP, Git and JSON are already yours. The new ground is the JVM,
            relational data and shared state.
          </p>
          <dl className="hero-stats">
            <div className="stat">
              <dt className="stat-label">Lessons</dt>
              <dd className="stat-value">{total}</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Tracks</dt>
              <dd className="stat-value">{tracks.length}</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Reading time</dt>
              <dd className="stat-value">{hours}h</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Quizzes</dt>
              <dd className="stat-value">{lessons.reduce((sum, lesson) => sum + lesson.quiz.length, 0)}</dd>
            </div>
          </dl>
        </div>

        <aside className="hero-panel" aria-label="Your progress">
          <div className="panel-progress">
            <div className="ring">
              <svg viewBox="0 0 120 120" role="img" aria-label={`${percent}% of lessons complete`}>
                <circle className="ring-track" cx="60" cy="60" r="52" />
                <circle
                  className="ring-value"
                  cx="60"
                  cy="60"
                  r="52"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - percent / 100)}
                />
              </svg>
              <div className="ring-label">
                <span className="ring-number">{percent}%</span>
                <span className="ring-sub">complete</span>
              </div>
            </div>
            <div className="panel-progress-copy">
              <p className="panel-kicker">Your path</p>
              <p className="panel-count">
                {completedCount} of {total} lessons
              </p>
              <p className="panel-note">
                {completedCount === 0
                  ? 'Pick a track and start. Progress is saved in this browser.'
                  : percent === 100
                    ? 'Every lesson done. Now build the capstone on the roadmap.'
                    : resume
                      ? `Last seen: ${resume.lesson.title}`
                      : 'Keep going — the next lesson is waiting.'}
              </p>
            </div>
          </div>

          <ul className="track-mini-list">
            {tracks.map((track) => {
              const done = track.lessons.filter((lesson) => isComplete(lesson.id)).length;
              return (
                <li key={track.id}>
                  <a className={`track-mini accent-${track.accent}`} href={lessonHref(track.lessons[0].id)}>
                    <span className="track-mini-dot" aria-hidden="true" />
                    <span className="track-mini-name">{track.title}</span>
                    <span className="track-mini-count">
                      {done}/{track.lessons.length}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </aside>
      </section>

      <section className="start-section" aria-labelledby="start-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Frontend → full stack</p>
            <h2 className="section-title" id="start-title">
              A four-week bridge
            </h2>
          </div>
          <p className="section-sub">
            For someone who ships UI and wants to own the API behind it. Skip the HTTP basics you
            already use every day.
          </p>
        </div>
        <div className="week-grid">
          {weeks.map((week) => (
            <article className="week-card" key={week.label}>
              <p className="week-label">{week.label}</p>
              <h3>{week.title}</h3>
              <p className="week-blurb">{week.blurb}</p>
              <ul className="week-items">
                {week.lessons.map((id) => {
                  const entry = findLesson(id);
                  if (!entry) return null;
                  const finished = isComplete(id);
                  return (
                    <li key={id}>
                      <a href={lessonHref(id)} className={finished ? 'is-done' : undefined}>
                        <span className="week-check" aria-hidden="true">
                          {finished ? '✓' : '·'}
                        </span>
                        <span>{entry.lesson.title}</span>
                        <span className="week-minutes">{entry.lesson.minutes}m</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
        <p className="week-foot">
          After week 4: testing, then production concerns — auth, caching, Kafka, observability — and
          finally system design. The capstone on the roadmap turns the whole path into one running
          service.
        </p>
      </section>

      <section className="transfer-section" aria-labelledby="transfer-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Three years of frontend</p>
            <h2 className="section-title" id="transfer-title">
              What carries over, what does not
            </h2>
          </div>
          <p className="section-sub">
            You are not starting from zero. You are adding a runtime, a database and an on-call
            rotation.
          </p>
        </div>
        <div className="transfer-grid">
          <article className="transfer-card">
            <h3>Already yours</h3>
            <ul className="transfer-yes">
              <li>HTTP, JSON and status codes — debugged in devtools for years</li>
              <li>fetch, promises, async error paths and loading states</li>
              <li>Git, package managers and CI pipelines</li>
              <li>Validating input and designing stable response shapes</li>
            </ul>
          </article>
          <article className="transfer-card">
            <h3>Genuinely new</h3>
            <ul className="transfer-new">
              <li>The JVM, static types and the build lifecycle</li>
              <li>Threads, shared mutable state and singleton beans</li>
              <li>SQL, joins, indexes and transactions</li>
              <li>Stateless services, containers and observability</li>
            </ul>
          </article>
        </div>
      </section>

      <section className="stack-section" aria-labelledby="stack-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">One request, five layers</p>
            <h2 className="section-title" id="stack-title">
              The backend, end to end
            </h2>
          </div>
          <p className="section-sub">
            Every layer in this diagram has a lesson. Follow a request from the browser to the
            database and back.
          </p>
        </div>

        <div className="stack">
          {stack.map((layer, index) => {
            const lesson = findLesson(layer.lesson);
            return (
              <div className="stack-layer" key={layer.zone}>
                <span className="layer-index">{String(index + 1).padStart(2, '0')}</span>
                <div className="layer-body">
                  <p className="layer-zone">{layer.zone}</p>
                  <h3 className="layer-title">{layer.title}</h3>
                  <p className="layer-desc">{layer.desc}</p>
                </div>
                {lesson ? (
                  <a className="chip" href={lessonHref(lesson.lesson.id)}>
                    {lesson.lesson.title} ↗
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="tracks-section" aria-labelledby="tracks-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">{tracks.length} tracks</p>
            <h2 className="section-title" id="tracks-title">
              The curriculum
            </h2>
          </div>
          <p className="section-sub">
            Ordered by dependency, not by fashion. Each track ends with a quiz and feeds the
            capstone project.
          </p>
        </div>

        <div className="track-grid">
          {tracks.map((track) => (
            <TrackCard track={track} key={track.id} />
          ))}
        </div>
      </section>

      <section className="how-section" aria-labelledby="how-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">How to use this</p>
            <h2 className="section-title" id="how-title">
              Read, answer, build
            </h2>
          </div>
        </div>
        <div className="how-grid">
          <div className="how-card">
            <span className="how-number">01</span>
            <h3>Read, then run the lab</h3>
            <p>
              Every lesson ends in a lab in the <code className="inline-code">jvm-path-labs</code> folder: failing
              tests you turn green with JDK 17 and Maven. Reading builds recognition; running builds understanding.
            </p>
          </div>
          <div className="how-card">
            <span className="how-number">02</span>
            <h3>Review a little every day</h3>
            <p>
              Quiz questions, recall cards and solved exercises come back on a schedule. Ten minutes of
              daily review does more than a long session once a week.
            </p>
          </div>
          <div className="how-card">
            <span className="how-number">03</span>
            <h3>Build between tracks</h3>
            <p>
              The roadmap places a project after Spring Boot, data, production and architecture. Build each
              one before you start the next track, so the lessons turn into a service you wrote.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
