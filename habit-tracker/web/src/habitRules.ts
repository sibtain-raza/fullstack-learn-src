import type { NewHabit, Schedule } from './api';
import { WEEKDAYS } from './dates';

export const COLORS = ['#4f46e5', '#2563eb', '#0891b2', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#db2777'];

export function blankHabit(today: string): NewHabit {
  return {
    name: '', emoji: '', color: COLORS[0], kind: 'check', target: 1, unit: '',
    schedule: { type: 'daily' }, start_date: today, archived: false,
  };
}

function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** The same rules the server applies, so the form can explain a problem before saving. */
export function validateHabit(h: NewHabit): string | null {
  const name = h.name.trim();
  if (!name) return 'Give the habit a name.';
  if ([...name].length > 80) return 'Keep the name to 80 characters or fewer.';
  if (h.kind === 'count' && !(Number.isInteger(h.target) && h.target >= 1 && h.target <= 10000)) {
    return 'The daily target must be a whole number from 1 to 10000.';
  }
  const s = h.schedule;
  if (s.type === 'weekdays' && !(s.weekdays && s.weekdays.length > 0)) return 'Pick at least one weekday.';
  if (s.type === 'weekly' && !(s.times_per_week && s.times_per_week >= 1 && s.times_per_week <= 7)) {
    return 'Times per week must be from 1 to 7.';
  }
  if (!isDate(h.start_date)) return 'Pick a valid start date.';
  return null;
}

export function scheduleLabel(s: Schedule): string {
  if (s.type === 'weekdays') return [...(s.weekdays ?? [])].sort().map((d) => WEEKDAYS[d]).join(', ');
  if (s.type === 'weekly') return `${s.times_per_week}× a week`;
  return 'Every day';
}
