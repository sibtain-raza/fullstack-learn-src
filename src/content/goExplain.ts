import { codeKey } from '../lib/codeKey';
import { goExplanationList } from './goExplainData';

/** One thing in a code block worth understanding: the piece of code, and why it is used. */
export interface GoPoint {
  /** The exact text from the code block, kept short. */
  snippet: string;
  /** Plain English: why this is used here. */
  why: string;
  /** The id of a topic in the Go guide that explains the idea in general. */
  guide?: string;
}

export interface GoExplanation {
  /** The code block this belongs to, matched by its content key (see scripts/go-blocks.mjs). */
  key: string;
  /** The first line of the code, only to make this file readable. */
  starts: string;
  points: GoPoint[];
}

/** Explanations by the content key of the code block. */
export const goExplanations: Record<string, GoExplanation> = Object.fromEntries(
  goExplanationList.map((item) => [item.key, item]),
);

/** The explanation for a block of Go code, if one has been written. */
export function explanationFor(code: string): GoExplanation | undefined {
  return goExplanations[codeKey(code)];
}

/** The phases whose Go code has explanations so far. More phases are added over time. */
export const GO_EXPLAINED_TRACKS = [
  'mk-kickoff',
  'mk-identity',
  'mk-catalog',
  'mk-search',
  'mk-orders',
  'mk-payments',
  'mk-events',
  'mk-realtime',
  'mk-scale',
  'mk-services',
  'mk-observe',
  'mk-ship',
];

/** Every Go code block of a lesson, in reading order: section samples, then exercise starters and solutions. */
export function goBlocksOf(lesson: {
  sections: { code?: { lang: string; file?: string; code: string }[] }[];
  exercises?: { starter?: { lang: string; file?: string; code: string }; solution: { lang: string; file?: string; code: string }[] }[];
}) {
  const blocks = [
    ...lesson.sections.flatMap((section) => section.code ?? []),
    ...(lesson.exercises ?? []).flatMap((exercise) => [...(exercise.starter ? [exercise.starter] : []), ...exercise.solution]),
  ];
  return blocks.filter((sample) => sample.lang === 'go');
}
