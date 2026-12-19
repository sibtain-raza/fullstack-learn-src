import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type RecentDay, type TodayRow } from '../api';
import { ProgressRing } from '../components/ProgressRing';
import { celebrate } from '../feedback';
import { addDays, followToday, formatLong, localToday } from '../dates';
import { createSaveQueue, type SaveQueue } from '../saveQueue';
import { INSTALL_HINT_KEY, isStandalone, shouldShowInstallHint } from '../install';

export function Today() {
  const [date, setDate] = useState(localToday);
  const [today, setToday] = useState(localToday);
  const [rows, setRows] = useState<TodayRow[] | null>(null);
  const [error, setError] = useState('');
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [justDone, setJustDone] = useState<number | null>(null);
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
    const nowDone = row.habit.kind === 'check' ? value >= 1 : value >= row.habit.target;
    if (nowDone && !row.done) {
      celebrate();
      setJustDone(id);
      window.setTimeout(() => setJustDone((j) => (j === id ? null : j)), 450);
    }
    setError('');
    setRows((rs) =>
      rs?.map((r) =>
        r.habit.id === id
          ? { ...r, value, note, done: nowDone, recent: r.recent.map((d) => (d.date === date ? { ...d, done: nowDone } : d)) }
          : r,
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
        <section className={`summary card${doneCount === scheduled.length ? ' all-done' : ''}`} aria-live="polite">
          <ProgressRing done={doneCount} total={scheduled.length} />
          <div>
            {doneCount === scheduled.length ? (
              <>
                <p className="summary-title">All done for {date === today ? 'today' : 'this day'} 🎉</p>
                <p className="muted">Every scheduled habit is ticked off.</p>
              </>
            ) : (
              <>
                <p className="summary-title">{doneCount} of {scheduled.length} done</p>
                <p className="muted">{scheduled.length - doneCount} to go{date === today ? ' today' : ''}.</p>
              </>
            )}
          </div>
        </section>
      )}

      <ul className="habit-list">
        {scheduled.map((row) => (
          <HabitRow key={row.habit.id} row={row} onSave={save} pop={justDone === row.habit.id} noteOpen={noteFor === row.habit.id}
            onToggleNote={() => setNoteFor(noteFor === row.habit.id ? null : row.habit.id)} />
        ))}
      </ul>

      {other.length > 0 && (
        <details className="unscheduled">
          <summary>Not scheduled today ({other.length})</summary>
          <ul className="habit-list">
            {other.map((row) => (
              <HabitRow key={row.habit.id} row={row} onSave={save} pop={justDone === row.habit.id} noteOpen={noteFor === row.habit.id}
                onToggleNote={() => setNoteFor(noteFor === row.habit.id ? null : row.habit.id)} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function HabitRow({ row, onSave, pop, noteOpen, onToggleNote }: {
  row: TodayRow;
  pop: boolean;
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
    <li className={`habit-row${done ? ' done' : ''}${pop ? ' pop' : ''}`} style={style}>
      <div className="habit-main">
        {isCount ? (
          <div className="habit-tap static">
            <span className="check" aria-hidden="true">{done ? '✓' : ''}</span>
            <HabitLabel row={row} />
          </div>
        ) : (
          <button className="habit-tap" aria-pressed={done} onClick={() => onSave(row, done ? 0 : 1)}>
            <span className="check" aria-hidden="true">{done ? '✓' : ''}</span>
            <HabitLabel row={row} />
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

function HabitLabel({ row }: { row: TodayRow }) {
  return (
    <>
      <span className="emoji" aria-hidden="true">{row.habit.emoji || '•'}</span>
      <span className="label">
        <span className="name">{row.habit.name}</span>
        <Dots days={row.recent} weekly={row.habit.schedule.type === 'weekly'} />
      </span>
    </>
  );
}

/**
 * The last 7 days: filled = done, ring = due and missed, faint = not due. A weekly habit has no
 * fixed days, so a day without it is not a miss.
 */
function Dots({ days, weekly }: { days: RecentDay[]; weekly: boolean }) {
  const done = days.filter((d) => d.done).length;
  return (
    <span className="dots" role="img" aria-label={`Last 7 days: ${done} done`}>
      {days.map((d, i) => (
        <span key={d.date} className={`dot${d.done ? ' on' : d.scheduled && !weekly ? ' missed' : ' off'}${i === days.length - 1 ? ' now' : ''}`} />
      ))}
    </span>
  );
}
