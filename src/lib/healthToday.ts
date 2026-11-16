import { GOALS, HABITS, RITUAL, type DayInfo, type DayLog } from './health';
import { proteinTarget, proteinTotal } from './healthCoach';

export interface TodayItem {
  id: string;
  label: string;
  /** Short progress text, such as "2/4" or "1.5/3 L". */
  detail: string;
  done: boolean;
  /** 0 to 1, for the small bar. */
  progress: number;
  /** The id of the heading to jump to. */
  anchor: string;
}

export interface TodayGlance {
  items: TodayItem[];
  done: number;
  total: number;
  /** The first thing still open, in the order a day usually goes. */
  next?: TodayItem;
}

const ratio = (value: number, goal: number) => (goal <= 0 ? 0 : Math.max(0, Math.min(1, value / goal)));
const round1 = (value: number) => Math.round(value * 10) / 10;

/** One line per thing the day asks for, so the whole day can be read at a glance. */
export function todayItems(info: DayInfo, log: DayLog, weightKg: number): TodayGlance {
  const items: TodayItem[] = [];

  const ritualDone = RITUAL.filter((step) => log.ritual[step.id]).length;
  items.push({
    id: 'ritual',
    label: 'Morning ritual',
    detail: `${ritualDone}/${RITUAL.length}`,
    done: ritualDone === RITUAL.length,
    progress: ratio(ritualDone, RITUAL.length),
    anchor: 'ritual-title',
  });

  const tasksDone = info.tasks.filter((task) => (log.counts[task.id] ?? 0) >= task.target).length;
  const resting = info.off && !info.questDone;
  items.push({
    id: 'quest',
    label: resting ? 'Rest day' : info.busy ? 'Busy-day quest' : info.tasks.length === 2 ? 'Recovery quest' : 'Daily quest',
    detail: resting ? (log.off === 'sick' ? 'sick' : log.off === 'injury' ? 'injured' : 'resting') : `${tasksDone}/${info.tasks.length}`,
    done: info.questDone || resting,
    progress: resting ? 1 : ratio(tasksDone, info.tasks.length),
    anchor: 'quest-title',
  });

  if (info.dungeon) {
    const exercises = info.dungeon.exercises.filter((_, index) => log.dungeon[index]).length;
    items.push({
      id: 'workout',
      label: info.dungeon.kind === 'core' ? 'Core workout' : 'Strength workout',
      detail: `${exercises}/${info.dungeon.exercises.length}`,
      done: info.dungeonCleared,
      progress: ratio(exercises, info.dungeon.exercises.length),
      anchor: 'dungeon-title',
    });
  }

  const target = proteinTarget(weightKg);
  const protein = proteinTotal(log);
  items.push({
    id: 'protein',
    label: 'Protein',
    detail: `${protein}/${target.goal} g`,
    done: protein >= target.low,
    progress: ratio(protein, target.goal),
    anchor: 'protein-title',
  });

  const habits = HABITS.filter((habit) => log.habits[habit.id]).length;
  items.push({
    id: 'habits',
    label: 'Habits',
    detail: `${habits}/${HABITS.length}`,
    done: habits === HABITS.length,
    progress: ratio(habits, HABITS.length),
    anchor: 'habits-title',
  });

  const water = log.water ?? 0;
  items.push({
    id: 'water',
    label: 'Water',
    detail: `${round1(water)}/${GOALS.water} L`,
    done: water >= GOALS.water,
    progress: ratio(water, GOALS.water),
    anchor: 'habits-title',
  });

  const steps = log.steps ?? 0;
  items.push({
    id: 'steps',
    label: 'Steps',
    detail: `${steps}/${info.stepsGoal}`,
    done: steps >= info.stepsGoal,
    progress: ratio(steps, info.stepsGoal),
    anchor: 'habits-title',
  });

  const sleep = log.sleep ?? 0;
  items.push({
    id: 'sleep',
    label: 'Sleep',
    detail: sleep ? `${round1(sleep)}/${GOALS.sleep} h` : `–/${GOALS.sleep} h`,
    done: sleep >= GOALS.sleep,
    progress: ratio(sleep, GOALS.sleep),
    anchor: 'sleep-title',
  });

  const checkins = [log.energy, log.focus].filter(Boolean).length;
  items.push({
    id: 'checkin',
    label: 'Check-in',
    detail: checkins === 2 ? 'energy + focus' : checkins === 1 ? 'one of two' : 'not yet',
    done: checkins === 2,
    progress: ratio(checkins, 2),
    anchor: 'energy-title',
  });

  items.push({
    id: 'weigh',
    label: 'Weigh-in',
    detail: log.weight ? 'logged' : 'not yet',
    done: Boolean(log.weight),
    progress: log.weight ? 1 : 0,
    anchor: 'body-title',
  });

  const done = items.filter((item) => item.done).length;
  return { items, done, total: items.length, next: items.find((item) => !item.done) };
}
