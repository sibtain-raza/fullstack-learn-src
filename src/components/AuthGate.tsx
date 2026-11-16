import { useState, type FormEvent, type ReactNode } from 'react';
import { signInMessage, useAccount } from '../lib/account';

/** Shows the sign-in form until this browser holds a valid session; the cookie then lasts 30 days. */
export function AuthGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  // Without a reachable or configured server there is nothing to sign in to, so the site stays open.
  if (account.status === 'signedIn' || account.status === 'unavailable' || account.status === 'unconfigured') {
    return <>{children}</>;
  }

  if (account.status === 'checking') {
    return <div className="gate" aria-busy="true" />;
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
    <main className="gate">
      <section className="gate-brand" aria-hidden="true">
        <span className="gate-mark">&lt;/&gt;</span>
        <h2 className="gate-brand-title">Your study path, on every device.</h2>
        <ul className="gate-points">
          <li>Lessons, quizzes and notes in one place</li>
          <li>Progress that follows you between phone and laptop</li>
          <li>Signed in once per browser for 30 days</li>
        </ul>
      </section>
      <section className="gate-panel">
        <form className="gate-card" onSubmit={(event) => void submit(event)}>
          <span className="gate-mark gate-mark-small" aria-hidden="true">
            &lt;/&gt;
          </span>
          <h1 className="gate-title">Welcome back</h1>
          <p className="gate-lead">This site is private. Enter the password to continue.</p>
          <label className="gate-field" htmlFor="gate-password">
            Password
          </label>
          <div className={`gate-input${error ? ' has-error' : ''}`}>
            <input
              id="gate-password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              autoFocus
              enterKeyHint="go"
              value={password}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'gate-error' : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError('');
              }}
            />
            <button
              type="button"
              className="gate-toggle"
              aria-pressed={show}
              onClick={() => setShow((value) => !value)}
            >
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          <p id="gate-error" className="gate-error" role="alert">
            {error}
          </p>
          <button type="submit" className="btn btn-primary gate-submit" disabled={busy || password.length === 0}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="gate-foot">Stays signed in on this browser for 30 days.</p>
        </form>
      </section>
    </main>
  );
}
