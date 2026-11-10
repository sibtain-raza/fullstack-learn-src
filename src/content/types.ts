export type Level = 'Beginner' | 'Intermediate' | 'Advanced';

export type Accent = 'amber' | 'teal' | 'blue' | 'violet' | 'rose' | 'lime' | 'sky';

export interface CodeSample {
  lang: string;
  file?: string;
  code: string;
}

export interface Callout {
  tone: 'tip' | 'warn' | 'deep';
  title: string;
  body: string;
}

export interface Section {
  heading: string;
  paragraphs: string[];
  code?: CodeSample[];
  callout?: Callout;
}

export type QuestionKind = 'Predict the output' | 'Spot the bug' | 'Fill the blank' | 'Which is better';

export interface QuizQuestion {
  kind?: QuestionKind;
  /** Snippet shown under the question (for predict / bug / fill questions). */
  code?: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface Exercise {
  title: string;
  /** Inline markup allowed: **bold**, `code`, [label](href). */
  prompt: string;
  starter?: CodeSample;
  /** Revealed one at a time, from nudge to near-answer. */
  hints: string[];
  solution: CodeSample[];
  /** Why the solution looks the way it does. */
  explanation?: string;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  level: Level;
  summary: string;
  objectives: string[];
  sections: Section[];
  quiz: QuizQuestion[];
  exercises?: Exercise[];
  takeaways: string[];
}

export interface Track {
  id: string;
  title: string;
  kicker: string;
  description: string;
  accent: Accent;
  /** Track ids that are worth finishing first. */
  requires: string[];
  lessons: Lesson[];
}
