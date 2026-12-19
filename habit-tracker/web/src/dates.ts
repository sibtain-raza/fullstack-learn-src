// Dates are 'YYYY-MM-DD' strings for the user's local calendar day. Arithmetic happens on UTC
// midnights so a daylight-saving change can never shift a day.

const pad = (n: number) => String(n).padStart(2, '0');

/** Today as the user's own clock sees it. Never use toISOString here: that is the UTC day. */
export function localToday(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toUTC(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(date: string, n: number): string {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

/** 0 = Monday … 6 = Sunday, matching the server. */
export function weekdayIndex(date: string): number {
  return (toUTC(date).getUTCDay() + 6) % 7;
}

export function formatLong(date: string): string {
  return toUTC(date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function formatShort(date: string): string {
  return toUTC(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The day to show after the clock moves on: someone looking at today keeps looking at today. */
export function followToday(viewing: string, previousToday: string, nowToday: string): string {
  return viewing === previousToday ? nowToday : viewing;
}
