import { lessonTrack, searchLessons } from '../content';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function SearchPage({ query }: { query: string }) {
  const { path } = usePath();
  const results = searchLessons(query, path);
  const { isComplete } = useProgress();

  return (
    <div className="search-page">
      <header className="search-header">
        <p className="eyebrow">Search</p>
        <h1>{query ? `Results for “${query}”` : 'Search the curriculum'}</h1>
        <p className="hero-lede">
          {query
            ? `${results.length} lesson${results.length === 1 ? '' : 's'} matched.`
            : 'Use the search box in the header to look across every lesson.'}
        </p>
      </header>

      {query && results.length === 0 ? (
        <div className="empty-state">
          <p>Nothing matched that term. {path === 'frontend' ? 'Try “closure”, “hook”, “CSS”, “XSS”.' : path === 'ai' ? 'Try “gradient”, “attention”, “RAG”, “LoRA”.' : path === 'market' ? 'Try “checkout”, “idempotency”, “outbox”, “goroutine”.' : path === 'go' ? 'Try “slice”, “interface”, “channel”, “context”.' : 'Try “transaction”, “Kafka”, “index” or “JWT”.'}</p>
          <a className="btn btn-ghost" href="#/roadmap">
            Browse the roadmap
          </a>
        </div>
      ) : null}

      <ul className="result-list">
        {results.map((lesson) => {
          const track = lessonTrack(lesson.id);
          return (
            <li key={lesson.id}>
              <a className="result" href={lessonHref(lesson.id)}>
                <div className="result-head">
                  <span className={`result-track accent-${track?.accent ?? 'amber'}`}>
                    {track?.title ?? 'Lesson'}
                  </span>
                  <span className="result-meta">
                    {lesson.minutes} min · {lesson.level}
                    {isComplete(lesson.id) ? ' · ✓ complete' : ''}
                  </span>
                </div>
                <h2>{lesson.title}</h2>
                <p>{lesson.summary}</p>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
