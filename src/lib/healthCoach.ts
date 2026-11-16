import { addDays, daysBetween } from './healthDates';
import type { DayLog, HealthState, LiftSet } from './health';

/**
 * Pure helpers for the coaching features of the health page: protein, sleep regularity, the weight trend,
 * lift progression, weekly volume and the weekly review. They read a HealthState and touch nothing else.
 *
 * The numbers are common guidelines, not medical advice: protein 1.6 to 2.2 g per kg of bodyweight,
 * a loss of about 0.25 to 1 percent of bodyweight a week, and 10 to 20 hard sets per muscle per week.
 */

export const SLEEP_GOAL = 7;
export const STEPS_GOAL = 8000;

const logOf = (state: HealthState, key: string): DayLog => ({
  counts: {},
  dungeon: {},
  habits: {},
  penalty: {},
  ritual: {},
  ...(state.days[key] as Partial<DayLog> | undefined),
});

const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function sd(values: number[]): number {
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}

/* ---------- protein ---------- */

export interface ProteinTarget {
  low: number;
  goal: number;
  high: number;
}

export function proteinTarget(weightKg: number): ProteinTarget {
  return { low: Math.round(1.6 * weightKg), goal: Math.round(1.8 * weightKg), high: Math.round(2.2 * weightKg) };
}

/** Approximate grams of protein in common portions. */
export const PROTEIN_FOODS: { id: string; label: string; grams: number }[] = [
  { id: 'egg', label: 'Egg', grams: 6 },
  { id: 'chicken', label: 'Chicken, 150 g cooked', grams: 45 },
  { id: 'fish', label: 'Fish, 150 g', grams: 30 },
  { id: 'paneer', label: 'Paneer, 100 g', grams: 18 },
  { id: 'dal', label: 'Dal, 1 bowl', grams: 12 },
  { id: 'curd', label: 'Curd, 1 bowl', grams: 8 },
  { id: 'milk', label: 'Milk, 1 glass', grams: 8 },
  { id: 'soya', label: 'Soya chunks, 50 g dry', grams: 26 },
  { id: 'whey', label: 'Whey, 1 scoop', grams: 24 },
];

export const proteinTotal = (log: DayLog): number => (log.protein ?? []).reduce((sum, entry) => sum + entry.grams, 0);

/* ---------- sleep ---------- */

function toMinutes(time: string | undefined): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time ?? '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
}

/** Hours between a bedtime and the wake time that follows it, to one decimal. */
export function sleepHours(bed: string | undefined, wake: string | undefined): number | undefined {
  const from = toMinutes(bed);
  const to = toMinutes(wake);
  if (from === null || to === null) return undefined;
  let span = to - from;
  if (span <= 0) span += 24 * 60;
  return round1(span / 60);
}

/** Minutes after 18:00, so a 00:30 bedtime sits just after a 23:30 one. */
const eveningShift = (minutes: number) => (minutes - 18 * 60 + 24 * 60) % (24 * 60);

export interface SleepRegularity {
  nights: number;
  bedSd: number;
  wakeSd: number;
  avgHours?: number;
  label: 'steady' | 'fair' | 'irregular';
}

/** How much bedtime and wake time vary over the last week. Needs three nights with both times. */
export function sleepRegularity(state: HealthState, today: string, window = 7): SleepRegularity | null {
  const beds: number[] = [];
  const wakes: number[] = [];
  const hours: number[] = [];
  for (let offset = 0; offset < window; offset += 1) {
    const log = logOf(state, addDays(today, -offset));
    const bed = toMinutes(log.bed);
    const wake = toMinutes(log.wake);
    if (bed === null || wake === null) continue;
    beds.push(eveningShift(bed));
    wakes.push(wake);
    const span = sleepHours(log.bed, log.wake);
    if (span !== undefined) hours.push(span);
  }
  if (beds.length < 3) return null;
  const bedSd = Math.round(sd(beds));
  const wakeSd = Math.round(sd(wakes));
  const worst = Math.max(bedSd, wakeSd);
  return {
    nights: beds.length,
    bedSd,
    wakeSd,
    avgHours: hours.length ? round1(mean(hours)) : undefined,
    label: worst <= 30 ? 'steady' : worst <= 60 ? 'fair' : 'irregular',
  };
}

