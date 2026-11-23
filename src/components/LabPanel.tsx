import { useState } from 'react';
import type { Lab } from '../content/types';
import { cleanCode, labCode } from '../lib/labCode';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';
import { CodeBlock } from './CodeBlock';

/** The runnable lab for a lesson: what to run, what to do, and where to enter the completion code. */
export function LabPanel({ lessonId, lab }: { lessonId: string; lab: Lab }) {
  const { isLabDone, markLab } = useProgress();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const done = isLabDone(lessonId);
  const folder = lessonId.replace(/-/g, '_');
  const isBuild = lab.module === 'frontend' || lab.module === 'ai' || lab.module === 'market' || lab.module === 'go';   // build-it labs have no ./lab runner

  async function check() {
    const expected = await labCode(lessonId);
    const entered = cleanCode(code);
    if (entered.length !== 6) {
      setMessage('The code is six characters, printed by ./lab when every test passes.');
      return;
    }
    if (expected && entered !== expected) {
      setMessage('That is not the code for this lab. Check you ran the lab for this lesson.');
      return;
    }
    setMessage('');
    markLab(lessonId);
  }

  return (
    <section className="exercises" aria-labelledby="lab-heading">
      <div className="quiz-head">
        <div>
          <p className="eyebrow">{isBuild ? 'Build it' : 'Run it'}</p>
          <h2 id="lab-heading">{isBuild ? 'Build' : 'Lab'}</h2>
        </div>
        <span className="quiz-score">about {lab.minutes ?? 25} min</span>
      </div>
      <div className={`exercise${done ? ' is-done' : ''}`}>
        <div className="exercise-head">
          <h3>{isBuild ? 'Build it, then check it' : 'Make the tests pass'}</h3>
          {done ? <span className="pill pill-done">{isBuild ? '✓ Built' : '✓ Passed'}</span> : null}
        </div>
        <p className="exercise-prompt">
          <RichText text={lab.goal} />
        </p>
        {isBuild ? null : (
        <CodeBlock
          sample={{
            lang: 'bash',
            file: 'in jvm-path-labs',
            code: `./lab ${lessonId}            # run this lesson's tests\n# code:  ${lab.module}/src/main/java/labs/${folder}/\n# tests: ${lab.module}/src/test/java/labs/${folder}/`,
          }}
        />
        )}
        {lab.needs === 'docker-floci' ? (
          <p className="lab-needs">
            <strong>Needs Docker and the Floci AWS emulator.</strong> Start them first (see the first AWS lesson):{' '}
            <code>colima start</code> then <code>docker start floci</code>. The tests tell you if the emulator is not reachable.
          </p>
        ) : null}
        <ol className="lab-steps">
          {lab.steps.map((step) => (
            <li key={step}>
              <RichText text={step} />
            </li>
          ))}
        </ol>
        {done ? (
          <p className="exercise-attempt-note">
            {isBuild ? 'Build done.' : 'Lab passed.'} Its exercise will come back in your review to redo from memory.
          </p>
        ) : isBuild ? (
          <div className="lab-code">
            <p>When every step above works in your own browser, mark it done. Be honest: this is for you.</p>
            <button type="button" className="btn btn-primary btn-small" onClick={() => markLab(lessonId)}>
              Mark build done
            </button>
          </div>
        ) : (
          <div className="lab-code">
            <label htmlFor={`lab-code-${lessonId}`}>Completion code</label>
            <input
              id={`lab-code-${lessonId}`}
              value={code}
              maxLength={12}
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. 3FA91C"
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void check();
              }}
            />
            <button type="button" className="btn btn-primary btn-small" onClick={() => void check()}>
              Mark lab passed
            </button>
            {message ? <p className="lab-message" role="alert">{message}</p> : null}
          </div>
        )}
      </div>
    </section>
  );
}
