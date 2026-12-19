import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Habit, type NewHabit } from '../api';
import { HabitForm } from '../components/HabitForm';
import { localToday } from '../dates';
import { blankHabit, scheduleLabel } from '../habitRules';

export function Habits({ onLogout }: { onLogout: () => void }) {
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setHabits(await api.habits(true));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<unknown>, done?: string) {
    setError('');
    setMessage('');
    try {
      await action();
      if (done) setMessage(done);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const active = habits?.filter((h) => !h.archived) ?? [];
  const archived = habits?.filter((h) => h.archived) ?? [];

  function move(index: number, by: number) {
    const ids = active.map((h) => h.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    setHabits((hs) => hs && [...ids.map((i) => hs.find((h) => h.id === i)!), ...archived]);
    run(() => api.reorder(ids));
  }

  async function create(h: NewHabit) {
    await api.createHabit(h);
    setEditing(null);
    await load();
  }

  async function update(h: NewHabit) {
    await api.updateHabit(h as Habit);
    setEditing(null);
    await load();
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    if (!confirm(`Replace ALL habits and history with the contents of "${file.name}"? This cannot be undone.`)) return;
    await run(() => api.importFile(file), 'Import complete.');
    if (fileInput.current) fileInput.current.value = '';
  }

  return (
    <>
      <header className="page-head">
        <h1>Habits</h1>
        {editing !== 'new' && <button className="primary" onClick={() => setEditing('new')}>+ New habit</button>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}

      {editing === 'new' && (
        <HabitForm initial={blankHabit(localToday())} saveLabel="Create habit" onSave={create} onCancel={() => setEditing(null)} />
      )}

      {habits === null && !error && <p className="muted">Loading…</p>}
      {habits && active.length === 0 && editing !== 'new' && <p className="muted">No active habits. Create one to get started.</p>}

      <ul className="manage-list">
        {active.map((h, i) =>
          editing === h.id ? (
            <li key={h.id}><HabitForm initial={h} onSave={update} onCancel={() => setEditing(null)} /></li>
          ) : (
            <li key={h.id} className="manage-row" style={{ '--habit': h.color || 'var(--accent)' } as React.CSSProperties}>
              <a className="manage-name" href={`#/habit/${h.id}`}>
                <span className="emoji" aria-hidden="true">{h.emoji || '•'}</span>
                <span>
                  <span className="name">{h.name}</span>
                  <span className="muted small-text">
                    {scheduleLabel(h.schedule)}{h.kind === 'count' ? ` · ${h.target} ${h.unit}` : ''}
                  </span>
                </span>
              </a>
              <div className="manage-actions">
                <button className="icon small" aria-label={`Move ${h.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="icon small" aria-label={`Move ${h.name} down`} disabled={i === active.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button className="small" onClick={() => setEditing(h.id)}>Edit</button>
                <button className="small" onClick={() => run(() => api.updateHabit({ ...h, archived: true }), `Archived “${h.name}”.`)}>Archive</button>
              </div>
            </li>
          ),
        )}
      </ul>

      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({archived.length})</summary>
          <ul className="manage-list">
            {archived.map((h) => (
              <li key={h.id} className="manage-row" style={{ '--habit': h.color || 'var(--accent)' } as React.CSSProperties}>
                <a className="manage-name" href={`#/habit/${h.id}`}>
                  <span className="emoji" aria-hidden="true">{h.emoji || '•'}</span>
                  <span className="name">{h.name}</span>
                </a>
                <div className="manage-actions">
                  <button className="small" onClick={() => run(() => api.updateHabit({ ...h, archived: false }), `Restored “${h.name}”.`)}>Restore</button>
                  <button className="small danger" onClick={() => {
                    if (confirm(`Delete “${h.name}” and all of its history? This cannot be undone.`)) run(() => api.deleteHabit(h.id), `Deleted “${h.name}”.`);
                  }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="card settings">
        <h2>Data</h2>
        <p className="muted">Export a backup now and then. Importing replaces everything.</p>
        <div className="actions start">
          <a className="button" href={api.exportUrl} download>Export JSON</a>
          <button onClick={() => fileInput.current?.click()}>Import JSON…</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => importFile(e.target.files?.[0])} />
          <button onClick={() => api.logout().finally(onLogout)}>Log out</button>
        </div>
      </section>
    </>
  );
}
