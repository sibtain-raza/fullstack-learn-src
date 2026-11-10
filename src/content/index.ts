import type { Lesson, Track } from './types';
import { javaTrack } from './java';
import { startTrack } from './start';
import { buildTrack, springTrack } from './spring';
import { dataTrack, testingTrack } from './data';
import { productionTrack, designTrack } from './production';
import { exercises } from './exercises';
import { extraLessons } from './extra';
import { moreLessons } from './more';
import { apisTrack } from './apis';
import { architectureTrack } from './architecture';
import { aiTrack } from './ai';
import { sdCoreLessons } from './sd-core';
import { sdDesignLessons } from './sd-designs';
import { quizFoundations } from './quiz-foundations';
import { quizDataApis } from './quiz-data-apis';
import { quizProduction } from './quiz-production';
import { quizDesignAi } from './quiz-design-ai';
import type { QuizQuestion } from './types';

const extraQuiz: Record<string, QuizQuestion[]> = {
  ...quizFoundations,
  ...quizDataApis,
  ...quizProduction,
  ...quizDesignAi,
};

/** Small deterministic hash so a question always shuffles the same way. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Numeric options read best in their natural order. */
const isNumeric = (option: string) => /^\D{0,8}[\d,.]+\s?(%|k|M)?\D{0,12}$/.test(option);

/** Spread the correct answer across A-D instead of always listing it first. */
function shuffled(question: QuizQuestion): QuizQuestion {
  if (question.options.every(isNumeric)) return question;
  const order = question.options.map((_, index) => index);
  let seed = hash(question.question);
  for (let i = order.length - 1; i > 0; i -= 1) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...question,
    options: order.map((index) => question.options[index]),
    answer: order.indexOf(question.answer),
  };
}

const allExtras = [...extraLessons, ...moreLessons, ...sdCoreLessons, ...sdDesignLessons];

/** Explicit study order for tracks whose lessons come from several files. */
const trackOrder: Record<string, string[]> = {
  design: [
    'sd-interview-method',
    'sd-fundamentals',
    'scaling-load-balancing',
    'sd-edge-layer',
    'cache-patterns',
    'async-communication',
    'consistency',
    'partitioning-idempotency',
    'resilience',
    'ood-lru-cache',
    'design-url-shortener',
    'design-pastebin',
    'design-twitter-timeline',
    'design-web-crawler',
    'design-mint',
    'design-social-graph',
    'design-query-cache',
    'design-sales-rank',
    'design-scale-aws',
  ],
};

const rawTracks: Track[] = [
  startTrack,
  javaTrack,
  buildTrack,
  springTrack,
  dataTrack,
  apisTrack,
  testingTrack,
  productionTrack,
  architectureTrack,
  designTrack,
  aiTrack,
];

function withExtras(track: Track): Track {
  const lessons = [...track.lessons];
  for (const extra of allExtras.filter((item) => item.trackId === track.id)) {
    const at = lessons.findIndex((lesson) => lesson.id === extra.after);
    lessons.splice(at >= 0 ? at + 1 : lessons.length, 0, extra.lesson);
  }
  const order = trackOrder[track.id];
  if (order) {
    const rank = (id: string) => {
      const at = order.indexOf(id);
      return at === -1 ? order.length : at;
    };
    lessons.sort((a, b) => rank(a.id) - rank(b.id));   // stable: unknown ids keep their relative order
  }
  return { ...track, lessons };
}

export const tracks: Track[] = rawTracks.map((track) => {
  const merged = withExtras(track);
  return {
    ...merged,
    lessons: merged.lessons.map((lesson) => ({
      ...lesson,
      exercises: exercises[lesson.id] ?? lesson.exercises,
      quiz: [...lesson.quiz, ...(extraQuiz[lesson.id] ?? []).map(shuffled)],
    })),
  };
});

export const lessons: Lesson[] = tracks.flatMap((track) => track.lessons);

export const totalMinutes = lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);

export function findLesson(id: string): { lesson: Lesson; track: Track; index: number } | undefined {
  for (const track of tracks) {
    const index = track.lessons.findIndex((lesson) => lesson.id === id);
    if (index >= 0) return { lesson: track.lessons[index], track, index };
  }
  return undefined;
}

export function findTrack(id: string): Track | undefined {
  return tracks.find((track) => track.id === id);
}

export function neighbours(lessonId: string) {
  const flat = lessons;
  const position = flat.findIndex((lesson) => lesson.id === lessonId);
  return {
    previous: position > 0 ? flat[position - 1] : undefined,
    next: position >= 0 && position < flat.length - 1 ? flat[position + 1] : undefined,
  };
}

export function searchLessons(query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return lessons.filter((lesson) => {
    const haystack = [
      lesson.title,
      lesson.summary,
      lesson.level,
      ...lesson.objectives,
      ...lesson.takeaways,
      ...(lesson.exercises ?? []).flatMap((exercise) => [exercise.title, exercise.prompt]),
      ...lesson.sections.flatMap((section) => [section.heading, ...section.paragraphs]),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function lessonTrack(lessonId: string) {
  return tracks.find((track) => track.lessons.some((lesson) => lesson.id === lessonId));
}

export type { Lesson, Track };
