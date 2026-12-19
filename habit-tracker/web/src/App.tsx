import { useEffect, useState } from 'react';
import { api } from './api';
import { StorageError } from './db';
import { useRoute } from './route';
import { Today } from './pages/Today';
import { Habits } from './pages/Habits';
import { HabitDetail } from './pages/HabitDetail';

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const route = useRoute();

  useEffect(() => {
    api.ready().then(
      () => setReady(true),
      (e) => setError(e instanceof StorageError
        ? "This browser won't let the app store data, so it can't run here. Try another browser, or turn off private browsing."
        : String((e as Error).message ?? e)),
    );
  }, []);

  if (error) return <main className="page"><p className="error" role="alert">{error}</p></main>;
  if (!ready) return <main className="page"><p className="muted">Loading…</p></main>;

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
        {route.name === 'habits' && <Habits edit={route.edit} />}
        {route.name === 'habit' && <HabitDetail id={route.id} />}
      </main>
    </div>
  );
}
