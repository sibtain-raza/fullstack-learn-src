import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { useState } from 'react';
import type { Exercise } from '../content/types';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';
import { CodeBlock } from './CodeBlock';

const MIN_ATTEMPT = 15;

function ExerciseCard({
  lessonId,
  index,
  exercise,
}: {
  lessonId: string;
  index: number;
  exercise: Exercise;
}) {
  const { isExerciseDone, toggleExercise, getAttempt, saveAttempt } = useProgress();
  const [hintsShown, setHintsShown] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const done = isExerciseDone(lessonId, index);
  const saved = getAttempt(lessonId, index);
  const [draft, setDraft] = useState(saved ?? exercise.starter?.code ?? '');
  const starter = exercise.starter?.code.trim() ?? '';
  const written = draft.trim().length >= MIN_ATTEMPT && draft.trim() !== starter;
  const unlocked = written || Boolean(saved);
  const hasMoreHints = hintsShown < exercise.hints.length;

  return (
    <div className={`exercise${done ? ' is-done' : ''}`}>
      <div className="exercise-head">
        <span className="exercise-number">{String(index + 1).padStart(2, '0')}</span>
        <h3>{exercise.title}</h3>
        {done ? <span className="pill pill-done">✓ Solved</span> : null}
      </div>

      <p className="exercise-prompt">
        <RichText text={exercise.prompt} />
      </p>

      {exercise.starter ? <CodeBlock sample={exercise.starter} /> : null}

      <label className="exercise-attempt">
        <span>Your attempt — write it before you look at hints or the solution</span>
        <textarea
          value={draft}
          rows={Math.min(14, Math.max(5, draft.split('\n').length + 1))}
          spellCheck={false}
          placeholder="Write your answer, or at least your plan, in your own words or code."
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => written && saveAttempt(lessonId, index, draft)}
        />
        <span className="exercise-attempt-note">
          {unlocked
            ? 'Saved on this device. Hints and the solution are unlocked.'
            : `Write at least ${MIN_ATTEMPT} characters of your own to unlock hints and the solution.`}
        </span>
      </label>

      {hintsShown > 0 ? (
        <ol className="exercise-hints">
          {exercise.hints.slice(0, hintsShown).map((hint) => (
            <li key={hint}>
              <RichText text={hint} />
            </li>
          ))}
        </ol>
      ) : null}

      <div className="exercise-actions">
        {hasMoreHints ? (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={!unlocked}
            onClick={() => {
              if (written) saveAttempt(lessonId, index, draft);
              setHintsShown((count) => count + 1);
            }}
          >
            Show hint {hintsShown + 1} of {exercise.hints.length}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-ghost btn-small"
          disabled={!unlocked}
          onClick={() => {
            if (written) saveAttempt(lessonId, index, draft);
            setShowSolution((value) => !value);
          }}
          aria-expanded={showSolution}
        >
          {showSolution ? 'Hide solution' : 'Reveal solution'}
        </button>
        <span className="exercise-check">
          <CheckboxInput label="I solved it" value={done} onChange={() => toggleExercise(lessonId, index)} />
        </span>
      </div>

      {showSolution ? (
        <div className="exercise-solution">
          <p className="exercise-compare">Compare with your attempt above, and note what differs.</p>
          {exercise.solution.map((sample) => (
            <CodeBlock sample={sample} key={`${sample.file}-${sample.code.slice(0, 24)}`} />
          ))}
          {exercise.explanation ? (
            <p className="exercise-explanation">
              <RichText text={exercise.explanation} />
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function Exercises({ lessonId, exercises }: { lessonId: string; exercises: Exercise[] }) {
  const { isExerciseDone } = useProgress();
  const solved = exercises.filter((_, index) => isExerciseDone(lessonId, index)).length;

  return (
    <section className="exercises" aria-labelledby="exercises-heading">
      <div className="quiz-head">
        <div>
          <p className="eyebrow">Hands-on</p>
          <h2 id="exercises-heading">Practice</h2>
        </div>
        <span className="quiz-score">
          {solved}/{exercises.length} solved
        </span>
      </div>
      {exercises.map((exercise, index) => (
        <ExerciseCard key={exercise.title} lessonId={lessonId} index={index} exercise={exercise} />
      ))}
    </section>
  );
}
