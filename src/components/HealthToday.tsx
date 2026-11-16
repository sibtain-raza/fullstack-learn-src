import { useState, type ReactNode } from 'react';
import type { TodayGlance } from '../lib/healthToday';

/** Opens the section a heading sits in, then scrolls to it. */
export function jumpTo(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  const fold = heading.closest('details');
  if (fold && !fold.open) fold.open = true;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  heading.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** The whole day on one card: what is done, what is left, and the next thing to do. */
export function TodayCard({
  title,
  dateLabel,
  glance,
  penalty,
  streak,
}: {
  title: string;
  dateLabel: string;
  glance: TodayGlance;
  penalty: boolean;
  streak: number;
}) {
  const { items, done, total, next } = glance;
  return (
    <section className="hunter-window hc-today" id="today-top" aria-labelledby="today-title">
      <div className="hc-today-head">
        <div>
          <h2 id="today-title">{title}</h2>
          <span className="hc-today-date">{dateLabel}</span>
        </div>
        <div className="hc-today-count" aria-label={`${done} of ${total} done`}>
          <strong>{done}</strong>
          <span>/{total}</span>
        </div>
      </div>
      <span className="project-bar" aria-hidden="true">
        <span style={{ width: `${(done / total) * 100}%` }} />
      </span>
      <p className="hc-today-meta">
        <span>Streak {streak} {streak === 1 ? 'day' : 'days'}</span>
        {penalty ? <strong className="hc-warn">Penalty quest active</strong> : null}
      </p>
      {next ? (
        <button type="button" className="btn btn-primary hc-next" onClick={() => jumpTo(next.anchor)}>
          <span>Next: {next.label}</span>
          <small>{next.detail}</small>
        </button>
      ) : (
        <p className="hc-all-done" role="status">
          Everything for this day is done.
        </p>
      )}
      <ul className="hc-today-grid">
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" className={`hc-tile${item.done ? ' is-done' : ''}`} onClick={() => jumpTo(item.anchor)}>
              <span className="hc-tile-top">
                <span className="hc-tick" aria-hidden="true">
                  {item.done ? '✓' : ''}
                </span>
                <span className="hc-tile-label">{item.label}</span>
              </span>
              <span className="hc-tile-detail">
                {item.detail}
                <span className="sr-only">{item.done ? ', done' : ', not done'}</span>
              </span>
              <span className="project-bar" aria-hidden="true">
                <span style={{ width: `${item.progress * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A section that folds away. Closed by default on a phone so the page is not one long scroll. */
export function Fold({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(() => !window.matchMedia?.('(max-width: 720px)').matches);
  return (
    <section className="lesson-section hc-fold" aria-labelledby={id}>
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          <h2 id={id}>{title}</h2>
        </summary>
        {children}
      </details>
    </section>
  );
}

/** A round button at the corner of the screen on a phone, to get back to the Today card. */
export function TodayShortcut() {
  return (
    <button type="button" className="hc-fab" onClick={() => jumpTo('today-top')}>
      ↑ Today
    </button>
  );
}
