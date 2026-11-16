import { useCallback, useEffect, useState } from 'react';
import { saveState } from './healthVault';
import { deloadActive, deloadSize, proteinTarget, proteinTotal } from './healthCoach';
import { addDays, daysBetween, formatDay, weekdayOf } from './healthDates';
import { dayKey } from './progress';

export { addDays, daysBetween, formatDay, weekdayOf };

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

export interface BossResult {
  /** Most push-ups in one set. */
  pushups?: number;
  /** Longest plank hold, in seconds. */
  plank?: number;
  /** Time for 2 km, in minutes. */
  run?: number;
}

export interface LiftSet {
  /** Weight in kg; 0 for bodyweight. */
  w: number;
  r: number;
}

export interface DayLog {
  /** Task id -> amount done so far (reps, km or minutes). */
  counts: Record<string, number>;
  /** Exercise index -> done. */
  dungeon: Record<string, boolean>;
  habits: Record<string, boolean>;
  penalty: Record<string, boolean>;
  ritual: Record<string, boolean>;
  /** The 10-minute quest was chosen for this day. */
  busy?: boolean;
  steps?: number;
  water?: number;
  sleep?: number;
  /** Times you got up and moved during the sitting part of the day. */
  breaks?: number;
  /** Times you wanted to eat without hunger and did something else. */
  urges?: number;
  /** This week's free meal was used on this day. */
  freeMeal?: boolean;
  boss?: BossResult;
  weight?: number;
  waist?: number;
  /** Protein eaten, one entry for each food added. */
  protein?: { food: string; grams: number }[];
  /** Bedtime and wake time as HH:MM. */
  bed?: string;
  wake?: string;
  /** 1 to 5 check-ins. */
  energy?: number;
  focus?: number;
  /** A rest, sick or injury day: no quest is expected and nothing breaks. */
  off?: 'rest' | 'sick' | 'injury';
  /** Exercise name -> the sets done that day. */
  lifts?: Record<string, LiftSet[]>;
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
  /** Skill path id -> the day each stage was cleared, in stage order. */
  skills?: Record<string, string[]>;
  /** First day of each lighter (deload) week. */
  deloads?: string[];
  settings?: { hideWeight?: boolean };
}

export const EMPTY_DAY: DayLog = { counts: {}, dungeon: {}, habits: {}, penalty: {}, ritual: {} };

/** Logs saved by older versions lack the newer maps, so always read a day through this. */
export function dayLog(state: HealthState, key: string): DayLog {
  return { ...EMPTY_DAY, ...state.days[key] };
}

export const RITUAL = [
  { id: 'wake', label: 'Up at the alarm, no snooze' },
  { id: 'water', label: 'Two glasses of water before anything else' },
  { id: 'train', label: 'Daily quest started before opening the phone' },
  { id: 'breakfast', label: 'Protein breakfast after training (eggs, chicken, curd)' },
];

export const HABITS = [
  { id: 'sugar', label: 'At most one sweet drink (tea, coffee, soft drink, juice)' },
  { id: 'protein', label: 'Protein with lunch and dinner (chicken, eggs, fish, dal, curd)' },
  { id: 'phone', label: 'Phone away 30 minutes before sleep, and not in bed' },
];

export const GOALS = { steps: 8000, water: 3, sleep: 7, breaks: 6 };

export const WATER_TASK: QuestTask = {
  id: 'water', label: 'Water', target: GOALS.water, unit: 'L', step: 0.25, stat: 'sense', hint: 'one glass is 0.25 L',
};
export const BREAKS_TASK: QuestTask = {
  id: 'breaks', label: 'Movement breaks', target: GOALS.breaks, unit: 'breaks', step: 1, stat: 'agi',
  hint: 'stand up and walk for 2 minutes in each hour of sitting',
};

export const PENALTY_TASKS = [
  { id: 'walk', label: 'Walk an extra 15 minutes' },
  { id: 'squats', label: '30 slow squats' },
  { id: 'plank', label: 'Hold a plank for 2 minutes in total' },
];

export interface SkillPath {
  id: string;
  name: string;
  stat: Stat;
  stages: string[];
}

