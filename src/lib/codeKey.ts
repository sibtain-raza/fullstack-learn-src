/** A short, stable key for a code block, so an explanation follows the code wherever the block appears. */
export function codeKey(code: string): string {
  const text = code.replace(/\r\n/g, '\n').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}
