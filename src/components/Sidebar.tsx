import { lessonPath, pathTracks } from '../content';
import { useProgress } from '../lib/progress';
import { useCollapse } from '../lib/collapse';
import { lessonHref } from '../lib/router';

interface SidebarProps {
  currentId: string;
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ currentId, collapsed, onToggle }: SidebarProps) {
  const { isComplete, trackProgress } = useProgress();
  const groups = useCollapse('jvm-path:sidebar-groups');
  const tracks = pathTracks(lessonPath(currentId) ?? 'backend');

  if (collapsed) {
    return (
      <aside className="sidebar is-collapsed" aria-label="Curriculum">
        <button
          type="button"
          className="sidebar-toggle"
          onClick={onToggle}
          aria-expanded={false}
          aria-label="Show curriculum sidebar"
          title="Show curriculum"
        >
          »
        </button>
      </aside>
    );
  }

  return (
    <aside className="sidebar" aria-label="Curriculum">
      <div className="sidebar-inner">
        <div className="sidebar-top">
          <a className="sidebar-home" href="#/">
            ← Overview
          </a>
          <span className="sidebar-label">Curriculum</span>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={onToggle}
            aria-expanded={true}
            aria-label="Hide curriculum sidebar"
            title="Hide curriculum"
          >
            «
          </button>
        </div>

        {tracks.map((track) => {
          const progress = trackProgress(track);
          // Only the track being read starts open; the visitor's own choice wins after that.
          const holdsCurrent = track.lessons.some((lesson) => lesson.id === currentId);
          const open = groups.isOpen(track.id, holdsCurrent);
          const listId = `sidebar-track-${track.id}`;
          return (
            <div className={`sidebar-track accent-${track.accent}`} key={track.id}>
              <button
                type="button"
                className="sidebar-track-head"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => groups.toggle(track.id, holdsCurrent)}
              >
                <span className="collapse-chevron" aria-hidden="true">
                  {open ? '▾' : '▸'}
                </span>
                <span className="sidebar-track-title">{track.title}</span>
                <span className="sidebar-track-meta">
                  {progress.done}/{progress.total}
                </span>
              </button>
              <ol className="sidebar-lessons" id={listId} hidden={!open}>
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
                        <span className="sr-only">{done ? 'Completed: ' : 'Not completed: '}</span>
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
