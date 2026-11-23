import { useState } from 'react';
import type { Lesson } from '../content/types';
import { buildFor, quizPassed } from '../lib/build';
import { useProgress } from '../lib/progress';
import { BuildChecklist } from './BuildChecklist';
import { LabPanel } from './LabPanel';
import { Exercises } from './Exercises';
import { Quiz } from './Quiz';
import { RecallCards } from './RecallCards';
import { SidePanel } from './SidePanel';

type Open = 'hands' | 'build' | 'quiz' | 'recall' | null;

/** Which of a lesson's four activities apply, and which are done. All of them must be done to move on. */
export function useLessonChecks(lesson: Lesson) {
  const { isBuildDone, isExerciseDone, state } = useProgress();
  const exercises = lesson.exercises ?? [];
  const cards = lesson.recall ?? [];
  const solved = exercises.filter((_, index) => isExerciseDone(lesson.id, index)).length;
  // A recall card counts once you have graded yourself on it.
  const graded = cards.filter((_, index) => state.srs[`${lesson.id}:r${index}`]).length;
  const result = state.quiz[lesson.id];
  const hands = { applies: exercises.length > 0, done: solved === exercises.length, solved, total: exercises.length };
  const build = { applies: Boolean(buildFor(lesson)), done: isBuildDone(lesson.id) };
  const quiz = { applies: lesson.quiz.length > 0, done: quizPassed(result), result };
  const recall = { applies: cards.length > 0, done: graded === cards.length, graded, total: cards.length };
  const all = [hands, build, quiz, recall].every((check) => !check.applies || check.done);
  return { hands, build, quiz, recall, all };
}

const LABELS = { hands: 'Hands-on', build: 'Build it', quiz: 'Check yourself', recall: 'From memory' } as const;

/** "Build it", "Check yourself" and "From memory" as one-line rows. A row opens its content in a side panel. */
export function LessonActivities({ lesson }: { lesson: Lesson }) {
  const { toggleBuild } = useProgress();
  const [open, setOpen] = useState<Open>(null);
  const task = buildFor(lesson);
  const checks = useLessonChecks(lesson);
  const result = checks.quiz.result;
  const passed = checks.quiz.done;
  const buildDone = checks.build.done;
  const cards = lesson.recall ?? [];
  const recallDone = checks.recall.done;
  const graded = checks.recall.graded;
  // A lab that ends in a completion code (the Java labs) keeps its code box, inside the panel.
  const codeLab = lesson.lab && !['frontend', 'ai', 'market', 'go'].includes(lesson.lab.module) ? lesson.lab : undefined;

  return (
    <>
      <div className="activity-rows">
        {checks.hands.applies ? (
          <div className={`activity-row${checks.hands.done ? ' is-done' : ''}`}>
            <input
              type="checkbox"
              checked={checks.hands.done}
              readOnly
              disabled
              title="Ticks itself when you have marked every exercise solved"
              aria-label="Hands-on done"
            />
            <button type="button" className="activity-open" onClick={() => setOpen('hands')}>
              <strong>Hands-on</strong>
              <span className="activity-line">
                {checks.hands.total} {checks.hands.total === 1 ? 'exercise' : 'exercises'} · {checks.hands.solved}/
                {checks.hands.total} solved
              </span>
              <span className="activity-go">Open →</span>
            </button>
          </div>
        ) : null}
        {task ? (
          <div className={`activity-row${buildDone ? ' is-done' : ''}`}>
            <input
              type="checkbox"
              checked={buildDone}
              onChange={() => toggleBuild(lesson.id)}
              aria-label="Build it done"
            />
            <button type="button" className="activity-open" onClick={() => setOpen('build')}>
              <strong>Build it</strong>
              <span className="activity-line">
                {task.steps.length} steps · about {lesson.lab?.minutes ?? 25} min
              </span>
              <span className="activity-go">Open →</span>
            </button>
          </div>
        ) : null}
        <div className={`activity-row${passed ? ' is-done' : ''}`}>
          <input
            type="checkbox"
            checked={passed}
            readOnly
            disabled
            title="Ticks itself when you score 80% or more"
            aria-label="Check yourself passed"
          />
          <button type="button" className="activity-open" onClick={() => setOpen('quiz')}>
            <strong>Check yourself</strong>
            <span className="activity-line">
              {lesson.quiz.length} questions
              {result ? ` · best ${result.correct}/${result.total}` : ' · ticks at 80%'}
            </span>
            <span className="activity-go">Open →</span>
          </button>
        </div>
        {cards.length > 0 ? (
          <div className={`activity-row${recallDone ? ' is-done' : ''}`}>
            <input
              type="checkbox"
              checked={recallDone}
              readOnly
              disabled
              title="Ticks itself when you have graded every card"
              aria-label="From memory done"
            />
            <button type="button" className="activity-open" onClick={() => setOpen('recall')}>
              <strong>From memory</strong>
              <span className="activity-line">
                {cards.length} cards · {graded}/{cards.length} graded
              </span>
              <span className="activity-go">Open →</span>
            </button>
          </div>
        ) : null}
      </div>
      {open ? (
        <SidePanel
          title={`${LABELS[open]}: ${lesson.title}`}
          kicker={open === 'quiz' ? 'Quiz' : LABELS[open]}
          onClose={() => setOpen(null)}
        >
          {open === 'build' && task ? (
            // A Java lab with no task of its own already lists its steps, so show only that.
            codeLab && !lesson.build ? (
              <LabPanel lessonId={lesson.id} lab={codeLab} />
            ) : (
              <>
                <BuildChecklist lessonId={lesson.id} task={task} />
                {codeLab ? <LabPanel lessonId={lesson.id} lab={codeLab} /> : null}
              </>
            )
          ) : open === 'hands' ? (
            <Exercises lessonId={lesson.id} exercises={lesson.exercises ?? []} />
          ) : open === 'recall' ? (
            <RecallCards lessonId={lesson.id} cards={cards} />
          ) : (
            <Quiz lessonId={lesson.id} questions={lesson.quiz} />
          )}
        </SidePanel>
      ) : null}
    </>
  );
}
