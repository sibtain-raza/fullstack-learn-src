import { useCallback, useEffect, useRef, useState } from 'react';

export type Theme = 'dark' | 'light';

const KEY = 'jvm-path:theme';

function stored(): Theme | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function initialTheme(): Theme {
  return stored() ?? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  // Only persist an explicit choice, so a visitor with no preference keeps following the OS.
  const chosen = useRef(false);

  useEffect(() => {
    applyTheme(theme);
    if (!chosen.current) return;
    try {
      window.localStorage.setItem(KEY, theme);
    } catch {
      // Preference just will not persist.
    }
  }, [theme]);

  const toggle = useCallback(() => {
    chosen.current = true;
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  return [theme, toggle];
}
