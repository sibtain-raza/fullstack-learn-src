import { findLesson } from '../content';
import { DiagramSteps } from '../components/DiagramSteps';
import { TodayCard } from '../components/TodayCard';
import { marketArchitecture } from '../content/diagrams';
import { TrackCard } from '../components/TrackCard';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

/** What the marketplace is made of, so the learner sees the whole system before the first phase. */
const PARTS = [
  { zone: 'Edge', title: 'API gateway', desc: 'Auth, rate limits and routing in front of every service.' },
  { zone: 'Core', title: 'Catalog · Cart · Orders', desc: 'The modular monolith the project starts as.' },
  { zone: 'State', title: 'Postgres · Redis · Search', desc: 'Source of truth, hot reads and product search.' },
  { zone: 'Flow', title: 'Kafka and the outbox', desc: 'Order events that email, reserve stock and feed analytics.' },
  { zone: 'Money', title: 'Payments service', desc: 'Idempotent charges, signed webhooks and a saga.' },
  { zone: 'Ops', title: 'Traces, metrics, AWS', desc: 'See what is happening and release without downtime.' },
];

export function MarketHome() {
  const { completedCount, percent, isComplete, state } = useProgress();
  const { info, lessons, tracks, planned, minutes, setPath } = usePath();
  const total = lessons.length;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id)) ?? lessons[0];
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === 'market' ? last : undefined;
  const hours = Math.round((minutes / 60) * 10) / 10;
  const circumference = 2 * Math.PI * 52;

  return (
    <>
      <TodayCard />

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{info.eyebrow}</p>
          <h1>{info.headline}</h1>
          <p className="hero-lede">{info.lede}</p>
          <div className="hero-actions">
            {nextLesson ? (
              <a className="btn btn-primary" href={lessonHref(nextLesson.id)}>
                {completedCount === 0 ? `Start with: ${nextLesson.title}` : `Continue: ${nextLesson.title}`}
              </a>
            ) : (
              <a className="btn btn-primary" href="#/projects">
                See the project
              </a>
            )}
            <a className="btn btn-ghost" href="#/roadmap">
              See the roadmap
            </a>
          </div>
          <p className="hero-note">
            You do not study topics in isolation here. Every lesson adds one piece to the same codebase, so each idea
            arrives with the reason you need it. The reference code is Go, and each phase is tagged so you can compare
            your work with a known-good version.
          </p>
          <p className="hero-note">
            New to Go? The{' '}
            <a
              href="#/"
              onClick={() => setPath('go')}
            >
              Go path
            </a>{' '}
            teaches the language from the first line, and each Marketplace lesson lists the Go lessons it leans on.
          </p>
          <dl className="hero-stats">
            <div className="stat">
              <dt className="stat-label">Lessons</dt>
              <dd className="stat-value">{total}</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Phases planned</dt>
              <dd className="stat-value">{tracks.length + planned.length}</dd>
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
                  ? 'Phases are written one at a time. Progress is saved in this browser.'
                  : resume
                    ? `Last seen: ${resume.lesson.title}`
                    : 'Keep going: the next lesson is waiting.'}
              </p>
            </div>
          </div>
        </aside>
      </section>

      <section className="stack-section" aria-labelledby="parts-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">What you build</p>
            <h2 className="section-title" id="parts-title">
              The marketplace, end to end
            </h2>
          </div>
          <p className="section-sub">It starts as one program and grows into these parts, one phase at a time.</p>
        </div>
        <div className="how-grid">
          {PARTS.map((part) => (
            <div className="how-card" key={part.title}>
              <span className="how-number">{part.zone}</span>
              <h3>{part.title}</h3>
              <p>{part.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <DiagramSteps diagram={marketArchitecture} />

      <section className="tracks-section" aria-labelledby="tracks-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">{tracks.length} phases ready</p>
            <h2 className="section-title" id="tracks-title">
              The phases
            </h2>
          </div>
          <p className="section-sub">Ordered by what the project needs next. New phases appear as they are written.</p>
        </div>

        {tracks.length > 0 ? (
          <div className="track-grid">
            {tracks.map((track) => (
              <TrackCard track={track} key={track.id} />
            ))}
          </div>
        ) : null}

        {planned.length > 0 ? (
          <div className="planned-tracks">
            <h3>{tracks.length > 0 ? 'Coming next' : 'Planned phases'}</h3>
            <ul>
              {planned.map((track) => (
                <li key={track.id}>
                  <p className="planned-kicker">{track.kicker}</p>
                  <strong>{track.title}</strong>
                  <p>{track.description}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </>
  );
}
