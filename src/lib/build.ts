import type { BuildTask, Lesson } from '../content/types';

/** A quiz counts as passed at this share of questions right. */
export const QUIZ_PASS = 0.8;

/** The lesson's own build task, or one made from its lab so that every lesson has something to build. */
export function buildFor(lesson: Lesson): BuildTask | undefined {
  if (lesson.build) return lesson.build;
  if (!lesson.lab) return undefined;
  return { brief: lesson.lab.goal, steps: lesson.lab.steps, check: lesson.lab.goal };
}

export function quizPassed(result: { correct: number; total: number } | undefined): boolean {
  return Boolean(result && result.total > 0 && result.correct / result.total >= QUIZ_PASS);
}
