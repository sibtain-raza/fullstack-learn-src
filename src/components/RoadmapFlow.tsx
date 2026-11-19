import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Track } from '../content/types';

const NODE_W = 176;
const NODE_H = 102;
const GAP_X = 226;
const GAP_Y = 154;
const CHIP_W = 54;
const CHIP_H = 22;
const CHIP_GAP = 6;
const PAD = 14;

interface Placed {
  track: Track;
  col: number;
  row: number;
  index: number;
}

/** Column = how many tracks must come first (longest chain); row = order within the column. */
function place(tracks: Track[]): Placed[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const needs = (byId.get(id)?.requires ?? []).filter((other) => byId.has(other));
    const value = needs.length ? 1 + Math.max(...needs.map(depthOf)) : 0;
    depth.set(id, value);
    return value;
  };
  const used = new Map<number, number>();
  return tracks.map((track, index) => {
    const col = depthOf(track.id);
    const row = used.get(col) ?? 0;
    used.set(col, row + 1);
    return { track, col, row, index };
  });
}

const x = (node: Placed) => PAD + node.col * GAP_X;
const y = (node: Placed) => PAD + node.row * GAP_Y;

export interface FlowProject {
  id: string;
  /** Short label, such as "P3". */
  label: string;
  title: string;
  done: number;
  total: number;
}

interface Props {
  tracks: Track[];
  percentOf: (track: Track) => number;
  projectsOf: (trackId: string) => FlowProject[];
  /** Track ids of a shorter route through the path, if the path has one. */
  route?: string[];
  routeLabel?: string;
  onSelect: (trackId: string) => void;
}

/**
 * The whole path as a map: tracks are boxes, prerequisites are arrows. Energy flows along the arrows you have earned,
 * the box you are on pulses, and Play walks the path one track at a time.
 */