/* ---------- weight trend ---------- */

export interface WeightPoint {
  key: string;
  value: number;
}

export function weightPoints(state: HealthState): WeightPoint[] {
  return Object.entries(state.days)
    .filter(([, entry]) => entry.weight && entry.weight > 0)
    .map(([key, entry]) => ({ key, value: entry.weight as number }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function windowAverage(points: WeightPoint[], from: string, to: string): number | undefined {
  const inside = points.filter((point) => point.key >= from && point.key <= to);
  return inside.length ? mean(inside.map((point) => point.value)) : undefined;
}

/** Each weigh-in replaced by the average of the weigh-ins in the seven days up to it. */
export function trendSeries(points: WeightPoint[]): WeightPoint[] {
  return points.map((point) => ({
    key: point.key,
    value: round2(windowAverage(points, addDays(point.key, -6), point.key) as number),
  }));
}

export interface WeeklyRate {
  thisWeek: number;
  lastWeek: number;
  changeKg: number;
  pct: number;
  flag: 'fast' | 'steady' | 'flat' | 'up';
}

/** The average of the last seven days against the seven before. Needs a weigh-in in each. */
export function weeklyRate(points: WeightPoint[], today: string): WeeklyRate | null {
  const thisWeek = windowAverage(points, addDays(today, -6), today);
  const lastWeek = windowAverage(points, addDays(today, -13), addDays(today, -7));
  if (thisWeek === undefined || lastWeek === undefined) return null;
  const changeKg = round2(thisWeek - lastWeek);
  const pct = round2((changeKg / lastWeek) * 100);
  const flag = pct < -1 ? 'fast' : pct <= -0.25 ? 'steady' : pct < 0.25 ? 'flat' : 'up';
  return { thisWeek: round1(thisWeek), lastWeek: round1(lastWeek), changeKg, pct, flag };
}

export function paceMessage(rate: WeeklyRate): string {
  const amount = `${rate.changeKg > 0 ? '+' : ''}${rate.changeKg} kg (${rate.pct > 0 ? '+' : ''}${rate.pct}%) on the week before`;
  if (rate.flag === 'fast') return `${amount}. That is faster than about 1% a week. Faster loss tends to cost muscle: eat a little more and keep the protein up.`;
  if (rate.flag === 'steady') return `${amount}. A steady pace, in the 0.25 to 1% a week range.`;
  if (rate.flag === 'flat') return `${amount}. Flat. One flat week is normal; judge it over two or three.`;
  return `${amount}. Up this week. Water, salt and a hard session can add a kilogram. Look at the trend, not one week.`;
}

/** Flat for the last two weeks running, after at least a third week of weigh-ins before them. */
export function stalled(points: WeightPoint[], today: string): boolean {
  const a = windowAverage(points, addDays(today, -6), today);
  const b = windowAverage(points, addDays(today, -13), addDays(today, -7));
  const c = windowAverage(points, addDays(today, -20), addDays(today, -14));
  if (a === undefined || b === undefined || c === undefined) return false;
  return Math.abs((a - b) / b) * 100 < 0.25 && Math.abs((b - c) / c) * 100 < 0.25;
}

/* ---------- lifting ---------- */

export interface RepRange {
  sets: number;
  low: number;
  high: number;
}

/** Reads a dose such as "3 × 8–12". Timed work (seconds) returns null. */
export function parseRepRange(dose: string): RepRange | null {
  if (/\bs\b|sec/i.test(dose)) return null;
  const match = /^(\d+)\s*[×x]\s*(\d+)(?:\s*[–-]\s*(\d+))?/.exec(dose.trim());
  if (!match) return null;
  const low = Number(match[2]);
  return { sets: Number(match[1]), low, high: match[3] ? Number(match[3]) : low };
}

export interface Session {
  key: string;
  sets: LiftSet[];
}

export function sessionsFor(state: HealthState, exercise: string, before?: string): Session[] {
  return Object.entries(state.days)
    .filter(([key, entry]) => entry.lifts?.[exercise]?.length && (!before || key < before))
    .map(([key, entry]) => ({ key, sets: entry.lifts![exercise] }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export const WEIGHT_STEP = 2;

/** What to try next time, given the sets from the last session (double progression). */
export function suggestNext(range: RepRange | null, last: LiftSet[] | undefined): string {
  if (!range) return 'Held for time: add a few seconds when it feels clean.';
  if (!last || last.length === 0) return `First time: pick a weight you can lift for ${range.low} clean reps on every set.`;
  const top = Math.max(...last.map((set) => set.w));
  const atTop = last.filter((set) => set.w === top);
  const minReps = Math.min(...atTop.map((set) => set.r));
  if (atTop.length >= range.sets && minReps >= range.high) {
    return top > 0
      ? `Add weight: try ${top + WEIGHT_STEP} kg and aim for ${range.low} reps on every set.`
      : `You hit ${range.high} on every set. Make it harder: slower reps or a harder variation.`;
  }
  const weight = top > 0 ? `Stay at ${top} kg and aim` : 'Aim';
  return `${weight} for ${Math.min(range.high, minReps + 1)} reps on every set.`;
}

/** Epley's estimate of the heaviest single rep. */
export const estimatedMax = (set: LiftSet): number => round1(set.w * (1 + set.r / 30));

export interface Best {
  key: string;
  set: LiftSet;
}

export function personalBest(state: HealthState, exercise: string): Best | null {
  let best: Best | null = null;
  for (const session of sessionsFor(state, exercise)) {
    for (const set of session.sets) {
      const better =
        !best ||
        (set.w > 0 || best.set.w > 0
          ? estimatedMax(set) > estimatedMax(best.set)
          : set.r > best.set.r);
      if (better) best = { key: session.key, set };
    }
  }
  return best;
}

export type Muscle = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'core';
export const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];

/** Which muscle group an exercise counts toward. The first matching rule wins. */
export function muscleOf(name: string): Muscle | null {
  const text = name.toLowerCase();
  if (/plank|raise|dead bug|climber|crunch|sit-up/.test(text)) return 'core';
  if (/overhead|shoulder|lateral/.test(text)) return 'shoulders';
  if (/curl|tricep/.test(text)) return 'arms';
  if (/squat|lunge|deadlift|glute|calf|thruster|swing|carry/.test(text)) return 'legs';
  if (/press|push/.test(text)) return 'chest';
  if (/row|pull|hang/.test(text)) return 'back';
  return null;
}

/** Sets logged in the seven days up to today, by muscle group. */
export function weeklySets(state: HealthState, today: string): Record<Muscle, number> {
  const totals: Record<Muscle, number> = { chest: 0, back: 0, shoulders: 0, arms: 0, legs: 0, core: 0 };
  for (let offset = 0; offset < 7; offset += 1) {
    const lifts = state.days[addDays(today, -offset)]?.lifts ?? {};
    for (const [exercise, sets] of Object.entries(lifts)) {
      const muscle = muscleOf(exercise);
      if (muscle) totals[muscle] += sets.length;
    }
  }
  return totals;
}

export function setsStatus(count: number): 'none' | 'low' | 'building' | 'in range' | 'high' {
  if (count === 0) return 'none';
  if (count < 6) return 'low';
  if (count < 10) return 'building';
  return count <= 20 ? 'in range' : 'high';
}

/* ---------- rest, sick and deload ---------- */

export function deloadActive(state: HealthState, key: string): boolean {
  return (state.deloads ?? []).some((start) => {
    const gap = daysBetween(start, key);
    return gap >= 0 && gap < 7;
  });
}

/** Five weeks since the last deload (or the start) with none running: time for a lighter week. */
export function deloadDue(state: HealthState, today: string): boolean {
  if (deloadActive(state, today)) return false;
  const last = [...(state.deloads ?? []), state.profile.startDate].sort().pop() as string;
  return daysBetween(last, today) >= 35;
}

export function deloadSize(size: { reps: number; km: number }): { reps: number; km: number } {
  return {
    // Rounded up to the next step, so a deload is never harsher than 60% of the normal quest.
    reps: Math.max(10, Math.ceil((size.reps * 0.6) / 5) * 5),
    km: Math.max(1, Math.ceil(size.km * 0.6 * 2) / 2),
  };
}

/* ---------- energy and focus ---------- */

/** Plain comparisons from your own check-ins. Small samples and correlation, not proof. */
export function energyInsights(state: HealthState, today: string, days = 30): string[] {
  const rows: { energy: number; focus?: number; slept: boolean; moved: boolean }[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const log = logOf(state, addDays(today, -offset));
    if (!log.energy) continue;
    rows.push({ energy: log.energy, focus: log.focus, slept: (log.sleep ?? 0) >= SLEEP_GOAL, moved: (log.steps ?? 0) >= STEPS_GOAL });
  }
  const out: string[] = [];
  const compare = (name: string, test: (row: (typeof rows)[number]) => boolean, yes: string, no: string) => {
    const a = rows.filter(test);
    const b = rows.filter((row) => !test(row));
    if (a.length < 4 || b.length < 4) return;
    const high = mean(a.map((row) => row.energy));
    const low = mean(b.map((row) => row.energy));
    if (Math.abs(high - low) < 0.5) return;
    out.push(`Energy averages ${round1(high)} ${yes} (${a.length} days) and ${round1(low)} ${no} (${b.length} days).`);
    void name;
  };
  compare('sleep', (row) => row.slept, 'after 7 or more hours of sleep', 'after less');
  compare('steps', (row) => row.moved, 'on days with 8,000 steps', 'on quieter days');
  return out;
}

/* ---------- weekly review ---------- */

export interface CoachItem {
  tone: 'good' | 'fix' | 'info';
  text: string;
}

/** Up to five observations for the last seven days, the things to change first. */
export function coachReview(state: HealthState, today: string): CoachItem[] {
  const items: CoachItem[] = [];
  const points = weightPoints(state);
  const weight = points.length ? points[points.length - 1].value : state.profile.startWeight;
  const target = proteinTarget(weight);

  const loggedProtein: number[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const total = proteinTotal(logOf(state, addDays(today, -offset)));
    if (total > 0) loggedProtein.push(total);
  }
  if (loggedProtein.length < 3) {
    items.push({ tone: 'info', text: 'Log protein on at least three days to see how you compare with your target.' });
  } else {
    const average = Math.round(mean(loggedProtein));
    items.push(
      average >= target.low
        ? { tone: 'good', text: `Protein is averaging ${average} g on the days you logged it. Your range is ${target.low} to ${target.high} g.` }
        : { tone: 'fix', text: `Protein is averaging ${average} g, under your ${target.low} g minimum. Add one portion of paneer, eggs, dal or curd to the meal that has the least.` },
    );
  }

  const regularity = sleepRegularity(state, today);
  if (regularity) {
    items.push(
      regularity.label === 'steady'
        ? { tone: 'good', text: `Sleep is steady: bedtime moves about ${regularity.bedSd} minutes from night to night.` }
        : { tone: 'fix', text: `Bedtime moves about ${regularity.bedSd} minutes from night to night. Pick one bedtime and keep it within 30 minutes, weekends included.` },
    );
  }

  const rate = weeklyRate(points, today);
  if (stalled(points, today)) {
    items.push({ tone: 'fix', text: 'Weight has been flat for two weeks. Check protein and steps first, then take a closer look at portions or drinks. Do not cut hard.' });
  } else if (rate?.flag === 'fast') {
    items.push({ tone: 'fix', text: 'Weight is falling faster than about 1% a week. Eat a little more and keep the protein up so the loss is fat, not muscle.' });
  } else if (rate?.flag === 'steady') {
    items.push({ tone: 'good', text: 'Weight is moving down at a steady pace.' });
  }

  const sets = weeklySets(state, today);
  const logged = MUSCLES.filter((muscle) => sets[muscle] > 0);
  if (logged.length > 0) {
    const low = MUSCLES.filter((muscle) => muscle !== 'core' && setsStatus(sets[muscle]) === 'low');
    if (low.length > 0) {
      items.push({ tone: 'info', text: `Few hard sets this week for ${low.join(', ')}. About 10 a week per muscle is a common starting point.` });
    }
  }

  items.push(...energyInsights(state, today).map((text): CoachItem => ({ tone: 'info', text })));

  const order = { fix: 0, good: 1, info: 2 };
  return items.sort((a, b) => order[a.tone] - order[b.tone]).slice(0, 5);
}
