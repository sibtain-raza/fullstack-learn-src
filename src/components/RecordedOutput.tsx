import { useEffect, useState } from 'react';

const LINE_MS = 280;

export interface Recording {
  /** Everything the program printed. */
  output: string;
  /** Shown once the lines have all appeared, for example where and how it was recorded. */
  heading: string;
  /** The command that produces it. */
  command: string;
  /** Sentence in front of the command in the footnote. */
  note: string;
}

/** Output captured from a real run when the lesson was built. The lines appear one by one, as they would in a terminal. */
export function RecordedOutput({ run, onClear }: { run: Recording; onClear: () => void }) {
  const lines = run.output.split('\n');
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(still ? lines.length : 0);

  useEffect(() => {
    if (shown >= lines.length) return;
    const timer = window.setTimeout(() => setShown((value) => value + 1), LINE_MS);
    return () => window.clearTimeout(timer);
  }, [shown, lines.length]);

  const done = shown >= lines.length;
  return (
    <div className={`code-output is-recorded${done ? ' is-ok' : ' is-busy'}`} role="status" aria-live="polite">
      <div className="code-output-head">
        <span>{done ? run.heading : 'Running…'}</span>
        <button type="button" className="copy-btn" onClick={onClear}>
          Clear
        </button>
      </div>
      <pre>{lines.slice(0, shown).join('\n')}</pre>
      {done ? (
        <p className="recorded-note">
          Captured when this lesson was built, not run live in your browser. {run.note} <code>{run.command}</code>
        </p>
      ) : null}
    </div>
  );
}