export function RoadmapFlow({ tracks, percentOf, projectsOf, route, routeLabel = 'Job-first route', onSelect }: Props) {
  const [mode, setMode] = useState<'all' | 'route'>('all');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  const placed = useMemo(() => place(tracks), [tracks]);
  const byId = useMemo(() => new Map(placed.map((node) => [node.track.id, node])), [placed]);
  const routeIds = useMemo(() => (route ?? []).filter((id) => byId.has(id)), [route, byId]);
  const routeOn = mode === 'route' && routeIds.length > 0;
  const order = routeOn ? routeIds.map((id) => byId.get(id)!) : placed;
  const last = order.length - 1;

  useEffect(() => setStep(0), [mode]);
  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStep((value) => value + 1), 3000);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  const cols = Math.max(...placed.map((node) => node.col)) + 1;
  const rows = Math.max(...placed.map((node) => node.row)) + 1;
  const width = PAD * 2 + (cols - 1) * GAP_X + NODE_W;
  const hasProjects = placed.some((node) => projectsOf(node.track.id).length > 0);
  const height = PAD * 2 + (rows - 1) * GAP_Y + NODE_H + (hasProjects ? CHIP_H + 14 : 0);

  // "You are here": the first track on the chosen route that is not finished.
  const current = order.find((node) => percentOf(node.track) < 100)?.track.id;
  const focus = playing || step > 0 ? order[Math.min(step, last)]?.track.id : undefined;
  const onRoute = (id: string) => !routeOn || routeIds.includes(id);

  const edges = placed.flatMap((to) =>
    to.track.requires
      .map((id) => byId.get(id))
      .filter((from): from is Placed => Boolean(from))
      .map((from) => ({ from, to })),
  );
  const focusNode = focus ? byId.get(focus) : undefined;
  const lessonsIn = (track: Track) => track.lessons.length;
  const minutesIn = (track: Track) => track.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);

  return (
    <section className="flow" aria-labelledby="flow-title">
      <div className="flow-head">
        <div>
          <p className="eyebrow">See the flow</p>
          <h2 id="flow-title">How the tracks connect</h2>
        </div>
        {routeIds.length > 0 ? (
          <div className="path-switch" role="group" aria-label="Which route to show">
            <button type="button" className="path-switch-option" aria-pressed={mode === 'all'} onClick={() => setMode('all')}>
              Full path
            </button>
            <button type="button" className="path-switch-option" aria-pressed={mode === 'route'} onClick={() => setMode('route')}>
              {routeLabel}
            </button>
          </div>
        ) : null}
      </div>

      <div className="flow-scroll">
        <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Tracks and their prerequisites">
          <defs>
            <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto">
              <path className="flow-arrow-head" d="M0 0 L10 5 L0 10 z" />
            </marker>
          </defs>

          {edges.map(({ from, to }) => {
            const sx = x(from) + NODE_W;
            const sy = y(from) + NODE_H / 2;
            const tx = x(to);
            const ty = y(to) + NODE_H / 2;
            const d = `M ${sx} ${sy} C ${sx + 46} ${sy}, ${tx - 46} ${ty}, ${tx} ${ty}`;
            const earned = percentOf(from.track) >= 100 || from.track.id === current;
            const inRoute = routeOn && routeIds.includes(from.track.id) && routeIds.includes(to.track.id);
            const lit = focusNode ? focusNode.track.id === to.track.id : earned || inRoute;
            const dim = routeOn && !inRoute;
            return (
              <g key={`${from.track.id}-${to.track.id}`} className={`flow-edge${lit ? ' is-lit' : ''}${dim ? ' is-off' : ''}`} style={{ '--i': to.index } as CSSProperties}>
                <path className="flow-edge-base" d={d} pathLength={1} markerEnd={lit ? 'url(#flow-arrow)' : undefined} />
                {lit ? <path className="flow-edge-flow" d={d} /> : null}
              </g>
            );
          })}

          {placed.map((node) => {
            const { track } = node;
            const percent = percentOf(track);
            const done = percent >= 100;
            const projects = projectsOf(track.id);
            const cls = [
              'flow-node',
              `accent-${track.accent}`,
              done ? 'is-done' : '',
              track.id === current ? 'is-current' : '',
              focus === track.id ? 'is-focus' : '',
              onRoute(track.id) ? '' : 'is-off',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <g key={track.id} className={cls} style={{ '--i': node.index } as CSSProperties}>
                <rect x={x(node)} y={y(node)} width={NODE_W} height={NODE_H} rx="12" />
                <foreignObject x={x(node)} y={y(node)} width={NODE_W} height={NODE_H}>
                  <button type="button" className="flow-card" onClick={() => onSelect(track.id)} aria-label={`${track.title}: ${percent}% complete. Open this track`}>
                    <span className="flow-kicker">
                      {track.kicker}
                      {done ? <span className="flow-check"> ✓</span> : null}
                      {track.id === current ? <span className="flow-here">you are here</span> : null}
                    </span>
                    <span className="flow-title">{track.title}</span>
                    <span className="flow-bar" aria-hidden="true">
                      <span style={{ width: `${percent}%` }} />
                    </span>
                    <span className="flow-meta">
                      {lessonsIn(track)} lessons{projects.length > 0 ? ` · ${projects.length} project${projects.length > 1 ? 's' : ''}` : ''}
                    </span>
                  </button>
                </foreignObject>
                {projects.map((project, chip) => {
                  const cx = x(node) + chip * (CHIP_W + CHIP_GAP);
                  const cy = y(node) + NODE_H + 10;
                  const fraction = project.total === 0 ? 0 : project.done / project.total;
                  return (
                    <a key={project.id} href={`#/project/${project.id}`} className={`flow-chip${fraction >= 1 ? ' is-done' : ''}`}>
                      <title>{`${project.title}: ${project.done} of ${project.total} steps done`}</title>
                      <rect className="flow-chip-box" x={cx} y={cy} width={CHIP_W} height={CHIP_H} rx="11" />
                      <rect className="flow-chip-fill" x={cx} y={cy} width={CHIP_W * fraction} height={CHIP_H} rx="11" />
                      <text x={cx + CHIP_W / 2} y={cy + CHIP_H / 2} textAnchor="middle" dominantBaseline="central">
                        {project.label}
                      </text>
                    </a>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      <p className="flow-caption" aria-live="polite">
        {focusNode ? (
          <>
            <strong>
              Step {Math.min(step, last) + 1} of {order.length}: {focusNode.track.title}.
            </strong>{' '}
            {lessonsIn(focusNode.track)} lessons, about {Math.round(minutesIn(focusNode.track) / 60)} hours.{' '}
            {focusNode.track.requires.length > 0 ? 'It builds on the tracks with arrows into it. ' : 'You can start here. '}
            {projectsOf(focusNode.track.id).length > 0
              ? `Then build: ${projectsOf(focusNode.track.id).map((project) => project.title).join('; ')}.`
              : ''}
          </>
        ) : routeOn ? (
          'The highlighted route is the shortest way to job-ready skills. The dimmed tracks add depth, so come back to them.'
        ) : (
          'Arrows point from a track to the tracks that build on it. Glowing arrows are the ones you have earned. Click a track to jump to its lessons.'
        )}
      </p>
      <div className="exercise-actions">
        <button
          type="button"
          className="btn btn-primary btn-small diagram-play"
          aria-pressed={playing}
          onClick={() => {
            if (!playing && (step >= last || !focus)) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? '❚❚ Pause' : step >= last && focus ? '↺ Replay' : '▶ Play the path'}
        </button>
        {focus ? (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => { setPlaying(false); setStep(0); }}>
            Reset
          </button>
        ) : null}
        <span className="diagram-dots" aria-hidden="true">
          {order.map((node, index) => (
            <span key={node.track.id} className={focus && index === step ? 'is-current' : focus && index < step ? 'is-past' : undefined} />
          ))}
        </span>
      </div>
    </section>
  );
}
