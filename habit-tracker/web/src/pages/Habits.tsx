export function Habits({ onLogout }: { onLogout: () => void }) {
  void onLogout;
  return <p className="muted">Habit management arrives in the next task.</p>;
}
