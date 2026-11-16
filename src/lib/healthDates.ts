/** Day keys are local calendar dates written as YYYY-MM-DD. These helpers touch no browser state. */

const DAY_MS = 24 * 60 * 60 * 1000;

export function toKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: string, amount: number): string {
  const date = parseKey(key);
  date.setDate(date.getDate() + amount);
  return toKey(date);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / DAY_MS);
}

export function formatDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** 0 is Sunday. */
export function weekdayOf(key: string): number {
  return parseKey(key).getDay();
}
