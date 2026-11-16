import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  BOSS_GAP,
  BREAKS_TASK,
  GOALS,
  HABITS,
  PENALTY_TASKS,
  RITUAL,
  SKILL_PATHS,
  WATER_TASK,
  addDays,
  dayLog,
  daysBetween,
  formatDay,
  freeMealDay,
  initialState,
  summarize,
  weeklyReport,
  type BossResult,
  type DayLog,
  isState,
  type HealthState,
  type QuestTask,
} from '../lib/health';
import { Fold, TodayCard, TodayShortcut } from '../components/HealthToday';
import { PlanCard } from '../components/HealthPlan';
import { todayItems } from '../lib/healthToday';
import { CoachReview, DayModes, EnergyCard, LiftLog, PaceNote, ProteinCard, SleepCard, VolumePanel } from '../components/HealthCoach';
import {
  coachReview,
  deloadDue,
  energyInsights,
  sleepRegularity,
  trendSeries,
  weeklyRate,
  weightPoints,
} from '../lib/healthCoach';
import { signInMessage, useAccount } from '../lib/account';
import { ApiError, getRemote, putRemote } from '../lib/api';
import { decryptOldLog, eraseOldLog, hasEncryptedLog, hasPlainLog, plainLog } from '../lib/healthVault';
import { useHealth } from '../lib/useHealth';
import { dayKey, useProgress } from '../lib/progress';

type Point = { key: string; value: number };

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A text field for a number, so half-typed values such as "84." are not thrown away. */
function NumField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <label className="hunter-field">
      <span>{label}</span>
      <span className="hunter-field-input">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number.parseFloat(event.target.value);
            onChange(Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined);
          }}
        />
        <em>{unit}</em>
      </span>
    </label>
  );
}

function TaskRow({ task, done, onSet }: { task: QuestTask; done: number; onSet: (amount: number) => void }) {
  const complete = done >= task.target;
  return (
    <li className={`hunter-task${complete ? ' is-done' : ''}`}>
      <div className="hunter-task-head">
        <span className="hunter-task-name">
          {complete ? '✓ ' : ''}
          {task.label}
          {task.hint ? <small>{task.hint}</small> : null}
        </span>
        <span className="hunter-task-count">
          [{Math.round(done * 100) / 100}/{task.target} {task.unit}]
        </span>
      </div>
      <span className="project-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (done / task.target) * 100)}%` }} />
      </span>
      <div className="hunter-task-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onSet(done + task.step)}>
          +{task.step}
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onSet(task.target)} disabled={complete}>
          Complete
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onSet(0)} disabled={done === 0}>
          Reset
        </button>
      </div>
    </li>
  );
}

function CheckRow({ label, detail, checked, onToggle }: { label: string; detail?: string; checked: boolean; onToggle: () => void }) {
  return (
    <li>
      <CheckboxInput label={label} description={detail} value={checked} onChange={onToggle} />
    </li>
  );
}

function TrendChart({ points, target, unit, label }: { points: Point[]; target?: number; unit: string; label: string }) {
  if (points.length === 0) {
    return <p className="study-empty">No entries yet. Log a value above and the chart starts here.</p>;
  }
  const width = 640;
  const height = 210;
  const left = 46;
  const right = 14;
  const top = 14;
  const bottom = 28;
  const values = points.map((point) => point.value).concat(target === undefined ? [] : [target]);
  const low = Math.floor(Math.min(...values) - 1);
  const high = Math.ceil(Math.max(...values) + 1);
  const first = points[0].key;
  const span = Math.max(1, daysBetween(first, points[points.length - 1].key));
  const x = (key: string) => left + (daysBetween(first, key) / span) * (width - left - right);
  const y = (value: number) => top + ((high - value) / (high - low)) * (height - top - bottom);
  const ticks = [low, (low + high) / 2, high];

  return (
    <svg className="hunter-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="hunter-chart-grid" x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} />
          <text className="hunter-chart-text" x={left - 8} y={y(tick) + 4} textAnchor="end">
            {round1(tick)}
          </text>
        </g>
      ))}
      {target === undefined ? null : (
        <g>
          <line className="hunter-chart-target" x1={left} x2={width - right} y1={y(target)} y2={y(target)} />
          <text className="hunter-chart-text is-target" x={width - right} y={y(target) - 6} textAnchor="end">
            target {target} {unit}
          </text>
        </g>
      )}
      <polyline className="hunter-chart-line" points={points.map((point) => `${x(point.key)},${y(point.value)}`).join(' ')} />
      {points.map((point) => (
        <circle key={point.key} className="hunter-chart-dot" cx={x(point.key)} cy={y(point.value)} r="4">
          <title>
            {formatDay(point.key)}: {point.value} {unit}
          </title>
        </circle>
      ))}
      <text className="hunter-chart-text" x={left} y={height - 8}>
        {formatDay(first)}
      </text>
      <text className="hunter-chart-text" x={width - right} y={height - 8} textAnchor="end">
        {formatDay(points[points.length - 1].key)}
      </text>
    </svg>
  );
}

