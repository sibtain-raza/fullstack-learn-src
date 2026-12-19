import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type TodayRow } from '../api';
import { addDays, followToday, formatLong, localToday } from '../dates';
import { createSaveQueue, type SaveQueue } from '../saveQueue';
import { INSTALL_HINT_KEY, isStandalone, shouldShowInstallHint } from '../install';

export function Today() {
  const [date, setDate] = useState(localToday);
  const [today, setToday] = useState(localToday);
  const [rows, setRows] = useState<TodayRow[] | null>(null);
  const [error, setError] = useState('');
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [installHint, setInstallHint] = useState(() =>
    shouldShowInstallHint(navigator.userAgent, isStandalone(), localStorage.getItem(INSTALL_HINT_KEY) === '1'),
  );
  const latest = useRef(date);
  const todayRef = useRef(today);

  const queue = useRef<SaveQueue | null>(null);
  const load = useCallback(async (d: string) => {
    latest.current = d;
    const gen = queue.current?.generation() ?? 0;
    try {
      const data = await api.today(d);
      // Drop the answer if the day changed or a save happened since this load began:
      // it would overwrite a newer optimistic value with an older one.
      const q = queue.current;
      if (latest.current === d && (!q || (!q.busy() && q.generation() === gen))) {
        setRows(data);
        setError('');
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  if (!queue.current) {
    queue.current = createSaveQueue((failed) => {
      if (failed.length) setError((failed[0] as Error).message);
      load(latest.current); // fresh streaks, and the server's truth for anything that failed
    });
  }

  useEffect(() => {
    load(date);
  }, [date, load]);

  // When the clock passes midnight (or the phone wakes on a new day), someone looking at
  // "today" moves on to the new today, so a tap never lands on yesterday by accident.
  useEffect(() => {
    const check = () => {
      const now = localToday();
      if (now === todayRef.current) {
        if (document.visibilityState === 'visible') load(latest.current);
        return;
      }
      const prev = todayRef.current;
      todayRef.current = now;
      setToday(now);
      setDate((viewing) => followToday(viewing, prev, now));
    };
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = window.setInterval(() => {
      if (localToday() !== todayRef.current) check();
    }, 30_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(timer);
    };
  }, [load]);

  function save(row: TodayRow, value: number, note = row.note) {
    value = Math.max(0, Math.min(10000, Math.round(value)));
    const id = row.habit.id;
    setError('');
    setRows((rs) =>
      rs?.map((r) =>
        r.habit.id === id ? { ...r, value, note, done: r.habit.kind === 'check' ? value >= 1 : value >= r.habit.target } : r,
      ) ?? rs,
    );
    const day = date;
    queue.current!.run(id, async () => {
      try {
        await api.putEntry(id, day, value, note);
      } catch (e) {
        throw new Error(`Couldn't save "${row.habit.name}": ${(e as Error).message}`);
      }
    });
  }

  const scheduled = rows?.filter((r) => r.scheduled) ?? [];
  const other = rows?.filter((r) => !r.scheduled) ?? [];
  const doneCount = scheduled.filter((r) => r.done).length;

  return (
    <>
      <header className="day-head">
        <button className="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <div>
          <h1>{date === today ? 'Today' : formatLong(date)}</h1>
          <p className="muted">
            {date === today ? formatLong(date) : <button className="link" onClick={() => setDate(today)}>Back to today</button>}
          </p>
        </div>
        <button className="icon" aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}>›</button>
      </header>

      {installHint && (
        <div className="card hint" role="note">
          <p><strong>Add to Home Screen</strong> so your data stays safe: tap Share, then “Add to Home Screen”.
            Safari may clear data for sites you haven't opened in a week.</p>
          <button className="small" onClick={() => { localStorage.setItem(INSTALL_HINT_KEY, '1'); setInstallHint(false); }}>Got it</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {rows === null && !error && <p className="muted">Loading…</p>}

      {rows && rows.length === 0 && (
        <div className="empty card">
          <p>No habits yet.</p>
          <a className="button primary" href="#/habits">Add your first habit</a>
        </div>
      )}

      {scheduled.length > 0 && (
        <p className="progress-line" aria-live="polite">
          {doneCount} of {scheduled.length} done
          <span className="bar"><span style={{ width: `${(100 * doneCount) / scheduled.length}%` }} /></span>
        </p>
      )}

      <ul className="habit-list">
        {scheduled.map((row) => (
          <HabitRow key={row.habit.id} row={row} onSave={save} noteOpen={noteFor === row.habit.id}
            onToggleNote={() => setNoteFor(noteFor === row.habit.id ? null : row.habit.id)} />
        ))}
      </ul>

      {other.length > 0 && (
        <details className="unscheduled">
          <summary>Not scheduled today ({other.length})</summary>
          <ul className="habit-list">
            {other.map((row) => (
              <HabitRow key={row.habit.id} row={row} onSave={save} noteOpen={noteFor === row.habit.id}
                onToggleNote={() => setNoteFor(noteFor === row.habit.id ? null : row.habit.id)} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function HabitRow({ row, onSave, noteOpen, onToggleNote }: {
  row: TodayRow;
  onSave: (row: TodayRow, value: number, note?: string) => void;
  noteOpen: boolean;
  onToggleNote: () => void;
}) {
  const { habit, value, done, streak } = row;
  const [note, setNote] = useState(row.note);
  useEffect(() => setNote(row.note), [row.note]);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const style = { '--habit': habit.color || 'var(--accent)' } as React.CSSProperties;
  const isCount = habit.kind === 'count';

  return (
    <li className={`habit-row${done ? ' done' : ''}`} style={style}>
      <div className="habit-main">
        {isCount ? (
          <div className="habit-tap static">
            <span className="emoji" aria-hidden="true">{habit.emoji || '•'}</span>
            <span className="name">{habit.name}</span>
          </div>
        ) : (
          <button className="habit-tap" aria-pressed={done} onClick={() => onSave(row, done ? 0 : 1)}>
            <span className="check" aria-hidden="true">{done ? '✓' : ''}</span>
            <span className="emoji" aria-hidden="true">{habit.emoji || '•'}</span>
            <span className="name">{habit.name}</span>
          </button>
        )}
        {streak > 0 && <span className="streak" title={`${streak} in a row`}>🔥{streak}</span>}
        <button className="icon small" aria-label={`Note for ${habit.name}`} aria-expanded={noteOpen} onClick={onToggleNote}>
          {row.note ? '📝' : '✎'}
        </button>
      </div>
      {isCount && (
        <div className="counter">
          <button className="icon" aria-label={`One less ${habit.unit || ''}`} disabled={value <= 0} onClick={() => onSave(row, value - 1)}>−</button>
          {typing ? (
            <form className="count-edit" onSubmit={(e) => {
              e.preventDefault();
              const n = Number(typed);
              if (typed.trim() !== '' && Number.isFinite(n)) onSave(row, n);
              setTyping(false);
            }}>
              <input type="number" inputMode="numeric" min={0} max={10000} autoFocus value={typed}
                aria-label={`${habit.name} amount`} onChange={(e) => setTyped(e.target.value)} onBlur={() => setTyping(false)} />
              <button className="primary small" onMouseDown={(e) => e.preventDefault()}>Set</button>
            </form>
          ) : (
            <button className="count" title="Tap to type an amount" aria-label={`${value} of ${habit.target} ${habit.unit}. Tap to type an amount`}
              onClick={() => { setTyped(String(value)); setTyping(true); }}>
              <strong>{value}</strong>/{habit.target} {habit.unit}
            </button>
          )}
          <button className="icon" aria-label={`One more ${habit.unit || ''}`} onClick={() => onSave(row, value + 1)}>+</button>
          <span className="bar"><span style={{ width: `${Math.min(100, (100 * value) / habit.target)}%` }} /></span>
        </div>
      )}
      {noteOpen && (
        <form className="note" onSubmit={(e) => { e.preventDefault(); onSave(row, value, note.trim()); onToggleNote(); }}>
          <input maxLength={280} placeholder="A short note, e.g. “travelling”" value={note} autoFocus
            onChange={(e) => setNote(e.target.value)} />
          <button className="primary small">Save</button>
        </form>
      )}
    </li>
  );
}
