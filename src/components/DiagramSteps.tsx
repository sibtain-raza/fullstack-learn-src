import { useEffect, useState } from 'react';
import type { Diagram, DiagramNode } from '../content/diagrams';

const NODE_W = 128;
const NODE_H = 50;
const GAP_X = 164;
const GAP_Y = 96;
const PAD = 16;

const x = (node: DiagramNode) => PAD + node.col * GAP_X;
const y = (node: DiagramNode) => PAD + node.row * GAP_Y;

/** Point where the line from a node's centre toward (tx, ty) leaves its box. */
function edgePoint(node: DiagramNode, tx: number, ty: number) {
  const cx = x(node) + NODE_W / 2;
  const cy = y(node) + NODE_H / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  const scale = Math.min(
    dx === 0 ? Infinity : NODE_W / 2 / Math.abs(dx),
    dy === 0 ? Infinity : NODE_H / 2 / Math.abs(dy),
  );
  return { x: cx + dx * scale, y: cy + dy * scale };
}

/** Steps through how a request moves through the architecture. */
export function DiagramSteps({ diagram }: { diagram: Diagram }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = diagram.steps.length - 1;

  // Auto-play walks through the steps every few seconds and stops on the last one. It never starts on its own.
  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStep((value) => value + 1), 3200);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  const current = diagram.steps[step];
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));

  const cols = Math.max(...diagram.nodes.map((node) => node.col)) + 1;
  const rows = Math.max(...diagram.nodes.map((node) => node.row)) + 1;
  const width = PAD * 2 + (cols - 1) * GAP_X + NODE_W;
  const height = PAD * 2 + (rows - 1) * GAP_Y + NODE_H;

  const isActiveEdge = (from: string, to: string) =>
    current.edges.some(([a, b]) => (a === from && b === to) || (a === to && b === from));

  return (
    <section className="diagram" aria-labelledby="diagram-title">
      <p className="eyebrow">Walk through it</p>
      <h2 id="diagram-title">{diagram.title ?? 'Architecture, step by step'}</h2>

      <div className="diagram-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={current.caption}>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto">
            <path className="diagram-arrow" d="M0 0 L10 5 L0 10 z" />
          </marker>
        </defs>

        {diagram.edges.map(([from, to]) => {
          const a = byId.get(from)!;
          const b = byId.get(to)!;
          const start = edgePoint(a, x(b) + NODE_W / 2, y(b) + NODE_H / 2);
          const end = edgePoint(b, x(a) + NODE_W / 2, y(a) + NODE_H / 2);
          const active = isActiveEdge(from, to);
          if (diagram.reveal && !active) return null;
          return (
            <line
              key={`${from}-${to}`}
              className={`diagram-edge${active ? ' is-active' : ''}`}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              markerEnd={active ? 'url(#arrow)' : undefined}
            />
          );
        })}

        {diagram.nodes.map((node) => (
          <g
            key={node.id}
            className={`diagram-node kind-${node.kind}${current.nodes.includes(node.id) ? ' is-active' : diagram.reveal ? ' is-ghost' : ''}`}
          >
            <rect x={x(node)} y={y(node)} width={NODE_W} height={NODE_H} rx="10" />
            <foreignObject x={x(node)} y={y(node)} width={NODE_W} height={NODE_H}>
              <div className="diagram-label">{node.label}</div>
            </foreignObject>
          </g>
        ))}
      </svg>
      </div>

      <p className="diagram-caption" aria-live="polite">
        <strong>
          Step {step + 1} of {diagram.steps.length}.
        </strong>{' '}
        {current.caption}
      </p>
      <div className="exercise-actions">
        <button type="button" className="btn btn-ghost btn-small" disabled={step === 0} onClick={() => { setPlaying(false); setStep(step - 1); }}>
          ← Back
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          disabled={step === last}
          onClick={() => { setPlaying(false); setStep(step + 1); }}
        >
          Next →
        </button>
        <button
          type="button"
          className="btn btn-primary btn-small diagram-play"
          aria-pressed={playing}
          onClick={() => {
            if (!playing && step >= last) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? '❚❚ Pause' : step >= last ? '↺ Replay' : '▶ Play'}
        </button>
        <span className="diagram-dots" aria-hidden="true">
          {diagram.steps.map((_, index) => (
            <span key={index} className={index === step ? 'is-current' : index < step ? 'is-past' : undefined} />
          ))}
        </span>
      </div>
    </section>
  );
}
