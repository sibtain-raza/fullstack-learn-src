import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface SidePanelProps {
  title: string;
  kicker: string;
  onClose: () => void;
  children: ReactNode;
}

/** A panel that slides in from the right. Escape or a click outside closes it and focus goes back where it was. */
export function SidePanel({ title, kicker, onClose, children }: SidePanelProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Kept in a ref so the effect below runs once per open, not on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('has-side-panel');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-side-panel');
      opener?.focus?.();
    };
  }, []);

  // Rendered on the body so a transformed parent (the phase card) cannot trap its fixed position.
  return createPortal(
    <div className="side-panel-backdrop" onClick={onClose}>
      <aside
        className="side-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="side-panel-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="side-panel-head">
          <div>
            <p className="eyebrow">{kicker}</p>
            <h2 id="side-panel-title">{title}</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-small" onClick={onClose} ref={closeRef}>
            Close
          </button>
        </header>
        <div className="side-panel-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
