export type PathId = 'backend' | 'frontend' | 'ai' | 'market' | 'go';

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

/** A numbered trace of what happens, one step at a time. Inline markup allowed. */
export interface Walkthrough {
  title: string;
  steps: string[];
}

export interface Section {
  heading: string;
  paragraphs: string[];
  code?: CodeSample[];
  walkthrough?: Walkthrough;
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

/** A free-recall prompt: answer from memory, reveal, then grade yourself. */
export interface RecallCard {
  prompt: string;
  answer: string;
}

export type LabModule = 'core' | 'web' | 'data' | 'production' | 'aws' | 'frontend' | 'ai' | 'market' | 'go';

/** A runnable lab in the jvm-path-labs repository, run with `./lab <lesson id>`. */
export interface Lab {
  module: LabModule;
  /** One sentence: what is green when you are done. */
  goal: string;
  /** What to do, in order. Inline markup allowed. */
  steps: string[];
  /** Rough time at the keyboard. Defaults to 25. */
  minutes?: number;
  /** Set when the lab needs something beyond JDK 17 and Maven. Shown above the steps. */
  needs?: 'docker-floci';
}

/** A hands-on task for a lesson: what to build, the steps to tick off, and how to know it works. */
export interface BuildTask {
  /** Two or three sentences: what you are building and why this lesson needs it. Inline markup allowed. */
  brief: string;
  /** Do these in order. Each one is a single action you can tick off. Inline markup allowed. */
  steps: string[];
  /** One sentence: what you can see or run when the build is right. */
  check: string;
}

/** A lesson as it is written. Times are worked out from the content in index.ts. */
export interface LessonSource {
  id: string;
  title: string;
  /** Ignored: kept so older lesson files still type-check. */
  minutes?: number;
  level: Level;
  summary: string;
  objectives: string[];
  sections: Section[];
  quiz: QuizQuestion[];
  exercises?: Exercise[];
  takeaways: string[];
  recall?: RecallCard[];
  lab?: Lab;
  /** The hands-on task shown from the phase card. Lessons without one fall back to their lab. */
  build?: BuildTask;
  /** Shown before a worked design: sketch your own answer first. */
  designFirst?: string;
  /** A short, Tour-of-Go style page: the text is sections[0].paragraphs, plus an editable program to run. */
  tour?: TourStep;
}

/** The runnable part of a Tour page. */
export interface TourStep {
  /** A complete Go program (package main). Shown in an editor the learner can change and run. */
  code: string;
  /** One sentence: what to change or add, like the exercises in the Tour of Go. */
  task?: string;
  /** False when the program cannot run on the Go Playground (a database, a server, tests). It is shown read-only. */
  run?: boolean;
}

export interface Lesson extends LessonSource {
  /** Reading plus practice, in minutes. */
  minutes: number;
  readMinutes: number;
  practiceMinutes: number;
}

export interface Track {
  id: string;
  title: string;
  kicker: string;
  description: string;
  accent: Accent;
  /** Track ids that are worth finishing first. */
  requires: string[];
  /** Which learning path the track belongs to. */
  path: PathId;
  lessons: Lesson[];
}

/** A track as it is written, before times are computed. */
export interface TrackSource extends Omit<Track, 'lessons' | 'path'> {
  lessons: LessonSource[];
}
