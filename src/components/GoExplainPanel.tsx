import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { goExplanations } from '../content/goExplain';
import { goGuide } from '../content/goGuide';
import { closeGoPanel, useGoPanel } from '../lib/goPanel';

/** A panel that slides in beside the lesson and explains why the code in one block is written the way it is. */
export function GoExplainPanel() {
  const open = useGoPanel();
  const explanation = open ? goExplanations[open.key] : undefined;
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeGoPanel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open]);

  // On a wide screen the lesson moves over to make room, so the panel never hides the code it explains.
  useEffect(() => {
    document.body.classList.toggle('has-go-panel', Boolean(open));
    return () => document.body.classList.remove('has-go-panel');
  }, [open]);

  // A panel belongs to the page it was opened on.
  useEffect(() => {
    window.addEventListener('hashchange', closeGoPanel);
    return () => window.removeEventListener('hashchange', closeGoPanel);
  }, []);

  if (!open || !explanation) return null;

  return createPortal(
    <aside className="go-panel" role="complementary" aria-label={`Why we use this: ${open.file}`}>
      <header className="go-panel-head">
        <div>
          <p className="eyebrow">Go, explained</p>
          <h2>Why we use this</h2>
          <p className="go-panel-file">{open.file}</p>
        </div>
        <button type="button" ref={closeButton} className="go-panel-close" onClick={closeGoPanel} aria-label="Close the explanation">
          ×
        </button>
      </header>
      <ol className="go-points">
        {explanation.points.map((point, index) => {
          const topic = point.guide ? goGuide.find((item) => item.id === point.guide) : undefined;
          return (
            <li className="go-point" key={index}>
              <pre className="go-snippet">
                <code>{point.snippet}</code>
              </pre>
              <p className="go-why">{point.why}</p>
              {topic ? (
                <a className="go-more" href={`#/go-guide/${topic.id}`} onClick={closeGoPanel}>
                  Go guide: {topic.title} →
                </a>
              ) : null}
            </li>
          );
        })}
      </ol>
      <footer className="go-panel-foot">
        <a href="#/go-guide" onClick={closeGoPanel}>
          Open the whole Go guide →
        </a>
      </footer>
    </aside>,
    document.body,
  );
}
