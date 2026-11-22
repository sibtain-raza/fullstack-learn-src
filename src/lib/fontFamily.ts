import { useCallback, useState } from 'react';

export interface FontOption {
  id: string;
  label: string;
  description: string;
  stack: string;
}

const FALLBACK = "system-ui, -apple-system, 'Segoe UI', sans-serif";

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'default',
    label: 'Default (Figtree)',
    description: 'The designed look of the site.',
    stack: "Figtree, 'Segoe UI', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'system',
    label: 'System font',
    description: "Your device's own interface font.",
    stack: FALLBACK,
  },
  {
    id: 'atkinson',
    label: 'Atkinson Hyperlegible',
    description: 'Distinct letter shapes, made for low vision.',
    stack: `'Atkinson Hyperlegible', ${FALLBACK}`,
  },
  {
    id: 'lexend',
    label: 'Lexend',
    description: 'Wide, even spacing that helps reading fluency.',
    stack: `'Lexend', ${FALLBACK}`,
  },
  {
    id: 'opendyslexic',
    label: 'OpenDyslexic',
    description: 'Weighted letter bottoms to reduce letter flipping.',
    stack: `'OpenDyslexic', ${FALLBACK}`,
  },
  {
    id: 'serif',
    label: 'Serif',
    description: 'Classic book-style text.',
    stack: "Georgia, 'Times New Roman', serif",
  },
];

const KEY = 'jvm-path:font-family';

function stored(): string | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return FONT_OPTIONS.some((option) => option.id === value) ? value : null;
  } catch {
    return null;
  }
}

export function initialFontFamily(): string {
  return stored() ?? 'default';
}

export function applyFontFamily(id: string) {
  const option = FONT_OPTIONS.find((item) => item.id === id) ?? FONT_OPTIONS[0];
  const style = document.documentElement.style;
  if (option.id === 'default') {
    style.removeProperty('--font-sans');
    style.removeProperty('--font-label');
    style.removeProperty('--font-display');
  } else {
    style.setProperty('--font-sans', option.stack);
    style.setProperty('--font-label', option.stack);
    // Headings follow the reader's chosen font instead of the display face.
    style.setProperty('--font-display', option.stack);
  }
}

export function useFontFamily(): [string, (id: string) => void] {
  const [family, setFamily] = useState<string>(initialFontFamily);

  const choose = useCallback((id: string) => {
    setFamily(id);
    applyFontFamily(id);
    try {
      if (id === 'default') window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, id);
    } catch {
      // Preference just will not persist.
    }
  }, []);

  return [family, choose];
}
