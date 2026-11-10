import { useEffect, useMemo } from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { DiagramSteps } from '../components/DiagramSteps';
import { Exercises } from '../components/Exercises';
import { Notes } from '../components/Notes';
import { Quiz } from '../components/Quiz';
import { Sidebar } from '../components/Sidebar';
import { findLesson, neighbours, tracks } from '../content';
import { diagrams } from '../content/diagrams';
import { prerequisites } from '../content/prereqs';
import { planGlossary } from '../lib/glossary';
import { RichText } from '../lib/RichText';
import { useProgress } from '../lib/progress';
import { lessonHref, navigate } from '../lib/router';

export function LessonPage({ id }: { id: string }) {
  const found = findLesson(id);
  const { isComplete, toggleComplete, markComplete, visit, trackProgress, isBookmarked, toggleBookmark } =
    useProgress();

  useEffect(() => {
    if (findLesson(id)) visit(id);
  }, [id, visit]);

  const glossaryPlan = useMemo(() => (found ? planGlossary(found.lesson) : new Map<string, Set<string>>()), [id]);

  if (!found) {
    return (
      <div className="notfound">
        <p className="eyebrow">404</p>
        <h1>That lesson does not exist</h1>
        <p className="hero-lede">It may have moved. Start from the roadmap or pick a track.</p>
        <a className="btn btn-primary" href="#/roadmap">
          Open the roadmap
        </a>
      </div>
    );
  }

  const { lesson, track, index } = found;
  const { previous, next } = neighbours(lesson.id);
  const done = isComplete(lesson.id);
  const saved = isBookmarked(lesson.id);
  const progress = trackProgress(track);
  const missingPrereqs = (prerequisites[lesson.id] ?? [])
    .filter((prereqId) => !isComplete(prereqId))
    .map((prereqId) => findLesson(prereqId)?.lesson)
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  function finishAndContinue() {
    markComplete(lesson.id);
    if (next) navigate(lessonHref(next.id));
  }

  return (
    <div className="lesson-layout">
      <Sidebar currentId={lesson.id} />

      <article className="lesson-main">
        <div className="mobile-lesson-nav">
          <label htmlFor="lesson-jump">Jump to lesson</label>
          <select
            id="lesson-jump"
            value={lesson.id}
            onChange={(event) => navigate(lessonHref(event.target.value))}
          >
            {tracks.map((group) => (
              <optgroup label={group.title} key={group.id}>
                {group.lessons.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <nav className="breadcrumb" aria-label="Breadcrumb">
          <a href="#/">Overview</a>
          <span aria-hidden="true">/</span>
          <a href="#/roadmap">Curriculum</a>
          <span aria-hidden="true">/</span>
          <span className={`breadcrumb-track accent-${track.accent}`}>{track.title}</span>
        </nav>

        <header className="lesson-header">
          <p className="eyebrow">
            {track.kicker} · Lesson {index + 1} of {track.lessons.length}
          </p>
          <h1 className="lesson-title">{lesson.title}</h1>
          <p className="lesson-summary">{lesson.summary}</p>
          <div className="lesson-meta">
            <span className="pill">{lesson.minutes} min read</span>
            <span className="pill">{lesson.level}</span>
            <span className="pill">
              {progress.done}/{progress.total} in track
            </span>
            {done ? <span className="pill pill-done">✓ Completed</span> : null}
            <button
              type="button"
              className={`pill pill-button${saved ? ' is-saved' : ''}`}
              onClick={() => toggleBookmark(lesson.id)}
              aria-pressed={saved}
            >
              {saved ? '★ Bookmarked' : '☆ Bookmark'}
            </button>
          </div>
        </header>

        {missingPrereqs.length > 0 ? (
          <aside className="prereq-notice" aria-label="Recommended before this lesson">
            <strong>This lesson builds on:</strong>{' '}
            {missingPrereqs.map((item, position) => (
              <span key={item.id}>
                {position > 0 ? ', ' : ''}
                <a href={lessonHref(item.id)}>{item.title}</a>
              </span>
            ))}
            . You can read on, but these will make it easier.
          </aside>
        ) : null}

        <section className="objectives" aria-labelledby="objectives-title">
          <h2 id="objectives-title">What you'll be able to do</h2>
          <ul>
            {lesson.objectives.map((objective) => (
              <li key={objective}>{objective}</li>
            ))}
          </ul>
        </section>

        {diagrams[lesson.id] ? <DiagramSteps key={`diagram-${lesson.id}`} diagram={diagrams[lesson.id]} /> : null}

        {lesson.sections.map((section, sectionIndex) => (
          <section className="lesson-section" key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((paragraph, paragraphIndex) => (
              <p key={paragraph}>
                <RichText text={paragraph} glossary={glossaryPlan.get(`${sectionIndex}:${paragraphIndex}`)} />
              </p>
            ))}
            {section.code?.map((sample) => (
              <CodeBlock sample={sample} key={`${sample.file}-${sample.code.slice(0, 24)}`} />
            ))}
            {section.callout ? (
              <aside className={`callout callout-${section.callout.tone}`}>
                <p className="callout-label">
                  {section.callout.tone === 'warn'
                    ? 'Watch out'
                    : section.callout.tone === 'tip'
                      ? 'Tip'
                      : 'Deep dive'}
                </p>
                <p className="callout-title">{section.callout.title}</p>
                <p className="callout-body">
                  <RichText text={section.callout.body} />
                </p>
              </aside>
            ) : null}
          </section>
        ))}

        <section className="takeaways" aria-labelledby="takeaways-title">
          <h2 id="takeaways-title">Remember this</h2>
          <ul>
            {lesson.takeaways.map((takeaway) => (
              <li key={takeaway}>{takeaway}</li>
            ))}
          </ul>
        </section>

        {lesson.exercises && lesson.exercises.length > 0 ? (
          <Exercises key={`ex-${lesson.id}`} lessonId={lesson.id} exercises={lesson.exercises} />
        ) : null}

        <Quiz key={lesson.id} lessonId={lesson.id} questions={lesson.quiz} />

        <Notes key={`notes-${lesson.id}`} lessonId={lesson.id} />

        <div className="lesson-actions">
          <button
            type="button"
            className={`btn ${done ? 'btn-done' : 'btn-primary'}`}
            onClick={() => toggleComplete(lesson.id)}
          >
            {done ? '✓ Lesson complete — undo' : 'Mark lesson complete'}
          </button>
          {next ? (
            <button type="button" className="btn btn-ghost" onClick={finishAndContinue}>
              Complete & continue →
            </button>
          ) : (
            <a className="btn btn-ghost" href="#/roadmap">
              Finish on the roadmap →
            </a>
          )}
        </div>

        <nav className="lesson-nav" aria-label="Lesson navigation">
          {previous ? (
            <a className="nav-btn" href={lessonHref(previous.id)}>
              <span className="nav-label">← Previous</span>
              <span className="nav-title">{previous.title}</span>
            </a>
          ) : (
            <span />
          )}
          {next ? (
            <a className="nav-btn nav-btn-right" href={lessonHref(next.id)}>
              <span className="nav-label">Next →</span>
              <span className="nav-title">{next.title}</span>
            </a>
          ) : (
            <a className="nav-btn nav-btn-right" href="#/roadmap">
              <span className="nav-label">All done →</span>
              <span className="nav-title">Back to the roadmap</span>
            </a>
          )}
        </nav>
      </article>
    </div>
  );
}
