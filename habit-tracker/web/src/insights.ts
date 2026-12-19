import { WEEKDAYS } from './dates';

/** One sentence naming the weekday(s) missed most, or '' when nothing was missed. */
export function mostMissed(missed: number[]): string {
  const top = Math.max(0, ...missed);
  if (top === 0) return '';
  const days = missed.flatMap((n, d) => (n === top ? [WEEKDAYS[d]] : []));
  if (days.length === 1) return `You miss ${days[0]} most often.`;
  return `You miss ${days.slice(0, -1).join(', ')} and ${days[days.length - 1]} equally often.`;
}
