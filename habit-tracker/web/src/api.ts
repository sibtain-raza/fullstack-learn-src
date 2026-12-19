// The app's data layer. Everything runs in the phone's browser: habits and ticks live in IndexedDB
// (db.ts) and streaks and stats come from rules.ts. Pages call `api` and don't care where data lives.
import { NotFoundError, openDB, type DB } from './db';
import { addDays, localToday } from './dates';
import { validateHabit } from './habitRules';
import {
  bestStreak, currentStreak, heatmap, isDate, isDone, isScheduled, missedByWeekday, rate, type Values,
} from './rules';

export type Kind = 'check' | 'count';
export type ScheduleType = 'daily' | 'weekdays' | 'weekly';

export interface Schedule {
  type: ScheduleType;
  weekdays?: number[];
  times_per_week?: number;
}

export interface Habit {
  id: number;
  name: string;
  emoji: string;
  color: string;
  kind: Kind;
  target: number;
  unit: string;
  schedule: Schedule;
  start_date: string;
  archived: boolean;
  position: number;
}

export type NewHabit = Omit<Habit, 'id' | 'position'> & { id?: number; position?: number };

export interface Entry {
  habit_id: number;
  date: string;
  value: number;
  note: string;
}

export interface RecentDay {
  date: string;
  done: boolean;
  scheduled: boolean;
}

export interface TodayRow {
  habit: Habit;
  value: number;
  note: string;
  done: boolean;
  scheduled: boolean;
  streak: number;
  /** The 7 days ending on the viewed date, oldest first. */
  recent: RecentDay[];
}

export interface HeatCell {
  date: string;
  value: number;
  level: number;
}

export interface Stats {
  current_streak: number;
  best_streak: number;
  rate_7: number;
  rate_30: number;
  rate_90: number;
  heatmap: HeatCell[];
  missed_by_weekday: number[];
  notes: { date: string; note: string }[];
}

/** status 400: the input breaks a rule; 404: no such habit. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const MAX_VALUE = 10000;
export const MAX_NOTE = 280;
const EXPORT_VERSION = 1;
const LAST_BACKUP = 'last_backup';

let dbName = 'habits';
let current: Promise<DB> | null = null;

/** Point the api at another database (tests use one per test). */
export function useDatabase(name: string) {
  dbName = name;
  current = null;
}

function db(): Promise<DB> {
  if (!current) {
    current = openDB(dbName);
    current.catch(() => (current = null)); // let a later call try again
  }
  return current;
}

/** Turns storage "not found" into a 404 so pages can show one kind of error. */
async function call<T>(fn: (d: DB) => Promise<T>): Promise<T> {
  const d = await db();
  try {
    return await fn(d);
  } catch (e) {
    if (e instanceof NotFoundError) throw new ApiError(404, 'That habit no longer exists.');
    throw e;
  }
}

function bad(message: string): never {
  throw new ApiError(400, message);
}

/** Trims the name, gives check habits target 1 and no unit, then applies the habit rules. */
function cleanHabit<T extends NewHabit>(h: T): T {
  const out = { ...h, name: (h.name ?? '').trim() };
  if (out.kind === 'check') {
    out.target = 1;
    out.unit = '';
  }
  const problem = validateHabit(out);
  if (problem) bad(problem);
  return out;
}

function entryProblem(value: unknown, note: unknown): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_VALUE) {
    return `value must be between 0 and ${MAX_VALUE}`;
  }
  if (typeof note !== 'string' || [...note].length > MAX_NOTE) return `note must be at most ${MAX_NOTE} characters`;
  return null;
}

function valuesOf(entries: Entry[]): Values {
  return Object.fromEntries(entries.map((e) => [e.date, e.value]));
}

async function today(date: string): Promise<TodayRow[]> {
  if (!isDate(date)) bad('Pick a valid date.');
  return call(async (d) => {
    const habits = await d.listHabits(false);
    const rows = await Promise.all(
      habits.map(async (habit): Promise<TodayRow> => {
        const entries = await d.entries(habit.id);
        const v = valuesOf(entries);
        const value = v[date] ?? 0;
        const recent: RecentDay[] = [];
        for (let i = 6; i >= 0; i--) {
          const day = addDays(date, -i);
          recent.push({ date: day, done: isDone(habit, v[day] ?? 0), scheduled: isScheduled(habit, day) });
        }
        return {
          habit, value,
          note: entries.find((e) => e.date === date)?.note ?? '',
          done: isDone(habit, value),
          scheduled: isScheduled(habit, date),
          streak: currentStreak(habit, v, date),
          recent,
        };
      }),
    );
    // Scheduled first, otherwise in the user's order (sort is stable).
    return rows.sort((a, b) => Number(b.scheduled) - Number(a.scheduled));
  });
}

