import { useState, type FormEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Stack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { signInMessage, useAccount } from '../lib/account';
import { useSync } from '../lib/sync';

function when(iso: string | undefined): string {
  if (!iso) return 'not yet';
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Sign in with the root password to keep progress the same on every device. */
export function AccountCard() {
  const account = useAccount();
  const sync = useSync();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await account.signIn(password);
    if (!result.ok) setError(signInMessage(result));
    setPassword('');
    setBusy(false);
  }

  return (
    <Card>
      <Stack gap={3}>
        <Heading level={2}>Sync between devices</Heading>

        {account.status === 'checking' ? <Text type="supporting">Checking…</Text> : null}

        {account.status === 'unavailable' ? (
          <Text type="supporting">
            Sync is not reachable right now. Everything still works on this device, and it will sync once you are back online.
          </Text>
        ) : null}

        {account.status === 'unconfigured' ? (
          <Text type="supporting">Sign-in has not been set up on the server yet, so progress stays on this device.</Text>
        ) : null}

        {account.status === 'signedOut' ? (
          <form onSubmit={(event) => void submit(event)}>
            <Stack gap={3}>
              <Text type="supporting">
                Sign in with the site password and your progress follows you between phone and laptop. Without it, everything
                stays in this browser.
              </Text>
              <label className="hunter-field">
                <span>Password</span>
                <span className="hunter-field-input">
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </span>
              </label>
              {error ? (
                <span role="alert">
                  <Text type="supporting">{error}</Text>
                </span>
              ) : null}
              <Stack direction="horizontal" gap={2}>
                <Button label={busy ? 'Signing in…' : 'Sign in'} type="submit" isDisabled={busy || password.length === 0} />
              </Stack>
            </Stack>
          </form>
        ) : null}

        {account.status === 'signedIn' ? (
          <Stack gap={3}>
            <span role="status" aria-live="polite">
              <Text type="supporting">
                {sync.status === 'syncing'
                  ? 'Syncing…'
                  : sync.status === 'error'
                    ? (sync.error ?? 'Could not sync.')
                    : `Signed in. Progress syncs between your devices. Last synced ${when(sync.lastSyncAt)}.`}
              </Text>
            </span>
            <Stack direction="horizontal" gap={2} wrap="wrap">
              <Button label="Sync now" onClick={sync.syncNow} isDisabled={sync.status === 'syncing'} />
              <Button label="Sign out" onClick={() => void account.signOut()} />
            </Stack>
          </Stack>
        ) : null}
      </Stack>
    </Card>
  );
}
