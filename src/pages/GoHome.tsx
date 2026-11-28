import { findLesson } from '../content';
import { TodayCard } from '../components/TodayCard';
import { TrackCard } from '../components/TrackCard';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

/** The parts of the tour, so the learner sees the whole course before the first page. */
const PARTS = [
  { zone: 'Part 1-2', title: 'Basics and flow control', desc: 'Packages, types, constants, for, if, switch, defer.' },
  { zone: 'Part 3-4', title: 'Types, methods, interfaces', desc: 'Pointers, structs, slices, maps, interfaces, embedding.' },
  { zone: 'Part 5-6', title: 'Errors and generics', desc: 'Errors as values, wrapping, panic, type parameters.' },
  { zone: 'Part 7', title: 'Concurrency', desc: 'Goroutines, channels, select, mutexes, context, pools.' },
  { zone: 'Part 8', title: 'Standard library', desc: 'Testing, JSON, HTTP, time, URLs, signatures, slog.' },
  { zone: 'Part 9', title: 'Backend patterns', desc: 'SQL, middleware, shutdown, retries, breakers, pprof.' },
  { zone: 'Part 10', title: 'Go for the Marketplace', desc: 'gRPC, Kafka, outbox, metrics, tracing, gateway, S3, SQS.' },
];

export function GoHome() {
  const { completedCount, percent, isComplete, state } = useProgress();
  const { info, lessons, tracks, planned, minutes } = usePath();
  const total = lessons.length;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id)) ?? lessons[0];
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === 'go' ? last : undefined;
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
            Like the Tour of Go: each page is a few sentences and a program you can edit and run in the page. Read, change
            one thing, press Run. Only what you need for the Marketplace is explained.
          </p>
          <dl className="hero-stats">
            <div className="stat">
              <dt className="stat-label">Lessons</dt>
              <dd className="stat-value">{total}</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Stages planned</dt>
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
                  ? 'Progress is saved in this browser.'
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
            <p className="eyebrow">What you learn</p>
            <h2 className="section-title" id="parts-title">
              The tour, end to end
            </h2>
          </div>
          <p className="section-sub">Short pages. Change the code, press Run.</p>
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

            <section className="tracks-section" aria-labelledby="tracks-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">{tracks.length} parts</p>
            <h2 className="section-title" id="tracks-title">
              The parts
            </h2>
          </div>
          <p className="section-sub">Ordered so that nothing is used before it is taught. New stages appear as they are written.</p>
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
            <h3>{tracks.length > 0 ? 'Coming next' : 'Planned stages'}</h3>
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
