import { useMemo } from 'react';
import { formatDay } from '../lib/health';
import { PLAN_DAYS, planDayFor, planOverview, planWeekLabel } from '../lib/healthPlan';

/** The 60-day program: where you are today, and the whole schedule, week by week. */
export function PlanCard({
  planStart,
  today,
  onStart,
}: {
  planStart: string | undefined;
  today: string;
  onStart: (startDate: string) => void;
}) {
  const current = planDayFor(planStart, today);
  const finished = Boolean(planStart) && !current && today > planStart!;
  const days = useMemo(() => planOverview(planStart && !finished ? planStart : today), [planStart, finished, today]);
  const weeks = useMemo(() => {
    const grouped: (typeof days)[] = [];
    for (const day of days) (grouped[day.week - 1] ??= []).push(day);
    return grouped;
  }, [days]);
  const firstDay = days[0]?.day === 1 ? (planStart && !finished ? planStart : today) : today;

  return (
    <section className="hunter-window" aria-labelledby="plan-title">
      <h2 id="plan-title">
        60-day plan
        <small>{current ? `day ${current.day} of ${PLAN_DAYS}` : finished ? 'complete' : 'not started'}</small>
      </h2>

      {current ? (
        <>
          <span className="project-bar" aria-hidden="true">
            <span style={{ width: `${(current.day / PLAN_DAYS) * 100}%` }} />
          </span>
          <p className="hunter-note">
            <strong>{planWeekLabel(current.week)}.</strong> Today: {current.title}. {current.note}
          </p>
          <p className="hunter-note">
            <strong>This week’s habit:</strong> {current.focus}
          </p>
        </>
      ) : (
        <p className="hunter-note">
          {finished
            ? 'You finished the 60 days. Compare your three test days below, then start again or set a new goal.'
            : 'A gradual program of about 30 minutes a day. Strength three days a week, a run-walk build on Tuesdays and Saturdays that ends in a 20-minute run, a core and recovery day, and one new habit each week. Two lighter weeks let your body catch up, and test days on days 1, 30 and 60 show how far you came.'}
        </p>
      )}

      <details className="plan-fold">
        <summary>See all 60 days</summary>
        {weeks.map((week, index) => (
          <div key={index} className="plan-week">
            <h3>{planWeekLabel(index + 1)}</h3>
            <ol className="plan-days" start={week[0].day}>
              {week.map((day) => (
                <li key={day.day} className={current?.day === day.day ? 'is-today' : undefined}>
                  <span className="plan-day-n">Day {day.day}</span>
                  <span>{day.title}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </details>

      <div className="hunter-task-actions">
        {!planStart || finished ? (
          <button type="button" className="btn btn-primary btn-small" onClick={() => onStart(today)}>
            {finished ? 'Start again today' : 'Start the plan today'}
          </button>
        ) : null}
      </div>
      {!planStart || finished ? (
        <p className="hunter-note">
          Day 1 is {formatDay(firstDay)} and is a test day. The plan replaces the daily quest and gate; XP, streaks,
          rank and your log carry on as before.
        </p>
      ) : null}
    </section>
  );
}
