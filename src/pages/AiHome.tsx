import { findLesson } from '../content';
import { TodayCard } from '../components/TodayCard';
import { TrackCard } from '../components/TrackCard';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function AiHome() {
  const { completedCount, percent, isComplete, state } = useProgress();
  const { info, lessons, tracks, planned, minutes } = usePath();
  const total = lessons.length;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id)) ?? lessons[0];
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === 'ai' ? last : undefined;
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
            Built for software engineers who can already code. The maths is taught next to the topic that needs it,
            and every lesson ends in something you build and measure. Resource links marked unverified were not
            checked against the live page.
          </p>
          <p className="hero-note">
            Aiming at an application-layer AI engineer job? Take the job-first route: Python (01), then Building
            (05), Evaluating (06), Serving (07) and Papers, system design and portfolio (08). Come back to
            Classical ML, Deep learning and Adapting open models (02 to 04) for depth.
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
              Every lesson ends in a build you run yourself in a notebook or script: a model trained, a metric computed, an
              eval that fails. Reading builds recognition; building builds understanding.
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
            <h3>Measure, do not trust</h3>
            <p>
              A model that sounds right can be wrong. The path teaches evaluation before it teaches scale, so that every
              claim about a model, a prompt or a retrieval change comes with a number you can defend.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
