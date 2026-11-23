import type { Lesson, LessonSource, PathId, QuizQuestion, Track } from './types';
import { aiTrackMeta } from './aiTracks';
import { buildTasks } from './builds';
import { frontendTrackMeta } from './frontendTracks';
import { marketTrackMeta } from './marketTracks';
import { migratedTracks } from './lessons';
import { aiPathLessons } from './lessons/aipath';
import { frontendLessons } from './lessons/frontend';
import { marketLessons } from './lessons/market';
import { goTrackMeta } from './goTracks';
import { goLessons } from './lessons/go';
import { trackMeta } from './tracks';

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
export const migratedIds = new Set(
  [...Object.values(migratedTracks), ...Object.values(frontendLessons), ...Object.values(aiPathLessons), ...Object.values(marketLessons)].flatMap((list) => list.map((lesson) => lesson.id)),
);

const lessonSources: Record<string, LessonSource[]> = { ...migratedTracks, ...frontendLessons, ...aiPathLessons, ...marketLessons, ...goLessons };

export const tracks: Track[] = [
  ...trackMeta.map((track) => ({ ...track, path: 'backend' as const })),
  ...frontendTrackMeta.map((track) => ({ ...track, path: 'frontend' as const })),
  ...aiTrackMeta.map((track) => ({ ...track, path: 'ai' as const })),
  ...marketTrackMeta.map((track) => ({ ...track, path: 'market' as const })),
  ...goTrackMeta.map((track) => ({ ...track, path: 'go' as const })),
].map((track) => ({
  ...track,
  lessons: (lessonSources[track.id] ?? []).map((lesson) => timed({ ...lesson, build: lesson.build ?? buildTasks[lesson.id], quiz: lesson.quiz.map(shuffled) })),
}));

export const lessons: Lesson[] = tracks.flatMap((track) => track.lessons);

export const totalMinutes = lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);

/** Tracks of one path that have lessons written, in study order. */
export const pathTracks = (path: PathId): Track[] =>
  tracks.filter((track) => track.path === path && track.lessons.length > 0);

/** Tracks of one path that are planned but have no lessons yet. */
export const plannedTracks = (path: PathId): Track[] =>
  tracks.filter((track) => track.path === path && track.lessons.length === 0);

export const pathLessons = (path: PathId): Lesson[] => pathTracks(path).flatMap((track) => track.lessons);

export const pathMinutes = (path: PathId) => pathLessons(path).reduce((sum, lesson) => sum + lesson.minutes, 0);

export const lessonPath = (lessonId: string): PathId | undefined => lessonTrack(lessonId)?.path;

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
  const flat = pathLessons(lessonPath(lessonId) ?? 'backend');
  const position = flat.findIndex((lesson) => lesson.id === lessonId);
  return {
    previous: position > 0 ? flat[position - 1] : undefined,
    next: position >= 0 && position < flat.length - 1 ? flat[position + 1] : undefined,
  };
}

export function searchLessons(query: string, path?: PathId) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return (path ? pathLessons(path) : lessons).filter((lesson) => {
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
