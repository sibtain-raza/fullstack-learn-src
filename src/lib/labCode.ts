/**
 * The completion code a lab prints when its tests pass: the first six hex digits of
 * SHA-256("jvm-path-lab:" + lesson id). The `lab` script in jvm-path-labs computes the same value.
 * It is an honesty check, not a lock.
 */
export async function labCode(lessonId: string): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const bytes = new TextEncoder().encode(`jvm-path-lab:${lessonId}`);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return [...digest.slice(0, 3)].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export const cleanCode = (text: string) => text.replace(/[^0-9a-f]/gi, '').toUpperCase();
