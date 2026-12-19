// A small buzz when a habit is ticked off. Skipped where unsupported (iPhone Safari has no vibrate)
// and for people who asked their phone for less motion.
export function celebrate(): void {
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { vibrate?: (p: number) => boolean });
  nav?.vibrate?.(15);
}
