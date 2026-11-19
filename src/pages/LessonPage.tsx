import { useEffect, useMemo, useRef, useState } from 'react';
import { ClockIcon } from '../components/ClockIcon';
import { CodeBlock } from '../components/CodeBlock';
import { CodeTraceView } from '../components/CodeTraceView';
import { DiagramSteps } from '../components/DiagramSteps';
import { DesignFirst } from '../components/DesignFirst';
import { HighlightButton } from '../components/HighlightButton';
import { Exercises } from '../components/Exercises';
import { FocusBar } from '../components/FocusBar';
import { SectionCheck } from '../components/SectionCheck';
import { LabPanel } from '../components/LabPanel';
import { Notes } from '../components/Notes';
import { Quiz } from '../components/Quiz';
import { RecallCards } from '../components/RecallCards';
import { Sidebar } from '../components/Sidebar';
import { findLesson, neighbours, pathTracks } from '../content';
import { traces } from '../content/traces';
import { LessonCodeProvider } from '../lib/lessonCode';
import { colabUrl, hasNotebook } from '../lib/notebooks';
import { lessonFiles } from '../lib/pythonFiles';
import { diagrams } from '../content/diagrams';
import { prerequisites } from '../content/prereqs';
import { useCollapse } from '../lib/collapse';
import { focusActions, useFocus } from '../lib/focus';
import { planGlossary } from '../lib/glossary';
import { usePath } from '../lib/path';
import { RichText } from '../lib/RichText';
import { useProgress } from '../lib/progress';
import { lessonHref, navigate } from '../lib/router';
import { quizMinutes } from '../lib/time';

