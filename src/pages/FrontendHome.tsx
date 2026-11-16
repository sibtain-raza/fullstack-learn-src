import { findLesson } from '../content';
import { TodayCard } from '../components/TodayCard';
import { TrackCard } from '../components/TrackCard';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function FrontendHome() {
  const { completedCount, percent, isComplete, state } = useProgress();
  const { info, lessons, tracks, planned, minutes } = usePath();
  const total = lessons.length;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id)) ?? lessons[0];
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === 'frontend' ? last : undefined;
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
            ) : null}
            <a className="btn btn-ghost" href="#/roadmap">
              See the roadmap
            </a>
          </div>
          <p className="hero-note">
            Built for developers who can already put a page together. Each lesson links to the best free
            reference for the topic, and teaches the part those references leave to you.
          </p>
          <dl className="hero-stats">
            <div className="stat">
              <dt className="stat-label">Lessons</dt>
              <dd className="stat-value">{total}</dd>
            </div>
            <div className="stat">
              <dt className="stat-label">Tracks planned</dt>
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
                  ? 'Pick a track and start. Progress is saved in this browser.'
                  : resume
                    ? `Last seen: ${resume.lesson.title}`
                    : 'Keep going: the next lesson is waiting.'}
              </p>
            </div>
          </div>
        </aside>
      </section>

      <section className="tracks-section" aria-labelledby="tracks-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">{tracks.length} tracks ready</p>
            <h2 className="section-title" id="tracks-title">
              The curriculum
            </h2>
          </div>
          <p className="section-sub">
            Ordered by dependency, not by fashion. New tracks are added as they are written.
          </p>
        </div>

        <div className="track-grid">
          {tracks.map((track) => (
            <TrackCard track={track} key={track.id} />
          ))}
        </div>

        {planned.length > 0 ? (
          <div className="planned-tracks">
            <h3>Coming next</h3>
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

      <section className="how-section" aria-labelledby="how-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">How to use this</p>
            <h2 className="section-title" id="how-title">
              Read, build, verify
            </h2>
          </div>
        </div>
        <div className="how-grid">
          <div className="how-card">
            <span className="how-number">01</span>
            <h3>Read, then build the small thing</h3>
            <p>
              Every lesson ends in a build you do in your own editor and browser: a page, a profile in DevTools, a
              failing test turned green. Reading builds recognition; building builds understanding.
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
            <h3>Check what the AI wrote</h3>
            <p>
              Use an assistant for boilerplate, and treat every diff as code from a stranger. The quizzes include
              generated-code questions on purpose: finding the invented API or the missing label is the skill.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
