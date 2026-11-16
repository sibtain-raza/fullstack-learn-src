import { addDays, daysBetween, weekdayOf } from './healthDates';
import type { Dungeon, QuestTask } from './health';

/**
 * The 60-day program: fat loss and general fitness, about 30 minutes a day, dumbbells and a pull-up bar.
 *
 * Weeks 1-2 Foundation, week 3 Build, week 4 recovery, weeks 5-6 Strengthen, week 7 Peak, week 8 recovery,
 * then days 57-60 as a taper and the final test. Each weekday has its own job, and the dose of each job
 * changes every week, so no two weeks are the same. Everything here is a pure function of the start date.
 */

export const PLAN_DAYS = 60;

export type PlanTest = 'baseline' | 'midpoint' | 'final';

export interface PlanDay {
  /** 1 to 60. */
  day: number;
  /** 1 to 9; the last four days form week 9. */
  week: number;
  phase: string;
  /** The name of today's session. */
  title: string;
  /** A lighter recovery day or week. */
  deload: boolean;
  test?: PlanTest;
  tasks: QuestTask[];
  dungeon: Dungeon | null;
  stepsGoal: number;
  /** The one habit this week is about. */
  focus: string;
  /** What to do and why, in a sentence or two. */
  note: string;
}

type Stage = 0 | 1 | 2 | 3 | 4;

/** Index 4 is the recovery dose. */
interface Move {
  name: string;
  dose: [string, string, string, string, string];
}

const UPPER: Move[] = [
  { name: 'Dumbbell floor press', dose: ['2 × 8–10', '3 × 8–10', '3 × 10–12', '3 × 12, 3 s down', '2 × 8'] },
  { name: 'One-arm dumbbell row', dose: ['2 × 8–10 each', '3 × 8–10 each', '3 × 10–12 each', '3 × 12 each, 2 s pause', '2 × 8 each'] },
  { name: 'Dumbbell overhead press', dose: ['2 × 8', '3 × 8', '3 × 10', '3 × 10–12', '2 × 8'] },
  { name: 'Pull-up bar: hang, then pulls', dose: ['2 × 15–20 s hang', '3 × 20–30 s hang', '3 × 8 shoulder pulls', '3 × 3–5 slow negatives (5 s)', '2 × 20 s hang'] },
  { name: 'Dumbbell curl', dose: ['1 × 10', '2 × 10', '2 × 12', '2 × 12–15', '1 × 10'] },
];

const LOWER: Move[] = [
  { name: 'Goblet squat', dose: ['2 × 10', '3 × 10', '3 × 12', '3 × 12–15, 3 s down', '2 × 10'] },
  { name: 'Dumbbell Romanian deadlift', dose: ['2 × 10', '3 × 10', '3 × 10–12', '3 × 12', '2 × 10'] },
  { name: 'Reverse lunge', dose: ['2 × 6 each leg', '3 × 6 each leg', '3 × 8 each leg', '3 × 10 each leg', '2 × 6 each leg'] },
  { name: 'Glute bridge', dose: ['2 × 12', '3 × 12', '3 × 15', '3 × 15, 2 s hold', '2 × 12'] },
  { name: 'Calf raise', dose: ['2 × 12', '2 × 15', '2 × 15', '3 × 15', '1 × 15'] },
];

const FULL: Move[] = [
  { name: 'Dumbbell thruster (squat into press)', dose: ['2 × 8', '3 × 8', '3 × 10', '3 × 10–12', '2 × 8'] },
  { name: 'Bent-over dumbbell row', dose: ['2 × 8', '3 × 8', '3 × 10', '3 × 12', '2 × 8'] },
  { name: 'Pull-up bar: build toward one pull-up', dose: ['2 × 20 s hang', '3 × 6 shoulder pulls', '3 × 3 slow negatives (5 s)', '3 × 5 negatives (8 s) or a full pull-up', '2 × 20 s hang'] },
  { name: 'Dumbbell swing', dose: ['2 × 12', '3 × 12', '3 × 15', '3 × 15–20', '2 × 12'] },
  { name: 'Farmer carry', dose: ['2 × 30 s', '3 × 30 s', '3 × 40 s', '3 × 45 s', '2 × 30 s'] },
];

const CORE: Move[] = [
  { name: 'Plank', dose: ['2 × 20–30 s', '3 × 30 s', '3 × 40 s', '3 × 45–60 s', '2 × 30 s'] },
  { name: 'Dead bug', dose: ['2 × 8 each side', '3 × 8 each side', '3 × 10 each side', '3 × 12 each side', '2 × 8 each side'] },
  { name: 'Lying leg raise (or hanging knee raise)', dose: ['2 × 6', '3 × 8', '3 × 10', '3 × 12', '2 × 6'] },
  { name: 'Side plank', dose: ['2 × 15 s each side', '2 × 20 s each side', '2 × 25 s each side', '3 × 30 s each side', '2 × 15 s each side'] },
  { name: 'Bird dog', dose: ['2 × 8 each side', '2 × 10 each side', '3 × 10 each side', '3 × 12 each side', '2 × 8 each side'] },
];

