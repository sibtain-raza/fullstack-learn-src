import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { themes, defaultThemeSlug } from '../astryx-themes';

export type Mode = 'dark' | 'light';

const KEY = 'jvm-path:theme';

function stored(): Mode | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function initialTheme(): Mode {
  return stored() ?? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}

export function applyTheme(mode: Mode) {
  document.documentElement.dataset.theme = mode;
}

const ModeContext = createContext<[Mode, () => void]>(['dark', () => {}]);

/** Wraps the app in the Astryx theme and owns the light/dark choice. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(initialTheme);

  useEffect(() => {
    applyTheme(mode);
  }, [mode]);

  const toggle = useCallback(() => {
    setMode((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      // Only an explicit choice is persisted, so a visitor with no preference keeps following the OS.
      try {
        window.localStorage.setItem(KEY, next);
      } catch {
        // Preference just will not persist.
      }
      return next;
    });
  }, []);

  const value = useMemo<[Mode, () => void]>(() => [mode, toggle], [mode, toggle]);

  return (
    <ModeContext.Provider value={value}>
      <Theme theme={themes[defaultThemeSlug]} mode={mode}>
        {children}
      </Theme>
    </ModeContext.Provider>
  );
}

export function useTheme(): [Mode, () => void] {
  return useContext(ModeContext);
}
