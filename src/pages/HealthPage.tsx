import { useMemo, useState, type FormEvent } from 'react';
import {
  GOALS,
  HABITS,
  PENALTY_TASKS,
  EMPTY_DAY,
  addDays,
  daysBetween,
  formatDay,
  initialState,
  summarize,
  useHealth,
  type DayLog,
  type HealthState,
  type QuestTask,
} from '../lib/health';
import { createVault, eraseVault, hasVault, lock, unlock, unlockedState } from '../lib/healthVault';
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
          [{round1(done)}/{task.target} {task.unit}]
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
      <label className={`hunter-check${checked ? ' is-done' : ''}`}>
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span>{label}</span>
        {detail ? <em>{detail}</em> : null}
      </label>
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

function HealthTracker({ initial, onLock }: { initial: HealthState; onLock: () => void }) {
  const { state, updateDay, updateProfile, exportJson, importJson } = useHealth(initial);
  const { completedCount } = useProgress();
  const today = dayKey();
  const [selected, setSelected] = useState(today);
  const [backupMessage, setBackupMessage] = useState('');
  // Bumped after a restore so the number fields pick up the restored values.
  const [restores, setRestores] = useState(0);

  const summary = useMemo(() => summarize(state, today), [state, today]);
  const { profile } = state;
  const start = profile.startDate <= today ? profile.startDate : today;
  const day = selected < start ? start : selected;
  const info = summary.days[day];
  const log: DayLog = state.days[day] ?? EMPTY_DAY;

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

  const penaltyActive = info.penalty && !info.penaltyCleared;
  const message = penaltyActive
    ? 'Penalty quest issued. The previous daily quest was not completed. Clear the penalty, or rewards for this day are halved.'
    : info.questDone
      ? `Daily quest complete. Rewards granted: ${info.xp} XP so far for this day.`
      : 'Daily quest has arrived: preparation to become strong.';

  const statRows = [
    { name: 'Strength', value: 10 + summary.stats.str, source: 'push-ups, strength gates' },
    { name: 'Agility', value: 10 + summary.stats.agi, source: 'walking, running, steps' },
    { name: 'Vitality', value: 10 + summary.stats.vit, source: 'squats, core, sleep' },
    { name: 'Sense', value: 10 + summary.stats.sense, source: 'food habits, water' },
    { name: 'Intelligence', value: 10 + completedCount, source: 'lessons completed here' },
  ];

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
          quest to earn XP, level up and raise your rank. Miss a day and a penalty quest is waiting.
        </p>
        <button type="button" className="btn btn-ghost btn-small hunter-lock" onClick={onLock}>
          Lock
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
              <span>Streak {summary.streak} {summary.streak === 1 ? 'day' : 'days'}</span>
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
              {latest.value} kg
              <small> now</small>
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
          <small>
            {day === today ? formatDay(day) : 'editing a past day'} · rank {info.rank} quest
          </small>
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

      <p className={`hunter-message${penaltyActive ? ' is-penalty' : info.questDone ? ' is-clear' : ''}`} role="status">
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
                onToggle={() =>
                  updateDay(day, (entry) => ({ ...entry, penalty: { ...entry.penalty, [task.id]: !entry.penalty[task.id] } }))
                }
              />
            ))}
          </ul>
          <p className="hunter-note">No XP for the penalty. Until it is cleared, everything earned this day counts for half.</p>
        </section>
      ) : null}

      <section className="hunter-window" aria-labelledby="quest-title">
        <h2 id="quest-title">
          {info.tasks.length === 2 ? 'Recovery quest' : 'Daily quest'}
          <small>{info.questDone ? 'complete' : '15 XP each · +40 XP for all'}</small>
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
        <p className="hunter-note">
          Split the reps into sets across the day if you need to. The quest grows with your rank: E 20 reps
          and 2 km, D 40 and 3 km, C 60 and 5 km, B 80 and 6 km, A 100 and 8 km, S 100 and 10 km.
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
                onToggle={() =>
                  updateDay(day, (entry) => ({ ...entry, dungeon: { ...entry.dungeon, [index]: !entry.dungeon[index] } }))
                }
              />
            ))}
          </ul>
          <p className="hunter-note">
            Rest 60–90 seconds between sets. When you reach the top of a rep range on every set, use heavier
            dumbbells next time. Stop a set when your form breaks, not when the number is reached.
          </p>
        </section>
      ) : null}

      <section className="hunter-window" aria-labelledby="habits-title">
        <h2 id="habits-title">
          Food and recovery
          <small>5 XP each</small>
        </h2>
        <ul className="hunter-checks">
          {HABITS.map((habit) => (
            <CheckRow
              key={habit.id}
              label={habit.label}
              checked={Boolean(log.habits[habit.id])}
              onToggle={() =>
                updateDay(day, (entry) => ({ ...entry, habits: { ...entry.habits, [habit.id]: !entry.habits[habit.id] } }))
              }
            />
          ))}
        </ul>
        <div className="hunter-fields" key={`${day}:${restores}`}>
          <NumField
            label={`Steps (goal ${GOALS.steps.toLocaleString()})`}
            unit="steps"
            value={log.steps}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, steps: value }))}
          />
          <NumField
            label={`Water (goal ${GOALS.water} L)`}
            unit="L"
            value={log.water}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, water: value }))}
          />
          <NumField
            label={`Sleep last night (goal ${GOALS.sleep} h)`}
            unit="h"
            value={log.sleep}
            onChange={(value) => updateDay(day, (entry) => ({ ...entry, sleep: value }))}
          />
        </div>
      </section>

      <section className="lesson-section" aria-labelledby="body-title">
        <h2 id="body-title">Body log</h2>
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
        <h3 className="hunter-chart-title">Weight</h3>
        <TrendChart points={weights} target={profile.targetWeight} unit="kg" label="Weight over time against the target" />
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
      </section>

      <section className="lesson-section" aria-labelledby="rules-title">
        <h2 id="rules-title">How the system works</h2>
        <ul>
          <li>
            <strong>Daily quest.</strong> Push-ups, sit-ups, squats and a walk or run, Monday to Saturday.
            Sunday is a recovery quest: an easy walk and stretching.
          </li>
          <li>
            <strong>Dungeons.</strong> Dumbbell strength gates on Monday, Wednesday and Friday; a core gate
            on Tuesday, Thursday and Saturday. They are bonus XP and do not affect the streak.
          </li>
          <li>
            <strong>Penalty.</strong> A missed daily quest resets the streak and issues a penalty quest the
            next day.
          </li>
          <li>
            <strong>Ranks.</strong> E to level 9, D from 10, C from 20, B from 35, A from 50, S from 70. A
            full day is worth about 200 XP.
          </li>
          <li>
            <strong>Belly fat.</strong> You cannot burn fat from one spot; sit-ups build the muscle under
            it. The belly shrinks as total body fat drops, which comes mostly from the food habits and the
            daily walking.
          </li>
        </ul>
        <p>
          If you have chest pain, dizziness or joint pain that gets worse during exercise, stop and see a
          doctor before continuing.
        </p>
      </section>

      <section className="lesson-section" aria-labelledby="settings-title">
        <h2 id="settings-title">Settings and backup</h2>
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
          The log is encrypted in this browser with your passcode. The backup file is not encrypted, so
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
      </section>
    </div>
  );
}