function HealthTracker({
  initial,
  version,
  notice,
  onLock,
}: {
  initial: HealthState;
  version: number;
  notice?: ReactNode;
  onLock: () => void;
}) {
  const { state, save, updateDay, updateProfile, updateSettings, toggleDeload, startPlan, clearStage, undoStage, exportJson, importJson } =
    useHealth(initial, version);
  const { completedCount } = useProgress();
  const today = dayKey();
  const [selected, setSelected] = useState(today);
  const [backupMessage, setBackupMessage] = useState('');
  // Bumped after a restore so the number fields pick up the restored values.
  const [restores, setRestores] = useState(0);

  const summary = useMemo(() => summarize(state, today), [state, today]);
  const report = useMemo(() => weeklyReport(state, summary, today), [state, summary, today]);
  const { profile } = state;
  const start = profile.startDate <= today ? profile.startDate : today;
  const day = selected < start ? start : selected;
  const info = summary.days[day];
  const log: DayLog = dayLog(state, day);
  const sunday = !info.busy && !info.plan && info.tasks.length === 2;
  const mealDay = freeMealDay(state, day);

  const weights = useMemo(() => {
    const logged: Point[] = Object.entries(state.days)
      .filter(([, entry]) => entry.weight)
      .map(([key, entry]) => ({ key, value: entry.weight! }));
    if (!logged.some((point) => point.key === start)) logged.push({ key: start, value: profile.startWeight });
    return logged.sort((a, b) => a.key.localeCompare(b.key));
  }, [state.days, start, profile.startWeight]);
  const waists = useMemo(
    () =>
      Object.entries(state.days)
        .filter(([, entry]) => entry.waist)
        .map(([key, entry]) => ({ key, value: entry.waist! }))
        .sort((a, b) => a.key.localeCompare(b.key)),
    [state.days],
  );
  const bosses = useMemo(
    () =>
      Object.entries(state.days)
        .filter(([, entry]) => entry.boss && (entry.boss.pushups || entry.boss.plank || entry.boss.run))
        .map(([key, entry]) => ({ key, ...entry.boss! }))
        .sort((a, b) => a.key.localeCompare(b.key)),
    [state.days],
  );
  const best = {
    pushups: Math.max(0, ...bosses.map((boss) => boss.pushups ?? 0)),
    plank: Math.max(0, ...bosses.map((boss) => boss.plank ?? 0)),
    run: Math.min(...bosses.map((boss) => boss.run || Infinity)),
  };

  const latest = weights[weights.length - 1];
  const lost = round1(profile.startWeight - latest.value);
  const toLose = profile.startWeight - profile.targetWeight;
  const weightPercent = toLose > 0 ? Math.max(0, Math.min(100, (lost / toLose) * 100)) : 0;
  const bmi = round1(latest.value / (profile.heightCm / 100) ** 2);
  const elapsed = daysBetween(start, latest.key);
  const weekly = elapsed >= 7 && lost > 0 ? (lost / elapsed) * 7 : 0;
  const remaining = latest.value - profile.targetWeight;
  const eta = weekly > 0 && remaining > 0 ? addDays(latest.key, Math.ceil((remaining / weekly) * 7)) : '';
  const waistChange = waists.length >= 2 ? round1(waists[waists.length - 1].value - waists[0].value) : 0;

  const updateLog = (change: (entry: DayLog) => DayLog) => updateDay(day, change);
  const loggedWeights = useMemo(() => weightPoints(state), [state]);
  const trend = useMemo(() => trendSeries(loggedWeights), [loggedWeights]);
  const rate = useMemo(() => weeklyRate(loggedWeights, today), [loggedWeights, today]);
  const regularity = useMemo(() => sleepRegularity(state, day), [state, day]);
  const insights = useMemo(() => energyInsights(state, today), [state, today]);
  const review = useMemo(() => coachReview(state, today), [state, today]);
  const hideWeight = Boolean(state.settings?.hideWeight);
  const trendNow = trend.length ? trend[trend.length - 1].value : undefined;
  const shownWeight = hideWeight && trendNow !== undefined ? trendNow : latest.value;
  const deloadStart = (state.deloads ?? []).find((first) => daysBetween(first, day) >= 0 && daysBetween(first, day) < 7);
  const deloadIsDue = deloadDue(state, today);

  const glance = todayItems(info, log, latest.value);
  const penaltyActive = info.penalty && !info.penaltyCleared;
  const message = info.off && !info.questDone
    ? 'Rest day: no quest is expected today. The streak stands, no shield is used and no penalty follows.'
    : penaltyActive
    ? 'Penalty quest issued. The previous daily quest was not completed. Clear the penalty, or rewards for this day are halved.'
    : info.shielded
      ? 'This day was missed. A streak shield absorbed it: the streak stands and no penalty was issued.'
      : info.questDone
        ? `${info.busy ? 'Busy-day quest' : 'Daily quest'} complete. Rewards granted: ${info.xp} XP so far for this day.`
        : info.busy
          ? 'Busy-day quest active: ten minutes is enough to keep the streak alive.'
          : 'Daily quest has arrived: preparation to become strong.';

  const statRows = [
    { name: 'Strength', value: 10 + summary.stats.str, source: 'push-ups, strength gates, pull-up path, boss fights' },
    { name: 'Agility', value: 10 + summary.stats.agi, source: 'walking, running, steps, movement breaks' },
    { name: 'Vitality', value: 10 + summary.stats.vit, source: 'squats, core, sleep' },
    { name: 'Sense', value: 10 + summary.stats.sense, source: 'habits, morning ritual, water, urges resisted' },
    { name: 'Intelligence', value: 10 + completedCount, source: 'lessons completed here' },
  ];
  const earnedTitles = summary.titles.filter((title) => title.earned).length;

  const setBoss = (patch: BossResult) => updateDay(day, (entry) => ({ ...entry, boss: { ...entry.boss, ...patch } }));
  const toggle = (group: 'habits' | 'ritual' | 'penalty' | 'dungeon', id: string | number) =>
    updateDay(day, (entry) => ({ ...entry, [group]: { ...entry[group], [id]: !entry[group][id] } }));

  function download() {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `health-backup-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    setBackupMessage(importJson(await file.text()) ?? 'Health log restored.');
    setRestores((count) => count + 1);
  }

  return (
    <div className="study-page hunter-page">
      <header className="lesson-header">
        <p className="eyebrow">Health</p>
        <h1 className="lesson-title">Hunter status</h1>
        <p className="lesson-summary">
          From {profile.startWeight} kg to {profile.targetWeight} kg, one daily quest at a time. Clear the
          quest to earn XP and level up. On a day with no time, the 10-minute quest keeps the streak alive.
        </p>
        <p className="hunter-note hc-savestatus" role="status" aria-live="polite">
          {save === 'saved' ? 'Saved' : save === 'saving' ? 'Saving…' : 'Offline. Your changes are kept here and will save when the connection is back.'}
        </p>
        {notice}
        <button type="button" className="btn btn-ghost btn-small hunter-lock" onClick={onLock}>
          Sign out
        </button>
      </header>

      <section className="hunter-window" aria-label="Status">
        <div className="hunter-status">
          <div className={`hunter-rank rank-${summary.rank}`}>
            <span>Rank</span>
            <strong>{summary.rank}</strong>
          </div>
          <div className="hunter-level">
            <p className="hunter-level-line">
              <strong>Level {summary.level}</strong>
              <span>
                {summary.into}/{summary.needed} XP
              </span>
            </p>
            <span className="project-bar" aria-hidden="true">
              <span style={{ width: `${(summary.into / summary.needed) * 100}%` }} />
            </span>
            <p className="hunter-level-line is-meta">
              <span>
                Streak {summary.streak} {summary.streak === 1 ? 'day' : 'days'} (best {summary.bestStreak})
              </span>
              <span>
                {summary.shields} {summary.shields === 1 ? 'shield' : 'shields'}
              </span>
              <span>{summary.xp} XP in total</span>
            </p>
          </div>
        </div>
        <dl className="hunter-stats">
          {statRows.map((row) => (
            <div key={row.name} title={row.source}>
              <dt>{row.name}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <div className="hunter-weight">
          <p className="hunter-level-line">
            <strong>
              {shownWeight} kg
              <small>{hideWeight ? ' 7-day average' : ' now'}</small>
            </strong>
            <span>
              {lost > 0 ? `${lost} kg lost` : lost < 0 ? `${-lost} kg gained` : 'no change yet'} ·{' '}
              {remaining > 0 ? `${round1(remaining)} kg to go` : 'target reached'}
            </span>
          </p>
          <span className="project-bar" aria-hidden="true">
            <span style={{ width: `${weightPercent}%` }} />
          </span>
          <p className="hunter-level-line is-meta">
            <span>Start {profile.startWeight} kg</span>
            <span>BMI {bmi}</span>
            <span>Target {profile.targetWeight} kg</span>
          </p>
        </div>
      </section>

      <TodayCard
        title={day === today ? 'Today' : formatDay(day)}
        dateLabel={day === today ? formatDay(day) : 'editing a past day'}
        glance={glance}
        penalty={penaltyActive}
        streak={summary.streak}
      />

      <div className="hunter-daynav">
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => setSelected(addDays(day, -1))}
          disabled={day <= start}
        >
          ← Previous
        </button>
        <strong>
          {day === today ? 'Today' : formatDay(day)}
          <small>{day === today ? formatDay(day) : 'editing a past day'}</small>
        </strong>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => setSelected(addDays(day, 1))}
          disabled={day >= today}
        >
          Next →
        </button>
      </div>

      <p
        className={`hunter-message${penaltyActive ? ' is-penalty' : info.questDone || info.shielded ? ' is-clear' : ''}`}
        role="status"
      >
        <span>System</span>
        {message}
      </p>

      {info.penalty ? (
        <section className="hunter-window is-penalty" aria-labelledby="penalty-title">
          <h2 id="penalty-title">Penalty quest: survive</h2>
          <ul className="hunter-checks">
            {PENALTY_TASKS.map((task) => (
              <CheckRow
                key={task.id}
                label={task.label}
                checked={Boolean(log.penalty[task.id])}
                onToggle={() => toggle('penalty', task.id)}
              />
            ))}
          </ul>
          <p className="hunter-note">No XP for the penalty. Until it is cleared, everything earned this day counts for half.</p>
        </section>
      ) : null}

      <PlanCard planStart={state.plan?.startDate} today={today} onStart={startPlan} />

      <section className="hunter-window" aria-labelledby="ritual-title">
        <h2 id="ritual-title">
          Morning ritual
          <small>4 XP each · +9 XP for all four</small>
        </h2>
        <ol className="hunter-checks hunter-ritual">
          {RITUAL.map((step) => (
            <CheckRow
              key={step.id}
              label={step.label}
              checked={Boolean(log.ritual[step.id])}
              onToggle={() => toggle('ritual', step.id)}
            />
          ))}
        </ol>
        <p className="hunter-note">Do them in this order. The night before, put out your training clothes and a bottle of water.</p>
      </section>

      <section className="hunter-window" aria-labelledby="quest-title">
        <h2 id="quest-title">
          {info.busy ? 'Busy-day quest' : info.plan ? info.plan.title : sunday ? 'Recovery quest' : 'Daily quest'}
          <small>
            {info.questDone ? 'complete' : info.busy ? '8 XP each · +10 XP for all' : '15 XP each · +40 XP for all'}
          </small>
        </h2>
        <ul className="hunter-tasks">
          {info.tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              done={log.counts[task.id] ?? 0}
              onSet={(amount) => updateDay(day, (entry) => ({ ...entry, counts: { ...entry.counts, [task.id]: round1(amount) } }))}
            />
          ))}
        </ul>
        <div className="hunter-task-actions hunter-busy">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => updateDay(day, (entry) => ({ ...entry, busy: !entry.busy }))}
          >
            {info.busy ? 'Back to the full quest' : 'No time today? Switch to the 10-minute quest'}
          </button>
        </div>
        <p className="hunter-note">
          {info.busy
            ? 'A busy-day quest keeps the streak and avoids the penalty, for about a third of the XP. It does not count toward growing the quest.'
            : info.plan
              ? `Day ${info.plan.day} of the 60-day plan. ${info.plan.note}`
              : `Split the reps into sets across the day if you need to. The quest is at ${info.size.reps} reps and ${info.size.km} km. It grows by 5 reps after every 7 full quests and by 0.5 km after every 14; ${summary.untilGrowth} more to the next step.`}
        </p>
      </section>

      {info.dungeon ? (
        <section className="hunter-window" aria-labelledby="dungeon-title">
          <h2 id="dungeon-title">
            Dungeon: {info.dungeon.name}
            <small>{info.dungeonCleared ? 'cleared' : '8 XP each · +20 XP for the clear'}</small>
          </h2>
          <ul className="hunter-checks">
            {info.dungeon.exercises.map((exercise, index) => (
              <CheckRow
                key={exercise.name}
                label={exercise.name}
                detail={exercise.dose}
                checked={Boolean(log.dungeon[index])}
                onToggle={() => toggle('dungeon', index)}
              />
            ))}
          </ul>
          <div className="hc-lifts">
            {info.dungeon.exercises.map((exercise) => (
              <LiftLog key={exercise.name} state={state} day={day} exercise={exercise.name} dose={exercise.dose} update={updateLog} />
            ))}
          </div>
          <p className="hunter-note">
            Rest 60–90 seconds between sets. When you reach the top of a rep range on every set, use heavier
            dumbbells next time. Stop a set when your form breaks, not when the number is reached.
          </p>
        </section>
      ) : null}

      <section className="hunter-window" aria-labelledby="habits-title">
        <h2 id="habits-title">
          Habit quests
          <small>5 XP each · +15 XP for a clean Saturday or Sunday</small>
        </h2>
        <ul className="hunter-checks">
          {HABITS.map((habit) => (
            <CheckRow
              key={habit.id}
              label={habit.label}
              checked={Boolean(log.habits[habit.id])}
              onToggle={() => toggle('habits', habit.id)}
            />
          ))}
        </ul>
        <ul className="hunter-tasks hunter-counters">
          <TaskRow
            task={WATER_TASK}
            done={log.water ?? 0}
            onSet={(amount) => updateDay(day, (entry) => ({ ...entry, water: round1(amount * 100) / 100 }))}
          />
          <TaskRow
            task={BREAKS_TASK}
            done={log.breaks ?? 0}
            onSet={(amount) => updateDay(day, (entry) => ({ ...entry, breaks: amount }))}
          />
        </ul>
        <div className="hunter-urge">
          <p>
            <strong>Urges resisted: {log.urges ?? 0}</strong>
            <small>Wanted to eat without being hungry? Drink water or walk for 5 minutes, then press the button. 3 XP each, up to 3 a day.</small>
          </p>
          <div className="hunter-task-actions">
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => updateDay(day, (entry) => ({ ...entry, urges: (entry.urges ?? 0) + 1 }))}
            >
              I resisted one
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => updateDay(day, (entry) => ({ ...entry, urges: 0 }))}
              disabled={!log.urges}
            >
              Reset
            </button>
          </div>
        </div>
        <div className="hunter-fields" key={`${day}:${restores}:${log.bed ?? ''}:${log.wake ?? ''}`}>
          <NumField
            label={`Steps (goal ${info.stepsGoal.toLocaleString()})`}
            unit="steps"
            value={log.steps}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, steps: value }))}
          />
          <NumField
            label={`Sleep last night (goal ${GOALS.sleep} h)`}
            unit="h"
            value={log.sleep}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, sleep: value }))}
          />
        </div>
        <CheckboxInput
          label="Use this week's free meal today"
          description={mealDay && mealDay !== day ? `used on ${formatDay(mealDay)}` : 'one per week'}
          value={Boolean(log.freeMeal)}
          isDisabled={Boolean(mealDay) && mealDay !== day}
          onChange={() => updateDay(day, (entry) => ({ ...entry, freeMeal: !entry.freeMeal }))}
        />
        <p className="hunter-note">
          The free meal is one meal a week where you eat what you like, planned in advance. It is one meal,
          not a day: the habits still apply to the rest of that day.
        </p>
      </section>

      <ProteinCard log={log} weight={latest.value} update={updateLog} />
      <SleepCard log={log} regularity={regularity} update={updateLog} />
      <EnergyCard log={log} insights={insights} update={updateLog} />

      <DayModes
        log={log}
        day={day}
        update={updateLog}
        deloadStart={deloadStart}
        deloadDue={deloadIsDue}
        toggleDeload={toggleDeload}
      />

      <Fold id="report-title" title="Weekly report">
        <dl className="dash-stats">
          <div className="stat">
            <dt className="stat-label">Quests cleared</dt>
            <dd className="stat-value">
              {report.quests}/{report.days}
            </dd>
          </div>
          <div className="stat">
            <dt className="stat-label">Busy-day quests</dt>
            <dd className="stat-value">{report.busy}</dd>
          </div>
          <div className="stat">
            <dt className="stat-label">Dungeons</dt>
            <dd className="stat-value">
              {report.dungeons}/{report.dungeonsOffered}
            </dd>
          </div>
          <div className="stat">
            <dt className="stat-label">XP earned</dt>
            <dd className="stat-value">{report.xp}</dd>
          </div>
          <div className="stat">
            <dt className="stat-label">Weight change</dt>
            <dd className="stat-value">
              {report.weightChange === undefined ? '–' : `${report.weightChange > 0 ? '+' : ''}${report.weightChange} kg`}
            </dd>
          </div>
        </dl>
        <p className="study-source">
          Covers the last {report.days} {report.days === 1 ? 'day' : 'days'}, ending today. Weight change needs two
          weigh-ins in that time.
        </p>
        <p>
          <strong>Weakest spot:</strong> {report.weakest}. <strong>Focus for next week:</strong> {report.focus}
        </p>
      </Fold>

      <Fold id="coach-title" title="Coach">
        <CoachReview items={review} />
        <VolumePanel state={state} today={today} />
      </Fold>

      <Fold id="skills-title" title="Skill paths">
        <p>
          Two long quests for muscle and stamina. Work on the current stage two or three times a week,
          after the daily quest. When you can do it, mark it cleared: +50 XP, recorded on {formatDay(day)}.
        </p>
        <div className="hunter-paths">
          {SKILL_PATHS.map((path) => {
            const cleared = state.skills?.[path.id] ?? [];
            return (
              <div key={path.id} className="hunter-path">
                <h3 className="hunter-chart-title">
                  {path.name}
                  <small>
                    {cleared.length}/{path.stages.length}
                  </small>
                </h3>
                <ol>
                  {path.stages.map((stage, index) => (
                    <li
                      key={stage}
                      className={index < cleared.length ? 'is-done' : index === cleared.length ? 'is-current' : ''}
                    >
                      <span>{stage}</span>
                      {index < cleared.length ? <em>cleared {formatDay(cleared[index])}</em> : null}
                      {index === cleared.length ? (
                        <button type="button" className="btn btn-primary btn-small" onClick={() => clearStage(path.id, day)}>
                          Stage cleared
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ol>
                {cleared.length > 0 ? (
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => undoStage(path.id)}>
                    Undo last stage
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </Fold>

      <Fold id="boss-title" title="Boss fight">
        <p>
          A test day, once every {BOSS_GAP} days: your most push-ups in one set, your longest plank and your
          2 km time. Fill in all three for +60 XP. It shows progress in the weeks when the scale does not
          move.{' '}
          {summary.nextBoss
            ? `The next fight that earns XP opens on ${formatDay(summary.nextBoss)}.`
            : 'A fight is available now.'}
        </p>
        <div className="hunter-fields" key={`${day}:${restores}`}>
          <NumField label={`Push-ups in one set on ${formatDay(day)}`} unit="reps" value={log.boss?.pushups} onChange={(value) => setBoss({ pushups: value })} />
          <NumField label="Longest plank" unit="s" value={log.boss?.plank} onChange={(value) => setBoss({ plank: value })} />
          <NumField label="2 km time" unit="min" value={log.boss?.run} onChange={(value) => setBoss({ run: value })} />
        </div>
        {bosses.length === 0 ? (
          <p className="study-empty">No fights yet. Do the first one this week so you have a baseline to beat.</p>
        ) : (
          <table className="hunter-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Push-ups</th>
                <th>Plank</th>
                <th>2 km</th>
              </tr>
            </thead>
            <tbody>
              {bosses.map((boss) => (
                <tr key={boss.key}>
                  <td>{formatDay(boss.key)}</td>
                  <td className={boss.pushups === best.pushups && best.pushups > 0 ? 'is-best' : ''}>{boss.pushups ?? '–'}</td>
                  <td className={boss.plank === best.plank && best.plank > 0 ? 'is-best' : ''}>{boss.plank ? `${boss.plank} s` : '–'}</td>
                  <td className={boss.run === best.run ? 'is-best' : ''}>{boss.run ? `${boss.run} min` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Fold>

      <Fold id="titles-title" title={`Titles (${earnedTitles}/${summary.titles.length})`}>
        <ul className="hunter-titles">
          {summary.titles.map((title) => (
            <li key={title.name} className={title.earned ? 'is-earned' : ''}>
              <strong>{title.name}</strong>
              <span>{title.how}</span>
            </li>
          ))}
        </ul>
      </Fold>

      <Fold id="body-title" title="Body log">
        <p>
          Weigh yourself in the morning, after the toilet and before eating. Measure your waist once a
          week at the navel, relaxed. Weight jumps around by a kilogram from day to day, so judge the
          trend over two weeks. The waist number is the honest measure of belly fat.
        </p>
        <div className="hunter-fields" key={`${day}:${restores}`}>
          <NumField
            label={`Weight on ${formatDay(day)} (+5 XP)`}
            unit="kg"
            value={log.weight}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, weight: value }))}
          />
          <NumField
            label={`Waist on ${formatDay(day)}`}
            unit="cm"
            value={log.waist}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, waist: value }))}
          />
        </div>
        {hideWeight ? null : (
          <>
            <h3 className="hunter-chart-title">Weight</h3>
            <TrendChart points={weights} target={profile.targetWeight} unit="kg" label="Weight over time against the target" />
          </>
        )}
        <h3 className="hunter-chart-title">7-day trend</h3>
        <TrendChart points={trend} target={profile.targetWeight} unit="kg" label="Seven-day average weight against the target" />
        <PaceNote rate={rate} hidden={hideWeight} onToggleHidden={() => updateSettings({ hideWeight: !hideWeight })} />
        <p className="study-source">
          {weekly > 0
            ? `Losing about ${round1(weekly)} kg a week.${eta ? ` At this pace you reach ${profile.targetWeight} kg around ${formatDay(eta)}.` : ''}`
            : 'A pace and an expected date appear after a week of weigh-ins. A safe pace is about 0.5 kg a week, which puts the target roughly ' + Math.round(toLose / 0.5) + ' weeks away.'}
        </p>
        <h3 className="hunter-chart-title">Waist</h3>
        <TrendChart points={waists} unit="cm" label="Waist size over time" />
        {waists.length >= 2 ? (
          <p className="study-source">
            {waistChange < 0 ? `${-waistChange} cm off your waist since the first measurement.` : `Waist change since the first measurement: +${waistChange} cm.`}
          </p>
        ) : null}
      </Fold>

      <Fold id="rules-title" title="How the system works">
        <ul>
          <li>
            <strong>Daily quest.</strong> Push-ups, sit-ups, squats and a walk or run, Monday to Saturday.
            Sunday is a recovery quest. It starts at 20 reps and 2 km and grows a little after every 7 full
            quests, so it only gets harder as fast as you keep up.
          </li>
          <li>
            <strong>Busy-day quest.</strong> Ten push-ups, ten squats and a 10-minute walk. It keeps the
            streak and avoids the penalty for less XP. A short day is always better than a missed one.
          </li>
          <li>
            <strong>Dungeons.</strong> Dumbbell strength gates on Monday, Wednesday and Friday; a core gate
            on Tuesday, Thursday and Saturday. They are bonus XP and do not affect the streak.
          </li>
          <li>
            <strong>Shields and penalty.</strong> Every 7 days in a row earns a streak shield (you can hold
            two). A missed day uses a shield automatically. With no shield, the streak resets and a penalty
            quest is issued the next day.
          </li>
          <li>
            <strong>Ranks.</strong> E to level 9, D from 10, C from 20, B from 35, A from 50, S from 70. A
            full day is worth about 250 XP.
          </li>
          <li>
            <strong>Protein.</strong> Add foods through the day. Your range is 1.6 to 2.2 g per kg of
            bodyweight, which helps keep muscle while you lose fat. Reaching the minimum earns 5 XP.
          </li>
          <li>
            <strong>Strength log.</strong> In each dungeon, log the weight and reps for every set. It shows
            last time, your best, and what to try next: once you hit the top of the rep range on every
            set, add a little weight. The Coach section counts hard sets per muscle for the week.
          </li>
          <li>
            <strong>Sleep schedule and energy.</strong> Bedtime and wake time give you the hours and a
            regularity score. A quick energy and focus rating each day builds a picture of what helps you.
          </li>
          <li>
            <strong>Rest, sick and deload.</strong> A rest, sick or injured day keeps the streak without
            using a shield. A lighter week cuts the quest to about 60% and does not count toward growing it.
          </li>
          <li>
            <strong>Belly fat.</strong> You cannot burn fat from one spot; sit-ups build the muscle under
            it. The belly shrinks as total body fat drops, which comes mostly from the habit quests and the
            daily walking.
          </li>
        </ul>
        <p>
          If you have chest pain, dizziness or joint pain that gets worse during exercise, stop and see a
          doctor before continuing.
        </p>
      </Fold>

      <Fold id="settings-title" title="Settings and backup">
        <div className="hunter-fields" key={restores}>
          <NumField label="Start weight" unit="kg" value={profile.startWeight} onChange={(value) => value && updateProfile({ startWeight: value })} />
          <NumField label="Target weight" unit="kg" value={profile.targetWeight} onChange={(value) => value && updateProfile({ targetWeight: value })} />
          <NumField label="Height" unit="cm" value={profile.heightCm} onChange={(value) => value && updateProfile({ heightCm: value })} />
          <label className="hunter-field">
            <span>Start date</span>
            <span className="hunter-field-input">
              <input
                type="date"
                value={profile.startDate}
                max={today}
                onChange={(event) => event.target.value && updateProfile({ startDate: event.target.value })}
              />
            </span>
          </label>
        </div>
        <p>
          The log is encrypted in this browser with your password. The backup file is not encrypted, so
          keep it somewhere private.
        </p>
        <div className="exercise-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={download}>
            Download health backup
          </button>
          <label className="btn btn-ghost btn-small backup-restore">
            Restore from file
            <input type="file" accept="application/json,.json" onChange={(event) => void restore(event.target.files?.[0])} />
          </label>
        </div>
        {backupMessage ? (
          <p className="exercise-attempt-note" role="status">
            {backupMessage}
          </p>
        ) : null}
      </Fold>
      <TodayShortcut />
    </div>
  );
}

type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; state: HealthState; version: number; imported?: boolean }
  /** Nothing is saved on the server, but this browser still holds a log from the old version. */
  | { kind: 'import' };

/** The page is private. Signing in with the site password opens it, and the log is read from the server. */
export function HealthPage() {
  const account = useAccount();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [erased, setErased] = useState(false);

  useEffect(() => {
    if (account.status !== 'signedIn') {
      setLoad({ kind: 'loading' });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const remote = await getRemote<HealthState>('health');
        if (cancelled) return;
        if (remote.data && isState(remote.data)) return setLoad({ kind: 'ready', state: remote.data, version: remote.version });
        if (hasEncryptedLog() || hasPlainLog()) return setLoad({ kind: 'import' });
        const fresh = initialState();
        const saved = await putRemote('health', fresh, 0);
        if (!cancelled) setLoad({ kind: 'ready', state: fresh, version: saved.version });
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) void account.refresh();
        setLoad({ kind: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only a change of sign-in status should reload the log.
  }, [account.status]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const result = await account.signIn(password);
    if (!result.ok) setError(signInMessage(result));
    setPassword('');
    setBusy(false);
  }

  async function startWith(state: HealthState, imported: boolean) {
    setError('');
    setBusy(true);
    try {
      const saved = await putRemote('health', state, 0);
      setLoad({ kind: 'ready', state, version: saved.version, imported });
    } catch {
      setError('Could not save to the server. Check your connection and try again.');
    }
    setBusy(false);
  }

  async function importOld(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const old = hasEncryptedLog() ? await decryptOldLog(oldPassword) : plainLog();
    setOldPassword('');
    if (!old) {
      setError('That is not the old Health password.');
      setBusy(false);
      return;
    }
    setBusy(false);
    await startWith(old, true);
  }

  const header = (title: string, text: string) => (
    <header className="lesson-header">
      <p className="eyebrow">Health</p>
      <h1 className="lesson-title">{title}</h1>
      <p className="lesson-summary">{text}</p>
    </header>
  );

  if (load.kind === 'ready' && account.status === 'signedIn') {
    return (
      <HealthTracker
        initial={load.state}
        version={load.version}
        onLock={() => void account.signOut()}
        notice={
          load.imported && !erased ? (
            <p className="hunter-note">
              Your old log is now on the server.{' '}
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => {
                  eraseOldLog();
                  setErased(true);
                }}
              >
                Delete the old copy from this browser
              </button>
            </p>
          ) : null
        }
      />
    );
  }

  if (account.status === 'checking') {
    return <div className="study-page hunter-page">{header('Hunter login', 'Checking the sign-in…')}</div>;
  }

  if (account.status === 'unavailable' || account.status === 'unconfigured') {
    return (
      <div className="study-page hunter-page">
        {header(
          'Hunter login',
          account.status === 'unconfigured'
            ? 'Sign-in has not been set up on the server yet.'
            : 'The server could not be reached, so this page cannot open. Check your connection and reload.',
        )}
      </div>
    );
  }

  if (account.status === 'signedOut') {
    return (
      <div className="study-page hunter-page">
        {header('Hunter login', 'This page is private. Sign in with the site password to open it.')}
        <form className="hunter-window hunter-gate" onSubmit={(event) => void submit(event)}>
          <label className="hunter-field">
            <span>Password</span>
            <span className="hunter-field-input">
              <input
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </span>
          </label>
          {error ? (
            <p className="hunter-gate-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary" disabled={busy || password.length === 0}>
            {busy ? 'Working…' : 'Sign in'}
          </button>
        </form>
      </div>
    );
  }

  if (load.kind === 'import') {
    const encrypted = hasEncryptedLog();
    return (
      <div className="study-page hunter-page">
        {header('Bring your log across', 'This browser still holds the health log from before. It can be moved to the server once.')}
        <form className="hunter-window hunter-gate" onSubmit={(event) => void importOld(event)}>
          {encrypted ? (
            <label className="hunter-field">
              <span>Old Health password (one last time)</span>
              <span className="hunter-field-input">
                <input
                  type="password"
                  autoComplete="off"
                  autoFocus
                  value={oldPassword}
                  onChange={(event) => setOldPassword(event.target.value)}
                />
              </span>
            </label>
          ) : (
            <p className="hunter-note">The old log is not encrypted, so it can be moved straight away.</p>
          )}
          {error ? (
            <p className="hunter-gate-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary" disabled={busy || (encrypted && oldPassword.length === 0)}>
            {busy ? 'Working…' : 'Import my log'}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void startWith(initialState(), false)}>
            Skip it and start a new log
          </button>
        </form>
        <p className="study-source">
          The old copy stays in this browser until you delete it. Starting a new log does not remove it.
        </p>
      </div>
    );
  }

  return (
    <div className="study-page hunter-page">
      {header('Hunter login', load.kind === 'error' ? 'Could not load the log. Check your connection and reload.' : 'Loading your log…')}
    </div>
  );
}
