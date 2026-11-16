export function HighlightButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="hl-btn"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? 'Remove highlight' : 'Highlight this line'}
      title={on ? 'Remove highlight' : 'Highlight this line'}
    >
      {on ? '★' : '☆'}
    </button>
  );
}
