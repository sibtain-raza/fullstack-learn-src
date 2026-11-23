import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { findLesson, neighbours, pathTracks } from '../content';
import { Sidebar } from '../components/Sidebar';
import { RichText } from '../lib/RichText';
import { useCollapse } from '../lib/collapse';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref, navigate } from '../lib/router';

type Run = { state: 'idle' | 'busy' | 'ok' | 'fail'; text: string };

/** One page of the Go tour: a few sentences, a program you can change and run, and a small task. */
export function TourPage({ id }: { id: string }) {
  const found = findLesson(id);
  const { path, setPath } = usePath();
  const sidebar = useCollapse('jvm-path:sidebar');
  const { isComplete, markComplete, visit } = useProgress();
  const tour = found?.lesson.tour;
  const [code, setCode] = useState(tour?.code ?? '');
  const [run, setRun] = useState<Run>({ state: 'idle', text: '' });
  const request = useRef(0);

  useEffect(() => {
    if (found) visit(id);
    setCode(found?.lesson.tour?.code ?? '');
    setRun({ state: 'idle', text: '' });
    request.current += 1;
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageOf = found?.track.path;
  useEffect(() => {
    if (pageOf && pageOf !== path) setPath(pageOf);
  }, [pageOf, path, setPath]);

  if (!found || !tour) return null;
  const { lesson, track, index } = found;
  const { previous, next } = neighbours(lesson.id);
  const runnable = tour.run !== false;

  async function execute() {
    const mine = ++request.current;
    setRun({ state: 'busy', text: 'Running…' });
    try {
      const response = await fetch('/api/go-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; errors?: string; output?: string; vet?: string } | null;
      if (mine !== request.current) return;
      if (!response.ok || !data) {
        setRun({ state: 'fail', text: data?.error ?? 'The code could not be run right now.' });
      } else if (data.errors) {
        setRun({ state: 'fail', text: data.errors });
      } else {
        setRun({ state: 'ok', text: (data.output || '(no output)') + (data.vet ? `\n\ngo vet:\n${data.vet}` : '') });
      }
    } catch {
      if (mine === request.current) setRun({ state: 'fail', text: 'The code could not be run right now. Check your connection.' });
    }
  }

  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (runnable) void execute();
    } else if (event.key === 'Tab' && !event.shiftKey) {
      // Keep the tab inside the editor; Escape then Tab leaves it.
      event.preventDefault();
      const el = event.currentTarget;
      const { selectionStart: from, selectionEnd: to } = el;
      const next = code.slice(0, from) + '\t' + code.slice(to);
      setCode(next);
      requestAnimationFrame(() => el.setSelectionRange(from + 1, from + 1));
    }
  }

  function goNext() {
    markComplete(lesson.id);
    if (next) navigate(lessonHref(next.id));
    else navigate('#/roadmap');
  }

  const lines = code.split('\n').length;

  return (
    <div className={`lesson-layout${sidebar.isOpen('sidebar') ? '' : ' is-sidebar-collapsed'}`}>
      <Sidebar currentId={lesson.id} collapsed={!sidebar.isOpen('sidebar')} onToggle={() => sidebar.toggle('sidebar')} />
      <article className="lesson-main tour-page">
        <div className="mobile-lesson-nav">
          <label htmlFor="lesson-jump">Jump to page</label>
          <select id="lesson-jump" value={lesson.id} onChange={(event) => navigate(lessonHref(event.target.value))}>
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

        <header className="lesson-header">
          <p className="eyebrow">
            {track.title} · {index + 1} / {track.lessons.length}
          </p>
          <h1 className="lesson-title">{lesson.title}</h1>
        </header>

        <div className="tour-text">
          {lesson.sections[0].paragraphs.map((paragraph) => (
            <p key={paragraph}>
              <RichText text={paragraph} />
            </p>
          ))}
        </div>

        {tour.task ? (
          <p className="tour-task">
            <strong>Try it:</strong> <RichText text={tour.task} />
          </p>
        ) : null}

        <section className="tour-editor" aria-label="Go program">
          <div className="tour-bar">
            <span className="tour-file">main.go{runnable ? '' : ' · read-only'}</span>
            <span className="tour-actions">
              {runnable ? (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => void execute()} disabled={run.state === 'busy'}>
                    {run.state === 'busy' ? 'Running…' : 'Run'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setCode(tour.code);
                      setRun({ state: 'idle', text: '' });
                    }}
                    disabled={code === tour.code && run.state === 'idle'}
                  >
                    Reset
                  </button>
                </>
              ) : null}
            </span>
          </div>
          <textarea
            className="tour-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={onKey}
            readOnly={!runnable}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={Math.min(Math.max(lines, 6), 32)}
            aria-label="Go source code"
          />
          {runnable ? (
            <pre className={`tour-output is-${run.state}`} aria-live="polite">
              {run.state === 'idle' ? 'Press Run (or Ctrl/Cmd + Enter) to see the output.' : run.text}
            </pre>
          ) : (
            <p className="tour-note">This program needs a database, a server or the test runner, so it cannot run here. Read it, then type it into your own project.</p>
          )}
        </section>

        <nav className="tour-nav" aria-label="Page navigation">
          {previous ? (
            <a className="btn btn-ghost" href={lessonHref(previous.id)}>
              ← {previous.title}
            </a>
          ) : (
            <span />
          )}
          <button type="button" className={`btn ${isComplete(lesson.id) ? 'btn-done' : 'btn-primary'}`} onClick={goNext}>
            {next ? 'Next →' : 'Finish'}
          </button>
        </nav>
      </article>
    </div>
  );
}