const GATES: Record<string, { name: string; kind: Dungeon['kind']; moves: Move[] }> = {
  upper: { name: 'Upper-body gate', kind: 'strength', moves: UPPER },
  lower: { name: 'Lower-body gate', kind: 'strength', moves: LOWER },
  full: { name: 'Full-body gate', kind: 'strength', moves: FULL },
  core: { name: 'Core gate', kind: 'core', moves: CORE },
};

function gate(id: keyof typeof GATES, stage: Stage): Dungeon {
  const { name, kind, moves } = GATES[id];
  return { id, name, kind, exercises: moves.map((move) => ({ name: move.name, dose: move.dose[stage] })) };
}

interface WeekSpec {
  phase: string;
  stage: Stage;
  deload: boolean;
  stepsGoal: number;
  /** Minutes of brisk walking around strength days and on Thursday. */
  walk: number;
  focus: string;
  tuesday: Cardio;
  saturday: Cardio;
}

interface Cardio {
  title: string;
  minutes: number;
  hint: string;
}

function steady(minutes: number, hint = 'A pace where you can talk but not sing.'): Cardio {
  return { title: `Steady walk, ${minutes} min`, minutes, hint };
}

function intervals(run: number, walk: number, rounds: number, warm = 4, cool = 2): Cardio {
  return {
    title: `Run ${run} min / walk ${walk} min × ${rounds}`,
    minutes: warm + rounds * (run + walk) + cool,
    hint: `Walk ${warm} min to warm up. Then ${rounds} rounds: jog ${run} min, walk ${walk} min. Finish with ${cool} min of easy walking. Jog slowly enough to keep breathing through your nose or to speak in short sentences.`,
  };
}

const WEEKS: WeekSpec[] = [
  {
    phase: 'Foundation',
    stage: 0,
    deload: false,
    stepsGoal: 5000,
    walk: 10,
    focus: 'Water and sleep: 3 L of water and one fixed bedtime. Change nothing else yet.',
    tuesday: steady(20),
    saturday: steady(25),
  },
  {
    phase: 'Foundation',
    stage: 0,
    deload: false,
    stepsGoal: 6000,
    walk: 10,
    focus: 'Protein at lunch and dinner. Choose the protein first, then build the plate around it.',
    tuesday: intervals(1, 2, 6),
    saturday: intervals(1, 2, 8),
  },
  {
    phase: 'Build',
    stage: 1,
    deload: false,
    stepsGoal: 7000,
    walk: 10,
    focus: 'Sweet drinks: at most one a day, and tea and coffee without sugar.',
    tuesday: intervals(2, 2, 5),
    saturday: intervals(3, 2, 5, 3),
  },
  {
    phase: 'Recovery week',
    stage: 4,
    deload: true,
    stepsGoal: 6500,
    walk: 10,
    focus: 'Sleep 7 hours or more and keep the protein. Weigh in and measure your waist: this is a lighter week to absorb the work.',
    tuesday: intervals(1, 2, 6),
    saturday: steady(30, 'Keep it easy. If you feel good, add four 1-minute jogs.'),
  },
  {
    phase: 'Strengthen',
    stage: 2,
    deload: false,
    stepsGoal: 8000,
    walk: 10,
    focus: 'Evening snacking: when you are not truly hungry, wait 10 minutes and drink water first. Log the urge you resisted.',
    tuesday: intervals(5, 2, 3),
    saturday: intervals(6, 2, 3),
  },
  {
    phase: 'Strengthen',
    stage: 2,
    deload: false,
    stepsGoal: 8500,
    walk: 10,
    focus: 'Steps: add a 15-minute walk after dinner.',
    tuesday: intervals(8, 2, 2),
    saturday: intervals(10, 2, 2),
  },
  {
    phase: 'Peak',
    stage: 3,
    deload: false,
    stepsGoal: 9000,
    walk: 10,
    focus: 'Plan ahead: decide tomorrow’s protein tonight, and set out your training clothes.',
    tuesday: {
      title: 'Run 10 min / walk 2 min / run 8 min',
      minutes: 26,
      hint: 'Walk 4 min to warm up, jog 10 min, walk 2 min, jog 8 min, then walk 2 min to finish.',
    },
    saturday: {
      title: 'Run 20 minutes without stopping',
      minutes: 28,
      hint: 'Walk 5 min to warm up, then jog 20 min at a pace you could hold for 30, then walk 3 min. Slower is fine; stopping is the only thing to avoid.',
    },
  },
  {
    phase: 'Recovery week',
    stage: 4,
    deload: true,
    stepsGoal: 8000,
    walk: 10,
    focus: 'Keep every habit and add nothing new. Weigh in and measure your waist.',
    tuesday: { title: 'Easy run, 10 min', minutes: 16, hint: 'Walk 4 min, jog 10 min very easily, walk 2 min.' },
    saturday: { title: 'Easy run, 15 min', minutes: 21, hint: 'Walk 4 min, jog 15 min very easily, walk 2 min.' },
  },
  {
    phase: 'Final trial',
    stage: 4,
    deload: true,
    stepsGoal: 8000,
    walk: 10,
    focus: 'Test week: sleep early, eat enough protein, then retest on day 60 and choose your next goal.',
    tuesday: steady(20),
    saturday: steady(20),
  },
];

