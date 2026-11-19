import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface LessonCode {
  lessonId: string;
  /** The Python files of the lesson on screen, so a code block can run next to the files it imports. */
  files: Record<string, string>;
  /** Text the reader has edited, by file name. */
  edits: Record<string, string>;
  /** Pass null to put a file back to the lesson's own text. */
  setEdit: (name: string, code: string | null) => void;
}

const LessonCodeContext = createContext<LessonCode | null>(null);

/** Holds the lesson's files and the reader's edits, so editing harness.py changes what test_harness.py runs against. */
export function LessonCodeProvider({ lessonId, files, children }: { lessonId: string; files: Record<string, string>; children: ReactNode }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const setEdit = useCallback((name: string, code: string | null) => {
    setEdits((current) => {
      const next = { ...current };
      if (code === null || code === files[name]) delete next[name];
      else next[name] = code;
      return next;
    });
  }, [files]);
  const value = useMemo(() => ({ lessonId, files, edits, setEdit }), [lessonId, files, edits, setEdit]);
  return <LessonCodeContext.Provider value={value}>{children}</LessonCodeContext.Provider>;
}

/** Null outside a lesson, for example on the Projects page. */
export const useLessonCode = () => useContext(LessonCodeContext);
