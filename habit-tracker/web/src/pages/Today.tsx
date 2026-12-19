import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type TodayRow } from '../api';
import { addDays, formatLong, localToday } from '../dates';

export function Today() {
  const [date, setDate] = useState(localToday);
  const [rows, setRows] = useState<TodayRow[] | null>(null);
  const [error, setError] = useState('');
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const today = localToday();
  const latest = useRef(date);

  const load = useCallback(async (d: string) => {
    latest.current = d;
    try {
      const data = await api.today(d);
      if (latest.current === d) setRows(data);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load(date);
  }, [date, load]);

  // Coming back to the tab on a new day should show the new day.
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') load(latest.current);
    };
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [load]);

  async function save(row: TodayRow, value: number, note = row.note) {
    value = Math.max(0, Math.min(10000, value));
    const before = rows;
    setError('');
    setRows((rs) => rs?.map((r) => (r.habit.id === row.habit.id ? { ...r, value, note, done: value >= r.habit.target } : r)) ?? rs);
    try {
      await api.putEntry(row.habit.id, date, value, note);
      load(date); // refresh streaks
    } catch (e) {
      setRows(before);
      setError(`Couldn't save "${row.habit.name}": ${(e as Error).message}`);
    }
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
          <span className="count" aria-label={`${value} of ${habit.target} ${habit.unit}`}>
            <strong>{value}</strong>/{habit.target} {habit.unit}
          </span>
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
