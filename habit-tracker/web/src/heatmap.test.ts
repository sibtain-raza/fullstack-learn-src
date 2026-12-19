import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { layoutCells, monthLabels } from './heatmap';

describe('layoutCells', () => {
  const days = Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-12-20', i), value: 0, level: 0 }));
  const placed = layoutCells(days);
  it('puts Monday on row 0 and starts at the first cell\'s weekday', () => {
    expect(placed[0]).toMatchObject({ date: '2025-12-20', row: 5, col: 0 }); // a Saturday
    expect(placed[2]).toMatchObject({ date: '2025-12-22', row: 0, col: 1 }); // the next Monday
  });
  it('ends on the last day in the last column', () => {
    const last = placed[placed.length - 1];
    expect(last.date).toBe('2026-12-19');
    expect(last.row).toBe(5);
    expect(last.col).toBe(52);
  });
  it('labels the first column of each month', () => {
    const months = monthLabels(placed);
    expect(months[0]).toEqual({ col: 0, label: 'Dec' });
    expect(months.find((m) => m.label === 'Jan')?.col).toBe(2);
  });
});