export function LessonPage({ id }: { id: string }) {
  const found = findLesson(id);
  const { path, setPath } = usePath();
  const sidebar = useCollapse('jvm-path:sidebar');
  const highlights = useCollapse('jvm-path:highlights');
  const hl = (key: string) => highlights.isOpen(`${id}:${key}`, false);
  const toggleHl = (key: string) => highlights.toggle(`${id}:${key}`, false);
  const {
    state,
    isComplete,
    toggleComplete,
    markComplete,
    visit,
    trackProgress,
    isBookmarked,
    toggleBookmark,
    isExerciseDone,
    getAttempt,
    isLabDone,
  } = useProgress();

  useEffect(() => {
    if (findLesson(id)) visit(id);
  }, [id, visit]);

  // Focus mode: one section at a time, with a timer. `step` is the section on screen; past the last section the
  // takeaways, practice and quiz show.
  const focus = useFocus();
  const focusOn = focus.on;
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
  }, [id]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step, id]);
  // Sections below the fold ease in as they scroll into view. Skipped for reduced motion and in focus mode.
  useEffect(() => {
    if (focusOn || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const targets = [...document.querySelectorAll<HTMLElement>('.lesson-main .lesson-section, .lesson-main .diagram, .lesson-main .code-trace, .lesson-main .quiz')].filter(
      (element) => element.getBoundingClientRect().top > window.innerHeight * 0.9,
    );
    targets.forEach((element) => element.classList.add('reveal'));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    targets.forEach((element) => observer.observe(element));
    return () => {
      observer.disconnect();
      targets.forEach((element) => element.classList.remove('reveal', 'is-in'));
    };
  }, [id, step, focusOn]);

  // A thin bar at the top of the window shows how far down the lesson you are.
  const readBar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const fraction = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (readBar.current) readBar.current.style.transform = `scaleX(${fraction})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [id]);

  useEffect(() => {
    document.documentElement.classList.toggle('is-focus', focusOn);
    return () => document.documentElement.classList.remove('is-focus');
  }, [focusOn]);
  useEffect(() => {
    if (!focusOn) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') focusActions.setOn(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusOn]);

  // A link into the other path switches the header and progress to it.
  const lessonsPath = found?.track.path;
  useEffect(() => {
    if (lessonsPath && lessonsPath !== path) setPath(lessonsPath);
  }, [lessonsPath, path, setPath]);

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

  const quizDone = Boolean(state.quiz[lesson.id]);
  const exercises = lesson.exercises ?? [];
  const exerciseDone = exercises.every(
    (_, position) => isExerciseDone(lesson.id, position) || Boolean(getAttempt(lesson.id, position)),
  );
  const labDone = isLabDone(lesson.id);
  const canComplete = done || (quizDone && exerciseDone);
  const checklist = [
    { label: 'Answer every quiz question', done: quizDone },
    ...(exercises.length > 0 ? [{ label: 'Write your own attempt at the exercise', done: exerciseDone }] : []),
    ...(lesson.lab ? [{ label: 'Pass the lab and enter its code (counts as practised)', done: labDone }] : []),
  ];

  function finishAndContinue() {
    markComplete(lesson.id);
    if (next) navigate(lessonHref(next.id));
  }

  const sectionTotal = lesson.sections.length;
  const atEnd = focusOn && step >= sectionTotal;
  const showRest = !focusOn || atEnd;
  const recallCards = lesson.recall ?? [];

  const renderSection = (section: (typeof lesson.sections)[number], sectionIndex: number) => (
    <section className="lesson-section" key={section.heading}>
      <h2>{section.heading}</h2>
      {section.paragraphs.map((paragraph, paragraphIndex) => (
        <p key={paragraph} className={hl(`p${sectionIndex}.${paragraphIndex}`) ? 'is-highlighted' : undefined}>
          <RichText text={paragraph} glossary={glossaryPlan.get(`${sectionIndex}:${paragraphIndex}`)} />
          <HighlightButton
            on={hl(`p${sectionIndex}.${paragraphIndex}`)}
            onToggle={() => toggleHl(`p${sectionIndex}.${paragraphIndex}`)}
          />
        </p>
      ))}
      {section.code?.map((sample) => (
        <CodeBlock sample={sample} key={`${sample.file}-${sample.code.slice(0, 24)}`} />
      ))}
      {section.walkthrough ? (
        <div className="walkthrough">
          <p className="callout-label">Step by step</p>
          <p className="callout-title">{section.walkthrough.title}</p>
          <ol>
            {section.walkthrough.steps.map((walkStep, stepIndex) => (
              <li key={walkStep} className={hl(`w${sectionIndex}.${stepIndex}`) ? 'is-highlighted' : undefined}>
                <RichText text={walkStep} />
                <HighlightButton
                  on={hl(`w${sectionIndex}.${stepIndex}`)}
                  onToggle={() => toggleHl(`w${sectionIndex}.${stepIndex}`)}
                />
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {section.callout ? (
        <aside className={`callout callout-${section.callout.tone}`}>
          <p className="callout-label">
            {section.callout.tone === 'warn' ? 'Watch out' : section.callout.tone === 'tip' ? 'Tip' : 'Deep dive'}
          </p>
          <p className="callout-title">{section.callout.title}</p>
          <p className="callout-body">
            <RichText text={section.callout.body} />
          </p>
        </aside>
      ) : null}
    </section>
  );

  const takeawaysEl = (
    <section className="takeaways" aria-labelledby="takeaways-title">
      <h2 id="takeaways-title">Remember this</h2>
      <ul>
        {lesson.takeaways.map((takeaway, takeawayIndex) => (
          <li key={takeaway} className={hl(`t${takeawayIndex}`) ? 'is-highlighted' : undefined}>
            {takeaway}
            <HighlightButton on={hl(`t${takeawayIndex}`)} onToggle={() => toggleHl(`t${takeawayIndex}`)} />
          </li>
        ))}
      </ul>
    </section>
  );

  const diagramEl = diagrams[lesson.id] ? <DiagramSteps key={`diagram-${lesson.id}`} diagram={diagrams[lesson.id]} /> : null;
  const traceEl = (traces[lesson.id] ?? []).map((trace) => <CodeTraceView key={`trace-${lesson.id}-${trace.title}`} trace={trace} />);

  const body = focusOn ? (
    <>
      {step === 0 ? diagramEl : null}
      {step < sectionTotal ? renderSection(lesson.sections[step], step) : null}
      {step === sectionTotal ? traceEl : null}
      {step >= sectionTotal ? takeawaysEl : null}
      {step < sectionTotal ? (
        <SectionCheck
          key={`${lesson.id}:${step}`}
          lessonId={lesson.id}
          heading={lesson.sections[step].heading}
          card={recallCards[step]}
          cardIndex={step}
          noCheck={lesson.sections[step].heading === 'Go deeper'}
          canBack={step > 0}
          isLast={step === sectionTotal - 1}
          onBack={() => setStep(step - 1)}
          onNext={() => setStep(step + 1)}
        />
      ) : (
        <div className="focus-nav">
          <button type="button" className="btn btn-ghost" onClick={() => setStep(sectionTotal - 1)}>
            ← Back to the last section
          </button>
          <span />
        </div>
      )}
    </>
  ) : (
    <>
      {diagramEl}
      {lesson.sections.map(renderSection)}
      {traceEl}
      {takeawaysEl}
    </>
  );

  return (
    <LessonCodeProvider key={lesson.id} lessonId={lesson.id} files={lessonFiles(lesson)}>
    <div className="read-progress" aria-hidden="true">
      <span ref={readBar} />
    </div>
    {focusOn ? <FocusBar step={step} total={sectionTotal} onExit={() => focusActions.setOn(false)} /> : null}
    <div className={`lesson-layout${sidebar.isOpen('sidebar') ? '' : ' is-sidebar-collapsed'}`}>
      <Sidebar currentId={lesson.id} collapsed={!sidebar.isOpen('sidebar')} onToggle={() => sidebar.toggle('sidebar')} />

      <article className="lesson-main">
        <div className="mobile-lesson-nav">
          <label htmlFor="lesson-jump">Jump to lesson</label>
          <select
            id="lesson-jump"
            value={lesson.id}
            onChange={(event) => navigate(lessonHref(event.target.value))}
          >
            {pathTracks(track.path).map((group) => (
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
            <span className="pill pill-time">
              <ClockIcon /> {lesson.readMinutes} min read
            </span>
            <span className="pill pill-time">
              <ClockIcon /> {lesson.practiceMinutes} min practice
            </span>
            <span className="pill pill-time">
              <ClockIcon /> {quizMinutes(lesson.quiz.length)} min quiz
            </span>
            <span className="pill">{lesson.level}</span>
            <span className="pill">
              {progress.done}/{progress.total} in track
            </span>
            {done ? <span className="pill pill-done">✓ Completed</span> : null}
            {labDone ? <span className="pill pill-done">✓ Lab passed</span> : null}
            <button
              type="button"
              className="pill pill-button"
              onClick={() => focusActions.setOn(true)}
              aria-pressed={focusOn}
            >
              ◎ Focus mode
            </button>
            {hasNotebook(lesson) ? (
              <a className="pill pill-button" href={colabUrl(lesson.id)} target="_blank" rel="noopener noreferrer">
                ↗ Open in Colab
              </a>
            ) : null}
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

        {missingPrereqs.length > 0 && (!focusOn || step === 0) ? (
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

        {!focusOn || step === 0 ? (
        <section className="objectives" aria-labelledby="objectives-title">
          <h2 id="objectives-title">What you'll be able to do</h2>
          <ul>
            {lesson.objectives.map((objective) => (
              <li key={objective}>{objective}</li>
            ))}
          </ul>
        </section>
        ) : null}

        {lesson.designFirst ? (
          <DesignFirst key={`design-${lesson.id}`} lessonId={lesson.id} prompt={lesson.designFirst}>
            {body}
          </DesignFirst>
        ) : (
          body
        )}

        {showRest && lesson.exercises && lesson.exercises.length > 0 ? (
          <Exercises key={`ex-${lesson.id}`} lessonId={lesson.id} exercises={lesson.exercises} />
        ) : null}

        {showRest && lesson.lab ? <LabPanel key={`lab-${lesson.id}`} lessonId={lesson.id} lab={lesson.lab} /> : null}

        {showRest ? <Quiz key={lesson.id} lessonId={lesson.id} questions={lesson.quiz} /> : null}

        {showRest && lesson.recall && lesson.recall.length > 0 ? (
          <RecallCards key={`recall-${lesson.id}`} lessonId={lesson.id} cards={lesson.recall} />
        ) : null}

        {showRest ? <Notes key={`notes-${lesson.id}`} lessonId={lesson.id} /> : null}

        {showRest ? (
        <section className="finish" aria-labelledby="finish-title">
          <h2 id="finish-title">Before you move on</h2>
          <ul className="finish-list">
            {checklist.map((item) => (
              <li key={item.label} className={item.done ? 'is-done' : undefined}>
                <span aria-hidden="true">{item.done ? '✓' : '○'}</span> {item.label}
              </li>
            ))}
          </ul>
          <div className="lesson-actions">
            <button
              type="button"
              className={`btn ${done ? 'btn-done' : 'btn-primary'}`}
              disabled={!canComplete}
              onClick={() => toggleComplete(lesson.id)}
            >
              {done ? '✓ Lesson complete — undo' : 'Mark lesson complete'}
            </button>
            {next ? (
              <>
                <button type="button" className="btn btn-ghost" disabled={!canComplete} onClick={finishAndContinue}>
                  Complete & continue →
                </button>
                {!canComplete ? (
                  <a className="btn btn-ghost" href={lessonHref(next.id)}>
                    Skip for now
                  </a>
                ) : null}
              </>
            ) : (
              <a className="btn btn-ghost" href="#/roadmap">
                Finish on the roadmap →
              </a>
            )}
          </div>
          {!canComplete ? (
            <p className="exercise-attempt-note">
              A lesson counts as complete once you have done the quiz and tried the exercise. Skipping leaves it
              open so you can come back.
            </p>
          ) : null}
        </section>
        ) : null}

        {showRest ? (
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
        ) : null}
      </article>
    </div>
    </LessonCodeProvider>
  );
}
