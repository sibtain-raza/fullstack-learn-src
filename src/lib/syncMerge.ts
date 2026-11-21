import type { DayLog, HealthState } from './health';
import { REVIEW_INTERVALS, normalizeProgress, type ProgressState, type ReviewSlot } from './progress';

/**
 * What to keep when two devices changed the same data. These run only when both sides changed, so they lean
 * toward keeping everything rather than deleting anything.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const earlier = (a: string, b: string) => (a <= b ? a : b);
const later = (a: string, b: string) => (a >= b ? a : b);

function unionWith<T>(a: Record<string, T>, b: Record<string, T>, pick: (x: T, y: T) => T): Record<string, T> {
  const out: Record<string, T> = { ...b };
  for (const [key, value] of Object.entries(a)) out[key] = key in b ? pick(value, b[key]) : value;
  return out;
}

/** When a review slot was last answered, worked out from when it is due next. */
function lastReviewed(slot: ReviewSlot): number {
  const due = Date.parse(slot.due);
  return slot.box === 0 ? due : due - (REVIEW_INTERVALS[slot.box - 1] ?? 0) * DAY_MS;
}

const ratio = (result: { correct: number; total: number }) => (result.total ? result.correct / result.total : 0);

export function mergeProgress(local: ProgressState, remote: ProgressState): ProgressState {
  return {
    // Things you ticked off on either device stay ticked, with the earliest time.
    completed: unionWith(local.completed, remote.completed, earlier),
    exercises: unionWith(local.exercises, remote.exercises, earlier),
    labs: unionWith(local.labs, remote.labs, earlier),
    builds: unionWith(local.builds ?? {}, remote.builds ?? {}, earlier),
    buildSteps: unionWith(local.buildSteps ?? {}, remote.buildSteps ?? {}, earlier),
    projectSteps: unionWith(local.projectSteps, remote.projectSteps, earlier),
    bookmarks: unionWith(local.bookmarks, remote.bookmarks, earlier),
    missed: unionWith(local.missed, remote.missed, later),
    // The better score wins; a tie goes to the newer one.
    quiz: unionWith(local.quiz, remote.quiz, (a, b) =>
      ratio(a) !== ratio(b) ? (ratio(a) > ratio(b) ? a : b) : a.at >= b.at ? a : b,
    ),
    // The most recently answered review slot wins.
    srs: unionWith(local.srs, remote.srs, (a, b) => (lastReviewed(a) >= lastReviewed(b) ? a : b)),
    // Text has no timestamp, so when both sides differ the longer one is kept.
    attempts: unionWith(local.attempts, remote.attempts, (a, b) => (a.length >= b.length ? a : b)),
    notes: unionWith(local.notes, remote.notes, (a, b) => (a.length >= b.length ? a : b)),
    // A sticky note changed on both devices: the one edited last wins (a deleted note is a newer edit, so it stays deleted).
    stickies: unionWith(local.stickies, remote.stickies, (a, b) => (a.updatedAt >= b.updatedAt ? a : b)),
    activity: unionWith(local.activity, remote.activity, Math.max),
    ...(local.lastLesson ?? remote.lastLesson ? { lastLesson: local.lastLesson ?? remote.lastLesson } : {}),
  };
}

/* ---------- health ---------- */

const isPlain = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Readings and ratings: two different numbers are two different readings, so the local one is kept. */
const READINGS = new Set(['weight', 'waist', 'sleep', 'energy', 'focus']);

/** Merges one field of a day: numbers take the larger, flags are OR-ed, lists the longer, anything else keeps the local value. */
function mergeValue(a: unknown, b: unknown, key = ''): unknown {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (READINGS.has(key)) return a;
  if (key === 'boss') return { ...(b as object), ...(a as object) };
  if (Array.isArray(a) && Array.isArray(b)) return a.length >= b.length ? a : b;
  if (isPlain(a) && isPlain(b)) {
    const out: Record<string, unknown> = {};
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) out[name] = mergeValue(a[name], b[name], name);
    return out;
  }
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
  return a;
}

export function mergeHealth(local: HealthState, remote: HealthState): HealthState {
  const days: Record<string, DayLog> = {};
  for (const key of new Set([...Object.keys(local.days), ...Object.keys(remote.days)])) {
    days[key] = mergeValue(local.days[key], remote.days[key]) as DayLog;
  }
  const skills: Record<string, string[]> = { ...(remote.skills ?? {}) };
  for (const [path, stages] of Object.entries(local.skills ?? {})) {
    skills[path] = (skills[path]?.length ?? 0) > stages.length ? skills[path] : stages;
  }
  const deloads = [...new Set([...(local.deloads ?? []), ...(remote.deloads ?? [])])].sort();
  return {
    profile: local.profile,
    days,
    skills,
    deloads,
    settings: { ...remote.settings, ...local.settings },
    plan: local.plan ?? remote.plan,
  };
}

/* ---------- deciding what a sync should do ---------- */

/** JSON with sorted keys, so two states that mean the same thing compare equal. */
export function stable(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
}

export interface SyncMeta {
  /** The server version this device last saw. */
  base: number;
  /** This device has changes the server has not seen. */
  dirty: boolean;
}

export type SyncPlan =
  | { kind: 'idle' }
  /** Take the server's copy. */
  | { kind: 'adopt'; state: ProgressState; version: number }
  /** Upload `state` on top of `base`. When `merged`, `state` also replaces what is on this device. */
  | { kind: 'push'; state: ProgressState; base: number; merged: boolean };

/**
 * `editedMeanwhile` is true when this device changed while the server was being asked, so its copy is newer
 * than the one that was compared.
 */
export function planSync(input: {
  local: ProgressState;
  remote: { data: unknown; version: number };
  meta: SyncMeta;
  editedMeanwhile: boolean;
}): SyncPlan {
  const { local, remote, meta, editedMeanwhile } = input;
  if (remote.data === null || typeof remote.data !== 'object') return { kind: 'push', state: local, base: 0, merged: false };

  const unchangedHere = !meta.dirty && !editedMeanwhile;
  if (remote.version === meta.base) {
    return unchangedHere ? { kind: 'idle' } : { kind: 'push', state: local, base: remote.version, merged: false };
  }

  const remoteState = normalizeProgress(remote.data as Partial<ProgressState>);
  // Only the server changed: take its copy, so things you deleted elsewhere disappear here too.
  if (unchangedHere && meta.base > 0) return { kind: 'adopt', state: remoteState, version: remote.version };

  // Both sides changed, or this device has never synced: keep everything from both.
  const merged = mergeProgress(local, remoteState);
  if (stable(merged) === stable(remoteState)) return { kind: 'adopt', state: remoteState, version: remote.version };
  return { kind: 'push', state: merged, base: remote.version, merged: true };
}
