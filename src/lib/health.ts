import { useCallback, useEffect, useState } from 'react';
import { dayKey } from './progress';

const STORAGE_KEY = 'jvm-path:health:v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
export type Stat = 'str' | 'agi' | 'vit' | 'sense';

export interface QuestTask {
  id: string;
  label: string;
  target: number;
  unit: string;
  /** Size of the quick-add button. */
  step: number;
  stat: Stat;
  hint?: string;
}

export interface Dungeon {
  id: string;
  name: string;
  kind: 'strength' | 'core';
  exercises: { name: string; dose: string }[];
}

export interface DayLog {
  /** Task id -> amount done so far (reps, km or minutes). */
  counts: Record<string, number>;
  /** Exercise index -> done. */
  dungeon: Record<string, boolean>;
  habits: Record<string, boolean>;
  penalty: Record<string, boolean>;
  steps?: number;
  water?: number;
  sleep?: number;
  weight?: number;
  waist?: number;
}

export interface Profile {
  startDate: string;
  startWeight: number;
  targetWeight: number;
  heightCm: number;
}

export interface HealthState {
  profile: Profile;
  days: Record<string, DayLog>;
}

export const EMPTY_DAY: DayLog = { counts: {}, dungeon: {}, habits: {}, penalty: {} };

export const HABITS = [
  { id: 'protein', label: 'Protein with every meal (eggs, dal, chicken, paneer, curd)' },
  { id: 'sugar', label: 'No sugary drinks, sweets or fried snacks' },
  { id: 'plate', label: 'Vegetables or fruit with at least two meals' },
  { id: 'late', label: 'Nothing to eat in the 3 hours before bed' },
];

export const GOALS = { steps: 8000, water: 3, sleep: 7 };

export const PENALTY_TASKS = [
  { id: 'walk', label: 'Walk an extra 15 minutes' },
  { id: 'squats', label: '30 slow squats' },
  { id: 'plank', label: 'Hold a plank for 2 minutes in total' },
];

/** Daily quest size per rank: reps for the three exercises, then kilometres. */
const QUEST_SIZE: Record<Rank, [number, number]> = {
  E: [20, 2],
  D: [40, 3],
  C: [60, 5],
  B: [80, 6],
  A: [100, 8],
  S: [100, 10],
};

const CORE: Dungeon = {
  id: 'core',
  name: 'Core gate',
  kind: 'core',
  exercises: [
    { name: 'Plank', dose: '3 × 30–45 s' },
    { name: 'Hanging knee raise (or lying leg raise)', dose: '3 × 8–10' },
    { name: 'Dead bug', dose: '3 × 10 each side' },
    { name: 'Side plank', dose: '2 × 20–30 s each side' },
    { name: 'Mountain climbers', dose: '3 × 20 s' },
  ],
};

/** Indexed by weekday, Sunday first. Sunday is recovery and has no dungeon. */
const DUNGEONS: (Dungeon | null)[] = [
  null,
  {
    id: 'upper',
    name: 'Upper-body gate',
    kind: 'strength',
    exercises: [
      { name: 'Dumbbell floor press', dose: '3 × 8–12' },
      { name: 'One-arm dumbbell row', dose: '3 × 8–12 each arm' },
      { name: 'Dumbbell overhead press', dose: '3 × 8–12' },
      { name: 'Pull-up bar: dead hang, then slow negatives', dose: '3 × 20–30 s, then 3 × 3–5' },
      { name: 'Dumbbell curl', dose: '2 × 10–15' },
    ],
  },
  CORE,
  {
    id: 'lower',
    name: 'Lower-body gate',
    kind: 'strength',
    exercises: [
      { name: 'Goblet squat', dose: '3 × 10–15' },
      { name: 'Dumbbell Romanian deadlift', dose: '3 × 10–12' },
      { name: 'Reverse lunge', dose: '3 × 8 each leg' },
      { name: 'Glute bridge', dose: '3 × 15' },
      { name: 'Calf raise', dose: '2 × 15' },
    ],
  },
  CORE,
  {
    id: 'full',
    name: 'Full-body gate',
    kind: 'strength',
    exercises: [
      { name: 'Dumbbell thruster (squat into press)', dose: '3 × 10' },
      { name: 'Bent-over dumbbell row', dose: '3 × 10' },
      { name: 'Pull-up bar: negatives or a full pull-up attempt', dose: '3 × 3–5' },
      { name: 'Dumbbell swing', dose: '3 × 15' },
      { name: 'Farmer carry', dose: '3 × 40 s' },
    ],
  },
  CORE,
];

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: string, amount: number): string {
  const date = parseKey(key);
  date.setDate(date.getDate() + amount);
  return dayKey(date);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / DAY_MS);
}

export function formatDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function questFor(rank: Rank, key: string): QuestTask[] {
  if (parseKey(key).getDay() === 0) {
    return [
      { id: 'walk', label: 'Easy walk', target: 30, unit: 'min', step: 10, stat: 'agi' },
      { id: 'stretch', label: 'Stretching', target: 10, unit: 'min', step: 5, stat: 'vit' },
    ];
  }
  const [reps, km] = QUEST_SIZE[rank];
  return [
    { id: 'pushups', label: 'Push-ups', target: reps, unit: 'reps', step: 5, stat: 'str', hint: 'Knee or incline push-ups count' },
    { id: 'situps', label: 'Sit-ups', target: reps, unit: 'reps', step: 5, stat: 'vit', hint: 'Crunches count' },
    { id: 'squats', label: 'Squats', target: reps, unit: 'reps', step: 5, stat: 'vit' },
    { id: 'run', label: 'Walk or run', target: km, unit: 'km', step: 0.5, stat: 'agi', hint: 'Brisk walking counts; jog when you can' },
  ];
}