const MIDPOINT_DAY = 30;

const task = (id: string, label: string, target: number, unit: string, step: number, stat: QuestTask['stat'], hint?: string): QuestTask => ({
  id,
  label,
  target,
  unit,
  step,
  stat,
  ...(hint ? { hint } : {}),
});

const TEST_HINT = 'After the warm-up, log your max push-ups in one set, longest plank and your 2 km time in the Boss card.';

/** The plan day for a calendar day, or null before the plan starts or after day 60. */
export function planDayFor(planStart: string | undefined, key: string): PlanDay | null {
  if (!planStart) return null;
  const day = daysBetween(planStart, key) + 1;
  if (day < 1 || day > PLAN_DAYS) return null;

  const week = Math.ceil(day / 7);
  const spec = WEEKS[week - 1];
  const weekday = weekdayOf(key);
  const base = { day, week, phase: spec.phase, deload: spec.deload, stepsGoal: spec.stepsGoal, focus: spec.focus };
  const weighIn = day % 7 === 1 ? ' Weigh yourself and measure your waist this morning.' : '';

  const test: PlanTest | undefined = day === 1 ? 'baseline' : day === MIDPOINT_DAY ? 'midpoint' : day === PLAN_DAYS ? 'final' : undefined;
  if (test) {
    const copy = {
      baseline: ['Baseline test', 'Today sets your starting numbers, so do your honest best, not more.'],
      midpoint: ['Halfway test', 'Halfway. Repeat the three tests and compare with day 1. Skip the gate today.'],
      final: ['Final test', 'The last day. Repeat the three tests and compare with day 1 and day 30.'],
    }[test];
    return {
      ...base,
      title: copy[0],
      test,
      deload: true,
      tasks: [task('warm', 'Warm-up walk', 10, 'min', 5, 'agi', TEST_HINT), task('mobility', 'Mobility and stretching', 5, 'min', 5, 'vit')],
      dungeon: null,
      note: `${copy[1]}${weighIn}`,
    };
  }

  if (day === PLAN_DAYS - 1) {
    return {
      ...base,
      title: 'Rest before the test',
      tasks: [task('walk', 'Easy walk', 20, 'min', 5, 'agi'), task('stretch', 'Stretching', 10, 'min', 5, 'vit')],
      dungeon: null,
      note: 'Rest your legs and arms so tomorrow’s test is a good one. Go to bed early.',
    };
  }

  const session = (title: string, tasks: QuestTask[], dungeon: Dungeon | null, note: string): PlanDay => ({
    ...base,
    title,
    tasks,
    dungeon,
    note: `${note}${weighIn}`,
  });
  const walk = task('warm', 'Brisk walk', spec.deload ? 5 : spec.walk, 'min', 5, 'agi', 'A pace where you can talk but not sing.');
  const cardio = (pick: Cardio) => [
    task('cardio', pick.title, pick.minutes, 'min', 5, 'agi', pick.hint),
    task('mobility', 'Mobility and stretching', 5, 'min', 5, 'vit'),
  ];

  switch (weekday) {
    case 1:
      return session('Upper-body strength', [walk], gate('upper', spec.stage), 'Controlled reps, 60–90 s rest. Stop a set when your form goes, not when the number is reached.');
    case 2:
      return session(spec.tuesday.title, cardio(spec.tuesday), null, 'Cardio builds your engine and burns fat without taxing the muscles you trained yesterday.');
    case 3:
      return session('Lower-body strength', [walk], gate('lower', spec.stage), 'Big muscles, big effect. Sit back into the squat and keep your heels down.');
    case 4:
      return session('Core and easy walk', [task('walk', 'Easy walk', spec.deload ? 15 : 20, 'min', 5, 'agi')], gate('core', spec.stage), 'A gentler day that strengthens the trunk while your legs recover.');
    case 5:
      return session('Full-body strength', [walk], gate('full', spec.stage), 'The hardest gate of the week. Use the heaviest dumbbells you can control.');
    case 6:
      return session(spec.saturday.title, cardio(spec.saturday), null, 'The longest effort of the week. Go slow enough to finish it.');
    default:
      return session('Recovery', [task('walk', 'Easy walk', 30, 'min', 10, 'agi'), task('stretch', 'Stretching', 10, 'min', 5, 'vit')], null, 'Active rest. Walking and stretching help you recover for the week ahead.');
  }
}

/** All 60 days, for the overview. A start date is required, even a hypothetical one. */
export function planOverview(planStart: string): PlanDay[] {
  const days: PlanDay[] = [];
  for (let index = 0; index < PLAN_DAYS; index += 1) {
    const found = planDayFor(planStart, addDays(planStart, index));
    if (found) days.push(found);
  }
  return days;
}

/** Day numbers 1 to 60 to a short label, such as "Week 3 · Build". */
export function planWeekLabel(week: number): string {
  return `Week ${week} · ${WEEKS[week - 1].phase}`;
}
