import { useState } from 'react';
import { glossary, type GlossaryEntry } from '../content/glossary';
import type { Lesson } from '../content/types';

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const byTerm = new Map(glossary.map((entry) => [entry.term, entry]));

/** One case-insensitive regex per entry, matching whole words only. */
const patterns = new Map(
  glossary.map((entry) => {
    const words = [entry.term, ...(entry.aliases ?? [])].sort((a, b) => b.length - a.length);
    // Word boundaries do not work next to symbols such as "+", so use lookarounds.
    return [entry.term, new RegExp(`(?<![\\w])(${words.map(escapeRegex).join('|')})(?![\\w])`, 'i')];
  }),
);

/** Plain-text parts of a paragraph: markup such as `code` and links never gets a tooltip. */
function plainParts(text: string): string[] {
  // split() with a capture group puts the markup tokens at the odd indexes.
  return text.split(TOKEN).filter((part, index) => index % 2 === 0 && part.length > 0);
}

/** Finds the first matching entry in this text and the exact text that matched. */
export function findTerm(text: string, allowed: ReadonlySet<string>, used: Set<string>) {
  let best: { entry: GlossaryEntry; index: number; match: string } | undefined;
  for (const termName of allowed) {
    if (used.has(termName)) continue;
    const match = patterns.get(termName)!.exec(text);
    if (match && (!best || match.index < best.index)) {
      best = { entry: byTerm.get(termName)!, index: match.index, match: match[0] };
    }
  }
  return best;
}

/**
 * Chooses, for each paragraph, which glossary terms get a tooltip: the first
 * paragraph of the lesson that mentions each term. Pure, so it is safe to call
 * during render.
 */
export function planGlossary(lesson: Lesson): Map<string, Set<string>> {
  const plan = new Map<string, Set<string>>();
  const claimed = new Set<string>();
  lesson.sections.forEach((section, sectionIndex) => {
    section.paragraphs.forEach((paragraph, paragraphIndex) => {
      const parts = plainParts(paragraph);
      for (const entry of glossary) {
        if (claimed.has(entry.term)) continue;
        const regex = patterns.get(entry.term)!;
        if (parts.some((part) => regex.test(part))) {
          claimed.add(entry.term);
          const key = `${sectionIndex}:${paragraphIndex}`;
          const set = plan.get(key) ?? new Set<string>();
          set.add(entry.term);
          plan.set(key, set);
        }
      }
    });
  });
  return plan;
}

export function GlossTerm({ entry, children }: { entry: GlossaryEntry; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={`gloss${open ? ' is-open' : ''}`}
      tabIndex={0}
      role="button"
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setOpen((value) => !value);
        }
        if (event.key === 'Escape') setOpen(false);
      }}
      onBlur={() => setOpen(false)}
    >
      {children}
      <span className="gloss-tip" role="tooltip">
        <strong>{entry.term}</strong> {entry.definition}
      </span>
    </span>
  );
}
