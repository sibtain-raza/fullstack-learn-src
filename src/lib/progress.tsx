import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Track } from '../content/types';
import { usePath } from './path';

const STORAGE_KEY = 'jvm-path:progress:v1';

export type StickyColor = 'yellow' | 'green' | 'pink' | 'blue';

/** A floating note. Unpinned, it stays on one page at a spot in the page; pinned, it follows you on every page. */
export interface Sticky {
  id: string;
  text: string;
  color: StickyColor;
  /** Position in pixels: from the top-left of the page, or of the window when pinned. */
  x: number;
  y: number;
  w: number;
  h: number;
  pinned: boolean;
  collapsed: boolean;
  /** The page it belongs to when it is not pinned (the hash route, such as /lesson/mk-outbox). */
  page: string;
  updatedAt: string;
  /** A deleted note stays as a marker so the deletion reaches your other devices. */
  deleted?: boolean;
}

const STICKY_COLORS: StickyColor[] = ['yellow', 'green', 'pink', 'blue'];

export interface QuizResult {
  correct: number;
  total: number;
  at: string;
}

/** Days until a question is due again, by Leitner box (1-based). */
export const REVIEW_INTERVALS = [1, 3, 7, 21, 60];
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewSlot {
  /** 0 = missed (due now), 1..5 = answered correctly that many times in a row. */
  box: number;
  due: string;
}

export interface ProgressState {
  completed: Record<string, string>;
  quiz: Record<string, QuizResult>;
  /** lesson id -> ISO time it was saved */
  bookmarks: Record<string, string>;
  /** `${lessonId}:${questionIndex}` -> ISO time of the last wrong answer */
  missed: Record<string, string>;
  /** `${lessonId}:${exerciseIndex}` -> ISO time marked solved */
  exercises: Record<string, string>;
  /**
   * Review item -> spaced-repetition schedule. Keys are `${lessonId}:${n}` for a quiz
   * question, `${lessonId}:r${n}` for a recall card and `${lessonId}:e${n}` for an exercise.
   */
  srs: Record<string, ReviewSlot>;
  /** `${lessonId}:${exerciseIndex}` -> the learner's own written attempt */
  attempts: Record<string, string>;
  /** `${projectId}:${stepIndex}` -> ISO time the step was ticked off */
  projectSteps: Record<string, string>;
  /** lesson id -> the learner's own notes */
  notes: Record<string, string>;
  /** local date (YYYY-MM-DD) -> number of learning actions that day */
  activity: Record<string, number>;
  /** lesson id -> ISO time its lab completion code was accepted */
  labs: Record<string, string>;
  /** lesson id -> ISO time its build task was marked done */
  builds: Record<string, string>;
  /** `${lessonId}:${stepIndex}` -> ISO time the build step was ticked off */
  buildSteps: Record<string, string>;
  /** sticky note id -> the note */
  stickies: Record<string, Sticky>;
  lastLesson?: string;
}

export function dayKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Moves a review item up a box when it was right, or back to "due now" when it was not. */
function scheduled(srs: Record<string, ReviewSlot>, key: string, correct: boolean, now: number) {
  const box = correct ? Math.min((srs[key]?.box ?? 0) + 1, REVIEW_INTERVALS.length) : 0;
  const due = correct ? now + REVIEW_INTERVALS[box - 1] * DAY_MS : now;
  return { ...srs, [key]: { box, due: new Date(due).toISOString() } };
}

/** Counts one learning action for today. */
function withActivity(state: ProgressState): ProgressState {
  const today = dayKey();
  return { ...state, activity: { ...state.activity, [today]: (state.activity[today] ?? 0) + 1 } };
}

