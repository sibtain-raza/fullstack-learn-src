// The tracker's rules: schedules, streaks and stats. A port of internal/habit, kept line for line so
// both give the same numbers. Nothing here reads the clock: "today" is always passed in.
import type { Habit, HeatCell } from './api';
import { addDays, weekdayIndex } from './dates';

/** date ('YYYY-MM-DD') → value logged that day. */
export type Values = Record<string, number>;

/** Accepts only YYYY-MM-DD for a day that exists (rejects 2026-02-30). */
export function isDate(s: string): boolean {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function mustDate(s: string): string {
  if (!isDate(s)) throw new Error(`"${s}" is not a date in the form YYYY-MM-DD`);
  return s;
}

/** The Monday of the date's week. */
export function weekStart(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The habit's start date, or null when it can't be parsed (no limit). */
function start(h: Habit): string | null {
  return isDate(h.start_date) ? h.start_date : null;
}

function target(h: Habit): number {
  return h.kind === 'count' && h.target > 0 ? h.target : 1;
}

export function isDone(h: Habit, value: number): boolean {
  return value >= target(h);
}

/** Whether the habit is expected on the date. Weekly habits may be done on any day. */
export function isScheduled(h: Habit, date: string): boolean {
  const s = start(h);
  if (s && date < s) return false;
  if (h.schedule.type === 'weekdays') return (h.schedule.weekdays ?? []).includes(weekdayIndex(date));
  return true;
}

/** The habit's start date, or failing that its earliest entry, or failing that end. */
function firstDay(h: Habit, v: Values, end: string): string {
  const s = start(h);
  if (s) return s;
  let first = end;
  for (const k of Object.keys(v)) if (isDate(k) && k < first) first = k;
  return first;
}

/** Oldest first: whether each Monday–Sunday week from the start week to end's week met the goal. */
function weeksMet(h: Habit, v: Values, end: string): boolean[] {
  const first = firstDay(h, v, end);
  if (first > end) return [];
  const met: boolean[] = [];
  for (let w = weekStart(first); w <= end; w = addDays(w, 7)) {
    let count = 0;
    for (let d = w; d < addDays(w, 7) && d <= end; d = addDays(d, 1)) {
      if (d >= first && isDone(h, v[d] ?? 0)) count++;
    }
    met.push(count >= (h.schedule.times_per_week ?? 0));
  }
  return met;
}

/** The current week is still in progress, and the first week may have started part way through. */
const isOpenWeek = (i: number, n: number) => i === n - 1 || i === 0;

/** The unbroken run up to today. Today never breaks a streak. */
export function currentStreak(h: Habit, v: Values, today: string): number {
  const end = mustDate(today);
  if (h.schedule.type === 'weekly') {
    const met = weeksMet(h, v, end);
    let n = 0;
    for (let i = met.length - 1; i >= 0; i--) {
      if (met[i]) n++;
      else if (!isOpenWeek(i, met.length)) break;
    }
    return n;
  }
  const first = firstDay(h, v, end);
  let n = 0;
  for (let d = end; d >= first; d = addDays(d, -1)) {
    if (!isScheduled(h, d)) continue;
    if (isDone(h, v[d] ?? 0)) n++;
    else if (d !== today) break;
  }
  return n;
}

/** The longest run from the start date up to today. */
export function bestStreak(h: Habit, v: Values, today: string): number {
  const end = mustDate(today);
  let best = 0;
  let run = 0;
  if (h.schedule.type === 'weekly') {
    const met = weeksMet(h, v, end);
    met.forEach((ok, i) => {
      if (ok) run++;
      else if (!isOpenWeek(i, met.length)) run = 0;
      best = Math.max(best, run);
    });
    return best;
  }
  for (let d = firstDay(h, v, end); d <= end; d = addDays(d, 1)) {
    if (!isScheduled(h, d)) continue;
    if (isDone(h, v[d] ?? 0)) run++;
    else if (d !== today) run = 0;
    best = Math.max(best, run);
  }
  return best;
}

/** The `days` days ending today, clipped to the start date; null when none is on or after it. */
function window(h: Habit, today: string, days: number): { from: string; to: string } | null {
  const to = mustDate(today);
  let from = addDays(to, -(days - 1));
  const s = start(h);
  if (s && from < s) from = s;
  return days > 0 && from <= to ? { from, to } : null;
}

/**
 * Share done over the `days` days ending today, 0 to 1. Daily and weekday habits: done scheduled
 * days ÷ scheduled days. Weekly: each week expects times_per_week × (its days in the window) ÷ 7
 * and earns at most that much.
 */
export function rate(h: Habit, v: Values, today: string, days: number): number {
  const win = window(h, today, days);
  if (!win) return 0;
  const { from, to } = win;
  if (h.schedule.type === 'weekly') {
    let expected = 0;
    let earned = 0;
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
      let inside = 0;
      let doneDays = 0;
      for (let d = w; d < addDays(w, 7); d = addDays(d, 1)) {
        if (d < from || d > to) continue;
        inside++;
        if (isDone(h, v[d] ?? 0)) doneDays++;
      }
      const want = ((h.schedule.times_per_week ?? 0) * inside) / 7;
      expected += want;
      earned += Math.min(doneDays, want);
    }
    return expected === 0 ? 0 : earned / expected;
  }
  let scheduled = 0;
  let doneDays = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (isScheduled(h, d)) {
      scheduled++;
      if (isDone(h, v[d] ?? 0)) doneDays++;
    }
  }
  return scheduled === 0 ? 0 : doneDays / scheduled;
}

/** The `days` days ending today, oldest first, whatever the start date. Level 0–4. */
export function heatmap(h: Habit, v: Values, today: string, days: number): HeatCell[] {
  const end = mustDate(today);
  const t = target(h);
  const cells: HeatCell[] = [];
  for (let d = addDays(end, -(days - 1)); d <= end; d = addDays(d, 1)) {
    const value = v[d] ?? 0;
    const level = value > 0 ? Math.ceil((4 * Math.min(value, t)) / t) : 0;
    cells.push({ date: d, value, level });
  }
  return cells;
}

/**
 * Scheduled days not done, by weekday (0 = Monday), over the `days` days ending today. Today is
 * still open and never a miss. Weekly habits have no fixed days: always zeros.
 */
export function missedByWeekday(h: Habit, v: Values, today: string, days: number): number[] {
  const out = [0, 0, 0, 0, 0, 0, 0];
  const win = window(h, today, days);
  if (!win || h.schedule.type === 'weekly') return out;
  for (let d = win.from; d < win.to; d = addDays(d, 1)) {
    if (isScheduled(h, d) && !isDone(h, v[d] ?? 0)) out[weekdayIndex(d)]++;
  }
  return out;
}

export { daysBetween };
