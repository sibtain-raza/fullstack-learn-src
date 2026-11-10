import { tracks } from '../content';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function Sidebar({ currentId }: { currentId: string }) {
  const { isComplete, trackProgress } = useProgress();

  return (
    <aside className="sidebar" aria-label="Curriculum">
      <div className="sidebar-inner">
        <div className="sidebar-top">
          <a className="sidebar-home" href="#/">
            ← Overview
          </a>
          <span className="sidebar-label">Curriculum</span>
        </div>

        {tracks.map((track) => {
          const progress = trackProgress(track);
          return (
            <div className={`sidebar-track accent-${track.accent}`} key={track.id}>
              <div className="sidebar-track-head">
                <span className="sidebar-track-title">{track.title}</span>
                <span className="sidebar-track-meta">
                  {progress.done}/{progress.total}
                </span>
              </div>
              <ol className="sidebar-lessons">
                {track.lessons.map((lesson) => {
                  const done = isComplete(lesson.id);
                  const current = lesson.id === currentId;
                  return (
                    <li key={lesson.id}>
                      <a
                        href={lessonHref(lesson.id)}
                        className={`sidebar-lesson${current ? ' is-current' : ''}${
                          done ? ' is-done' : ''
                        }`}
                        aria-current={current ? 'page' : undefined}
                      >
                        <span className="sidebar-dot" aria-hidden="true">
                          {done ? '✓' : ''}
                        </span>
                        <span>{lesson.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
