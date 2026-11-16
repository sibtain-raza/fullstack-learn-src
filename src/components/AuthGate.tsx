import { useState, type FormEvent, type ReactNode } from 'react';
import { signInMessage, useAccount } from '../lib/account';

/** Shows the sign-in form until this browser holds a valid session; the cookie then lasts 30 days. */
export function AuthGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Without a reachable or configured server there is nothing to sign in to, so the site stays open.
  if (account.status === 'signedIn' || account.status === 'unavailable' || account.status === 'unconfigured') {
    return <>{children}</>;
  }

  if (account.status === 'checking') {
    return <div className="study-page hunter-page" aria-busy="true" />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const result = await account.signIn(password);
    if (!result.ok) setError(signInMessage(result));
    setPassword('');
    setBusy(false);
  }

  return (
    <div className="study-page hunter-page">
      <header className="lesson-header">
        <h1 className="lesson-title">Sign in</h1>
        <p className="lesson-summary">This site is private. Sign in once and this browser stays signed in for 30 days.</p>
      </header>
      <form className="hunter-window hunter-gate" onSubmit={(event) => void submit(event)}>
        <label className="hunter-field">
          <span>Password</span>
          <span className="hunter-field-input">
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </span>
        </label>
        {error ? (
          <p className="hunter-gate-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy || password.length === 0}>
          {busy ? 'Working…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