interface ProgressApi {
  state: ProgressState;
  isComplete: (id: string) => boolean;
  toggleComplete: (id: string) => void;
  markComplete: (id: string) => void;
  saveQuiz: (id: string, correct: number, total: number) => void;
  isBookmarked: (id: string) => boolean;
  toggleBookmark: (id: string) => void;
  recordAnswer: (lessonId: string, questionIndex: number, correct: boolean) => void;
  /** Schedules any review item (recall card or exercise) by its key. */
  recordReview: (key: string, correct: boolean) => void;
  isLabDone: (lessonId: string) => boolean;
  markLab: (lessonId: string) => void;
  isBuildDone: (lessonId: string) => boolean;
  toggleBuild: (lessonId: string) => void;
  isBuildStepDone: (lessonId: string, index: number) => boolean;
  toggleBuildStep: (lessonId: string, index: number) => void;
  isExerciseDone: (lessonId: string, index: number) => boolean;
  toggleExercise: (lessonId: string, index: number) => void;
  getAttempt: (lessonId: string, slot: number | string) => string | undefined;
  saveAttempt: (lessonId: string, slot: number | string, text: string) => void;
  /** Question keys whose review is due now, most overdue first. */
  dueKeys: () => string[];
  isStepDone: (projectId: string, index: number) => boolean;
  toggleStep: (projectId: string, index: number) => void;
  getNote: (lessonId: string) => string;
  saveNote: (lessonId: string, text: string) => void;
  /** Creates or replaces a sticky note. */
  saveSticky: (sticky: Sticky) => void;
  /** Deletes a sticky note (a marker is kept so the deletion syncs). */
  removeSticky: (id: string) => void;
  exportJson: () => string;
  /** Replaces progress with a backup. Returns an error message, or undefined on success. */
  importJson: (raw: string) => string | undefined;
  visit: (id: string) => void;
  reset: () => void;
  completedCount: number;
  percent: number;
  trackProgress: (track: Track) => { done: number; total: number; percent: number };
}

const emptyState: ProgressState = {
  completed: {},
  quiz: {},
  bookmarks: {},
  missed: {},
  exercises: {},
  srs: {},
  attempts: {},
  projectSteps: {},
  notes: {},
  activity: {},
  labs: {},
  builds: {},
  buildSteps: {},
  stickies: {},
};

function asRecord<T>(value: unknown): Record<string, T> {
  return value && typeof value === 'object' ? (value as Record<string, T>) : {};
}

const finite = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

/** Keeps only well-formed notes, so a bad backup or a newer version of the app cannot break the page. */
function cleanStickies(value: unknown): Record<string, Sticky> {
  const out: Record<string, Sticky> = {};
  for (const [id, raw] of Object.entries(asRecord<Partial<Sticky>>(value))) {
    if (!raw || typeof raw !== 'object') continue;
    out[id] = {
      id,
      text: typeof raw.text === 'string' ? raw.text.slice(0, 20000) : '',
      color: STICKY_COLORS.includes(raw.color as StickyColor) ? (raw.color as StickyColor) : 'yellow',
      x: Math.max(0, finite(raw.x, 40)),
      y: Math.max(0, finite(raw.y, 120)),
      w: Math.min(3000, Math.max(120, finite(raw.w, 240))),
      h: Math.min(3000, Math.max(80, finite(raw.h, 180))),
      pinned: raw.pinned === true,
      collapsed: raw.collapsed === true,
      page: typeof raw.page === 'string' ? raw.page : '/',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '1970-01-01T00:00:00.000Z',
      ...(raw.deleted === true ? { deleted: true } : {}),
    };
  }
  return out;
}

function normalize(parsed: Partial<ProgressState>): ProgressState {
  const missed = asRecord<string>(parsed.missed);
  const srs = asRecord<ReviewSlot>(parsed.srs);
  // Questions missed before spaced repetition existed are due straight away.
  for (const [key, at] of Object.entries(missed)) {
    if (!srs[key]) srs[key] = { box: 0, due: at };
  }
  return {
    completed: asRecord<string>(parsed.completed),
    quiz: asRecord<QuizResult>(parsed.quiz),
    bookmarks: asRecord<string>(parsed.bookmarks),
    missed,
    exercises: asRecord<string>(parsed.exercises),
    srs,
    attempts: asRecord<string>(parsed.attempts),
    projectSteps: asRecord<string>(parsed.projectSteps),
    notes: asRecord<string>(parsed.notes),
    activity: asRecord<number>(parsed.activity),
    labs: asRecord<string>(parsed.labs),
    builds: asRecord<string>(parsed.builds),
    buildSteps: asRecord<string>(parsed.buildSteps),
    stickies: cleanStickies(parsed.stickies),
    lastLesson: typeof parsed.lastLesson === 'string' ? parsed.lastLesson : undefined,
  };
}

function load(): ProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState;
    return normalize(JSON.parse(raw) as Partial<ProgressState>);
  } catch {
    return emptyState;
  }
}

