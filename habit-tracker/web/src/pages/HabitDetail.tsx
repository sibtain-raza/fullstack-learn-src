import { useEffect, useState } from 'react';
import { api, type Habit, type Stats } from '../api';
import { Heatmap } from '../components/Heatmap';
import { WEEKDAYS, formatShort, localToday } from '../dates';
import { scheduleLabel } from '../habitRules';
import { trimHeatmap } from '../heatmap';
import { mostMissed } from '../insights';

const pct = (r: number) => `${Math.round(r * 100)}%`;

export function HabitDetail({ id }: { id: number }) {
  const [habit, setHabit] = useState<Habit | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setError('');
    Promise.all([api.habits(true), api.stats(id, localToday())]).then(
      ([hs, s]) => {
        if (!live) return;
        const h = hs.find((x) => x.id === id);
        if (!h) setError('This habit no longer exists.');
        setHabit(h ?? null);
        setStats(s);
      },
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (error) return (<><a href="#/habits">‹ Habits</a><p className="error" role="alert">{error}</p></>);
  if (!habit || !stats) return <p className="muted">Loading…</p>;

  const color = habit.color || 'var(--accent)';
  const maxMissed = Math.max(1, ...stats.missed_by_weekday);
  const unit = habit.schedule.type === 'weekly' ? 'weeks' : 'days';
  const cells = trimHeatmap(stats.heatmap, habit.start_date, localToday());
  const trimmed = cells.length < stats.heatmap.length;

  return (
    <div style={{ '--habit': color } as React.CSSProperties}>
      <nav className="detail-nav">
        <a href="#/habits">‹ Habits</a>
        <a href={`#/habits?edit=${habit.id}`}>Edit</a>
      </nav>
      <header className="detail-head">
        <span className="emoji big badge" aria-hidden="true">{habit.emoji || '•'}</span>
        <div>
          <h1>{habit.name}</h1>
          <p className="muted">
            {scheduleLabel(habit.schedule)}{habit.kind === 'count' ? ` · ${habit.target} ${habit.unit} a day` : ''} · since {formatShort(habit.start_date)}
            {habit.archived ? ' · archived' : ''}
          </p>
        </div>
      </header>

      <div className="tiles">
        <Tile label="Current streak" value={`${stats.current_streak}`} hint={unit} />
        <Tile label="Best streak" value={`${stats.best_streak}`} hint={unit} />
        <Tile label="Last 30 days" value={pct(stats.rate_30)} />
      </div>
      <p className="muted rates">Last 7 days {pct(stats.rate_7)} · Last 90 days {pct(stats.rate_90)}</p>

      <h2>{trimmed ? `Since ${formatShort(habit.start_date)}` : 'Last 12 months'}</h2>
      <Heatmap cells={cells} color={color} unit={habit.unit} />

      {habit.schedule.type !== 'weekly' && (
        <>
          <h2>Missed days by weekday <span className="muted small-text inline">(last 90 days)</span></h2>
          {stats.missed_by_weekday.every((n) => n === 0) ? (
            <p className="muted">No missed days. 🎉</p>
          ) : (
            <>
              <ul className="bars">
                {stats.missed_by_weekday.map((n, d) => (
                  <li key={d}>
                    <span className="bar-label">{WEEKDAYS[d]}</span>
                    <span className="bar"><span style={{ width: `${(100 * n) / maxMissed}%` }} /></span>
                    <span className="bar-value">{n}</span>
                  </li>
                ))}
              </ul>
              <p className="muted">{mostMissed(stats.missed_by_weekday)}</p>
            </>
          )}
        </>
      )}

      <h2>Notes</h2>
      {stats.notes.length === 0 ? (
        <p className="muted">No notes yet. Add one from the Today screen with ✎.</p>
      ) : (
        <ul className="notes">
          {stats.notes.map((n) => (
            <li key={n.date}><span className="muted">{formatShort(n.date)}</span> {n.note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}{hint && <small> {hint}</small>}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}
