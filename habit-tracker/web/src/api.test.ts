import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError, api, useDatabase, type NewHabit } from './api';

let n = 0;
beforeEach(() => useDatabase(`api-${++n}-${Math.random()}`));

function habit(name: string, extra: Partial<NewHabit> = {}): NewHabit {
  return {
    name, emoji: '', color: '#4f46e5', kind: 'check', target: 1, unit: '',
    schedule: { type: 'daily' }, start_date: '2026-12-01', archived: false, ...extra,
  };
}

async function status(p: Promise<unknown>): Promise<[number, string]> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return [e.status, e.message];
    throw e;
  }
  throw new Error('expected a rejection');
}

const dump = (habits: unknown[], entries: unknown[] = [], version = 1) =>
  new Blob([JSON.stringify({ version, habits, entries })]);
const stored = (id: number, name = 'H') => ({ ...habit(name), id, position: id });

describe('local api', () => {
  it('createRejectsInvalid', async () => {
    expect(await status(api.createHabit(habit('  ')))).toEqual([400, 'Give the habit a name.']);
  });

  it('checkHabitNormalised', async () => {
    const h = await api.createHabit(habit('  Read  ', { target: 5, unit: 'x' }));
    expect([h.name, h.target, h.unit]).toEqual(['Read', 1, '']);
    expect((await api.habits(true))[0].target).toBe(1);
  });

  it('updateUnknownIs404', async () => {
    expect((await status(api.updateHabit({ ...stored(9) })))[0]).toBe(404);
  });

  it('todaySortsScheduledFirstAndHasRecent', async () => {
    await api.createHabit(habit('Gym', { schedule: { type: 'weekdays', weekdays: [0, 2, 4] } }));
    await api.createHabit(habit('Read'));
    const rows = await api.today('2026-12-19');
    expect(rows.map((r) => [r.habit.name, r.scheduled])).toEqual([['Read', true], ['Gym', false]]);
    for (const r of rows) {
      expect(r.recent).toHaveLength(7);
      expect(r.recent[6].date).toBe('2026-12-19');
      expect(r.recent[0].date).toBe('2026-12-13');
    }
    expect(rows[1].recent.map((d) => d.scheduled)).toEqual([false, true, false, true, false, true, false]);
  });

  it('todayHidesArchived', async () => {
    await api.createHabit(habit('Old', { archived: true }));
    expect(await api.today('2026-12-19')).toEqual([]);
  });

  it('statsMatchRules', async () => {
    const h = await api.createHabit(habit('Read'));
    for (const d of ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']) await api.putEntry(h.id, d, 1, '');
    await api.putEntry(h.id, '2026-12-17', 1, 'tired');
    const s = await api.stats(h.id, '2026-12-19');
    expect(s.current_streak).toBe(4);
    expect(s.best_streak).toBe(4);
    expect(s.heatmap).toHaveLength(365);
    expect(s.missed_by_weekday).toHaveLength(7);
    expect(s.notes).toEqual([{ date: '2026-12-17', note: 'tired' }]);
    const row = (await api.today('2026-12-19'))[0];
    expect([row.done, row.streak, row.value]).toEqual([true, 4, 1]);
  });

  it('putEntryRejectsBadValue', async () => {
    const h = await api.createHabit(habit('Read'));
    expect((await status(api.putEntry(h.id, '2026-12-19', 10001, '')))[0]).toBe(400);
    expect((await status(api.putEntry(h.id, '2026-12-19', 1.5, '')))[0]).toBe(400);
    expect((await status(api.putEntry(h.id, '2026-12-19', 1, 'x'.repeat(281))))[0]).toBe(400);
    expect((await status(api.putEntry(h.id, '2026-02-30', 1, '')))[0]).toBe(400);
    expect((await status(api.putEntry(999, '2026-12-19', 1, '')))[0]).toBe(404);
  });

  it('exportImportRoundTrip', async () => {
    const a = await api.createHabit(habit('A'));
    const b = await api.createHabit(habit('B', { kind: 'count', target: 8, unit: 'glasses' }));
    await api.putEntry(a.id, '2026-12-18', 1, 'ok');
    await api.putEntry(b.id, '2026-12-18', 5, '');
    const { filename, json } = await api.exportJSON(new Date(2026, 11, 19, 10));
    expect(filename).toBe('habits-2026-12-19.json');
    const before = JSON.parse(json);
    expect(before.version).toBe(1);

    useDatabase(`api-empty-${Math.random()}`);
    await api.importFile(new Blob([json]));
    const after = JSON.parse((await api.exportJSON(new Date(2026, 11, 19))).json);
    expect(after.habits).toEqual(before.habits);
    expect(after.entries).toEqual(before.entries);
  });

  it('importRejectsBadFile', async () => {
    await api.createHabit(habit('Keep'));
    const cases: [Blob, RegExp][] = [
      [new Blob(['not json']), /not a backup file/i],
      [dump([stored(1)], [], 2), /unsupported export version 2/],
      [dump([stored(1), stored(1)]), /habit id 1 appears twice/],
      [dump([{ ...stored(1), name: '' }]), /name/i],
      [dump([stored(1)], [{ habit_id: 2, date: '2026-12-01', value: 1, note: '' }]), /refers to habit 2, which is not in the file/],
      [dump([stored(1)], [
        { habit_id: 1, date: '2026-12-01', value: 1, note: '' },
        { habit_id: 1, date: '2026-12-01', value: 2, note: '' },
      ]), /habit 1 has two entries on 2026-12-01/],
      [dump([stored(1)], [{ habit_id: 1, date: '2026-13-01', value: 1, note: '' }]), /date/],
      [dump([stored(1)], [{ habit_id: 1, date: '2026-12-01', value: -1, note: '' }]), /value must be between 0 and 10000/],
    ];
    for (const [file, msg] of cases) {
      const [code, text] = await status(api.importFile(file));
      expect(code).toBe(400);
      expect(text).toMatch(msg);
    }
    expect((await api.habits(true)).map((h) => h.name)).toEqual(['Keep']);
  });

  it('importOldServerExport', async () => {
    await api.importFile(dump([stored(3, 'A'), stored(50, 'B')], [
      { habit_id: 3, date: '2026-12-01', value: 0, note: '' },
      { habit_id: 50, date: '2026-12-01', value: 1, note: '' },
    ]));
    expect((await api.habits(true)).map((h) => h.id)).toEqual([3, 50]);
    expect((await api.createHabit(habit('C'))).id).toBe(51);
    const { entries } = JSON.parse((await api.exportJSON(new Date())).json);
    expect(entries).toEqual([{ habit_id: 50, date: '2026-12-01', value: 1, note: '' }]);
  });
});
