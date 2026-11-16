import { useEffect, useState, useSyncExternalStore } from 'react';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'done' | 'break';

export interface FocusState {
  /** Focus mode is on: the lesson shows one section at a time with a timer. */
  on: boolean;
  /** Length of one focus session, in minutes. */
  minutes: number;
  status: TimerStatus;
  /** Epoch ms when a running timer or break ends. */
  endsAt: number;
  /** Time left while idle or paused. */
  remainingMs: number;
}

const KEY = 'jvm-path:focus';
export const BREAK_MINUTES = 5;
export const FOCUS_LENGTHS = [10, 15, 20, 25, 30];
const STATUSES: TimerStatus[] = ['idle', 'running', 'paused', 'done', 'break'];

const fresh = (minutes = 20): FocusState => ({ on: false, minutes, status: 'idle', endsAt: 0, remainingMs: minutes * 60_000 });

function load(): FocusState {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (!parsed || typeof parsed !== 'object') return fresh();
    const minutes = FOCUS_LENGTHS.includes(parsed.minutes) ? parsed.minutes : 20;
    const status: TimerStatus = STATUSES.includes(parsed.status) ? parsed.status : 'idle';
    const base: FocusState = {
      on: Boolean(parsed.on),
      minutes,
      status,
      endsAt: Number(parsed.endsAt) || 0,
      remainingMs: Number(parsed.remainingMs) || minutes * 60_000,
    };
    const now = Date.now();
    if (base.status === 'running' && base.endsAt <= now) return { ...base, status: 'done', remainingMs: 0 };
    if (base.status === 'break' && base.endsAt <= now) return { ...fresh(minutes), on: base.on };
    return base;
  } catch {
    return fresh();
  }
}

let state: FocusState = load();
const listeners = new Set<() => void>();

function set(next: FocusState) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // The timer just will not survive a reload.
  }
  listeners.forEach((listener) => listener());
}

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Some browsers block audio until a click; the banner still shows.
  }
}

/** Moves a finished session or break to its next state. Safe to call often. */
function settle(now: number) {
  if (state.status === 'running' && now >= state.endsAt) {
    set({ ...state, status: 'done', remainingMs: 0 });
    chime();
  } else if (state.status === 'break' && now >= state.endsAt) {
    set({ ...fresh(state.minutes), on: state.on });
  }
}

export const focusActions = {
  setOn(on: boolean) {
    // Leaving focus mode pauses the clock so it does not run unseen.
    if (!on && state.status === 'running') {
      set({ ...state, on, status: 'paused', remainingMs: Math.max(0, state.endsAt - Date.now()) });
    } else {
      set({ ...state, on });
    }
  },
  setMinutes(minutes: number) {
    set({ ...fresh(minutes), on: state.on });
  },
  start() {
    const now = Date.now();
    if (state.status === 'idle' || state.status === 'paused') {
      set({ ...state, status: 'running', endsAt: now + state.remainingMs });
    } else if (state.status === 'done') {
      set({ ...state, status: 'running', endsAt: now + state.minutes * 60_000 });
    }
  },
  pause() {
    if (state.status === 'running') set({ ...state, status: 'paused', remainingMs: Math.max(0, state.endsAt - Date.now()) });
  },
  reset() {
    set({ ...fresh(state.minutes), on: state.on });
  },
  startBreak() {
    set({ ...state, status: 'break', endsAt: Date.now() + BREAK_MINUTES * 60_000 });
  },
  extend(minutes: number) {
    set({ ...state, status: 'running', endsAt: Date.now() + minutes * 60_000 });
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => state;

/** Focus mode and its timer, shared by every component and kept across lessons and reloads. */
export function useFocus() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  const [now, setNow] = useState(() => Date.now());
  const ticking = snapshot.status === 'running' || snapshot.status === 'break';

  useEffect(() => {
    settle(Date.now());
  }, []);

  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      settle(t);
    }, 250);
    return () => window.clearInterval(id);
  }, [ticking]);

  const remainingMs = ticking
    ? Math.max(0, snapshot.endsAt - now)
    : snapshot.status === 'done'
      ? 0
      : snapshot.remainingMs;
  return { ...snapshot, remainingMs };
}
