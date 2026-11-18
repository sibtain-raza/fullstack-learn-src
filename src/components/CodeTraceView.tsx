import { useEffect, useState } from 'react';
import type { CodeTrace } from '../content/trace-types';

const STEP_MS = 1300;

/** Steps through a small program that was really run: the current line is lit and the variables change beside it. */
export function CodeTraceView({ trace }: { trace: CodeTrace }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = trace.steps.length - 1;
  const current = trace.steps[step];
  const note = trace.notes[String(current.line)];
  const finished = step === last;

  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStep((value) => value + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  const names = Object.keys(current.vars);

  return (
    <section className="code-trace" aria-label={`Step through: ${trace.title}`}>
      <p className="eyebrow">Watch the logic run</p>
      <h2 className="code-trace-title">{trace.title}</h2>
      <p className="code-trace-intro">{trace.intro}</p>

      <div className="code-trace-grid">
        <ol className="trace-code" aria-label="Code">
          {trace.code.map((text, index) => {
            const number = index + 1;
            const active = number === current.line;
            return (
              <li key={number} className={active ? 'is-current' : undefined} aria-current={active ? 'step' : undefined}>
                <span className="trace-no">{active ? '▶' : number}</span>
                <code>{text || ' '}</code>
              </li>
            );
          })}
        </ol>

        <div className="trace-vars" aria-live="polite">
          <p className="trace-vars-head">Variables</p>
          <dl>
            {names.map((name) => {
              const changed = current.changed.includes(name);
              return (
                <div key={name} className={`trace-var${changed ? ' is-changed' : ''}`}>
                  <dt>{name}</dt>
                  <dd key={changed ? `${step}-${name}` : name}>{current.vars[name]}</dd>
                </div>
              );
            })}
          </dl>
          {finished ? (
            <p className="trace-result" key="result">
              <span>returns</span> <code>{trace.result}</code>
            </p>
          ) : null}
        </div>
      </div>

      <p className="trace-note" aria-live="polite">
        <strong>
          Step {step + 1} of {trace.steps.length}.
        </strong>{' '}
        {note}
      </p>

      <div className="trace-bar" aria-hidden="true">
        <span style={{ width: `${((step + 1) / trace.steps.length) * 100}%` }} />
      </div>

      <div className="exercise-actions">
        <button
          type="button"
          className="btn btn-ghost btn-small"
          disabled={step === 0}
          onClick={() => {
            setPlaying(false);
            setStep(step - 1);
          }}
        >
          ← Back
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          disabled={finished}
          onClick={() => {
            setPlaying(false);
            setStep(step + 1);
          }}
        >
          Next →
        </button>
        <button
          type="button"
          className="btn btn-primary btn-small diagram-play"
          aria-pressed={playing}
          onClick={() => {
            if (!playing && finished) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? '❚❚ Pause' : finished ? '↺ Replay' : '▶ Play'}
        </button>
      </div>
      <p className="trace-call">
        Traced call: <code>{trace.call.replace(/\s+/g, ' ')}</code>
      </p>
    </section>
  );
}