async function stats(id: number, date: string): Promise<Stats> {
  if (!isDate(date)) bad('Pick a valid date.');
  return call(async (d) => {
    const h = await d.getHabit(id);
    const entries = await d.entries(id);
    const v = valuesOf(entries);
    const notes: Stats['notes'] = [];
    for (let i = entries.length - 1; i >= 0 && notes.length < 20; i--) {
      if (entries[i].note) notes.push({ date: entries[i].date, note: entries[i].note });
    }
    return {
      current_streak: currentStreak(h, v, date),
      best_streak: bestStreak(h, v, date),
      rate_7: rate(h, v, date, 7),
      rate_30: rate(h, v, date, 30),
      rate_90: rate(h, v, date, 90),
      heatmap: heatmap(h, v, date, 365),
      missed_by_weekday: missedByWeekday(h, v, date, 90),
      notes,
    };
  });
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Checks a whole backup file, with the server's import rules, before anything is replaced. */
function readDump(raw: unknown): { habits: Habit[]; entries: Entry[] } {
  if (!isObject(raw)) bad('This is not a backup file from this app.');
  if (raw.version !== EXPORT_VERSION) bad(`unsupported export version ${String(raw.version)} (expected ${EXPORT_VERSION})`);
  if (!Array.isArray(raw.habits) || !Array.isArray(raw.entries ?? [])) bad('This is not a backup file from this app.');
  const ids = new Set<number>();
  const habits = raw.habits.map((x: unknown, i: number): Habit => {
    if (!isObject(x)) bad(`habit ${i + 1} is not a habit`);
    const id = x.id;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) bad(`habit ${i + 1}: id must be a positive number`);
    if (ids.has(id)) bad(`habit id ${id} appears twice`);
    ids.add(id);
    const schedule = isObject(x.schedule) ? (x.schedule as unknown as Schedule) : ({} as Schedule);
    const h: Habit = {
      id,
      name: typeof x.name === 'string' ? x.name : '',
      emoji: typeof x.emoji === 'string' ? x.emoji : '',
      color: typeof x.color === 'string' ? x.color : '',
      kind: x.kind as Kind,
      target: typeof x.target === 'number' ? x.target : 0,
      unit: typeof x.unit === 'string' ? x.unit : '',
      schedule,
      start_date: typeof x.start_date === 'string' ? x.start_date : '',
      archived: x.archived === true,
      position: typeof x.position === 'number' ? x.position : i + 1,
    };
    const problem = validateHabit(h);
    if (problem) bad(`habit "${h.name}": ${problem}`);
    return h;
  });
  const seen = new Set<string>();
  const entries: Entry[] = [];
  for (const x of (raw.entries ?? []) as unknown[]) {
    if (!isObject(x)) bad('an entry is not an entry');
    const { habit_id: hid, date, value } = x;
    const note = x.note ?? '';
    if (typeof hid !== 'number' || !ids.has(hid)) bad(`entry on ${String(date)} refers to habit ${String(hid)}, which is not in the file`);
    if (typeof date !== 'string' || !isDate(date)) bad(`entry for habit ${hid}: "${String(date)}" is not a date in the form YYYY-MM-DD`);
    const problem = entryProblem(value, note);
    if (problem) bad(`entry for habit ${hid} on ${date}: ${problem}`);
    const key = `${hid}/${date}`;
    if (seen.has(key)) bad(`habit ${hid} has two entries on ${date}`);
    seen.add(key);
    // Entries that carry nothing would be deleted by putEntry; keep stored data consistent.
    if (value !== 0 || note !== '') entries.push({ habit_id: hid, date, value: value as number, note: note as string });
  }
  return { habits, entries };
}

export const api = {
  /** Opens storage and asks the browser to keep it (best effort). Rejects with StorageError. */
  async ready(): Promise<void> {
    await db();
    try {
      await navigator.storage?.persist?.();
    } catch {
      /* the browser may refuse; the backup reminder covers that */
    }
  },
  today,
  habits: (archived = false) => call((d) => d.listHabits(archived)),
  createHabit: (h: NewHabit) => call((d) => d.createHabit(cleanHabit(h))),
  updateHabit: (h: Habit) => call((d) => d.updateHabit(cleanHabit(h))),
  deleteHabit: (id: number) => call((d) => d.deleteHabit(id)),
  reorder: (ids: number[]) => call((d) => d.reorder(ids)),
  async putEntry(id: number, date: string, value: number, note: string): Promise<Entry> {
    if (!isDate(date)) bad('Pick a valid date.');
    const problem = entryProblem(value, note);
    if (problem) bad(problem);
    return call((d) => d.putEntry({ habit_id: id, date, value, note }));
  },
  stats,
  async exportJSON(now: Date): Promise<{ filename: string; json: string }> {
    const { habits, entries } = await call((d) => d.exportAll());
    const body = { version: EXPORT_VERSION, exported_at: now.toISOString(), habits, entries };
    return { filename: `habits-${localToday(now)}.json`, json: JSON.stringify(body, null, 2) };
  },
  async importFile(file: Blob): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      bad('This is not a backup file from this app.');
    }
    const { habits, entries } = readDump(raw);
    await call((d) => d.replace(habits, entries));
  },
  lastBackup: () => call((d) => d.getMeta(LAST_BACKUP)),
  markBackedUp: (date: string) => call((d) => d.setMeta(LAST_BACKUP, date)),
};
