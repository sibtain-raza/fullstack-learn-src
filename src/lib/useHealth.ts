import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, putRemote } from './api';
import { EMPTY_DAY, isState, type DayLog, type HealthState, type Profile } from './health';
import { mergeHealth } from './syncMerge';

export type SaveStatus = 'saved' | 'saving' | 'offline';

const SAVE_DELAY_MS = 1000;
const RETRY_MS = 15_000;

/**
 * Holds the health log and saves every change to the server. Two devices editing at once is handled by
 * merging: if the server has moved on, its copy is merged with this one and saved again.
 */
export function useHealth(initial: HealthState, startVersion: number) {
  const [state, setState] = useState<HealthState>(initial);
  const [save, setSave] = useState<SaveStatus>('saved');

  const version = useRef(startVersion);
  const latest = useRef(state);
  latest.current = state;
  const dirty = useRef(false);
  const mounted = useRef(false);
  const saving = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    setSave('saving');
    let failed = false;
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const snapshot = latest.current;
        try {
          version.current = (await putRemote('health', snapshot, version.current)).version;
          if (latest.current === snapshot) dirty.current = false;
          break;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
          // Another device saved first: merge its copy with this one, then try again.
          version.current = error.payload?.version ?? version.current;
          if (isState(error.payload?.data)) {
            const merged = mergeHealth(latest.current, error.payload.data);
            latest.current = merged;
            setState(merged);
          }
        }
      }
      setSave(dirty.current ? 'saving' : 'saved');
    } catch {
      failed = true;
      setSave('offline');
    } finally {
      saving.current = false;
      if (dirty.current) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void flush(), failed ? RETRY_MS : SAVE_DELAY_MS);
      }
    }
  }, []);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [state, flush]);

  // Do not leave a change waiting when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && dirty.current) void flush();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.clearTimeout(timer.current);
    };
  }, [flush]);

  const updateDay = useCallback((key: string, change: (log: DayLog) => DayLog) => {
    setState((current) => ({
      ...current,
      days: { ...current.days, [key]: change({ ...EMPTY_DAY, ...current.days[key] }) },
    }));
  }, []);

  /** Records the next stage of a skill path as cleared on the given day. */
  const clearStage = useCallback((path: string, key: string) => {
    setState((current) => {
      const skills = current.skills ?? {};
      return { ...current, skills: { ...skills, [path]: [...(skills[path] ?? []), key] } };
    });
  }, []);

  const undoStage = useCallback((path: string) => {
    setState((current) => {
      const skills = current.skills ?? {};
      return { ...current, skills: { ...skills, [path]: (skills[path] ?? []).slice(0, -1) } };
    });
  }, []);

  /** Starts or cancels a lighter week beginning on the given day. */
  const toggleDeload = useCallback((start: string) => {
    setState((current) => {
      const list = current.deloads ?? [];
      return { ...current, deloads: list.includes(start) ? list.filter((day) => day !== start) : [...list, start].sort() };
    });
  }, []);

  /** Starts the 60-day plan with day 1 on the given date, or starts it again. */
  const startPlan = useCallback((startDate: string) => {
    setState((current) => ({ ...current, plan: { startDate } }));
  }, []);

  const updateSettings = useCallback((patch: NonNullable<HealthState['settings']>) => {
    setState((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  }, []);

  const updateProfile = useCallback((patch: Partial<Profile>) => {
    setState((current) => ({ ...current, profile: { ...current.profile, ...patch } }));
  }, []);

  const exportJson = useCallback(
    () => JSON.stringify({ app: 'jvm-path-health', version: 1, exportedAt: new Date().toISOString(), state }, null, 2),
    [state],
  );

  /** Replaces the log with a backup. Returns an error message, or undefined on success. */
  const importJson = useCallback((text: string): string | undefined => {
    try {
      const parsed = JSON.parse(text) as { app?: string; state?: unknown };
      if (parsed.app !== 'jvm-path-health' || !isState(parsed.state)) return 'This file is not a health backup.';
      setState(parsed.state);
      return undefined;
    } catch {
      return 'This file could not be read.';
    }
  }, []);

  return { state, save, updateDay, updateProfile, updateSettings, toggleDeload, startPlan, clearStage, undoStage, exportJson, importJson };
}