export const SKILL_PATHS: SkillPath[] = [
  {
    id: 'pullup',
    name: 'First pull-up',
    stat: 'str',
    stages: [
      'Dead hang for 30 seconds',
      'Scapular pulls: 3 sets of 8 (hang, pull the shoulders down, arms straight)',
      'Negatives: jump to the top, lower for 5 seconds, 3 sets of 3',
      'Negatives: lower for 8 seconds, 3 sets of 5',
      'One full pull-up from a dead hang',
      'Three pull-ups in a row',
    ],
  },
  {
    id: 'run',
    name: 'Run 5 km',
    stat: 'agi',
    stages: [
      'Brisk walk for 30 minutes without stopping',
      'Run 1 minute, walk 2 minutes, 8 rounds',
      'Run 3 minutes, walk 2 minutes, 5 rounds',
      'Run 5 minutes, walk 2 minutes, 4 rounds',
      'Run 10 minutes, walk 2 minutes, 2 rounds',
      'Run 20 minutes without stopping',
      'Run 5 km without stopping',
    ],
  },
];

/** Days between boss fights that earn XP. */
export const BOSS_GAP = 28;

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

/** The Monday of the week a day belongs to. */
function weekStart(key: string): string {
  return addDays(key, -((weekdayOf(key) + 6) % 7));
}

/** The day this week's free meal was used, if it has been. */
export function freeMealDay(state: HealthState, key: string): string | undefined {
  const monday = weekStart(key);
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = addDays(monday, offset);
    if (state.days[candidate]?.freeMeal) return candidate;
  }
  return undefined;
}

export interface QuestSize {
  reps: number;
  km: number;
}

/** The quest grows by 5 reps for every 7 full quests cleared, and 0.5 km for every 14. */
export function questSize(fullQuests: number): QuestSize {
  return {
    reps: Math.min(100, 20 + 5 * Math.floor(fullQuests / 7)),
    km: Math.min(10, 2 + 0.5 * Math.floor(fullQuests / 14)),
  };
}

export function questFor(size: QuestSize, key: string, busy: boolean): QuestTask[] {
  if (busy) {
    return [
      { id: 'pushups', label: 'Push-ups', target: 10, unit: 'reps', step: 5, stat: 'str' },
      { id: 'squats', label: 'Squats', target: 10, unit: 'reps', step: 5, stat: 'vit' },
      { id: 'walk', label: 'Walk', target: 10, unit: 'min', step: 5, stat: 'agi' },
    ];
  }
  if (weekdayOf(key) === 0) {
    return [
      { id: 'walk', label: 'Easy walk', target: 30, unit: 'min', step: 10, stat: 'agi' },
      { id: 'stretch', label: 'Stretching', target: 10, unit: 'min', step: 5, stat: 'vit' },
    ];
  }
  return [
    { id: 'pushups', label: 'Push-ups', target: size.reps, unit: 'reps', step: 5, stat: 'str', hint: 'Knee or incline push-ups count' },
    { id: 'situps', label: 'Sit-ups', target: size.reps, unit: 'reps', step: 5, stat: 'vit', hint: 'Crunches count' },
    { id: 'squats', label: 'Squats', target: size.reps, unit: 'reps', step: 5, stat: 'vit' },
    { id: 'run', label: 'Walk or run', target: size.km, unit: 'km', step: 0.5, stat: 'agi', hint: 'Brisk walking counts; jog when you can' },
  ];
}

