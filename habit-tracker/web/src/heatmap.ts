import type { HeatCell } from './api';
import { weekdayIndex } from './dates';

export interface PlacedCell extends HeatCell {
  row: number; // 0 = Monday
  col: number; // week column, 0 = oldest
}

/** Places cells (oldest first, consecutive days) on a week grid with Monday on top. */
export function layoutCells(cells: HeatCell[]): PlacedCell[] {
  if (cells.length === 0) return [];
  const offset = weekdayIndex(cells[0].date);
  return cells.map((c, i) => ({ ...c, row: (offset + i) % 7, col: Math.floor((offset + i) / 7) }));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One label per month, at the column holding its first day (or the first column for the opening month). */
export function monthLabels(placed: PlacedCell[]): { col: number; label: string }[] {
  return placed
    .filter((c, i) => i === 0 || c.date.endsWith('-01'))
    .map((c) => ({ col: c.col, label: MONTHS[Number(c.date.slice(5, 7)) - 1] }));
}
