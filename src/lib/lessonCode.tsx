import { createContext, useContext } from 'react';

/** The Python files of the lesson on screen, so a code block can run next to the files it imports. */
export const LessonFilesContext = createContext<Record<string, string>>({});
export const useLessonFiles = () => useContext(LessonFilesContext);
