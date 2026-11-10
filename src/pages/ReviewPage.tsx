import { useState } from 'react';
import { lessons } from '../content';
import { ReviewQuestion, parseKey, type ReviewItem } from '../components/ReviewQuestion';
import { REVIEW_INTERVALS, useProgress } from '../lib/progress';

const SESSION_MAX = 10;
const SESSION_MIN = 5;

/** Due questions first, topped up with unseen questions from lessons you have finished. */
function buildSession(
  due: string[],
  seen: Set<string>,
  completed: Set<string>,
): { items: ReviewItem[]; dueCount: number } {
  const items: ReviewItem[] = [];
  for (const key of due.slice(0, SESSION_MAX)) {
    const item = parseKey(key);
    if (item) items.push(item);
  }
  const dueCount = items.length;

  if (items.length < SESSION_MIN) {
    for (const lesson of lessons) {
      if (!completed.has(lesson.id)) continue;
      for (let index = 0; index < lesson.quiz.length && items.length < SESSION_MIN; index += 1) {
        const key = `${lesson.id}:${index}`;
        if (seen.has(key)) continue;
        const item = parseKey(key);
        if (item) items.push(item);
      }
    }
  }
  return { items, dueCount };
}

export function ReviewPage() {
  const { state, dueKeys } = useProgress();

  // Snapshot on mount so questions stay on screen after you answer them.
  const [session] = useState(() =>
    buildSession(dueKeys(), new Set(Object.keys(state.srs)), new Set(Object.keys(state.completed))),
  );
  const [results, setResults] = useState<Record<string, boolean>>({});

  const answered = Object.keys(results).length;
  const right = Object.values(results).filter(Boolean).length;
  const finished = session.items.length > 0 && answered === session.items.length;

  return (
    <div className="study-page">
      <header className="lesson-header">
        <p className="eyebrow">Daily review</p>
        <h1 className="lesson-title">
          {session.items.length === 0 ? 'Nothing due today' : `${session.items.length} ${session.items.length === 1 ? 'question' : 'questions'} today`}
        </h1>
        <p className="lesson-summary">
          Questions come back after {REVIEW_INTERVALS.slice(0, 4).join(', ')} and {REVIEW_INTERVALS[4]}{' '}
          days when you keep getting them right, and tomorrow if you miss one. A few minutes a day beats
          one long session.
        </p>
      </header>

      {session.items.length === 0 ? (
        <p className="study-empty">
          Finish a lesson and answer its quiz, and your questions will be scheduled here.{' '}
          <a href="#/roadmap">Pick a lesson on the roadmap</a>.
        </p>
      ) : (
        <>
          <p className="quiz-score">
            {answered}/{session.items.length} answered
            {session.dueCount < session.items.length
              ? ` · ${session.items.length - session.dueCount} new from lessons you finished`
              : ''}
          </p>
          {session.items.map((item) => (
            <ReviewQuestion
              item={item}
              key={item.key}
              onAnswered={(correct) => setResults((current) => ({ ...current, [item.key]: correct }))}
            />
          ))}
          {finished ? (
            <p className="quiz-result">
              Done for today: <strong>{right}/{session.items.length}</strong> correct.{' '}
              {right === session.items.length
                ? 'All of them will wait longer before the next review.'
                : 'The ones you missed are due again tomorrow.'}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
