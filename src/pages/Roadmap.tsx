import { lessons, tracks } from '../content';
import type { Track } from '../content/types';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

const capstone = [
  { text: 'Java 21 + Maven project with feature packages and constructor injection.', lesson: 'project-structure' },
  { text: 'CRUD endpoints for orders with validation and RFC 9457 error bodies, described by an OpenAPI contract.', lesson: 'api-styles' },
  { text: 'Postgres schema managed by Flyway, with an index the query plan actually uses.', lesson: 'migrations' },
  { text: 'JPA entities mapped with lazy associations and no N+1, plus one hand-written SQL report.', lesson: 'entity-mapping' },
  { text: 'A transactional checkout with optimistic locking.', lesson: 'transactions' },
  { text: 'JWT-secured admin endpoints, an ownership check on customer data, and a CORS allow-list.', lesson: 'web-security' },
  { text: 'Redis cache-aside for product reads with explicit invalidation, a TTL and stampede protection.', lesson: 'cache-patterns' },
  { text: 'Kafka order-events topic with an idempotent consumer and a dead-letter topic.', lesson: 'messaging-kafka' },
  { text: 'A background worker for invoice PDFs behind a bounded queue, answering 202 Accepted.', lesson: 'message-brokers' },
  { text: 'Product search in Elasticsearch, kept in sync from order and catalog events.', lesson: 'search-engines' },
  { text: 'Rate limiting and a graceful fallback when recommendations are unavailable.', lesson: 'building-for-scale' },
  { text: 'Controller slice tests, Testcontainers integration tests, and a CI pipeline.', lesson: 'mockmvc-slices' },
  { text: 'A GitHub Actions workflow that builds one image, tags it with the commit SHA and gates the deploy.', lesson: 'ci-cd-pipelines' },
  { text: 'Docker image, health probes and graceful shutdown.', lesson: 'docker-deploy' },
  { text: 'Kubernetes manifests with requests, limits, probes and a rolling update.', lesson: 'kubernetes-basics' },
  { text: 'A dashboard for p95 latency and error rate, with an alert on user-facing symptoms.', lesson: 'observability' },
];

function TrackRow({ track, position }: { track: Track; position: number }) {
  const { trackProgress, isComplete } = useProgress();
  const progress = trackProgress(track);
  const ready = track.requires.every((id) => {
    const dependency = tracks.find((candidate) => candidate.id === id);
    return dependency ? trackProgress(dependency).percent === 100 : true;
  });

  return (
    <li className={`roadmap-item accent-${track.accent}`}>
      <div className="roadmap-marker" aria-hidden="true">
        {String(position).padStart(2, '0')}
      </div>
      <div className="roadmap-body">
        <div className="roadmap-head">
          <div>
            <p className="eyebrow">{track.kicker}</p>
            <h2>{track.title}</h2>
          </div>
          <div className="roadmap-status">
            <span className="status-tag">
              {progress.done === progress.total ? 'Complete' : `${progress.percent}%`}
            </span>
            {track.requires.length > 0 ? (
              <span className={`status-tag${ready ? ' is-ready' : ''}`}>
                {ready ? 'Prerequisites met' : 'Builds on previous tracks'}
              </span>
            ) : null}
          </div>
        </div>
        <p className="roadmap-desc">{track.description}</p>
        <div className="progress-bar" aria-hidden="true">
          <span style={{ width: `${progress.percent}%` }} />
        </div>
        <ol className="roadmap-lessons">
          {track.lessons.map((lesson) => (
            <li key={lesson.id}>
              <a href={lessonHref(lesson.id)} className={isComplete(lesson.id) ? 'is-done' : undefined}>
                <span className="roadmap-check" aria-hidden="true">
                  {isComplete(lesson.id) ? '✓' : '·'}
                </span>
                <span>{lesson.title}</span>
                <span className="roadmap-minutes">{lesson.minutes}m</span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}

export function Roadmap() {
  const { completedCount, reset } = useProgress();

  return (
    <div className="roadmap">
      <header className="roadmap-header">
        <p className="eyebrow">The full path</p>
        <h1>Roadmap</h1>
        <p className="hero-lede">
          Seven tracks in dependency order, ending in one buildable service. {completedCount} of{' '}
          {lessons.length} lessons complete. Each lesson takes 18–32 minutes; the whole path is
          roughly a month of evenings.
        </p>
        {completedCount > 0 ? (
          <div className="roadmap-tools">
            <button
              type="button"
              className="reset-link"
              onClick={() => {
                if (window.confirm('Reset all saved progress in this browser?')) reset();
              }}
            >
              Reset all progress
            </button>
          </div>
        ) : null}
      </header>

      <ol className="roadmap-list">
        {tracks.map((track, index) => (
          <TrackRow track={track} position={index + 1} key={track.id} />
        ))}
      </ol>

      <section className="capstone" aria-labelledby="capstone-title">
        <div className="capstone-intro">
          <p className="eyebrow">Capstone</p>
          <h2 id="capstone-title">Build an order-management backend</h2>
          <p>
            One service that exercises every track. Start after Spring Boot and data, and add
            production concerns as you learn them. {capstone.length} requirements, each linked to the lesson
            that explains it.
          </p>
          <p className="capstone-note">
            Definition of done: another engineer can clone the repo, run{' '}
            <code className="inline-code">docker compose up</code>, hit the API, and read the README
            without asking you a question.
          </p>
        </div>
        <ol className="capstone-list">
          {capstone.map((item, index) => (
            <li key={item.text}>
              <span className="capstone-number">{String(index + 1).padStart(2, '0')}</span>
              <span>{item.text}</span>
              <a className="capstone-link" href={lessonHref(item.lesson)}>
                lesson
              </a>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
