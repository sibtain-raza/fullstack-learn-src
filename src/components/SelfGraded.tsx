import { useState, type ReactNode } from 'react';
import { useProgress } from '../lib/progress';

/**
 * A prompt you answer from memory, then grade yourself. The grade feeds the same
 * spaced-repetition schedule as the quiz questions.
 */
export function SelfGraded({
  reviewKey,
  label,
  prompt,
  answer,
  source,
  rows = 3,
  onGraded,
}: {
  reviewKey: string;
  label: string;
  prompt: ReactNode;
  answer: ReactNode;
  source?: ReactNode;
  rows?: number;
  onGraded?: (correct: boolean) => void;
}) {
  const { recordReview } = useProgress();
  const [draft, setDraft] = useState('');
  const [shown, setShown] = useState(false);
  const [grade, setGrade] = useState<boolean | undefined>();

  function mark(correct: boolean) {
    if (grade !== undefined) return;
    setGrade(correct);
    recordReview(reviewKey, correct);
    onGraded?.(correct);
  }

  return (
    <div className="quiz-question recall-card">
      <span className="quiz-kind">{label}</span>
      <p className="quiz-prompt">
        <span>{prompt}</span>
      </p>
      {source ? <p className="study-source">{source}</p> : null}
      <label className="exercise-attempt">
        <span className="sr-only">Your answer from memory</span>
        <textarea
          value={draft}
          rows={rows}
          spellCheck={false}
          placeholder="Answer from memory before you look. A sentence or two is enough."
          onChange={(event) => setDraft(event.target.value)}
          disabled={shown}
        />
      </label>
      {shown ? (
        <>
          <div className="recall-answer">{answer}</div>
          {grade === undefined ? (
            <div className="exercise-actions">
              <span className="recall-ask">How close were you?</span>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => mark(false)}>
                Missed it
              </button>
              <button type="button" className="btn btn-primary btn-small" onClick={() => mark(true)}>
                Got it
              </button>
            </div>
          ) : (
            <p className={`quiz-explain${grade ? ' is-good' : ' is-bad'}`}>
              <strong>{grade ? 'Scheduled further out.' : 'Back tomorrow.'}</strong>{' '}
              {grade ? 'It returns at a longer interval.' : 'Reread the section it came from, then try again.'}
            </p>
          )}
        </>
      ) : (
        <div className="exercise-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setShown(true)}>
            Show the answer
          </button>
        </div>
      )}
    </div>
  );
}
