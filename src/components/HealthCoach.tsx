import { useState } from 'react';
import { formatDay, type DayLog, type HealthState, type LiftSet } from '../lib/health';
import {
  MUSCLES,
  PROTEIN_FOODS,
  SLEEP_GOAL,
  estimatedMax,
  parseRepRange,
  personalBest,
  proteinTarget,
  proteinTotal,
  sessionsFor,
  setsStatus,
  sleepHours,
  suggestNext,
  weeklySets,
  type CoachItem,
  type SleepRegularity,
  type WeeklyRate,
} from '../lib/healthCoach';
import { paceMessage } from '../lib/healthCoach';

type Update = (change: (log: DayLog) => DayLog) => void;

const kg = (value: number) => `${Math.round(value * 10) / 10} kg`;

/* ---------- protein ---------- */

export function ProteinCard({ log, weight, update }: { log: DayLog; weight: number; update: Update }) {
  const target = proteinTarget(weight);
  const total = proteinTotal(log);
  const entries = log.protein ?? [];
  const [custom, setCustom] = useState('');

  const add = (food: string, grams: number) => update((entry) => ({ ...entry, protein: [...(entry.protein ?? []), { food, grams }] }));

  return (
    <section className="hunter-window" aria-labelledby="protein-title">
      <h2 id="protein-title">
        Protein
        <small>{total >= target.low ? 'minimum reached · 5 XP' : `5 XP at ${target.low} g`}</small>
      </h2>
      <p className="hunter-level-line">
        <strong>{total} g</strong>
        <span>
          goal {target.goal} g · range {target.low}–{target.high} g
        </span>
      </p>
      <span className="project-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (total / target.goal) * 100)}%` }} />
      </span>
      <div className="hunter-task-actions hc-chips">
        {PROTEIN_FOODS.map((food) => (
          <button key={food.id} type="button" className="btn btn-ghost btn-small" onClick={() => add(food.id, food.grams)}>
            + {food.label} · {food.grams} g
          </button>
        ))}
      </div>
      <form
        className="hc-inline"
        onSubmit={(event) => {
          event.preventDefault();
          const grams = Number.parseFloat(custom);
          if (Number.isFinite(grams) && grams > 0 && grams <= 300) {
            add('custom', Math.round(grams));
            setCustom('');
          }
        }}
      >
        <label>
          <span className="sr-only">Grams of protein to add</span>
          <input type="text" inputMode="decimal" placeholder="Other, grams" value={custom} onChange={(event) => setCustom(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-ghost btn-small">
          Add
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          disabled={entries.length === 0}
          onClick={() => update((entry) => ({ ...entry, protein: (entry.protein ?? []).slice(0, -1) }))}
        >
          Undo last
        </button>
      </form>
      <p className="hunter-note">
        Your range is 1.6 to 2.2 g per kg of bodyweight, a common guideline for people who lift and are losing fat.
        Portion sizes are approximate. This is general guidance, not medical advice; if you have kidney disease or
        another condition, ask your doctor first.
      </p>
    </section>
  );
}

/* ---------- sleep ---------- */

export function SleepCard({ log, regularity, update }: { log: DayLog; regularity: SleepRegularity | null; update: Update }) {
  const hours = sleepHours(log.bed, log.wake);

  const setTimes = (bed: string | undefined, wake: string | undefined) =>
    update((entry) => {
      const next: DayLog = { ...entry, bed: bed || undefined, wake: wake || undefined };
      const span = sleepHours(next.bed, next.wake);
      if (span !== undefined) next.sleep = span;
      return next;
    });

  return (
    <section className="hunter-window" aria-labelledby="sleep-title">
      <h2 id="sleep-title">
        Sleep schedule
        <small>regular times matter as much as the hours</small>
      </h2>
      <div className="hunter-fields">
        <label className="hunter-field">
          <span>Bedtime last night</span>
          <span className="hunter-field-input">
            <input type="time" value={log.bed ?? ''} onChange={(event) => setTimes(event.target.value, log.wake)} />
          </span>
        </label>
        <label className="hunter-field">
          <span>Woke up</span>
          <span className="hunter-field-input">
            <input type="time" value={log.wake ?? ''} onChange={(event) => setTimes(log.bed, event.target.value)} />
          </span>
        </label>
      </div>
      <p className="hunter-level-line">
        <strong>{hours === undefined ? '–' : `${hours} h`}</strong>
        <span>{hours === undefined ? 'enter both times' : hours >= SLEEP_GOAL ? 'goal met' : `goal ${SLEEP_GOAL} h`}</span>
      </p>
      {regularity ? (
        <p className={`hunter-note hc-${regularity.label}`}>
          Last {regularity.nights} nights: bedtime moves about {regularity.bedSd} min and wake time about {regularity.wakeSd} min.{' '}
          {regularity.label === 'steady'
            ? 'That is steady.'
            : regularity.label === 'fair'
              ? 'Aim to keep bedtime within 30 minutes.'
              : 'Pick one bedtime for the week, weekends included.'}
        </p>
      ) : (
        <p className="hunter-note">Log bedtime and wake time on three nights to see how regular your sleep is.</p>
      )}
      <p className="hunter-note">
        Wind-down: stop caffeine about eight hours before bed, dim the lights and keep the phone out of bed (the habit
        quest already covers the phone).
      </p>
    </section>
  );
}

/* ---------- energy and focus ---------- */

function Scale({ label, value, onPick }: { label: string; value: number | undefined; onPick: (value: number | undefined) => void }) {
  return (
    <div className="hc-scale" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className="btn btn-ghost btn-small"
            aria-pressed={value === n}
            onClick={() => onPick(value === n ? undefined : n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function EnergyCard({ log, insights, update }: { log: DayLog; insights: string[]; update: Update }) {
  return (
    <section className="hunter-window" aria-labelledby="energy-title">
      <h2 id="energy-title">
        Energy and focus
        <small>10 seconds, once a day</small>
      </h2>
      <Scale label="Energy today (1 low, 5 high)" value={log.energy} onPick={(value) => update((entry) => ({ ...entry, energy: value }))} />
      <Scale label="Focus today (1 low, 5 high)" value={log.focus} onPick={(value) => update((entry) => ({ ...entry, focus: value }))} />
      {insights.length > 0 ? (
        <>
          <ul className="hc-insights">
            {insights.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p className="hunter-note">These are patterns in your own days, with small samples. They show a link, not a cause.</p>
        </>
      ) : (
        <p className="hunter-note">After a few weeks of check-ins, this shows what goes with your better days, such as sleep and steps.</p>
      )}
    </section>
  );
}

/* ---------- rest, sick and deload ---------- */

export function DayModes({
  log,
  day,
  update,
  deloadStart,
  deloadDue,
  toggleDeload,
}: {
  log: DayLog;
  day: string;
  update: Update;
  /** The first day of the deload week this day belongs to, if any. */
  deloadStart: string | undefined;
  deloadDue: boolean;
  toggleDeload: (start: string) => void;
}) {
  const modes: { id: NonNullable<DayLog['off']>; label: string }[] = [
    { id: 'rest', label: 'Rest day' },
    { id: 'sick', label: 'Sick' },
    { id: 'injury', label: 'Injured' },
  ];
  return (
    <section className="hunter-window" aria-labelledby="modes-title">
      <h2 id="modes-title">
        Rest, sick or deload
        <small>protects the streak without cheating it</small>
      </h2>
      <div className="hunter-task-actions">
        {modes.map((mode) => (
          <button
            key={mode.id}
            type="button"
            className="btn btn-ghost btn-small"
            aria-pressed={log.off === mode.id}
            onClick={() => update((entry) => ({ ...entry, off: entry.off === mode.id ? undefined : mode.id }))}
          >
            {mode.label}
          </button>
        ))}
      </div>
      <p className="hunter-note">
        {log.off
          ? 'No quest is expected today. The streak stands, no shield is used and no penalty follows. If you do the quest anyway, it still counts.'
          : 'Use these when you are ill, hurt or need a real day off. Do not train through sharp pain or a fever.'}
      </p>
      <div className="hunter-task-actions">
        {deloadStart ? (
          <>
            <span className="hc-badge">Lighter week from {formatDay(deloadStart)}</span>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => toggleDeload(deloadStart)}>
              Cancel the lighter week
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => toggleDeload(day)}>
            Start a lighter week from {formatDay(day)}
          </button>
        )}
      </div>
      <p className="hunter-note">
        {deloadStart
          ? 'Quest targets are about 60% this week, and it does not count toward growing the quest. Use lighter weights or one set fewer in the dungeons.'
          : deloadDue
            ? 'It has been five weeks or more since a lighter week. A deload every four to six weeks helps recovery. It is optional.'
            : 'A deload is one lighter week every four to six weeks to recover. It is optional.'}
      </p>
    </section>
  );
}

/* ---------- strength log ---------- */

export function LiftLog({
  state,
  day,
  exercise,
  dose,
  update,
}: {
  state: HealthState;
  day: string;
  exercise: string;
  dose: string;
  update: Update;
}) {
  const range = parseRepRange(dose);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  if (!range) return null;

  const today: LiftSet[] = state.days[day]?.lifts?.[exercise] ?? [];
  const last = sessionsFor(state, exercise, day).slice(-1)[0];
  const best = personalBest(state, exercise);
  const next = suggestNext(range, last?.sets);
  const lastTop = last ? Math.max(...last.sets.map((set) => set.w)) : undefined;
  const setSets = (sets: LiftSet[]) => update((entry) => ({ ...entry, lifts: { ...entry.lifts, [exercise]: sets } }));

  function add() {
    const w = Number.parseFloat(weight === '' ? String(today.length ? today[today.length - 1].w : lastTop ?? 0) : weight);
    const r = Number.parseInt(reps === '' ? String(range?.low ?? 8) : reps, 10);
    if (!Number.isFinite(w) || w < 0 || !Number.isFinite(r) || r < 1 || r > 100) return;
    setSets([...today, { w, r }]);
    setReps('');
  }

  return (
    <details className="hc-lift">
      <summary>
        <span>{exercise}</span>
        <small>
          {today.length > 0 ? `${today.length} set${today.length === 1 ? '' : 's'} logged` : next}
        </small>
      </summary>
      <p className="hunter-note">
        {last && lastTop !== undefined
          ? `Last time (${formatDay(last.key)}): ${last.sets.map((set) => `${set.w > 0 ? kg(set.w) : 'bodyweight'} × ${set.r}`).join(', ')}. `
          : ''}
        {best ? `Best: ${best.set.w > 0 ? `${kg(best.set.w)} × ${best.set.r} (about ${kg(estimatedMax(best.set))} for one rep)` : `${best.set.r} reps`}. ` : ''}
        <strong>Next: {next}</strong>
      </p>
      {today.length > 0 ? (
        <ol className="hc-sets">
          {today.map((set, index) => (
            <li key={`${index}-${set.w}-${set.r}`}>
              {set.w > 0 ? kg(set.w) : 'bodyweight'} × {set.r}
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setSets(today.filter((_, i) => i !== index))}>
                Remove
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="hc-inline">
        <label>
          <span className="sr-only">Weight in kg for {exercise}</span>
          <input
            type="text"
            inputMode="decimal"
            placeholder={`kg (${today.length ? today[today.length - 1].w : lastTop ?? 0})`}
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Reps for {exercise}</span>
          <input type="text" inputMode="numeric" placeholder={`reps (${range.low}–${range.high})`} value={reps} onChange={(event) => setReps(event.target.value)} />
        </label>
        <button type="button" className="btn btn-ghost btn-small" onClick={add}>
          Add set
        </button>
      </div>
    </details>
  );
}

/* ---------- weight trend ---------- */

export function PaceNote({ rate, hidden, onToggleHidden }: { rate: WeeklyRate | null; hidden: boolean; onToggleHidden: () => void }) {
  return (
    <>
      <p className="study-source">
        {rate
          ? `7-day average ${kg(rate.thisWeek)} against ${kg(rate.lastWeek)} the week before. ${paceMessage(rate)}`
          : 'The trend needs a weigh-in in each of two weeks in a row. The 7-day average smooths out the daily ups and downs.'}
      </p>
      <div className="hunter-task-actions">
        <button type="button" className="btn btn-ghost btn-small" aria-pressed={hidden} onClick={onToggleHidden}>
          {hidden ? 'Show the daily weight again' : 'Show only the trend, hide the daily number'}
        </button>
      </div>
      <p className="hunter-note">
        If weighing makes you anxious or sends you into strict eating, weigh once a week or use waist only. Your mood
        matters more than the number.
      </p>
    </>
  );
}

/* ---------- weekly review and volume ---------- */

export function CoachReview({ items }: { items: CoachItem[] }) {
  return (
    <div className="hc-review">
      <h3 className="hunter-chart-title">Coach review</h3>
      {items.length === 0 ? (
        <p className="study-empty">Log protein, sleep, weight and lifts for a week and suggestions appear here.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.text} className={`is-${item.tone}`}>
              <strong>{item.tone === 'fix' ? 'Fix' : item.tone === 'good' ? 'Good' : 'Note'}</strong> {item.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function VolumePanel({ state, today }: { state: HealthState; today: string }) {
  const sets = weeklySets(state, today);
  const any = MUSCLES.some((muscle) => sets[muscle] > 0);
  return (
    <div className="hc-review">
      <h3 className="hunter-chart-title">Hard sets this week</h3>
      {any ? (
        <ul className="hc-volume">
          {MUSCLES.map((muscle) => (
            <li key={muscle}>
              <span>{muscle}</span>
              <strong>{sets[muscle]}</strong>
              <em className={`hc-status is-${setsStatus(sets[muscle]).replace(' ', '-')}`}>{setsStatus(sets[muscle])}</em>
            </li>
          ))}
        </ul>
      ) : (
        <p className="study-empty">Log sets in the dungeons and the weekly count per muscle appears here.</p>
      )}
      <p className="hunter-note">About 10 to 20 hard sets per muscle a week is a common range. Beginners grow on less.</p>
    </div>
  );
}
