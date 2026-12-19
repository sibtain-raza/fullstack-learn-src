import { useState, type FormEvent } from 'react';
import type { NewHabit, ScheduleType } from '../api';
import { WEEKDAYS } from '../dates';
import { COLORS, validateHabit } from '../habitRules';

export function HabitForm({ initial, onSave, onCancel, saveLabel = 'Save' }: {
  initial: NewHabit;
  onSave: (h: NewHabit) => Promise<void>;
  onCancel: () => void;
  saveLabel?: string;
}) {
  const [h, setH] = useState<NewHabit>(initial);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const problem = validateHabit(h);
  const set = (patch: Partial<NewHabit>) => setH((prev) => ({ ...prev, ...patch }));

  function setSchedule(type: ScheduleType) {
    if (type === 'daily') set({ schedule: { type } });
    if (type === 'weekdays') set({ schedule: { type, weekdays: h.schedule.weekdays?.length ? h.schedule.weekdays : [0, 1, 2, 3, 4] } });
    if (type === 'weekly') set({ schedule: { type, times_per_week: h.schedule.times_per_week || 3 } });
  }

  function toggleDay(d: number) {
    const days = new Set(h.schedule.weekdays ?? []);
    if (days.has(d)) days.delete(d);
    else days.add(d);
    set({ schedule: { type: 'weekdays', weekdays: [...days].sort() } });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setServerError('');
    try {
      await onSave({ ...h, name: h.name.trim() });
    } catch (err) {
      setServerError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card habit-form" onSubmit={submit} noValidate>
      <div className="row">
        <label className="emoji-field">
          Emoji
          <input value={h.emoji} maxLength={4} placeholder="–" onChange={(e) => set({ emoji: e.target.value })} />
        </label>
        <label className="grow">
          Name
          <input value={h.name} maxLength={80} placeholder="e.g. Read 20 pages" autoFocus
            onChange={(e) => set({ name: e.target.value })} onBlur={() => setTouched(true)} />
        </label>
      </div>

      <fieldset>
        <legend>Colour</legend>
        <div className="swatches">
          {COLORS.map((c) => (
            <button type="button" key={c} className="swatch" style={{ background: c }} aria-label={`Colour ${c}`}
              aria-pressed={h.color === c} onClick={() => set({ color: c })} />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Type</legend>
        <div className="segmented">
          <button type="button" aria-pressed={h.kind === 'check'} onClick={() => set({ kind: 'check', target: 1, unit: '' })}>Yes / no</button>
          <button type="button" aria-pressed={h.kind === 'count'} onClick={() => set({ kind: 'count', target: h.target > 1 ? h.target : 8 })}>Count</button>
        </div>
        {h.kind === 'count' && (
          <div className="row">
            <label>
              Daily target
              <input type="number" inputMode="numeric" min={1} max={10000} value={Number.isNaN(h.target) ? '' : h.target}
                onChange={(e) => set({ target: e.target.valueAsNumber })} />
            </label>
            <label className="grow">
              Unit
              <input value={h.unit} maxLength={20} placeholder="glasses, pages, minutes" onChange={(e) => set({ unit: e.target.value })} />
            </label>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>When</legend>
        <div className="segmented">
          <button type="button" aria-pressed={h.schedule.type === 'daily'} onClick={() => setSchedule('daily')}>Every day</button>
          <button type="button" aria-pressed={h.schedule.type === 'weekdays'} onClick={() => setSchedule('weekdays')}>Some days</button>
          <button type="button" aria-pressed={h.schedule.type === 'weekly'} onClick={() => setSchedule('weekly')}>Times a week</button>
        </div>
        {h.schedule.type === 'weekdays' && (
          <div className="days">
            {WEEKDAYS.map((name, d) => (
              <button type="button" key={name} aria-pressed={h.schedule.weekdays?.includes(d) ?? false} onClick={() => toggleDay(d)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {h.schedule.type === 'weekly' && (
          <label>
            Times per week
            <select value={h.schedule.times_per_week} onChange={(e) => set({ schedule: { type: 'weekly', times_per_week: Number(e.target.value) } })}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </fieldset>

      <label>
        Start date
        <input type="date" value={h.start_date} onChange={(e) => set({ start_date: e.target.value })} />
      </label>

      {touched && problem && <p className="error" role="alert">{problem}</p>}
      {serverError && <p className="error" role="alert">{serverError}</p>}
      <div className="actions">
        <button type="button" onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={busy || (touched && !!problem)}>{busy ? 'Saving…' : saveLabel}</button>
      </div>
    </form>
  );
}
