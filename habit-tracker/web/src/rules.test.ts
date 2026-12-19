// A one-to-one port of internal/habit/*_test.go: same inputs, same expected numbers.
import { describe, expect, it } from 'vitest';
import type { Habit } from './api';
import { addDays, weekdayIndex } from './dates';
import {
  bestStreak, currentStreak, heatmap, isDone, isScheduled, missedByWeekday, rate, weekStart, type Values,
} from './rules';

const today = '2026-12-19'; // a Saturday

function daily(): Habit {
  return {
    id: 1, name: 'Read', emoji: '', color: '', kind: 'check', target: 1, unit: '',
    schedule: { type: 'daily' }, start_date: '2026-01-01', archived: false, position: 1,
  };
}

function done(...dates: string[]): Values {
  return Object.fromEntries(dates.map((d) => [d, 1]));
}

function streaks(h: Habit, v: Values, day: string): [number, number] {
  return [currentStreak(h, v, day), bestStreak(h, v, day)];
}

describe('schedule', () => {
  it('isScheduled', () => {
    const mwf: Habit = { ...daily(), schedule: { type: 'weekdays', weekdays: [0, 2, 4] } };
    const weekly: Habit = { ...daily(), schedule: { type: 'weekly', times_per_week: 3 } };
    const late: Habit = { ...daily(), start_date: '2026-12-21' };
    const cases: [string, Habit, string, boolean][] = [
      ['daily any day', daily(), '2026-12-22', true],
      ['weekdays monday', mwf, '2026-12-21', true],
      ['weekdays tuesday', mwf, '2026-12-22', false],
      ['weekly every day', weekly, '2026-12-22', true],
      ['before start', late, '2026-12-20', false],
      ['on start', late, '2026-12-21', true],
    ];
    for (const [name, h, date, want] of cases) expect(isScheduled(h, date), name).toBe(want);
  });

  it('isDone', () => {
    const check = daily();
    expect(isDone(check, 0)).toBe(false);
    expect(isDone(check, 1)).toBe(true);
    const count: Habit = { ...daily(), kind: 'count', target: 8, unit: 'glasses' };
    expect(isDone(count, 7)).toBe(false);
    expect(isDone(count, 8)).toBe(true);
  });

  it('weekStartAndWeekday', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekdayIndex('2026-12-20')).toBe(6);
    expect(weekdayIndex('2026-12-14')).toBe(0);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('streaks', () => {
  it('streakDailyTodayOpen', () => {
    expect(streaks(daily(), done('2026-12-16', '2026-12-17', '2026-12-18'), today)[0]).toBe(3);
  });

  it('streakDailyTodayDone', () => {
    expect(streaks(daily(), done('2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'), today)[0]).toBe(4);
  });

  it('streakDailyGap', () => {
    expect(streaks(daily(), done('2026-12-15', '2026-12-17', '2026-12-18'), today)).toEqual([2, 2]);
  });

  it('streakWeekdaysSkipsUnscheduled', () => {
    const h: Habit = { ...daily(), schedule: { type: 'weekdays', weekdays: [0, 2, 4] } };
    expect(streaks(h, done('2026-12-14', '2026-12-16', '2026-12-18'), today)[0]).toBe(3);
  });

  it('streakWeeklyCurrentWeekInProgress', () => {
    const h: Habit = { ...daily(), start_date: '2026-11-30', schedule: { type: 'weekly', times_per_week: 3 } };
    const v = done('2026-11-30', '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-13', '2026-12-15');
    expect(streaks(h, v, today)).toEqual([2, 2]);
    v['2026-12-16'] = 1;
    v['2026-12-17'] = 1;
    expect(streaks(h, v, today)[0]).toBe(3);
  });

  it('streakWeeklyBrokenByMissedWeek', () => {
    const h: Habit = { ...daily(), start_date: '2026-11-30', schedule: { type: 'weekly', times_per_week: 1 } };
    expect(streaks(h, done('2026-11-30', '2026-12-15'), today)[0]).toBe(1);
  });

  it('streakRespectsStartDate', () => {
    const h: Habit = { ...daily(), start_date: '2026-12-18' };
    expect(streaks(h, done('2026-12-18', '2026-12-19'), today)[0]).toBe(2);
  });

  it('streakTargetRaised', () => {
    const h: Habit = { ...daily(), kind: 'count', target: 10 };
    expect(streaks(h, { '2026-12-17': 8, '2026-12-18': 8 }, today)).toEqual([0, 0]);
  });

  it('bestStreak', () => {
    const v = done('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-18');
    expect(streaks(daily(), v, today)).toEqual([1, 5]);
  });

  it('streakBadToday', () => {
    expect(() => currentStreak(daily(), {}, 'nope')).toThrow(/not a date/);
  });
});

describe('stats', () => {
  it('rateDaily', () => {
    const v = done('2026-12-13', '2026-12-14', '2026-12-15', '2026-12-17', '2026-12-19');
    expect(rate(daily(), v, today, 7)).toBeCloseTo(5 / 7, 9);
  });

  it('rateClippedToStart', () => {
    const h: Habit = { ...daily(), start_date: '2026-12-18' };
    expect(rate(h, done('2026-12-18', '2026-12-19'), today, 30)).toBeCloseTo(1, 9);
  });

  it('rateWeekly', () => {
    const h: Habit = { ...daily(), schedule: { type: 'weekly', times_per_week: 2 } };
    const v = done('2026-12-07', '2026-12-08', '2026-12-09', '2026-12-16');
    expect(rate(h, v, '2026-12-20', 14)).toBeCloseTo(0.75, 9);
  });

  it('rateNothingScheduled', () => {
    const h: Habit = { ...daily(), start_date: '2027-01-01' };
    expect(rate(h, {}, today, 30)).toBe(0);
  });

  it('heatmapLevels', () => {
    const h: Habit = { ...daily(), kind: 'count', target: 8 };
    const v = { '2026-12-15': 0, '2026-12-16': 2, '2026-12-17': 4, '2026-12-18': 8, '2026-12-19': 12 };
    const cells = heatmap(h, v, today, 5);
    expect(cells.map((c) => c.level)).toEqual([0, 1, 2, 4, 4]);
    expect(cells[0].date).toBe('2026-12-15');
    expect(cells[4]).toEqual({ date: today, value: 12, level: 4 });
    expect(heatmap(daily(), done(today), today, 1)[0].level).toBe(4);
    // Not in the Go tests: levels round up, so any progress shows.
    expect(heatmap(h, { [today]: 1 }, today, 1)[0].level).toBe(1);
  });

  it('missedByWeekday', () => {
    const v: Values = {};
    for (let d = '2026-12-06'; d <= today; d = addDays(d, 1)) if (weekdayIndex(d) !== 0) v[d] = 1;
    expect(missedByWeekday(daily(), v, today, 14)).toEqual([2, 0, 0, 0, 0, 0, 0]);
    // today is open, so it is not a miss
    expect(missedByWeekday(daily(), {}, today, 1)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
