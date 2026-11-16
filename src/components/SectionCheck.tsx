import { useState } from 'react';
import type { RecallCard } from '../content/types';
import { RichText } from '../lib/RichText';
import { SelfGraded } from './SelfGraded';

/**
 * The pause between sections in focus mode: recall something before reading on. A lesson recall card is used
 * when one exists (it joins the daily review); otherwise a say-it-in-your-own-words prompt. Skippable.
 */
export function SectionCheck({
  lessonId,
  heading,
  card,
  cardIndex,
  noCheck,
  canBack,
  isLast,
  onBack,
  onNext,
}: {
  lessonId: string;
  heading: string;
  card?: RecallCard;
  cardIndex: number;
  noCheck?: boolean;
  canBack: boolean;
  isLast: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const [ready, setReady] = useState(Boolean(noCheck));
  const [said, setSaid] = useState(false);

  return (
    <div className="focus-check">
      {noCheck ? null : card ? (
        <SelfGraded
          reviewKey={`${lessonId}:r${cardIndex}`}
          label="Quick check"
          prompt={<RichText text={card.prompt} />}
          answer={<RichText text={card.answer} />}
          onGraded={() => setReady(true)}
        />
      ) : (
        <div className="quiz-question recall-card">
          <span className="quiz-kind">Quick check</span>
          <p className="quiz-prompt">
            <span>
              In one sentence, out loud or in your head: what was “{heading}” about? Say it before you read on.
            </span>
          </p>
          <div className="exercise-actions">
            <button
              type="button"
              className="btn btn-ghost btn-small"
              aria-pressed={said}
              onClick={() => {
                setSaid(true);
                setReady(true);
              }}
            >
              {said ? '✓ Said it' : 'I said it in my own words'}
            </button>
          </div>
        </div>
      )}

      <div className="focus-nav">
        {canBack ? (
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            ← Back
          </button>
        ) : (
          <span />
        )}
        <div className="focus-nav-next">
          {ready ? null : (
            <button type="button" className="btn btn-ghost btn-small" onClick={onNext}>
              Skip the check
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={!ready} onClick={onNext}>
            {isLast ? 'Finish reading →' : 'Continue →'}
          </button>
        </div>
      </div>
    </div>
  );
}