export function dungeonFor(key: string): Dungeon | null {
  return DUNGEONS[weekdayOf(key)];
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

function bossComplete(boss: BossResult | undefined): boolean {
  return Boolean(boss && boss.pushups && boss.plank && boss.run);
}

export interface DayInfo {
  size: QuestSize;
  busy: boolean;
  tasks: QuestTask[];
  dungeon: Dungeon | null;
  /** The day before was missed, so a penalty quest applies. */
  penalty: boolean;
  penaltyCleared: boolean;
  questDone: boolean;
  dungeonCleared: boolean;
  /** The day was missed but a streak shield covered it. */
  shielded: boolean;
  /** A rest, sick or injury day. */
  off: boolean;
  /** Inside a lighter deload week. */
  deload: boolean;
  /** The boss fight on this day earned XP. */
  bossScored: boolean;
  xp: number;
}

export interface Title {
  name: string;
  how: string;
  earned: boolean;
}

export interface Summary {
  xp: number;
  level: number;
  into: number;
  needed: number;
  rank: Rank;
  streak: number;
  bestStreak: number;
  shields: number;
  /** Full quests still needed before the quest grows again. */
  untilGrowth: number;
  /** The first day a boss fight earns XP again; undefined when one is available now. */
  nextBoss?: string;
  stats: Record<Stat, number>;
  titles: Title[];
  days: Record<string, DayInfo>;
}

/** Everything is derived from the day logs, so editing a past day keeps XP and rank consistent. */
export function summarize(state: HealthState, today: string): Summary {
  const stats: Record<Stat, number> = { str: 0, agi: 0, vit: 0, sense: 0 };
  const days: Record<string, DayInfo> = {};
  const skills = state.skills ?? {};
  let xp = 0;
  let streak = 0;
  let bestStreak = 0;
  let shields = 0;
  let fullQuests = 0;
  let questsCleared = 0;
  let previousDone = true;
  let lastBoss: string | undefined;
  let dungeons = 0;
  let rituals = 0;
  let waterDays = 0;
  let sugarRun = 0;
  let bestSugarRun = 0;
  let latestWeight = state.profile.startWeight;
  const start = state.profile.startDate <= today ? state.profile.startDate : today;

  for (let key = start; key <= today; key = addDays(key, 1)) {
    const log = dayLog(state, key);
    // The size is fixed by the quests cleared before the day starts, so targets never move mid-day.
    const deload = deloadActive(state, key);
    const size = deload ? deloadSize(questSize(fullQuests)) : questSize(fullQuests);
    const off = Boolean(log.off);
    const busy = Boolean(log.busy);
    const tasks = questFor(size, key, busy);
    const dungeon = dungeonFor(key);
    const penalty = !previousDone;
    const penaltyCleared = PENALTY_TASKS.every((task) => log.penalty[task.id]);

    const doneTasks = tasks.filter((task) => (log.counts[task.id] ?? 0) >= task.target);
    const questDone = doneTasks.length === tasks.length;
    const doneExercises = dungeon ? dungeon.exercises.filter((_, index) => log.dungeon[index]).length : 0;
    const dungeonCleared = dungeon !== null && doneExercises === dungeon.exercises.length;
    const habitsDone = HABITS.filter((habit) => log.habits[habit.id]).length;
    const ritualDone = RITUAL.filter((step) => log.ritual[step.id]).length;
    const stepsMet = (log.steps ?? 0) >= GOALS.steps;
    const waterMet = (log.water ?? 0) >= GOALS.water;
    const sleepMet = (log.sleep ?? 0) >= GOALS.sleep;
    const breaksMet = (log.breaks ?? 0) >= GOALS.breaks;
    const urges = Math.min(3, log.urges ?? 0);
    const weekend = weekdayOf(key) === 0 || weekdayOf(key) === 6;
    const stagesCleared = SKILL_PATHS.map((path) => (skills[path.id] ?? []).filter((day) => day === key).length);
    const proteinMet = proteinTotal(log) >= proteinTarget(latestWeight).low;
    const bossScored = bossComplete(log.boss) && (!lastBoss || daysBetween(lastBoss, key) >= BOSS_GAP);

    // A busy-day quest keeps the streak but is worth about a third of the full one.
    let earned = busy ? doneTasks.length * 8 + (questDone ? 10 : 0) : doneTasks.length * 15 + (questDone ? 40 : 0);
    earned += doneExercises * 8 + (dungeonCleared ? 20 : 0);
    earned += habitsDone * 5;
    earned += ritualDone * 4 + (ritualDone === RITUAL.length ? 9 : 0);
    earned += [stepsMet, waterMet, sleepMet, breaksMet].filter(Boolean).length * 5;
    earned += urges * 3;
    earned += proteinMet ? 5 : 0;
    earned += log.weight ? 5 : 0;
    if (weekend && questDone && habitsDone === HABITS.length) earned += 15;
    if (penalty && !penaltyCleared) earned = Math.floor(earned / 2);
    // Milestones are not halved by a penalty.
    earned += stagesCleared.reduce((sum, count) => sum + count, 0) * 50;
    if (bossScored) earned += 60;

    for (const task of doneTasks) stats[task.stat] += 1;
    if (dungeonCleared) stats[dungeon.kind === 'strength' ? 'str' : 'vit'] += 2;
    if (stepsMet) stats.agi += 1;
    if (breaksMet) stats.agi += 1;
    if (sleepMet) stats.vit += 1;
    if (proteinMet) stats.vit += 1;
    if (waterMet) stats.sense += 1;
    if (urges > 0) stats.sense += 1;
    if (habitsDone === HABITS.length) stats.sense += 1;
    if (ritualDone === RITUAL.length) stats.sense += 1;
    SKILL_PATHS.forEach((path, index) => {
      stats[path.stat] += stagesCleared[index] * 3;
    });
    if (bossScored) {
      stats.str += 2;
      lastBoss = key;
    }

    let shielded = false;
    if (questDone) {
      streak += 1;
      questsCleared += 1;
      if (!busy && !deload && weekdayOf(key) !== 0) fullQuests += 1;
      // One shield for every 7 days in a row; two can be held.
      if (streak % 7 === 0) shields = Math.min(2, shields + 1);
      previousDone = true;
    } else if (off) {
      // A rest, sick or injury day: no quest is expected, so nothing breaks and no shield is used.
      previousDone = true;
    } else if (key !== today) {
      if (shields > 0) {
        shields -= 1;
        shielded = true;
        previousDone = true;
      } else {
        streak = 0;
        previousDone = false;
      }
    }
    bestStreak = Math.max(bestStreak, streak);

    if (dungeonCleared) dungeons += 1;
    if (ritualDone === RITUAL.length) rituals += 1;
    if (waterMet) waterDays += 1;
    sugarRun = log.habits.sugar ? sugarRun + 1 : 0;
    bestSugarRun = Math.max(bestSugarRun, sugarRun);
    if (log.weight) latestWeight = log.weight;

    xp += earned;
    days[key] = { size, busy, tasks, dungeon, penalty, penaltyCleared, questDone, dungeonCleared, shielded, off, deload, bossScored, xp: earned };
  }

  const lost = state.profile.startWeight - latestWeight;
  const toLose = state.profile.startWeight - state.profile.targetWeight;
  const stage = (path: string) => (skills[path] ?? []).length;
  const titles: Title[] = [
    { name: 'Awakened', how: 'Clear your first daily quest', earned: questsCleared >= 1 },
    { name: 'Seven-day hunter', how: 'A 7-day streak', earned: bestStreak >= 7 },
    { name: 'Iron month', how: 'A 30-day streak', earned: bestStreak >= 30 },
    { name: 'No-sugar week', how: 'The sweet-drink habit 7 days in a row', earned: bestSugarRun >= 7 },
    { name: 'Early riser', how: 'Complete the morning ritual 7 times', earned: rituals >= 7 },
    { name: 'Hydrated', how: 'Reach the water goal 7 times', earned: waterDays >= 7 },
    { name: 'Gate breaker', how: 'Clear 10 dungeons', earned: dungeons >= 10 },
    { name: 'Boss slayer', how: 'Finish a boss fight', earned: lastBoss !== undefined },
    { name: 'First kilogram', how: 'Lose 1 kg', earned: lost >= 1 },
    { name: 'Halfway', how: 'Lose half of the weight you set out to', earned: toLose > 0 && lost >= toLose / 2 },
    { name: 'Target reached', how: 'Reach your target weight', earned: toLose > 0 && lost >= toLose },
    { name: 'Off the ground', how: 'Do one full pull-up', earned: stage('pullup') >= 5 },
    { name: '5K runner', how: 'Run 5 km without stopping', earned: stage('run') >= 7 },
  ];

  const { level, into, needed } = levelOf(xp);
  const nextBoss = lastBoss && daysBetween(lastBoss, today) < BOSS_GAP ? addDays(lastBoss, BOSS_GAP) : undefined;
  return {
    xp, level, into, needed, rank: rankOf(level), streak, bestStreak, shields,
    untilGrowth: 7 - (fullQuests % 7), nextBoss, stats, titles, days,
  };
}

export interface WeeklyReport {
  days: number;
  quests: number;
  busy: number;
  dungeons: number;
  dungeonsOffered: number;
  xp: number;
  /** Change in weight across the window, when it holds two weigh-ins. */
  weightChange?: number;
  weakest: string;
  focus: string;
}

const FOCUS: Record<string, [string, string]> = {
  quest: ['the daily quest', 'On a day with no time, switch to the 10-minute quest instead of skipping.'],
  sugar: ['sweet drinks', 'Order tea and coffee without sugar this week, and keep one sweet drink as the daily limit.'],
  protein: ['protein at lunch and dinner', 'Decide the protein first (chicken, eggs, fish, dal), then build the plate around it.'],
  phone: ['the phone at night', 'Charge the phone outside the bedroom, or across the room, starting tonight.'],
  ritual: ['the morning ritual', 'Put the water bottle and training clothes out the night before.'],
  water: ['water', 'Keep a 1-litre bottle on the desk and finish it three times a day.'],
  breaks: ['movement breaks', 'Set an hourly alarm during work and walk for 2 minutes each time it rings.'],
  steps: ['daily steps', 'Add one 15-minute walk after lunch or dinner.'],
  sleep: ['sleep', 'Fix one bedtime for the whole week, weekends included.'],
};

/** The last seven days (or fewer, early on): what got done and the one thing to fix next. */
export function weeklyReport(state: HealthState, summary: Summary, today: string): WeeklyReport {
  const start = state.profile.startDate <= today ? state.profile.startDate : today;
  const keys: string[] = [];
  for (let key = addDays(today, -6); key <= today; key = addDays(key, 1)) {
    if (key >= start) keys.push(key);
  }
  const logs = keys.map((key) => dayLog(state, key));
  const infos = keys.map((key) => summary.days[key]);
  const count = (test: (log: DayLog) => boolean) => logs.filter(test).length;
  const rates: Record<string, number> = {
    quest: infos.filter((info) => info.questDone).length,
    sugar: count((log) => Boolean(log.habits.sugar)),
    protein: count((log) => Boolean(log.habits.protein)),
    phone: count((log) => Boolean(log.habits.phone)),
    ritual: count((log) => RITUAL.every((step) => log.ritual[step.id])),
    water: count((log) => (log.water ?? 0) >= GOALS.water),
    breaks: count((log) => (log.breaks ?? 0) >= GOALS.breaks),
    steps: count((log) => (log.steps ?? 0) >= GOALS.steps),
    sleep: count((log) => (log.sleep ?? 0) >= GOALS.sleep),
  };
  // Ties go to the earlier entry, so the quest wins over everything else.
  const weakestId = Object.keys(rates).reduce((worst, id) => (rates[id] < rates[worst] ? id : worst));
  const weights = logs.map((log) => log.weight).filter((weight): weight is number => Boolean(weight));

  return {
    days: keys.length,
    quests: rates.quest,
    busy: infos.filter((info) => info.busy && info.questDone).length,
    dungeons: infos.filter((info) => info.dungeonCleared).length,
    dungeonsOffered: infos.filter((info) => info.dungeon).length,
    xp: infos.reduce((sum, info) => sum + info.xp, 0),
    weightChange: weights.length >= 2 ? Math.round((weights[weights.length - 1] - weights[0]) * 10) / 10 : undefined,
    weakest: `${FOCUS[weakestId][0]} (${rates[weakestId]} of ${keys.length} days)`,
    focus: FOCUS[weakestId][1],
  };
}

export function initialState(): HealthState {
  return {
    profile: { startDate: dayKey(), startWeight: 85, targetWeight: 78, heightCm: 176 },
    days: {},
  };
}

export function isState(value: unknown): value is HealthState {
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

/** Holds the unlocked log and writes every change back to the encrypted vault. */
export function useHealth(initial: HealthState) {
  const [state, setState] = useState<HealthState>(initial);

  useEffect(() => {
    saveState(state);
  }, [state]);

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

  return { state, updateDay, updateProfile, updateSettings, toggleDeload, clearStage, undoStage, exportJson, importJson };
}
