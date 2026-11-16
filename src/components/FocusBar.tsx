import { useEffect } from 'react';
import { BREAK_MINUTES, FOCUS_LENGTHS, focusActions, useFocus } from '../lib/focus';
import { usePath } from '../lib/path';

function format(ms: number) {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Sticky bar for focus mode: where you are in the lesson, a countdown with Start, and a way out. */
export function FocusBar({ step, total, onExit }: { step: number; total: number; onExit: () => void }) {
  const focus = useFocus();
  const { info } = usePath();
  const ticking = focus.status === 'running' || focus.status === 'break';

  // Show the countdown in the tab title while it runs, otherwise the normal title for this path.
  useEffect(() => {
    document.title = ticking ? `${format(focus.remainingMs)} · ${focus.status === 'break' ? 'Break' : 'Focus'}` : info.pageTitle;
    return () => {
      document.title = info.pageTitle;
    };
  }, [ticking, focus.remainingMs, focus.status, info.pageTitle]);

  const reading = step < total;
  const percent = Math.min(100, Math.round((step / total) * 100));
  const label = reading ? `Section ${step + 1} of ${total}` : 'Practice and quiz';

  return (
    <>
      <div className="focus-bar" role="region" aria-label="Focus mode">
        <div className="focus-progress">
          <span className="focus-step">{label}</span>
          <span className="project-bar" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </span>
        </div>

        <div className="focus-timer">
          {focus.status === 'break' ? <span className="pill">Break</span> : null}
          <span className="focus-clock" role="timer" aria-label={`${focus.status === 'break' ? 'Break' : 'Focus'} time left`}>
            {format(focus.remainingMs)}
          </span>
          {focus.status === 'idle' || focus.status === 'paused' ? (
            <button type="button" className="btn btn-primary btn-small" onClick={focusActions.start}>
              {focus.status === 'paused' ? 'Resume' : 'Start'}
            </button>
          ) : null}
          {focus.status === 'running' ? (
            <button type="button" className="btn btn-ghost btn-small" onClick={focusActions.pause}>
              Pause
            </button>
          ) : null}
          {focus.status === 'break' ? (
            <button type="button" className="btn btn-ghost btn-small" onClick={focusActions.reset}>
              Skip break
            </button>
          ) : null}
          {focus.status === 'paused' || focus.status === 'running' ? (
            <button type="button" className="btn btn-ghost btn-small" onClick={focusActions.reset}>
              Reset
            </button>
          ) : null}
          {focus.status === 'idle' ? (
            <label className="focus-length">
              <span className="sr-only">Focus length in minutes</span>
              <select value={focus.minutes} onChange={(event) => focusActions.setMinutes(Number(event.target.value))}>
                {FOCUS_LENGTHS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} min
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <button type="button" className="btn btn-ghost btn-small" onClick={onExit}>
          Exit focus
        </button>
      </div>

      {focus.status === 'done' ? (
        <div className="focus-alert" role="alert">
          <strong>Focus session done.</strong> A short break helps you keep what you just read.
          <div className="focus-alert-actions">
            <button type="button" className="btn btn-primary btn-small" onClick={focusActions.startBreak}>
              Take a {BREAK_MINUTES} minute break
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => focusActions.extend(5)}>
              Keep going +5 min
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={focusActions.reset}>
              Stop
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