/** The login in front of the tracker: set a passcode on the first visit, enter it afterwards. */
export function HealthPage() {
  const [state, setState] = useState<HealthState | null>(unlockedState);
  const [exists, setExists] = useState(hasVault);
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [erasing, setErasing] = useState(false);

  if (state) {
    return (
      <HealthTracker
        initial={state}
        onLock={() => {
          lock();
          setState(null);
        }}
      />
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!exists && passcode.length < 6) return setError('Use at least 6 characters.');
    if (!exists && passcode !== confirm) return setError('The two passcodes do not match.');
    setBusy(true);
    try {
      const opened = exists ? await unlock(passcode) : await createVault(passcode, initialState());
      if (opened) {
        setExists(true);
        setState(opened);
      } else {
        setError('Wrong passcode.');
      }
    } catch {
      setError('This browser blocked encryption or storage. Try a normal (not private) window.');
    }
    setPasscode('');
    setConfirm('');
    setBusy(false);
  }

  return (
    <div className="study-page hunter-page">
      <header className="lesson-header">
        <p className="eyebrow">Health</p>
        <h1 className="lesson-title">{exists ? 'Hunter login' : 'Set a passcode'}</h1>
        <p className="lesson-summary">
          {exists
            ? 'Your health log is encrypted. Enter your passcode to open it.'
            : 'Your health log is private. Choose a passcode; it encrypts the log in this browser. There is no reset, so a forgotten passcode means the log is gone unless you kept a backup file.'}
        </p>
      </header>

      <form className="hunter-window hunter-gate" onSubmit={(event) => void submit(event)}>
        <label className="hunter-field">
          <span>Passcode</span>
          <span className="hunter-field-input">
            <input
              type="password"
              autoComplete={exists ? 'current-password' : 'new-password'}
              autoFocus
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
            />
          </span>
        </label>
        {exists ? null : (
          <label className="hunter-field">
            <span>Repeat passcode</span>
            <span className="hunter-field-input">
              <input type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            </span>
          </label>
        )}
        {error ? (
          <p className="hunter-gate-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy || passcode.length === 0}>
          {busy ? 'Working…' : exists ? 'Unlock' : 'Set passcode and start'}
        </button>
      </form>

      {exists ? (
        <p className="study-source">
          Forgot the passcode? It cannot be recovered.{' '}
          {erasing ? (
            <>
              This deletes the whole health log.{' '}
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => {
                  eraseVault();
                  setExists(false);
                  setErasing(false);
                }}
              >
                Yes, erase it
              </button>{' '}
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setErasing(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setErasing(true)}>
              Erase the log and start over
            </button>
          )}
        </p>
      ) : null}
    </div>
  );
}