export function dungeonFor(key: string): Dungeon | null {
  return DUNGEONS[parseKey(key).getDay()];
}

function xpForLevel(level: number): number {
  return 100 + 20 * (level - 1);
}

export function levelOf(xp: number): { level: number; into: number; needed: number } {
  let level = 1;
  let rest = xp;
  while (rest >= xpForLevel(level)) {
    rest -= xpForLevel(level);
    level += 1;
  }
  return { level, into: rest, needed: xpForLevel(level) };
}

export function rankOf(level: number): Rank {
  if (level >= 70) return 'S';
  if (level >= 50) return 'A';
  if (level >= 35) return 'B';
  if (level >= 20) return 'C';
  if (level >= 10) return 'D';
  return 'E';
}

export interface DayInfo {
  rank: Rank;
  tasks: QuestTask[];
  dungeon: Dungeon | null;
  /** The day before was missed, so a penalty quest applies. */
  penalty: boolean;
  penaltyCleared: boolean;
  questDone: boolean;
  dungeonCleared: boolean;
  xp: number;
}

export interface Summary {
  xp: number;
  level: number;
  into: number;
  needed: number;
  rank: Rank;
  streak: number;
  stats: Record<Stat, number>;
  days: Record<string, DayInfo>;
}

/** Everything is derived from the day logs, so editing a past day keeps XP and rank consistent. */
export function summarize(state: HealthState, today: string): Summary {
  const stats: Record<Stat, number> = { str: 0, agi: 0, vit: 0, sense: 0 };
  const days: Record<string, DayInfo> = {};
  let xp = 0;
  let streak = 0;
  let previousDone = true;
  const start = state.profile.startDate <= today ? state.profile.startDate : today;

  for (let key = start; key <= today; key = addDays(key, 1)) {
    const log = state.days[key] ?? EMPTY_DAY;
    // The rank is fixed by the XP earned before the day starts, so targets never move mid-day.
    const rank = rankOf(levelOf(xp).level);
    const tasks = questFor(rank, key);
    const dungeon = dungeonFor(key);
    const penalty = !previousDone;
    const penaltyCleared = PENALTY_TASKS.every((task) => log.penalty[task.id]);

    const doneTasks = tasks.filter((task) => (log.counts[task.id] ?? 0) >= task.target);
    const questDone = doneTasks.length === tasks.length;
    const doneExercises = dungeon ? dungeon.exercises.filter((_, index) => log.dungeon[index]).length : 0;
    const dungeonCleared = dungeon !== null && doneExercises === dungeon.exercises.length;
    const habitsDone = HABITS.filter((habit) => log.habits[habit.id]).length;
    const stepsMet = (log.steps ?? 0) >= GOALS.steps;
    const waterMet = (log.water ?? 0) >= GOALS.water;
    const sleepMet = (log.sleep ?? 0) >= GOALS.sleep;

    let earned = doneTasks.length * 15 + (questDone ? 40 : 0);
    earned += doneExercises * 8 + (dungeonCleared ? 20 : 0);
    earned += habitsDone * 5;
    earned += [stepsMet, waterMet, sleepMet].filter(Boolean).length * 5;
    earned += log.weight ? 5 : 0;
    if (penalty && !penaltyCleared) earned = Math.floor(earned / 2);

    for (const task of doneTasks) stats[task.stat] += 1;
    if (dungeonCleared) stats[dungeon.kind === 'strength' ? 'str' : 'vit'] += 2;
    if (stepsMet) stats.agi += 1;
    if (sleepMet) stats.vit += 1;
    if (waterMet) stats.sense += 1;
    if (habitsDone === HABITS.length) stats.sense += 1;

    if (questDone) streak += 1;
    else if (key !== today) streak = 0;

    xp += earned;
    previousDone = questDone;
    days[key] = { rank, tasks, dungeon, penalty, penaltyCleared, questDone, dungeonCleared, xp: earned };
  }

  const { level, into, needed } = levelOf(xp);
  return { xp, level, into, needed, rank: rankOf(level), streak, stats, days };
}

function initialState(): HealthState {
  return {
    profile: { startDate: dayKey(), startWeight: 85, targetWeight: 78, heightCm: 176 },
    days: {},
  };
}

function isState(value: unknown): value is HealthState {
  const candidate = value as HealthState | null;
  return Boolean(
    candidate &&
      typeof candidate === 'object' &&
      candidate.profile &&
      typeof candidate.profile.startDate === 'string' &&
      candidate.days &&
      typeof candidate.days === 'object',
  );
}

function load(): HealthState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isState(parsed)) return parsed;
  } catch {
    // Unreadable storage falls through to a fresh state.
  }
  return initialState();
}

export function useHealth() {
  const [state, setState] = useState<HealthState>(load);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private mode or a full disk: keep working in memory.
    }
  }, [state]);

  const updateDay = useCallback((key: string, change: (log: DayLog) => DayLog) => {
    setState((current) => ({
      ...current,
      days: { ...current.days, [key]: change({ ...EMPTY_DAY, ...current.days[key] }) },
    }));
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

  return { state, updateDay, updateProfile, exportJson, importJson };
}
