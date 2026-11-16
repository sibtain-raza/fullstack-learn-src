import { useEffect, useRef, useState } from 'react';
import type { QuizQuestion } from '../content/types';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';
import { clock, quizMinutes } from '../lib/time';
import { ClockIcon } from './ClockIcon';

interface QuizProps {
  lessonId: string;
  questions: QuizQuestion[];
}

export function Quiz({ lessonId, questions }: QuizProps) {
  const { saveQuiz, recordAnswer, state } = useProgress();
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [attempt, setAttempt] = useState(0);
  const savedFor = useRef<string | null>(null);
  // The clock starts at the first answer and stops when the last one is in.
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const answered = Object.keys(answers).length;
  const correct = questions.reduce(
    (sum, question, index) => (answers[index] === question.answer ? sum + 1 : sum),
    0,
  );
  const complete = answered === questions.length;
  const previous = state.quiz[lessonId];

  useEffect(() => {
    if (startedAt === null || complete) return;
    const tick = () => setElapsed(Math.round((Date.now() - startedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt, complete]);

  useEffect(() => {
    if (!complete) return;
    const key = `${lessonId}:${attempt}`;
    if (savedFor.current === key) return;
    savedFor.current = key;
    saveQuiz(lessonId, correct, questions.length);
  }, [complete, correct, questions.length, lessonId, saveQuiz, attempt]);

  function choose(questionIndex: number, optionIndex: number) {
    if (answers[questionIndex] !== undefined) return;
    if (startedAt === null) setStartedAt(Date.now());
    setAnswers((current) => ({ ...current, [questionIndex]: optionIndex }));
    recordAnswer(lessonId, questionIndex, optionIndex === questions[questionIndex].answer);
  }

  function retry() {
    setAnswers({});
    setStartedAt(null);
    setElapsed(0);
    setAttempt((value) => value + 1);
  }

  return (
    <section className="quiz" aria-labelledby="quiz-heading">
      <div className="quiz-head">
        <div>
          <p className="eyebrow">Check yourself</p>
          <h2 id="quiz-heading">Quick quiz</h2>
        </div>
        <span className="quiz-score">
          <span className="quiz-time">
            <ClockIcon />
            {startedAt === null ? (
              <>about {quizMinutes(questions.length)} min</>
            ) : (
              <span role="timer" aria-label={`Time taken ${clock(elapsed)}`}>
                {clock(elapsed)}
              </span>
            )}
          </span>
          {' · '}
          {answered}/{questions.length} answered
        </span>
      </div>

      {questions.map((question, questionIndex) => {
        const chosen = answers[questionIndex];
        const revealed = chosen !== undefined;

        return (
          <div className="quiz-question" key={question.question}>
            {question.kind ? <span className="quiz-kind">{question.kind}</span> : null}
            <p className="quiz-prompt">
              <span className="quiz-number">{String(questionIndex + 1).padStart(2, '0')}</span>
              <span>
                <RichText text={question.question} />
              </span>
            </p>
            {question.code ? (
              <pre className="quiz-code">
                <code>{question.code}</code>
              </pre>
            ) : null}
            <div className="quiz-options" role="group" aria-label={question.question}>
              {question.options.map((option, optionIndex) => {
                const isAnswer = optionIndex === question.answer;
                const isChosen = chosen === optionIndex;
                let modifier = '';
                if (revealed && isAnswer) modifier = ' is-correct';
                else if (revealed && isChosen) modifier = ' is-wrong';
                else if (isChosen) modifier = ' is-selected';

                return (
                  <button
                    type="button"
                    key={option}
                    className={`quiz-option${modifier}`}
                    onClick={() => choose(questionIndex, optionIndex)}
                    disabled={revealed}
                    aria-pressed={isChosen}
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
                <strong>{chosen === question.answer ? 'Correct. ' : 'Not quite. '}</strong>
                <RichText text={question.explanation} />
              </p>
            ) : null}
          </div>
        );
      })}

      <div className="quiz-foot">
        {complete ? (
          <p className="quiz-result">
            Score: <strong>{correct}/{questions.length}</strong>
            <span className="quiz-previous">
              {' '}
              · took {clock(elapsed)} (estimate {quizMinutes(questions.length)} min)
            </span>
            {previous ? (
              <span className="quiz-previous">
                {' '}
                · best saved {previous.correct}/{previous.total}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="quiz-hint">Answer every question to record a score.</p>
        )}
        <button type="button" className="btn btn-ghost btn-small" onClick={retry}>
          Retry quiz
        </button>
      </div>
    </section>
  );
}
