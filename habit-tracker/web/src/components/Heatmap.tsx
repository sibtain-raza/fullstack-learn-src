import { useEffect, useRef } from 'react';
import type { HeatCell } from '../api';
import { WEEKDAYS, formatShort } from '../dates';
import { layoutCells, monthLabels } from '../heatmap';

const CELL = 13;
const GAP = 3;
const LEFT = 28;
const TOP = 16;
const OPACITY = [0, 0.3, 0.5, 0.75, 1];

export function Heatmap({ cells, color, unit }: { cells: HeatCell[]; color: string; unit: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const placed = layoutCells(cells);
  const cols = placed.length ? placed[placed.length - 1].col + 1 : 0;
  const months = monthLabels(placed).filter((m, i, all) => !(i === 0 && all[1] && all[1].col - m.col < 3));
  const width = LEFT + cols * (CELL + GAP);
  const height = TOP + 7 * (CELL + GAP);

  // Show the newest weeks first on narrow screens.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [cells]);

  return (
    <div className="heatmap" ref={scroller}>
      <svg width={width} height={height} role="img" aria-label={`Activity over the last ${cells.length} days`}>
        {months.map((m) => (
          <text key={`${m.label}-${m.col}`} x={LEFT + m.col * (CELL + GAP)} y={10} className="heat-label">{m.label}</text>
        ))}
        {[0, 2, 4].map((r) => (
          <text key={r} x={0} y={TOP + r * (CELL + GAP) + CELL - 2} className="heat-label">{WEEKDAYS[r]}</text>
        ))}
        {placed.map((c) => (
          <rect key={c.date} x={LEFT + c.col * (CELL + GAP)} y={TOP + c.row * (CELL + GAP)} width={CELL} height={CELL} rx={3}
            className="heat-cell" style={c.level ? { fill: color, fillOpacity: OPACITY[c.level] } : undefined}>
            <title>{`${formatShort(c.date)}: ${c.value}${unit ? ` ${unit}` : c.value ? ' ✓' : ''}`}</title>
          </rect>
        ))}
      </svg>
      <div className="heat-legend" aria-hidden="true">
        Less
        {OPACITY.map((o, i) => (
          <svg key={i} width={CELL} height={CELL}>
            <rect width={CELL} height={CELL} rx={3} className="heat-cell" style={i ? { fill: color, fillOpacity: o } : undefined} />
          </svg>
        ))}
        More
      </div>
    </div>
  );
}
