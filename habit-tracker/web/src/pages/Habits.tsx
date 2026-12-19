import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Habit, type NewHabit } from '../api';
import { ActionSheet } from '../components/ActionSheet';
import { HabitForm } from '../components/HabitForm';
import { backupStatus, exportFile } from '../backup';
import { localToday } from '../dates';
import { blankHabit, scheduleLabel } from '../habitRules';
import { moveItem } from '../reorder';

export function Habits({ edit }: { edit?: number }) {
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [editing, setEditing] = useState<number | 'new' | null>(edit ?? null);
  const [sheet, setSheet] = useState<Habit | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const rows = useRef(new Map<number, HTMLLIElement>());
  const drag = useRef<{ id: number; moved: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [hs, lb] = await Promise.all([api.habits(true), api.lastBackup()]);
      setHabits(hs);
      setLastBackup(lb);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (edit !== undefined) setEditing(edit);
  }, [edit]);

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

  function stopEditing() {
    setEditing(null);
    if (location.hash !== '#/habits') history.replaceState(null, '', '#/habits');
  }

  /** Shows a new order at once; `save` writes it. */
  function reorderTo(list: Habit[], save: boolean) {
    activeRef.current = list;
    setHabits((hs) => [...list, ...(hs ?? []).filter((h) => h.archived)]);
    if (save) run(() => api.reorder(list.map((h) => h.id)));
  }

  // The newest list for the drag listeners, which outlive the render they were set up in.
  const activeRef = useRef(active);
  activeRef.current = active;

  /**
   * Drag from the handle. Move/up listeners go on the window, not the handle: moving the row
   * re-inserts its DOM node (which drops pointer capture), and the finger may drift off the handle.
   */
  function onHandleDown(e: React.PointerEvent, id: number) {
    e.preventDefault();
    drag.current = { id, moved: false };
    setDragging(id);

    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const list = activeRef.current;
      const i = list.findIndex((h) => h.id === d.id);
      const mid = (h?: Habit) => {
        const r = h && rows.current.get(h.id)?.getBoundingClientRect();
        return r ? r.top + r.height / 2 : null;
      };
      const below = mid(list[i + 1]);
      const above = mid(list[i - 1]);
      if (below !== null && ev.clientY > below) {
        d.moved = true;
        reorderTo(moveItem(list, i, i + 1), false);
      } else if (above !== null && ev.clientY < above) {
        d.moved = true;
        reorderTo(moveItem(list, i, i - 1), false);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const d = drag.current;
      drag.current = null;
      setDragging(null);
      if (d?.moved) reorderTo(activeRef.current, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function onHandleKey(e: React.KeyboardEvent, i: number) {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null;
    if (to === null || to < 0 || to >= active.length) return;
    e.preventDefault();
    reorderTo(moveItem(active, i, to), true);
    requestAnimationFrame(() => (document.querySelector(`[data-handle="${active[i].id}"]`) as HTMLElement | null)?.focus());
  }

  async function create(h: NewHabit) {
    await api.createHabit(h);
    stopEditing();
    await load();
  }

  async function update(h: NewHabit) {
    await api.updateHabit(h as Habit);
    stopEditing();
    await load();
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    if (!confirm(`Replace ALL habits and history with the contents of "${file.name}"? This cannot be undone.`)) return;
    await run(() => api.importFile(file), 'Import complete.');
    if (fileInput.current) fileInput.current.value = '';
  }

  const backup = backupStatus(lastBackup, habits?.length ?? 0, localToday());

  return (
    <>
      <header className="page-head">
        <h1>Habits</h1>
        {editing !== 'new' && <button className="primary" onClick={() => setEditing('new')}>+ New habit</button>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}

      {editing === 'new' && (
        <HabitForm initial={blankHabit(localToday())} saveLabel="Create habit" onSave={create} onCancel={stopEditing} />
      )}

      {habits === null && !error && <p className="muted">Loading…</p>}
      {habits && active.length === 0 && editing !== 'new' && <p className="muted">No active habits. Create one to get started.</p>}

      <ul className="manage-list">
        {active.map((h, i) =>
          editing === h.id ? (
            <li key={h.id}><HabitForm initial={h} onSave={update} onCancel={stopEditing} /></li>
          ) : (
            <li key={h.id} ref={(el) => { if (el) rows.current.set(h.id, el); else rows.current.delete(h.id); }}
              className={`manage-row${dragging === h.id ? ' dragging' : ''}`}
              style={{ '--habit': h.color || 'var(--accent)' } as React.CSSProperties}>
              <button className="handle" data-handle={h.id} aria-label={`Reorder ${h.name}. Drag, or use the arrow keys`}
                onPointerDown={(e) => onHandleDown(e, h.id)} onKeyDown={(e) => onHandleKey(e, i)}>⠿</button>
              <button className="manage-name" onClick={() => setSheet(h)} aria-haspopup="dialog">
                <span className="emoji badge small" aria-hidden="true">{h.emoji || '•'}</span>
                <span className="manage-text">
                  <span className="name">{h.name}</span>
                  <span className="muted small-text">
                    {scheduleLabel(h.schedule)}{h.kind === 'count' ? ` · ${h.target} ${h.unit}` : ''}
                  </span>
                </span>
                <span className="chev" aria-hidden="true">›</span>
              </button>
            </li>
          ),
        )}
      </ul>

      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({archived.length})</summary>
          <ul className="manage-list">
            {archived.map((h) => (
              <li key={h.id} className="manage-row archived-row" style={{ '--habit': h.color || 'var(--accent)' } as React.CSSProperties}>
                <a className="manage-name" href={`#/habit/${h.id}`}>
                  <span className="emoji badge small" aria-hidden="true">{h.emoji || '•'}</span>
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
        <h2>Backup</h2>
        <p className="muted">Your habits are stored only on this phone. Save a backup now and then; importing one replaces everything.</p>
        <p className={backup.nudge ? 'backup-status nudge' : 'backup-status'} role={backup.nudge ? 'alert' : undefined}>
          {backup.nudge ? '⚠️ ' : ''}{backup.text}{backup.nudge ? ' Save one now so you can’t lose your history.' : ''}
        </p>
        <div className="actions start">
          <button className={backup.nudge ? 'primary' : undefined} onClick={() => run(() => exportFile())}>Export backup</button>
          <button onClick={() => fileInput.current?.click()}>Import backup…</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => importFile(e.target.files?.[0])} />
        </div>
      </section>

      {sheet && (
        <ActionSheet title={sheet.name} onClose={() => setSheet(null)} actions={[
          { label: 'View stats', onSelect: () => { location.hash = `#/habit/${sheet.id}`; } },
          { label: 'Edit', onSelect: () => setEditing(sheet.id) },
          { label: 'Archive', onSelect: () => run(() => api.updateHabit({ ...sheet, archived: true }), `Archived “${sheet.name}”.`) },
        ]} />
      )}
    </>
  );
}
