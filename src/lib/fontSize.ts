import { useCallback, useState } from 'react';

// Text scale steps as percentages; 100 is the designed size.
export const FONT_STEPS = [85, 100, 115, 130, 150, 175] as const;
export const DEFAULT_FONT_SCALE = 100;

const KEY = 'jvm-path:font-scale';

function stored(): number | null {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return (FONT_STEPS as readonly number[]).includes(value) ? value : null;
  } catch {
    return null;
  }
}

export function initialFontScale(): number {
  return stored() ?? DEFAULT_FONT_SCALE;
}

// The stylesheet is sized in px, so scale the whole document rather than the root font-size.
export function applyFontScale(scale: number) {
  document.documentElement.style.zoom = scale === DEFAULT_FONT_SCALE ? '' : String(scale / 100);
}

export function useFontScale() {
  const [scale, setScale] = useState<number>(initialFontScale);

  const update = useCallback((next: number) => {
    setScale(next);
    applyFontScale(next);
    try {
      if (next === DEFAULT_FONT_SCALE) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, String(next));
    } catch {
      // Preference just will not persist.
    }
  }, []);

  const index = FONT_STEPS.indexOf(scale as (typeof FONT_STEPS)[number]);
  const smaller = useCallback(() => update(FONT_STEPS[Math.max(0, index - 1)]), [index, update]);
  const larger = useCallback(
    () => update(FONT_STEPS[Math.min(FONT_STEPS.length - 1, index + 1)]),
    [index, update],
  );
  const reset = useCallback(() => update(DEFAULT_FONT_SCALE), [update]);

  return {
    scale,
    smaller,
    larger,
    reset,
    atMin: index <= 0,
    atMax: index >= FONT_STEPS.length - 1,
  };
}
