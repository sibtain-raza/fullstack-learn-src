import { describe, expect, it } from 'vitest';
import { blankHabit, scheduleLabel, validateHabit } from './habitRules';

describe('validateHabit', () => {
  const ok = blankHabit('2026-12-19');
  it('accepts a named daily habit', () => {
    expect(validateHabit({ ...ok, name: 'Read' })).toBeNull();
  });
  it.each([
    ['empty name', { name: '   ' }, /name/i],
    ['long name', { name: 'x'.repeat(81) }, /80/],
    ['count target 0', { name: 'W', kind: 'count', target: 0 }, /target/i],
    ['count target too big', { name: 'W', kind: 'count', target: 10001 }, /target/i],
    ['no weekdays', { name: 'W', schedule: { type: 'weekdays', weekdays: [] } }, /weekday/i],
    ['weekly 0', { name: 'W', schedule: { type: 'weekly', times_per_week: 0 } }, /times/i],
    ['weekly 8', { name: 'W', schedule: { type: 'weekly', times_per_week: 8 } }, /times/i],
    ['bad date', { name: 'W', start_date: '2026-02-30' }, /date/i],
  ] as const)('rejects %s', (_, patch, pattern) => {
    expect(validateHabit({ ...ok, ...patch } as typeof ok)).toMatch(pattern);
  });
});

describe('scheduleLabel', () => {
  it('describes each schedule', () => {
    expect(scheduleLabel({ type: 'daily' })).toBe('Every day');
    expect(scheduleLabel({ type: 'weekdays', weekdays: [4, 0, 2] })).toBe('Mon, Wed, Fri');
    expect(scheduleLabel({ type: 'weekly', times_per_week: 3 })).toBe('3× a week');
  });
});
