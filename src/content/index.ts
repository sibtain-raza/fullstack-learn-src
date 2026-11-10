import type { Lesson, LessonSource, Track, TrackSource } from './types';
import { migratedTracks } from './lessons';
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

const rawTracks: TrackSource[] = [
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

function withExtras(track: TrackSource): TrackSource {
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

const words = (text: string | undefined) => (text ? text.split(/\s+/).filter(Boolean).length : 0);
const codeLines = (samples: { code: string }[] | undefined) =>
  (samples ?? []).reduce((sum, sample) => sum + sample.code.split('\n').length, 0);

/** Prose words in a lesson: paragraphs, walkthrough steps and callouts. */
export function lessonWords(lesson: LessonSource): number {
  return lesson.sections.reduce(
    (sum, section) =>
      sum +
      section.paragraphs.reduce((total, paragraph) => total + words(paragraph), 0) +
      (section.walkthrough?.steps ?? []).reduce((total, step) => total + words(step), 0) +
      words(section.callout?.body),
    0,
  );
}

/** Times come from the content, so they cannot drift from what is actually on the page. */
function timed(lesson: LessonSource): Lesson {
  const reading =
    lessonWords(lesson) / 200 + lesson.sections.reduce((sum, section) => sum + codeLines(section.code), 0) / 12;
  const practice =
    lesson.quiz.length +
    (lesson.exercises ?? []).length * 10 +
    (lesson.recall ?? []).length +
    (lesson.lab ? lesson.lab.minutes ?? 25 : 0);
  const readMinutes = Math.max(2, Math.round(reading));
  const practiceMinutes = Math.round(practice);
  return { ...lesson, readMinutes, practiceMinutes, minutes: readMinutes + practiceMinutes };
}

/** Lesson ids already rewritten in the deeper format. The content check is strict for these. */
export const migratedIds = new Set(Object.values(migratedTracks).flatMap((list) => list.map((lesson) => lesson.id)));

export const tracks: Track[] = rawTracks.map((track) => {
  const rewritten = migratedTracks[track.id];
  if (rewritten) {
    return {
      ...track,
      lessons: rewritten.map((lesson) => timed({ ...lesson, quiz: lesson.quiz.map(shuffled) })),
    };
  }
  const merged = withExtras(track);
  return {
    ...merged,
    lessons: merged.lessons.map((lesson) =>
      timed({
        ...lesson,
        exercises: exercises[lesson.id] ?? lesson.exercises,
        quiz: [...lesson.quiz, ...(extraQuiz[lesson.id] ?? [])].map(shuffled),
      }),
    ),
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
      ...lesson.sections.flatMap((section) => [
        section.heading,
        ...section.paragraphs,
        ...(section.walkthrough?.steps ?? []),
      ]),
      ...(lesson.recall ?? []).map((card) => card.prompt),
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
