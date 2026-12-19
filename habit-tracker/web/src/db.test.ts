import { describe, expect, it } from 'vitest';
import type { NewHabit } from './api';
import { NotFoundError, StorageError, openDB } from './db';

let n = 0;
const fresh = () => openDB(`test-${++n}-${Math.random()}`);

function habit(name: string, extra: Partial<NewHabit> = {}): NewHabit {
  return {
    name, emoji: '', color: '#4f46e5', kind: 'check', target: 1, unit: '',
    schedule: { type: 'daily' }, start_date: '2026-12-01', archived: false, ...extra,
  };
}

describe('db', () => {
  it('createAssignsIdAndPosition', async () => {
    const db = await fresh();
    const a = await db.createHabit(habit('A'));
    const b = await db.createHabit({ ...habit('B'), id: 99 });
    expect([a.id, b.id]).toEqual([1, 2]);
    expect([a.position, b.position]).toEqual([1, 2]);
  });

  it('listHidesArchived', async () => {
    const db = await fresh();
    await db.createHabit(habit('A'));
    await db.createHabit(habit('B', { archived: true }));
    expect((await db.listHabits(false)).map((h) => h.name)).toEqual(['A']);
    expect((await db.listHabits(true)).map((h) => h.name)).toEqual(['A', 'B']);
  });

  it('reorderSetsPositions', async () => {
    const db = await fresh();
    await db.createHabit(habit('A'));
    await db.createHabit(habit('B'));
    await db.reorder([2, 1]);
    expect((await db.listHabits(true)).map((h) => h.id)).toEqual([2, 1]);
  });

  it('updateKeepsPosition', async () => {
    const db = await fresh();
    const a = await db.createHabit(habit('A'));
    await db.createHabit(habit('B'));
    const u = await db.updateHabit({ ...a, name: 'A2', position: 7 });
    expect(u.position).toBe(1);
    expect((await db.getHabit(a.id)).name).toBe('A2');
  });

  it('putEntryZeroDeletes', async () => {
    const db = await fresh();
    const a = await db.createHabit(habit('A'));
    await db.putEntry({ habit_id: a.id, date: '2026-12-02', value: 3, note: '' });
    await db.putEntry({ habit_id: a.id, date: '2026-12-01', value: 1, note: '' });
    expect((await db.entries(a.id)).map((e) => e.date)).toEqual(['2026-12-01', '2026-12-02']);
    await db.putEntry({ habit_id: a.id, date: '2026-12-02', value: 0, note: '' });
    await db.putEntry({ habit_id: a.id, date: '2026-12-01', value: 0, note: 'x' });
    expect(await db.entries(a.id)).toEqual([{ habit_id: a.id, date: '2026-12-01', value: 0, note: 'x' }]);
  });

  it('putEntryUnknownHabit', async () => {
    const db = await fresh();
    await expect(db.putEntry({ habit_id: 5, date: '2026-12-01', value: 1, note: '' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(db.getHabit(5)).rejects.toBeInstanceOf(NotFoundError);
    await expect(db.deleteHabit(5)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteCascades', async () => {
    const db = await fresh();
    const a = await db.createHabit(habit('A'));
    const b = await db.createHabit(habit('B'));
    await db.putEntry({ habit_id: a.id, date: '2026-12-01', value: 1, note: '' });
    await db.putEntry({ habit_id: b.id, date: '2026-12-01', value: 1, note: '' });
    await db.deleteHabit(a.id);
    expect((await db.entriesOn('2026-12-01')).map((e) => e.habit_id)).toEqual([b.id]);
  });

  it('replaceKeepsIdsAndContinues', async () => {
    const db = await fresh();
    await db.createHabit(habit('Old'));
    await db.replace([{ ...habit('Imported'), id: 50, position: 1 }], []);
    expect((await db.listHabits(true)).map((h) => h.id)).toEqual([50]);
    expect((await db.createHabit(habit('New'))).id).toBe(51);
  });

  it('replaceIsAtomic', async () => {
    const db = await fresh();
    await db.createHabit(habit('Keep'));
    const bad = { habit_id: 1, date: undefined as unknown as string, value: 1, note: '' };
    await expect(db.replace([{ ...habit('X'), id: 1, position: 1 }], [bad])).rejects.toBeTruthy();
    expect((await db.listHabits(true)).map((h) => h.name)).toEqual(['Keep']);
  });

  it('metaRoundTrip', async () => {
    const db = await fresh();
    expect(await db.getMeta('last_backup')).toBeNull();
    await db.setMeta('last_backup', '2026-12-19');
    expect(await db.getMeta('last_backup')).toBe('2026-12-19');
  });

  it('openWithoutIndexedDB', async () => {
    const saved = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    delete globalThis.indexedDB;
    try {
      await expect(openDB('none')).rejects.toBeInstanceOf(StorageError);
    } finally {
      globalThis.indexedDB = saved;
    }
  });
});
