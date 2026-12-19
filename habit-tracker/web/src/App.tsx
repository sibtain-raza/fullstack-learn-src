import { useEffect, useState } from 'react';
import { api, setOnUnauthorized } from './api';
import { useRoute } from './route';
import { Login } from './pages/Login';
import { Today } from './pages/Today';
import { Habits } from './pages/Habits';
import { HabitDetail } from './pages/HabitDetail';

export function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const route = useRoute();

  useEffect(() => {
    setOnUnauthorized(() => setAuthed(false));
    api.session().then(setAuthed, (e) => setError(String(e.message ?? e)));
  }, []);

  if (error) return <main className="page"><p className="error" role="alert">Can't reach the server: {error}</p></main>;
  if (authed === null) return <main className="page"><p className="muted">Loading…</p></main>;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  return (
    <div className="app">
      <nav className="tabs" aria-label="Main">
        <a href="#/" aria-current={route.name === 'today' ? 'page' : undefined}>
          <span aria-hidden="true">☀️</span> Today
        </a>
        <a href="#/habits" aria-current={route.name !== 'today' ? 'page' : undefined}>
          <span aria-hidden="true">📋</span> Habits
        </a>
      </nav>
      <main className="page">
        {route.name === 'today' && <Today />}
        {route.name === 'habits' && <Habits onLogout={() => setAuthed(false)} />}
        {route.name === 'habit' && <HabitDetail id={route.id} />}
      </main>
    </div>
  );
}
