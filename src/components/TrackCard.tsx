import type { Track } from '../content/types';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function TrackCard({ track }: { track: Track }) {
  const { trackProgress, isComplete } = useProgress();
  const progress = trackProgress(track);
  const firstIncomplete = track.lessons.find((lesson) => !isComplete(lesson.id));

  return (
    <article className={`track-card accent-${track.accent}`}>
      <div className="track-card-top">
        <span className="track-kicker">{track.kicker}</span>
        <span className="track-count">
          {track.lessons.length} lessons · {track.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0)} min
        </span>
      </div>
      <h3>{track.title}</h3>
      <p className="track-desc">{track.description}</p>
      <div className="progress-bar" aria-hidden="true">
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="track-card-foot">
        <span className="track-progress-label">
          {progress.done}/{progress.total} complete
        </span>
        <a className="track-open" href={lessonHref((firstIncomplete ?? track.lessons[0]).id)}>
          {progress.done === 0 ? 'Start track' : progress.done === progress.total ? 'Review' : 'Continue'}
          <span aria-hidden="true"> →</span>
        </a>
      </div>
    </article>
  );
}
