import { Fragment, type ReactNode } from 'react';
import { GlossTerm, findTerm } from './glossary';

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

/** Renders the small inline markup used by the lesson content: **bold**, `code`, [label](href). */
export function RichText({
  text,
  glossary,
}: {
  text: string;
  /** Glossary terms that should get a tooltip in this text (first match of each). */
  glossary?: ReadonlySet<string>;
}): ReactNode {
  const parts = text.split(TOKEN);
  const used = new Set<string>();

  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong className="hl" key={index}>
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code className="inline-code" key={index}>
              {part.slice(1, -1)}
            </code>
          );
        }
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (link) {
          return (
            <a key={index} href={link[2]} {...(/^https?:/.test(link[2]) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
              {link[1]}
            </a>
          );
        }
        if (glossary && glossary.size > 0) return <Fragment key={index}>{withGlossary(part, glossary, used)}</Fragment>;
        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}

/** Splits plain text around the first match of each allowed glossary term. */
function withGlossary(text: string, allowed: ReadonlySet<string>, used: Set<string>): ReactNode[] {
  const nodes: ReactNode[] = [];
  let rest = text;
  let key = 0;
  for (;;) {
    const found = findTerm(rest, allowed, used);
    if (!found) break;
    used.add(found.entry.term);
    if (found.index > 0) nodes.push(rest.slice(0, found.index));
    nodes.push(
      <GlossTerm entry={found.entry} key={key++}>
        {found.match}
      </GlossTerm>,
    );
    rest = rest.slice(found.index + found.match.length);
  }
  if (rest) nodes.push(rest);
  return nodes;
}