const ProgressContext = createContext<ProgressApi | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ProgressState>(load);
  const { lessons } = usePath();

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable in private mode; the app still works for this session.
    }
  }, [state]);

  const isComplete = useCallback(
    (id: string) => Boolean(state.completed[id]),
    [state.completed],
  );

  const toggleComplete = useCallback((id: string) => {
    setState((current) => {
      const next = { ...current.completed };
      if (next[id]) delete next[id];
      else next[id] = new Date().toISOString();
      return next[id] ? withActivity({ ...current, completed: next }) : { ...current, completed: next };
    });
  }, []);

  const markComplete = useCallback((id: string) => {
    setState((current) =>
      current.completed[id]
        ? current
        : withActivity({
            ...current,
            completed: { ...current.completed, [id]: new Date().toISOString() },
          }),
    );
  }, []);

  const saveQuiz = useCallback((id: string, correct: number, total: number) => {
    setState((current) => {
      const best = current.quiz[id];
      if (best && best.total === total && best.correct >= correct) return current;
      return {
        ...current,
        quiz: {
          ...current.quiz,
          [id]: { correct, total, at: new Date().toISOString() },
        },
      };
    });
  }, []);

  const isBookmarked = useCallback(
    (id: string) => Boolean(state.bookmarks[id]),
    [state.bookmarks],
  );

  const toggleBookmark = useCallback((id: string) => {
    setState((current) => {
      const next = { ...current.bookmarks };
      if (next[id]) delete next[id];
      else next[id] = new Date().toISOString();
      return { ...current, bookmarks: next };
    });
  }, []);

  const recordAnswer = useCallback(
    (lessonId: string, questionIndex: number, correct: boolean) => {
      const key = `${lessonId}:${questionIndex}`;
      setState((current) => {
        const now = Date.now();
        const missed = { ...current.missed };
        if (correct) delete missed[key];
        else missed[key] = new Date(now).toISOString();

        return withActivity({ ...current, missed, srs: scheduled(current.srs, key, correct, now) });
      });
    },
    [],
  );

  const recordReview = useCallback((key: string, correct: boolean) => {
    setState((current) => withActivity({ ...current, srs: scheduled(current.srs, key, correct, Date.now()) }));
  }, []);

  const isLabDone = useCallback((lessonId: string) => Boolean(state.labs[lessonId]), [state.labs]);

  const markLab = useCallback((lessonId: string) => {
    setState((current) =>
      current.labs[lessonId]
        ? current
        : withActivity({ ...current, labs: { ...current.labs, [lessonId]: new Date().toISOString() } }),
    );
  }, []);

  const isBuildDone = useCallback((lessonId: string) => Boolean(state.builds[lessonId]), [state.builds]);

  const toggleBuild = useCallback((lessonId: string) => {
    setState((current) => {
      const builds = { ...current.builds };
      if (builds[lessonId]) delete builds[lessonId];
      else builds[lessonId] = new Date().toISOString();
      const updated = { ...current, builds };
      return builds[lessonId] ? withActivity(updated) : updated;
    });
  }, []);

  const isBuildStepDone = useCallback(
    (lessonId: string, index: number) => Boolean(state.buildSteps[`${lessonId}:${index}`]),
    [state.buildSteps],
  );

  const toggleBuildStep = useCallback((lessonId: string, index: number) => {
    const key = `${lessonId}:${index}`;
    setState((current) => {
      const buildSteps = { ...current.buildSteps };
      if (buildSteps[key]) delete buildSteps[key];
      else buildSteps[key] = new Date().toISOString();
      const updated = { ...current, buildSteps };
      return buildSteps[key] ? withActivity(updated) : updated;
    });
  }, []);

  const isExerciseDone = useCallback(
    (lessonId: string, index: number) => Boolean(state.exercises[`${lessonId}:${index}`]),
    [state.exercises],
  );

  const toggleExercise = useCallback((lessonId: string, index: number) => {
    const key = `${lessonId}:${index}`;
    setState((current) => {
      const next = { ...current.exercises };
      const srs = { ...current.srs };
      const reviewKey = `${lessonId}:e${index}`;
      if (next[key]) {
        delete next[key];
        delete srs[reviewKey];
      } else {
        next[key] = new Date().toISOString();
        // A solved exercise comes back in three days to be redone from memory.
        srs[reviewKey] = { box: 2, due: new Date(Date.now() + REVIEW_INTERVALS[1] * DAY_MS).toISOString() };
      }
      const updated = { ...current, exercises: next, srs };
      return next[key] ? withActivity(updated) : updated;
    });
  }, []);

  const getAttempt = useCallback(
    (lessonId: string, slot: number | string) => state.attempts[`${lessonId}:${slot}`],
    [state.attempts],
  );

  const saveAttempt = useCallback((lessonId: string, slot: number | string, text: string) => {
    const key = `${lessonId}:${slot}`;
    setState((current) => {
      const attempts = { ...current.attempts };
      if (text.trim()) attempts[key] = text;
      else delete attempts[key];
      return text.trim() ? withActivity({ ...current, attempts }) : { ...current, attempts };
    });
  }, []);

  const dueKeys = useCallback(() => {
    const now = Date.now();
    const inPath = new Set(lessons.map((lesson) => lesson.id));
    return Object.entries(state.srs)
      .filter(([key, slot]) => Date.parse(slot.due) <= now && inPath.has(key.split(':')[0]))
      .sort((a, b) => a[1].due.localeCompare(b[1].due))
      .map(([key]) => key);
  }, [state.srs, lessons]);

  const isStepDone = useCallback(
    (projectId: string, index: number) => Boolean(state.projectSteps[`${projectId}:${index}`]),
    [state.projectSteps],
  );

  const toggleStep = useCallback((projectId: string, index: number) => {
    const key = `${projectId}:${index}`;
    setState((current) => {
      const next = { ...current.projectSteps };
      if (next[key]) delete next[key];
      else next[key] = new Date().toISOString();
      const updated = { ...current, projectSteps: next };
      return next[key] ? withActivity(updated) : updated;
    });
  }, []);

  const getNote = useCallback((lessonId: string) => state.notes[lessonId] ?? '', [state.notes]);

  const saveNote = useCallback((lessonId: string, text: string) => {
    setState((current) => {
      if ((current.notes[lessonId] ?? '') === text) return current;
      const notes = { ...current.notes };
      if (text.trim()) notes[lessonId] = text;
      else delete notes[lessonId];
      return { ...current, notes };
    });
  }, []);

  const saveSticky = useCallback((sticky: Sticky) => {
    setState((current) => ({ ...current, stickies: { ...current.stickies, [sticky.id]: sticky } }));
  }, []);

  const removeSticky = useCallback((id: string) => {
    setState((current) => {
      const old = current.stickies[id];
      if (!old) return current;
      const gone: Sticky = { ...old, text: '', deleted: true, updatedAt: new Date().toISOString() };
      return { ...current, stickies: { ...current.stickies, [id]: gone } };
    });
  }, []);

  const exportJson = useCallback(
    () => JSON.stringify({ app: 'jvm-path', version: 1, exportedAt: new Date().toISOString(), state }, null, 2),
    [state],
  );

  const importJson = useCallback((raw: string) => {
    try {
      const parsed = JSON.parse(raw) as { app?: string; state?: Partial<ProgressState> };
      if (parsed.app !== 'jvm-path' || !parsed.state || typeof parsed.state !== 'object') {
        return 'This file is not a JVM Path backup.';
      }
      setState(normalize(parsed.state));
      return undefined;
    } catch {
      return 'Could not read that file as JSON.';
    }
  }, []);

  const visit = useCallback((id: string) => {
    setState((current) =>
      current.lastLesson === id ? current : { ...current, lastLesson: id },
    );
  }, []);

  const reset = useCallback(() => setState(emptyState), []);

  const completedCount = lessons.filter((lesson) => state.completed[lesson.id]).length;
  const percent = lessons.length === 0 ? 0 : Math.round((completedCount / lessons.length) * 100);

  const trackProgress = useCallback(
    (track: Track) => {
      const done = track.lessons.filter((lesson) => state.completed[lesson.id]).length;
      const total = track.lessons.length;
      return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
    },
    [state.completed],
  );

  const value = useMemo<ProgressApi>(
    () => ({
      state,
      isComplete,
      toggleComplete,
      markComplete,
      saveQuiz,
      isBookmarked,
      toggleBookmark,
      recordAnswer,
      recordReview,
      isLabDone,
      markLab,
      isBuildDone,
      toggleBuild,
      isBuildStepDone,
      toggleBuildStep,
      isExerciseDone,
      toggleExercise,
      getAttempt,
      saveAttempt,
      dueKeys,
      isStepDone,
      toggleStep,
      getNote,
      saveNote,
      saveSticky,
      removeSticky,
      exportJson,
      importJson,
      visit,
      reset,
      completedCount,
      percent,
      trackProgress,
    }),
    [
      state,
      isComplete,
      toggleComplete,
      markComplete,
      saveQuiz,
      isBookmarked,
      toggleBookmark,
      recordAnswer,
      recordReview,
      isLabDone,
      markLab,
      isBuildDone,
      toggleBuild,
      isBuildStepDone,
      toggleBuildStep,
      isExerciseDone,
      toggleExercise,
      getAttempt,
      saveAttempt,
      dueKeys,
      isStepDone,
      toggleStep,
      getNote,
      saveNote,
      saveSticky,
      removeSticky,
      exportJson,
      importJson,
      visit,
      reset,
      completedCount,
      percent,
      trackProgress,
    ],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressApi {
  const context = useContext(ProgressContext);
  if (!context) throw new Error('useProgress must be used inside ProgressProvider');
  return context;
}

export { normalize as normalizeProgress };
