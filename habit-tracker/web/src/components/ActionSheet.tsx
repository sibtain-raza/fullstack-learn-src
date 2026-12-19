import { useEffect, useRef } from 'react';

export interface SheetAction {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

/** A menu that slides up from the bottom. Tapping outside, Cancel or Escape closes it. */
export function ActionSheet({ title, actions, onClose }: { title: string; actions: SheetAction[]; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <p className="sheet-title">{title}</p>
        {actions.map((a, i) => (
          <button key={a.label} ref={i === 0 ? first : undefined} className={a.danger ? 'danger' : undefined}
            onClick={() => { onClose(); a.onSelect(); }}>
            {a.label}
          </button>
        ))}
        <button className="sheet-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
