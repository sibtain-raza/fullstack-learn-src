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
    label: 'Default (Sniglet)',
    description: 'A soft, rounded face by Haley Fiege. Friendly for headings and short reads.',
    stack: `'Sniglet', ${FALLBACK}`,
  },
  {
    id: 'figtree',
    label: 'Figtree',
    description: 'The previous look of the site: clean and neutral.',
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
  // The theme declares its body and heading tokens on its own wrapper element, so a value on the root would be
  // shadowed there. One rule that names both places wins for the whole page, and it works before React renders.
  let sheet = document.getElementById('font-family-override');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'font-family-override';
    document.head.appendChild(sheet);
  }
  sheet.textContent = `:root, [data-astryx-theme] { --font-sans: ${option.stack}; --font-label: ${option.stack}; --font-family-body: ${option.stack}; --font-family-heading: ${option.stack}; }`;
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
