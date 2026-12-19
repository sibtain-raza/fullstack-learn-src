import { afterEach, describe, expect, it, vi } from 'vitest';
import { celebrate } from './feedback';


afterEach(() => {
  vi.unstubAllGlobals();
});

describe('celebrate', () => {
  it('vibratesBriefly', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    celebrate();
    expect(vibrate).toHaveBeenCalledWith(15);
  });

  it('noVibrateSupport', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(() => celebrate()).not.toThrow();
  });

  it('respectsReducedMotion', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
    celebrate();
    expect(vibrate).not.toHaveBeenCalled();
  });
});
