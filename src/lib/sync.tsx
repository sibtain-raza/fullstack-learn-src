import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAccount } from './account';
import { ApiError, getRemote, putRemote } from './api';
import { useProgress, type ProgressState } from './progress';
import { planSync, stable } from './syncMerge';

/**
 * Keeps learning progress the same on every device you sign in on.
 *
 * Each device remembers which server version it last saw (`base`) and whether it has changes the server has
 * not seen (`dirty`). Then:
 *   - nothing changed here, server moved on  -> take the server's copy (so deletions travel too)
 *   - changed here, server unchanged         -> upload
 *   - changed on both                        -> merge (keeping everything), then upload
 * The server only accepts an upload made on top of the version you saw, so nothing is overwritten by accident.
 */

const META_KEY = 'jvm-path:sync:v1';

interface Meta {
  base: number;
  dirty: boolean;
  lastSyncAt?: string;
}

function loadMeta(): Meta {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(META_KEY) ?? 'null') as Partial<Meta> | null;
    return { base: Number(parsed?.base) || 0, dirty: Boolean(parsed?.dirty), lastSyncAt: parsed?.lastSyncAt };
  } catch {
    return { base: 0, dirty: false };
  }
}

function saveMeta(meta: Meta) {
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Sync still works for this session.
  }
}

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error';

interface SyncApi {
  status: SyncStatus;
  lastSyncAt?: string;
  error?: string;
  syncNow: () => void;
}

const SyncContext = createContext<SyncApi | null>(null);

const DEBOUNCE_MS = 2500;
const POLL_MS = 60_000;
const RETRY_MS = 30_000;

export function SyncProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const { state, importJson } = useProgress();
  const [view, setView] = useState<Omit<SyncApi, 'syncNow'>>(() => ({ status: 'off', lastSyncAt: loadMeta().lastSyncAt }));

  const meta = useRef<Meta>(loadMeta());
  const stateRef = useRef(state);
  stateRef.current = state;
  const importRef = useRef(importJson);
  importRef.current = importJson;
  const refreshAccount = useRef(account.refresh);
  refreshAccount.current = account.refresh;

  const changes = useRef(0);
  const skipNext = useRef(false);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const apply = useCallback((next: ProgressState) => {
    skipNext.current = true;
    stateRef.current = next;
    importRef.current(JSON.stringify({ app: 'jvm-path', state: next }));
  }, []);

  const commit = useCallback((next: Meta) => {
    meta.current = next;
    saveMeta(next);
  }, []);

  /** Uploads on top of a version. Returns the new version, or null when the server had moved on. */
  const tryPut = useCallback(async (data: ProgressState, base: number): Promise<number | null> => {
    try {
      return (await putRemote('progress', data, base)).version;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) return null;
      throw error;
    }
  }, []);

  const runSync = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    let failed = false;
    setView((current) => ({ ...current, status: 'syncing', error: undefined }));
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const startChanges = changes.current;
        const remote = await getRemote<Partial<ProgressState>>('progress');
        const plan = planSync({
          local: stateRef.current,
          remote,
          meta: meta.current,
          editedMeanwhile: changes.current !== startChanges,
        });

        if (plan.kind === 'idle') break;
        if (plan.kind === 'adopt') {
          apply(plan.state);
          commit({ base: plan.version, dirty: false, lastSyncAt: new Date().toISOString() });
          break;
        }
        if (plan.merged && stable(plan.state) !== stable(stateRef.current)) apply(plan.state);
        const saved = await tryPut(plan.state, plan.base);
        if (saved === null) continue; // the server moved on while we were working; look again
        commit({ base: saved, dirty: changes.current !== startChanges, lastSyncAt: new Date().toISOString() });
        break;
      }
      setView({ status: 'idle', lastSyncAt: meta.current.lastSyncAt });
    } catch (error) {
      failed = true;
      if (error instanceof ApiError && error.status === 401) void refreshAccount.current();
      setView((current) => ({
        ...current,
        status: 'error',
        error: error instanceof ApiError && error.status === 401 ? 'Signed out. Sign in again to keep syncing.' : 'Could not reach the server. It will try again.',
      }));
    } finally {
      running.current = false;
      if (again.current || meta.current.dirty) {
        again.current = false;
        window.clearTimeout(timer.current);
        // After a failure wait longer, so a dead connection is not hammered.
        timer.current = window.setTimeout(() => void runSync(), failed ? RETRY_MS : DEBOUNCE_MS);
      }
    }
  }, [apply, commit, tryPut]);

  // Every local edit marks this device as having something the server has not seen. Only a real change to the
  // progress data counts, not a re-run because the sign-in status changed.
  const previous = useRef(state);
  useEffect(() => {
    if (previous.current === state) return;
    previous.current = state;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    changes.current += 1;
    commit({ ...meta.current, dirty: true });
    if (account.status === 'signedIn') {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void runSync(), DEBOUNCE_MS);
    }
  }, [state, account.status, commit, runSync]);

  // While signed in: sync now, again when the tab comes back, and once a minute.
  useEffect(() => {
    if (account.status !== 'signedIn') {
      setView((current) => (current.status === 'off' ? current : { ...current, status: 'off', error: undefined }));
      return;
    }
    void runSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    const poll = window.setInterval(() => void runSync(), POLL_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      window.clearInterval(poll);
      window.clearTimeout(timer.current);
    };
  }, [account.status, runSync]);

  const value = useMemo<SyncApi>(() => ({ ...view, syncNow: () => void runSync() }), [view, runSync]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncApi {
  const context = useContext(SyncContext);
  if (!context) throw new Error('useSync must be used inside SyncProvider');
  return context;
}
