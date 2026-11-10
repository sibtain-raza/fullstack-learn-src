import { useState, type ReactNode } from 'react';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';

const MIN_SKETCH = 15;

/** Keeps a worked design folded away until the learner has sketched their own. */
export function DesignFirst({
  lessonId,
  prompt,
  children,
}: {
  lessonId: string;
  prompt: string;
  children: ReactNode;
}) {
  const { getAttempt, saveAttempt } = useProgress();
  const saved = getAttempt(lessonId, 'design');
  const [draft, setDraft] = useState(saved ?? '');
  const [open, setOpen] = useState(Boolean(saved));
  const ready = draft.trim().length >= MIN_SKETCH;

  return (
    <>
      <section className="exercise design-first" aria-labelledby="design-first-title">
        <div className="exercise-head">
          <h3 id="design-first-title">Design it yourself first</h3>
        </div>
        <p className="exercise-prompt">
          <RichText text={prompt} />
        </p>
        <label className="exercise-attempt">
          <span>Your sketch: requirements, rough numbers, the main parts and the hardest problem</span>
          <textarea
            value={draft}
            rows={Math.min(16, Math.max(6, draft.split('\n').length + 1))}
            spellCheck={false}
            placeholder="Ten minutes is enough. Being wrong here is what makes the worked design stick."
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => ready && saveAttempt(lessonId, 'design', draft)}
          />
        </label>
        <div className="exercise-actions">
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={!ready && !saved}
            aria-expanded={open}
            onClick={() => {
              if (ready) saveAttempt(lessonId, 'design', draft);
              setOpen((value) => !value);
            }}
          >
            {open ? 'Hide the worked design' : 'Compare with the worked design'}
          </button>
          {!ready && !saved ? (
            <span className="exercise-attempt-note">Write your own sketch to unlock the worked design.</span>
          ) : null}
        </div>
      </section>
      {open ? children : null}
    </>
  );
}
