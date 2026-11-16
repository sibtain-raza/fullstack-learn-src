import { findLesson } from '../content';
import { pathProjects } from '../content/projects';
import { dayKey, useProgress } from '../lib/progress';
import { usePath } from '../lib/path';
import { lessonHref } from '../lib/router';

/** A short plan for today: resume, reviews, one exercise and the next project step. */
export function TodayCard() {
  const { state, isComplete, isExerciseDone, isStepDone, dueKeys } = useProgress();
  const { lessons, path } = usePath();

  const due = dueKeys().length;
  const last = state.lastLesson ? findLesson(state.lastLesson) : undefined;
  const resume = last?.track.path === path ? last : undefined;
  const nextLesson = lessons.find((lesson) => !isComplete(lesson.id));

  // The first unsolved exercise in the lesson you are on (or the next one to read).
  const focus = resume && !isComplete(resume.lesson.id) ? resume.lesson : nextLesson;
  const exerciseIndex = focus?.exercises?.findIndex((_, index) => !isExerciseDone(focus.id, index)) ?? -1;
  const exercise = focus && exerciseIndex >= 0 ? focus.exercises![exerciseIndex] : undefined;

  const project = pathProjects(path).find((item) => item.steps.some((_, index) => !isStepDone(item.id, index)));
  const stepIndex = project ? project.steps.findIndex((_, index) => !isStepDone(project.id, index)) : -1;
  const startedProject = project && Object.keys(state.projectSteps).some((key) => key.startsWith(`${project.id}:`));
  // A project step is ready once every lesson it leans on is finished. Building then beats reading on.
  const stepReady =
    project && stepIndex >= 0 && project.steps[stepIndex].lessons.every((id) => !findLesson(id) || isComplete(id));

  const doneToday = state.activity[dayKey()] ?? 0;
  const items: { label: string; detail: string; href: string }[] = [];

  if (due > 0) {
    items.push({
      label: `Review ${Math.min(due, 10)} due ${due === 1 ? 'item' : 'items'}`,
      detail: 'A few minutes now keeps them from fading.',
      href: '#/review',
    });
  }
  if (project && stepIndex >= 0 && (stepReady || startedProject)) {
    items.push({
      label: `${startedProject ? 'Continue' : 'Start'} ${project.kicker.toLowerCase()}: ${project.steps[stepIndex].title}`,
      detail: stepReady ? `${project.title} · you have read everything this step needs` : project.title,
      href: `#/project/${project.id}`,
    });
  }

  if (resume && !isComplete(resume.lesson.id)) {
    items.push({ label: `Resume: ${resume.lesson.title}`, detail: `${resume.track.title} · ${resume.lesson.minutes} min`, href: lessonHref(resume.lesson.id) });
  } else if (nextLesson) {
    items.push({ label: `Read: ${nextLesson.title}`, detail: `${nextLesson.minutes} min`, href: lessonHref(nextLesson.id) });
  }
  if (focus && exercise) {
    items.push({
      label: `Practise: ${exercise.title}`,
      detail: `From “${focus.title}”. Write your attempt before the hints.`,
      href: lessonHref(focus.id),
    });
  }
  if (items.length === 0) return null;

  return (
    <section className="today-card" aria-labelledby="today-title">
      <div className="today-head">
        <h2 id="today-title">Today</h2>
        <span className="today-note">
          {doneToday > 0 ? `${doneToday} ${doneToday === 1 ? 'action' : 'actions'} so far` : 'Nothing yet. Pick one.'}
        </span>
      </div>
      <ol className="today-list">
        {items.map((item) => (
          <li key={item.label}>
            <a href={item.href}>
              <strong>{item.label}</strong>
              <span>{item.detail}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
