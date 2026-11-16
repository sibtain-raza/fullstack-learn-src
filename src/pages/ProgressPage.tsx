import { pathProjects } from '../content/projects';
import { useMemo } from 'react';
import { findLesson } from '../content';
import { usePath } from '../lib/path';
import { dayKey, useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Consecutive days with activity, ending today (or yesterday if today has none yet). */
function streakOf(activity: Record<string, number>): number {
  let cursor = new Date();
  if (!activity[dayKey(cursor)]) cursor = new Date(cursor.getTime() - DAY_MS);
  let streak = 0;
  while (activity[dayKey(cursor)]) {
    streak += 1;
    cursor = new Date(cursor.getTime() - DAY_MS);
  }
  return streak;
}

export function ProgressPage() {
  const { state, completedCount, percent, dueKeys } = useProgress();
  const { path, lessons, tracks } = usePath();

  const streak = streakOf(state.activity);
  const activeDays = Object.keys(state.activity).length;
  const due = dueKeys().length;
  const exercisesSolved = Object.keys(state.exercises).length;
  const stepsDone = pathProjects(path).reduce(
    (sum, project) => sum + Object.keys(state.projectSteps).filter((key) => key.startsWith(`${project.id}:`)).length,
    0,
  );
  const labsPassed = lessons.filter((lesson) => state.labs[lesson.id]).length;
  const labsTotal = lessons.filter((lesson) => lesson.lab).length;

  const recent = useMemo(() => {
    const days: { key: string; label: string; count: number }[] = [];
    const now = Date.now();
    for (let offset = 13; offset >= 0; offset -= 1) {
      const date = new Date(now - offset * DAY_MS);
      const key = dayKey(date);
      days.push({
        key,
        label: date.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2),
        count: state.activity[key] ?? 0,
      });
    }
    return days;
  }, [state.activity]);
  const peak = Math.max(1, ...recent.map((day) => day.count));

  const perTrack = tracks.map((track) => {
    const total = track.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
    const spent = track.lessons
      .filter((lesson) => state.completed[lesson.id])
      .reduce((sum, lesson) => sum + lesson.minutes, 0);
    return { track, total, spent };
  });

  const weak = useMemo(() => {
    const scores = new Map<string, { missed: number; slipping: number }>();
    const bump = (key: string, field: 'missed' | 'slipping') => {
      const lessonId = key.slice(0, key.lastIndexOf(':'));
      const entry = scores.get(lessonId) ?? { missed: 0, slipping: 0 };
      entry[field] += 1;
      scores.set(lessonId, entry);
    };
    for (const key of Object.keys(state.missed)) bump(key, 'missed');
    for (const [key, slot] of Object.entries(state.srs)) {
      if (slot.box <= 1 && !state.missed[key]) bump(key, 'slipping');
    }
    return [...scores.entries()]
      .map(([lessonId, value]) => ({ lessonId, ...value, weight: value.missed * 2 + value.slipping }))
      .filter((item) => item.missed > 0 && findLesson(item.lessonId))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 6);
  }, [state.missed, state.srs]);

  const minutes = perTrack.reduce((sum, item) => sum + item.spent, 0);

  return (
    <div className="study-page">
      <header className="lesson-header">
        <p className="eyebrow">Your progress</p>
        <h1 className="lesson-title">Dashboard</h1>
        <p className="lesson-summary">
          What you have done, how consistent you have been, and which topics to revisit. Everything is
          stored on this device.
        </p>
      </header>

      <dl className="dash-stats">
        <div className="stat">
          <dt className="stat-label">Streak</dt>
          <dd className="stat-value">{streak}d</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Lessons</dt>
          <dd className="stat-value">
            {completedCount}/{lessons.length}
          </dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Labs passed</dt>
          <dd className="stat-value">
            {labsPassed}/{labsTotal}
          </dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Time on lessons</dt>
          <dd className="stat-value">{Math.round((minutes / 60) * 10) / 10}h</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Exercises</dt>
          <dd className="stat-value">{exercisesSolved}</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Project steps</dt>
          <dd className="stat-value">{stepsDone}</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Reviews due</dt>
          <dd className="stat-value">{due}</dd>
        </div>
      </dl>
      <p className="study-source">
        {percent}% of the curriculum complete · {activeDays} active {activeDays === 1 ? 'day' : 'days'} ·
        time counts reading and practice for lessons you have finished. Lessons is what you have read and
        quizzed; labs passed is what you have actually run.
      </p>

      <section className="lesson-section" aria-labelledby="activity-title">
        <h2 id="activity-title">Last 14 days</h2>
        <div className="activity" role="img" aria-label="Learning actions per day over the last 14 days">
          {recent.map((day) => (
            <div className="activity-day" key={day.key} title={`${day.key}: ${day.count} actions`}>
              <span className="activity-bar" style={{ height: `${(day.count / peak) * 100}%` }} />
              <span className="activity-label">{day.label}</span>
            </div>
          ))}
        </div>
        <p className="study-source">An action is a lesson completed, a quiz or review answer, an attempt, a lab or a project step.</p>
      </section>

      <section className="lesson-section" aria-labelledby="tracks-title">
        <h2 id="tracks-title">By track</h2>
        <ul className="track-bars">
          {perTrack.map(({ track, spent, total }) => (
            <li key={track.id}>
              <span className="track-bar-label">{track.title}</span>
              <span className="project-bar" aria-hidden="true">
                <span style={{ width: `${total === 0 ? 0 : (spent / total) * 100}%` }} />
              </span>
              <span className="track-bar-value">
                {Math.round(spent)}/{total} min
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="lesson-section" aria-labelledby="weak-title">
        <h2 id="weak-title">Topics to revisit</h2>
        {weak.length === 0 ? (
          <p className="study-empty">
            No weak spots yet. Answer quiz and review questions and the topics you miss will show here.
          </p>
        ) : (
          <ul className="study-list">
            {weak.map((item) => {
              const found = findLesson(item.lessonId)!;
              return (
                <li key={item.lessonId} className={`study-item accent-${found.track.accent}`}>
                  <a href={lessonHref(item.lessonId)}>
                    <strong>{found.lesson.title}</strong>
                    <span>
                      {found.track.title} · {item.missed} missed
                      {item.missed === 1 ? ' question' : ' questions'}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
