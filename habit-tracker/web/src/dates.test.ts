import { describe, expect, it } from 'vitest';
import { addDays, formatLong, localToday, weekdayIndex } from './dates';

describe('dates', () => {
  it('uses the local calendar day, not UTC', () => {
    expect(localToday(new Date(2026, 11, 19, 23, 50))).toBe('2026-12-19');
    expect(localToday(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
  });
  it('adds days across months, years and DST weekends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', -1)).toBe('2026-03-28');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('gives Monday as 0', () => {
    expect(weekdayIndex('2026-12-21')).toBe(0);
    expect(weekdayIndex('2026-12-20')).toBe(6);
  });
  it('formats a long label', () => {
    expect(formatLong('2026-12-19')).toContain('19');
  });
});

import { followToday } from './dates';

describe('followToday', () => {
  it('moves to the new day when the user was looking at today', () => {
    expect(followToday('2026-12-19', '2026-12-19', '2026-12-20')).toBe('2026-12-20');
  });
  it('stays on a past day the user chose', () => {
    expect(followToday('2026-12-15', '2026-12-19', '2026-12-20')).toBe('2026-12-15');
  });
  it('changes nothing on the same day', () => {
    expect(followToday('2026-12-19', '2026-12-19', '2026-12-19')).toBe('2026-12-19');
  });
});
