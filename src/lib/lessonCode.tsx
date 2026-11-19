import { createContext, useContext, useMemo, type ReactNode } from 'react';

interface LessonCode {
  /** The lesson on screen, so a code block can look up the output recorded for its file. */
  lessonId: string;
}

const LessonCodeContext = createContext<LessonCode | null>(null);

export function LessonCodeProvider({ lessonId, children }: { lessonId: string; children: ReactNode }) {
  const value = useMemo(() => ({ lessonId }), [lessonId]);
  return <LessonCodeContext.Provider value={value}>{children}</LessonCodeContext.Provider>;
}

/** Null outside a lesson, for example on the Projects page. */
export const useLessonCode = () => useContext(LessonCodeContext);
