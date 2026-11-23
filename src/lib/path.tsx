import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { pathLessons, pathMinutes, pathTracks, plannedTracks } from '../content';
import { PATHS, type PathInfo } from '../content/paths';
import type { Lesson, PathId, Track } from '../content/types';

const KEY = 'jvm-path:path';

function initial(): PathId {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === 'backend' || saved === 'frontend' || saved === 'ai' || saved === 'market' || saved === 'go') return saved;
  } catch {
    // Falls back to backend.
  }
  return 'backend';
}

interface PathApi {
  path: PathId;
  info: PathInfo;
  setPath: (next: PathId) => void;
  tracks: Track[];
  planned: Track[];
  lessons: Lesson[];
  minutes: number;
}

const PathContext = createContext<PathApi | null>(null);

/** The learning path (backend, frontend or AI) the visitor is on. Everything list-shaped reads it from here. */
export function PathProvider({ children }: { children: ReactNode }) {
  const [path, setPathState] = useState<PathId>(initial);

  const setPath = useCallback((next: PathId) => {
    setPathState(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // The choice just will not persist.
    }
  }, []);

  const value = useMemo<PathApi>(
    () => ({
      path,
      info: PATHS[path],
      setPath,
      tracks: pathTracks(path),
      planned: plannedTracks(path),
      lessons: pathLessons(path),
      minutes: pathMinutes(path),
    }),
    [path, setPath],
  );

  return <PathContext.Provider value={value}>{children}</PathContext.Provider>;
}

export function usePath(): PathApi {
  const value = useContext(PathContext);
  if (!value) throw new Error('usePath must be used inside PathProvider');
  return value;
}
