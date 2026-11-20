import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useProgress, type Sticky, type StickyColor } from '../lib/progress';

const COLORS: StickyColor[] = ['yellow', 'green', 'pink', 'blue'];
const MIN_W = 140;
const MIN_H = 80;
const MAX = 3000;
const COLLAPSED_H = 34;

/** The page a note belongs to: the hash route without its query, such as /lesson/mk-outbox. */
function currentPage(): string {
  return window.location.hash.replace(/^#/, '').split('?')[0] || '/';
}

function usePage(): string {
  const [page, setPage] = useState(currentPage);
  useEffect(() => {
    const update = () => setPage(currentPage());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return page;
}

/** The site's text-size setting zooms the body, so pointer pixels and note pixels differ by this factor. */
const zoomOf = () => parseFloat(getComputedStyle(document.body).zoom) || 1;

/** Keeps a note fully inside the width of the page, so it can never be lost off the right edge. */
const clampX = (x: number, w: number) => Math.max(0, Math.min(x, document.documentElement.clientWidth / zoomOf() - w));

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

interface NoteProps {
  sticky: Sticky;
  onSave: (sticky: Sticky) => void;
  onRemove: (id: string) => void;
}

function Note({ sticky, onSave, onRemove }: NoteProps) {
  const root = useRef<HTMLDivElement>(null);
  // While dragging the position lives here, so the rest of the app does not re-render on every pixel.
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState(sticky.text);
  const latest = useRef(sticky);
  latest.current = sticky;

  // Text is saved shortly after you stop typing. A change that arrives from another device replaces the draft
  // only when you are not in the middle of typing here.
  useEffect(() => {
    if (document.activeElement && root.current?.contains(document.activeElement)) return;
    setDraft(sticky.text);
  }, [sticky.text]);

  useEffect(() => {
    if (draft === latest.current.text) return;
    const timer = window.setTimeout(() => onSave({ ...latest.current, text: draft, updatedAt: new Date().toISOString() }), 500);
    return () => window.clearTimeout(timer);
  }, [draft, onSave]);

  // Dragging the corner changes the size; the browser does the resizing and we record the result.
  useEffect(() => {
    const el = root.current;
    if (!el || sticky.collapsed || typeof ResizeObserver === 'undefined') return;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = Math.round(el.offsetWidth);
        const h = Math.round(el.offsetHeight);
        const now = latest.current;
        if (Math.abs(w - now.w) > 2 || Math.abs(h - now.h) > 2) {
          onSave({ ...now, w: Math.min(MAX, Math.max(MIN_W, w)), h: Math.min(MAX, Math.max(MIN_H, h)), updatedAt: new Date().toISOString() });
        }
      }, 400);
    });
    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [sticky.collapsed, onSave]);

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return;
    const el = event.currentTarget;
    el.setPointerCapture(event.pointerId);
    const zoom = zoomOf();
    const startX = sticky.pinned ? event.clientX : event.pageX;
    const startY = sticky.pinned ? event.clientY : event.pageY;
    const from = { x: sticky.x, y: sticky.y };
    const to = { ...from };

    const move = (e: PointerEvent) => {
      const dx = ((sticky.pinned ? e.clientX : e.pageX) - startX) / zoom;
      const dy = ((sticky.pinned ? e.clientY : e.pageY) - startY) / zoom;
      to.x = Math.round(clampX(from.x + dx, latest.current.w));
      to.y = Math.max(0, Math.round(from.y + dy));
      setDrag({ ...to });
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      setDrag(null);
      onSave({ ...latest.current, x: to.x, y: to.y, updatedAt: new Date().toISOString() });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function togglePin() {
    // Keep the note where it appears on screen when it changes between page-anchored and window-anchored.
    const rect = root.current?.getBoundingClientRect();
    const zoom = zoomOf();
    const x = rect ? Math.round((sticky.pinned ? rect.left + window.scrollX : rect.left) / zoom) : sticky.x;
    const y = rect ? Math.round((sticky.pinned ? rect.top + window.scrollY : rect.top) / zoom) : sticky.y;
    onSave({ ...sticky, pinned: !sticky.pinned, x: clampX(x, sticky.w), y: Math.max(0, y), page: currentPage(), updatedAt: new Date().toISOString() });
  }

  const x = drag?.x ?? clampX(sticky.x, sticky.w);
  const y = drag?.y ?? sticky.y;
  const patch = (changes: Partial<Sticky>) => onSave({ ...sticky, ...changes, updatedAt: new Date().toISOString() });

  return (
    <div
      ref={root}
      className={`sticky-note color-${sticky.color}${sticky.pinned ? ' is-pinned' : ''}${sticky.collapsed ? ' is-collapsed' : ''}${drag ? ' is-dragging' : ''}`}
      style={{
        left: x,
        top: y,
        width: sticky.w,
        height: sticky.collapsed ? COLLAPSED_H : sticky.h,
        position: sticky.pinned ? 'fixed' : 'absolute',
      }}
      role="group"
      aria-label="Sticky note"
    >
      <div className="sticky-bar" onPointerDown={startDrag} title="Drag to move">
        <span className="sticky-colors">
          {COLORS.map((color) => (
            <button
              type="button"
              key={color}
              className={`sticky-dot dot-${color}${color === sticky.color ? ' is-current' : ''}`}
              aria-label={`Colour ${color}`}
              aria-pressed={color === sticky.color}
              onClick={() => patch({ color })}
            />
          ))}
        </span>
        <span className="sticky-actions">
          <button type="button" className={`sticky-btn${sticky.pinned ? ' is-on' : ''}`} aria-pressed={sticky.pinned} aria-label={sticky.pinned ? 'Unpin: keep this note on this page only' : 'Pin: show this note on every page'} title={sticky.pinned ? 'Pinned: shows on every page' : 'Pin to show on every page'} onClick={togglePin}>
            📌
          </button>
          <button type="button" className="sticky-btn" aria-label={sticky.collapsed ? 'Expand note' : 'Collapse note'} title={sticky.collapsed ? 'Expand' : 'Collapse'} onClick={() => patch({ collapsed: !sticky.collapsed })}>
            {sticky.collapsed ? '▢' : '–'}
          </button>
          <button
            type="button"
            className="sticky-btn"
            aria-label="Delete note"
            title="Delete"
            onClick={() => {
              if (!draft.trim() || window.confirm('Delete this note?')) onRemove(sticky.id);
            }}
          >
            ×
          </button>
        </span>
      </div>
      {sticky.collapsed ? null : (
        <textarea
          className="sticky-text"
          value={draft}
          placeholder="Write a note…"
          aria-label="Note text"
          onChange={(event) => setDraft(event.target.value)}
        />
      )}
    </div>
  );
}

/** Floating notes that can be dragged, resized, coloured and pinned. They sync with the rest of your progress. */
export function StickyNotes() {
  const { state, saveSticky, removeSticky } = useProgress();
  const page = usePage();
  const all = Object.values(state.stickies).filter((note) => !note.deleted);
  const visible = all.filter((note) => note.pinned || note.page === page);

  const add = useCallback(() => {
    const now = new Date().toISOString();
    const offset = (visible.length % 6) * 28;
    saveSticky({
      id: newId(),
      text: '',
      color: COLORS[all.length % COLORS.length],
      // Start in view, near the top of what the reader is looking at.
      x: clampX(40 + offset + window.scrollX / zoomOf(), 240),
      y: 110 + offset + window.scrollY / zoomOf(),
      w: 240,
      h: 180,
      pinned: false,
      collapsed: false,
      page,
      updatedAt: now,
    });
  }, [all.length, page, saveSticky, visible.length]);

  const hidden = all.length - visible.length;

  // Rendered on the page itself, outside the app, so page-anchored notes are measured from the top-left of the document.
  return createPortal(
    <>
      <div className="sticky-layer" aria-live="polite">
        {visible.map((note) => (
          <Note key={note.id} sticky={note} onSave={saveSticky} onRemove={removeSticky} />
        ))}
      </div>
      <button
        type="button"
        className="sticky-add"
        onClick={add}
        aria-label="Add a sticky note"
        title={hidden > 0 ? `Add a sticky note (${hidden} more on other pages)` : 'Add a sticky note'}
      >
        <span aria-hidden="true">＋</span> Note
        {hidden > 0 ? <span className="sticky-count">{hidden}</span> : null}
      </button>
    </>,
    document.body,
  );
}
