// Storage in the phone's own browser (IndexedDB). Same behaviour as internal/store/store.go.
import type { Entry, Habit, NewHabit } from './api';

/** The browser won't let the app store data (no IndexedDB, or it refused to open). */
export class StorageError extends Error {}

/** The habit asked for does not exist. */
export class NotFoundError extends Error {}

export interface DB {
  listHabits(archived: boolean): Promise<Habit[]>;
  getHabit(id: number): Promise<Habit>;
  createHabit(h: NewHabit): Promise<Habit>;
  updateHabit(h: Habit): Promise<Habit>;
  deleteHabit(id: number): Promise<void>;
  reorder(ids: number[]): Promise<void>;
  putEntry(e: Entry): Promise<Entry>;
  entries(habitId: number): Promise<Entry[]>;
  entriesOn(date: string): Promise<Entry[]>;
  exportAll(): Promise<{ habits: Habit[]; entries: Entry[] }>;
  replace(habits: Habit[], entries: Entry[]): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
}

const HABITS = 'habits';
const ENTRIES = 'entries';
const META = 'meta';

function req<T>(r: IDBRequest<T>): Promise<T> {
  const p = new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  // When a transaction aborts, requests nobody awaits yet also fail; that is expected, not a crash.
  p.catch(() => {});
  return p;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Saving was cancelled.'));
  });
}

const byPosition = (a: Habit, b: Habit) => a.position - b.position || a.id - b.id;

export function openDB(name = 'habits'): Promise<DB> {
  return new Promise((resolve, reject) => {
    let open: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('IndexedDB is not available');
      open = indexedDB.open(name, 1);
    } catch (e) {
      reject(new StorageError((e as Error).message));
      return;
    }
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore(HABITS, { keyPath: 'id', autoIncrement: true });
      db.createObjectStore(ENTRIES, { keyPath: ['habit_id', 'date'] }).createIndex('by_habit', 'habit_id');
      db.createObjectStore(META);
    };
    open.onerror = () => reject(new StorageError(open.error?.message ?? 'could not open storage'));
    open.onblocked = () => reject(new StorageError('storage is busy in another tab'));
    open.onsuccess = () => resolve(wrap(open.result));
  });
}

function wrap(db: IDBDatabase): DB {
  // Another tab upgrading the database: let it, this tab reloads to pick up the new version.
  db.onversionchange = () => db.close();

  async function mustHabit(store: IDBObjectStore, id: number): Promise<Habit> {
    const h = (await req(store.get(id))) as Habit | undefined;
    if (!h) throw new NotFoundError(`habit ${id} not found`);
    return h;
  }

  /** Runs fn in one transaction and resolves once it has committed. A throw aborts everything. */
  async function run<T>(stores: string[], fn: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    const tx = db.transaction(stores, 'readwrite');
    const finished = done(tx);
    try {
      const out = await fn(tx);
      await finished;
      return out;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      finished.catch(() => {});
      throw e;
    }
  }

  return {
    async listHabits(archived) {
      const all = (await req(db.transaction(HABITS).objectStore(HABITS).getAll())) as Habit[];
      return all.filter((h) => archived || !h.archived).sort(byPosition);
    },

    async getHabit(id) {
      return mustHabit(db.transaction(HABITS).objectStore(HABITS), id);
    },

    createHabit(h) {
      return run([HABITS], async (tx) => {
        const store = tx.objectStore(HABITS);
        const all = (await req(store.getAll())) as Habit[];
        const rest = { ...h };
        delete rest.id;
        const row = { ...rest, position: all.reduce((m, x) => Math.max(m, x.position), 0) + 1 };
        const id = (await req(store.add(row))) as number;
        return { ...row, id } as Habit;
      });
    },

    updateHabit(h) {
      return run([HABITS], async (tx) => {
        const store = tx.objectStore(HABITS);
        const old = await mustHabit(store, h.id);
        const row = { ...h, position: old.position };
        await req(store.put(row));
        return row;
      });
    },

    deleteHabit(id) {
      return run([HABITS, ENTRIES], async (tx) => {
        const habits = tx.objectStore(HABITS);
        await mustHabit(habits, id);
        await req(habits.delete(id));
        const entries = tx.objectStore(ENTRIES);
        const keys = await req(entries.index('by_habit').getAllKeys(id));
        await Promise.all(keys.map((k) => req(entries.delete(k))));
      });
    },

    reorder(ids) {
      return run([HABITS], async (tx) => {
        const store = tx.objectStore(HABITS);
        for (const [i, id] of ids.entries()) {
          const h = await mustHabit(store, id);
          await req(store.put({ ...h, position: i + 1 }));
        }
      });
    },

    putEntry(e) {
      return run([HABITS, ENTRIES], async (tx) => {
        await mustHabit(tx.objectStore(HABITS), e.habit_id);
        const entries = tx.objectStore(ENTRIES);
        if (e.value === 0 && e.note === '') await req(entries.delete([e.habit_id, e.date]));
        else await req(entries.put({ habit_id: e.habit_id, date: e.date, value: e.value, note: e.note }));
        return e;
      });
    },

    async entries(habitId) {
      const store = db.transaction(ENTRIES).objectStore(ENTRIES);
      const rows = (await req(store.index('by_habit').getAll(habitId))) as Entry[];
      return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    },

    async entriesOn(date) {
      const all = (await req(db.transaction(ENTRIES).objectStore(ENTRIES).getAll())) as Entry[];
      return all.filter((e) => e.date === date);
    },

    async exportAll() {
      const tx = db.transaction([HABITS, ENTRIES]);
      const [habits, entries] = await Promise.all([
        req(tx.objectStore(HABITS).getAll()) as Promise<Habit[]>,
        req(tx.objectStore(ENTRIES).getAll()) as Promise<Entry[]>,
      ]);
      return { habits: habits.sort(byPosition), entries };
    },

    replace(habits, entries) {
      return run([HABITS, ENTRIES], async (tx) => {
        const hs = tx.objectStore(HABITS);
        const es = tx.objectStore(ENTRIES);
        await req(hs.clear());
        await req(es.clear());
        // put() throws at once on a bad key; run() turns that into an abort of the whole replace.
        await Promise.all([...habits.map((h) => req(hs.put(h))), ...entries.map((e) => req(es.put(e)))]);
      });
    },

    async getMeta(key) {
      const v = await req(db.transaction(META).objectStore(META).get(key));
      return typeof v === 'string' ? v : null;
    },

    setMeta(key, value) {
      return run([META], async (tx) => {
        await req(tx.objectStore(META).put(value, key));
      });
    },
  };
}
