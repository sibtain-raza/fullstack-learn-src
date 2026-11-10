import type { RecallCard } from '../content/types';
import { RichText } from '../lib/RichText';
import { SelfGraded } from './SelfGraded';

/** Free-recall prompts for one lesson. Harder than multiple choice, and they stick better. */
export function RecallCards({ lessonId, cards }: { lessonId: string; cards: RecallCard[] }) {
  return (
    <section className="quiz" aria-labelledby="recall-heading">
      <div className="quiz-head">
        <div>
          <p className="eyebrow">From memory</p>
          <h2 id="recall-heading">Explain it yourself</h2>
        </div>
        <span className="quiz-score">{cards.length} cards</span>
      </div>
      <p className="quiz-hint">
        No options to pick from. Answer first, then compare. Each card joins your daily review.
      </p>
      {cards.map((card, index) => (
        <SelfGraded
          key={card.prompt}
          reviewKey={`${lessonId}:r${index}`}
          label="Recall"
          prompt={<RichText text={card.prompt} />}
          answer={<RichText text={card.answer} />}
        />
      ))}
    </section>
  );
}
