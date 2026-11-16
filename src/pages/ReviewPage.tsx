import { useState } from 'react';
import type { Lesson } from '../content/types';
import { usePath } from '../lib/path';
import { CodeBlock } from '../components/CodeBlock';
import { ReviewQuestion, parseKey, type ReviewItem } from '../components/ReviewQuestion';
import { SelfGraded } from '../components/SelfGraded';
import { REVIEW_INTERVALS, useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';
import { lessonHref } from '../lib/router';

const SESSION_MAX = 10;
const SESSION_MIN = 5;

/** Reorders so neighbouring items come from different lessons where possible. */
function interleaved(items: ReviewItem[]): ReviewItem[] {
  const queues = new Map<string, ReviewItem[]>();
  for (const item of items) {
    const queue = queues.get(item.lessonId) ?? [];
    queue.push(item);
    queues.set(item.lessonId, queue);
  }
  const out: ReviewItem[] = [];
  while (out.length < items.length) {
    for (const queue of queues.values()) {
      const item = queue.shift();
      if (item) out.push(item);
    }
  }
  return out;
}

/** Due items first, topped up with unseen recall cards and questions from lessons you have finished. */
function buildSession(
  due: string[],
  seen: Set<string>,
  completed: Set<string>,
  lessons: Lesson[],
): { items: ReviewItem[]; dueCount: number } {
  const items: ReviewItem[] = [];
  for (const key of due) {
    if (items.length >= SESSION_MAX) break;
    const item = parseKey(key);
    if (item) items.push(item);
  }
  const dueCount = items.length;

  if (items.length < SESSION_MIN) {
    // One new item per finished lesson per pass, recall cards before multiple choice.
    const fresh = lessons
      .filter((lesson) => completed.has(lesson.id))
      .map((lesson) =>
        [
          ...(lesson.recall ?? []).map((_, index) => `${lesson.id}:r${index}`),
          ...lesson.quiz.map((_, index) => `${lesson.id}:${index}`),
        ].filter((key) => !seen.has(key)),
      );
    for (let pass = 0; items.length < SESSION_MIN && fresh.some((keys) => keys.length > pass); pass += 1) {
      for (const keys of fresh) {
        if (items.length >= SESSION_MIN) break;
        const item = keys[pass] ? parseKey(keys[pass]) : undefined;
        if (item) items.push(item);
      }
    }
  }
  return { items: interleaved(items), dueCount };
}

function ReviewCard({ item, onAnswered }: { item: ReviewItem; onAnswered: (correct: boolean) => void }) {
  const source = (
    <>
      From <a href={lessonHref(item.lessonId)}>{item.lessonTitle}</a>
    </>
  );
  if (item.kind === 'quiz') return <ReviewQuestion item={item} onAnswered={onAnswered} />;
  if (item.kind === 'recall') {
    return (
      <SelfGraded
        reviewKey={item.key}
        label="Recall"
        prompt={<RichText text={item.card.prompt} />}
        answer={<RichText text={item.card.answer} />}
        source={source}
        onGraded={onAnswered}
      />
    );
  }
  return (
    <SelfGraded
      reviewKey={item.key}
      label="Redo from memory"
      rows={8}
      prompt={
        <>
          <strong>{item.exercise.title}.</strong> <RichText text={item.exercise.prompt} />
        </>
      }
      answer={
        <>
          {item.exercise.solution.map((sample) => (
            <CodeBlock sample={sample} key={`${sample.file}-${sample.code.slice(0, 24)}`} />
          ))}
          {item.exercise.explanation ? <RichText text={item.exercise.explanation} /> : null}
        </>
      }
      source={source}
      onGraded={onAnswered}
    />
  );
}

export function ReviewPage() {
  const { state, dueKeys } = useProgress();
  const { lessons } = usePath();

  // Snapshot on mount so items stay on screen after you answer them.
  const [session] = useState(() =>
    buildSession(dueKeys(), new Set(Object.keys(state.srs)), new Set(Object.keys(state.completed)), lessons),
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
          {session.items.length === 0 ? 'Nothing due today' : `${session.items.length} ${session.items.length === 1 ? 'item' : 'items'} today`}
        </h1>
        <p className="lesson-summary">
          Quiz questions, recall cards and solved exercises come back after{' '}
          {REVIEW_INTERVALS.slice(0, 4).join(', ')} and {REVIEW_INTERVALS[4]} days when you keep getting them
          right, and tomorrow if you miss one. They are mixed across lessons on purpose: switching topics
          is harder, and that is what makes it stick.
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
            <ReviewCard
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
