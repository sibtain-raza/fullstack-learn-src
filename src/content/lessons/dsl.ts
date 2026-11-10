import type { QuestionKind, QuizQuestion } from '../types';

/** Shorthand for writing a quiz question. Options are shuffled when the lesson is loaded. */
export function q(
  kind: QuestionKind | undefined,
  question: string,
  options: string[],
  answer: number,
  explanation: string,
  code?: string,
): QuizQuestion {
  return { kind, question, options, answer, explanation, code };
}
