import { useState } from 'react';
import { findLesson } from '../content';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';
import { lessonHref } from '../lib/router';

/** Turns a schedule key back into the thing to review: a quiz question, a recall card or an exercise. */
export function parseKey(key: string) {
  const cut = key.lastIndexOf(':');
  const lessonId = key.slice(0, cut);
  const slot = key.slice(cut + 1);
  const found = findLesson(lessonId);
  if (!found) return undefined;
  const base = { key, lessonId, lessonTitle: found.lesson.title };
  const index = Number(slot.replace(/^[re]/, ''));
  if (!Number.isInteger(index)) return undefined;

  if (slot.startsWith('r')) {
    const card = found.lesson.recall?.[index];
    return card ? { ...base, kind: 'recall' as const, index, card } : undefined;
  }
  if (slot.startsWith('e')) {
    const exercise = found.lesson.exercises?.[index];
    return exercise ? { ...base, kind: 'exercise' as const, index, exercise } : undefined;
  }
  const question = found.lesson.quiz[index];
  return question ? { ...base, kind: 'quiz' as const, index, question } : undefined;
}

export type ReviewItem = NonNullable<ReturnType<typeof parseKey>>;
export type QuizReviewItem = Extract<ReviewItem, { kind: 'quiz' }>;

/** One quiz question that feeds the spaced-repetition schedule when answered. */
export function ReviewQuestion({
  item,
  onAnswered,
}: {
  item: QuizReviewItem;
  onAnswered?: (correct: boolean) => void;
}) {
  const { recordAnswer } = useProgress();
  const [chosen, setChosen] = useState<number | undefined>();
  const { question } = item;
  const revealed = chosen !== undefined;

  function choose(option: number) {
    if (revealed) return;
    setChosen(option);
    const correct = option === question.answer;
    recordAnswer(item.lessonId, item.index, correct);
    onAnswered?.(correct);
  }

  return (
    <div className="quiz-question">
      {question.kind ? <span className="quiz-kind">{question.kind}</span> : null}
      <p className="quiz-prompt">
        <span>
          <RichText text={question.question} />
        </span>
      </p>
      {question.code ? (
        <pre className="quiz-code">
          <code>{question.code}</code>
        </pre>
      ) : null}
      <p className="study-source">
        From <a href={lessonHref(item.lessonId)}>{item.lessonTitle}</a>
      </p>
      <div className="quiz-options" role="group" aria-label={question.question}>
        {question.options.map((option, optionIndex) => {
          const isAnswer = optionIndex === question.answer;
          const isChosen = chosen === optionIndex;
          let modifier = '';
          if (revealed && isAnswer) modifier = ' is-correct';
          else if (revealed && isChosen) modifier = ' is-wrong';
          return (
            <button
              type="button"
              key={option}
              className={`quiz-option${modifier}`}
              onClick={() => choose(optionIndex)}
              disabled={revealed}
            >
              <span className="quiz-letter">{String.fromCharCode(65 + optionIndex)}</span>
              <span>{option}</span>
              {revealed && isAnswer ? <span className="quiz-mark">✓</span> : null}
              {revealed && isChosen && !isAnswer ? <span className="quiz-mark">✕</span> : null}
            </button>
          );
        })}
      </div>
      {revealed ? (
        <p className={`quiz-explain${chosen === question.answer ? ' is-good' : ' is-bad'}`}>
          <strong>
            {chosen === question.answer
              ? 'Correct. It will come back later, at a longer interval. '
              : 'Not quite. It will come back tomorrow\u2019s review. '}
          </strong>
          <RichText text={question.explanation} />
        </p>
      ) : null}
    </div>
  );
}
