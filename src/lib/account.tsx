import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, getSession, signIn as apiSignIn, signOut as apiSignOut } from './api';

export type AccountStatus =
  /** Asking the server whether this browser is signed in. */
  | 'checking'
  | 'signedOut'
  | 'signedIn'
  /** The server has no root password yet. */
  | 'unconfigured'
  /** No reachable server, for example when running without the API. Everything still works locally. */
  | 'unavailable';

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: 'wrong' | 'locked' | 'unconfigured' | 'unavailable'; retryAfterSeconds?: number };

interface AccountApi {
  status: AccountStatus;
  signIn: (password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  /** Asks the server again, for example after it answered 401 because the session ended. */
  refresh: () => Promise<void>;
}

const AccountContext = createContext<AccountApi | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AccountStatus>('checking');

  const refresh = useCallback(async () => {
    try {
      const session = await getSession();
      setStatus(!session.configured ? 'unconfigured' : session.authenticated ? 'signedIn' : 'signedOut');
    } catch {
      setStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (password: string): Promise<SignInResult> => {
    try {
      await apiSignIn(password);
      setStatus('signedIn');
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return { ok: false, reason: 'wrong' };
        if (error.status === 429) return { ok: false, reason: 'locked', retryAfterSeconds: error.payload?.retryAfterSeconds };
        if (error.status === 503) return { ok: false, reason: 'unconfigured' };
      }
      return { ok: false, reason: 'unavailable' };
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiSignOut();
    } catch {
      // The cookie may still be set; the next check will say so.
    }
    await refresh();
  }, [refresh]);

  const value = useMemo(() => ({ status, signIn, signOut, refresh }), [status, signIn, signOut, refresh]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountApi {
  const context = useContext(AccountContext);
  if (!context) throw new Error('useAccount must be used inside AccountProvider');
  return context;
}

/** A readable sentence for a failed sign-in. */
export function signInMessage(result: Extract<SignInResult, { ok: false }>): string {
  switch (result.reason) {
    case 'wrong':
      return 'Wrong password.';
    case 'locked': {
      const minutes = Math.max(1, Math.ceil((result.retryAfterSeconds ?? 900) / 60));
      return `Too many wrong tries. Try again in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
    }
    case 'unconfigured':
      return 'Sign-in is not set up on the server yet.';
    default:
      return 'Could not reach the server. Check your connection and try again.';
  }
}
