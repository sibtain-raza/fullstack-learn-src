import { Fragment, type CSSProperties } from 'react';
import { RoadmapFlow } from '../components/RoadmapFlow';
import { pathProjects } from '../content/projects';
import type { Track } from '../content/types';
import { useProgress } from '../lib/progress';
import { useCollapse } from '../lib/collapse';
import { usePath } from '../lib/path';
import { lessonHref } from '../lib/router';

const capstone = [
  { text: 'Java 17 + Maven project with feature packages and constructor injection.', lesson: 'project-structure' },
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

/** A shorter route through the AI path for someone aiming at an application-layer job. The rest adds depth. */
const AI_JOB_FIRST_ROUTE = ['aip-python', 'aip-apps', 'aip-eval', 'aip-serve', 'aip-career'];

interface TrackRowProps {
  track: Track;
  status: '' | 'is-done' | 'is-current';
  position: number;
  open: boolean;
  onToggle: () => void;
}

function TrackRow({ track, status, position, open, onToggle }: TrackRowProps) {
  const { trackProgress, isComplete, isLabDone } = useProgress();
  const { tracks } = usePath();
  const progress = trackProgress(track);
  const ready = track.requires.every((id) => {
    const dependency = tracks.find((candidate) => candidate.id === id);
    return dependency ? trackProgress(dependency).percent === 100 : true;
  });

  return (
    <li id={`track-${track.id}`} className={`roadmap-item accent-${track.accent} ${status}`} style={{ '--i': Math.min(position, 8) } as CSSProperties}>
      <div className="roadmap-marker" aria-hidden="true">
        {String(position).padStart(2, '0')}
      </div>
      <div className="roadmap-body">
        <div className="roadmap-head">
          <div>
            <p className="eyebrow">{track.kicker}</p>
            <h2>
              <button
                type="button"
                className="roadmap-toggle"
                aria-expanded={open}
                aria-controls={`roadmap-${track.id}`}
                onClick={onToggle}
              >
                <span className="collapse-chevron" aria-hidden="true">
                  {open ? '▾' : '▸'}
                </span>
                {track.title}
              </button>
            </h2>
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
        <div className="progress-bar" aria-hidden="true">
          <span style={{ width: `${progress.percent}%` }} />
        </div>
        <div id={`roadmap-${track.id}`} hidden={!open}>
        <p className="roadmap-desc">{track.description}</p>
        <ol className="roadmap-lessons">
          {track.lessons.map((lesson) => (
            <li key={lesson.id}>
              <a href={lessonHref(lesson.id)} className={isComplete(lesson.id) ? 'is-done' : undefined}>
                <span className="roadmap-check" aria-hidden="true">
                  {isComplete(lesson.id) ? '✓' : ''}
                </span>
                <span className="sr-only">{isComplete(lesson.id) ? 'Completed: ' : 'Not completed: '}</span>
                <span>
                  {lesson.title}
                  {isLabDone(lesson.id) ? <span className="roadmap-lab">lab ✓</span> : null}
                </span>
                <span className="roadmap-minutes">{lesson.minutes}m</span>
              </a>
            </li>
          ))}
        </ol>
        </div>
      </div>
    </li>
  );
}

export function Roadmap() {
  const { completedCount, reset, isStepDone, state, trackProgress } = useProgress();
  const { path, tracks, planned, lessons, minutes } = usePath();
  const labsPassed = lessons.filter((lesson) => state.labs[lesson.id]).length;
  const hours = Math.round(minutes / 60);
  const collapse = useCollapse('jvm-path:roadmap-tracks');
  const trackIds = tracks.map((track) => track.id);
  const firstOpen = tracks.find((track) => trackProgress(track).percent < 100)?.id;
  const statusOf = (track: Track): '' | 'is-done' | 'is-current' =>
    trackProgress(track).percent >= 100 ? 'is-done' : track.id === firstOpen ? 'is-current' : '';

  function jumpTo(trackId: string) {
    if (!collapse.isOpen(trackId)) collapse.toggle(trackId);
    window.setTimeout(() => document.getElementById(`track-${trackId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  return (
    <div className="roadmap">
      <header className="roadmap-header">
        <p className="eyebrow">The full path</p>
        <h1>Roadmap</h1>
        <p className="hero-lede">
          {tracks.length} tracks in dependency order, with projects to build along the way. {completedCount} of{' '}
          {lessons.length} lessons complete, {labsPassed} {labsPassed === 1 ? 'lab' : 'labs'} passed. Reading and practice together come to
          about {hours} hours, plus the projects.
        </p>
        <div className="roadmap-tools">
          <button type="button" className="collapse-all" onClick={() => collapse.setAll(trackIds, false)}>
            Collapse all
          </button>
          <button type="button" className="collapse-all" onClick={() => collapse.setAll(trackIds, true)}>
            Expand all
          </button>
        </div>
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

      <RoadmapFlow
        tracks={tracks}
        percentOf={(track) => trackProgress(track).percent}
        projectsOf={(trackId) =>
          pathProjects(path)
            .filter((project) => project.afterTrack === trackId)
            .map((project) => ({
              id: project.id,
              label: `P${project.kicker.replace(/\D/g, '')}`,
              title: project.title,
              done: project.steps.filter((_, step) => isStepDone(project.id, step)).length,
              total: project.steps.length,
            }))
        }
        route={path === 'ai' ? AI_JOB_FIRST_ROUTE : undefined}
        onSelect={jumpTo}
      />

      <ol className="roadmap-list">
        {tracks.map((track, index) => (
          <Fragment key={track.id}>
            <TrackRow
              track={track}
              status={statusOf(track)}
              position={index + 1}
              open={collapse.isOpen(track.id)}
              onToggle={() => collapse.toggle(track.id)}
            />
            {pathProjects(path)
              .filter((project) => project.afterTrack === track.id)
              .map((project) => {
                const done = project.steps.filter((_, step) => isStepDone(project.id, step)).length;
                return (
                  <li className="roadmap-milestone" key={project.id}>
                    <a href={`#/project/${project.id}`}>
                      <strong>
                        Build now · {project.kicker}: {project.title}
                      </strong>
                      <span>
                        about {project.hours} h · {done}/{project.steps.length} steps done · do this before the next
                        track
                      </span>
                    </a>
                  </li>
                );
              })}
          </Fragment>
        ))}
      </ol>

      {planned.length > 0 ? (
        <section className="planned-tracks" aria-labelledby="planned-title">
          <h2 id="planned-title">Coming next</h2>
          <p>These tracks are planned and being written, in this order.</p>
          <ul>
            {planned.map((track) => (
              <li key={track.id}>
                <p className="planned-kicker">{track.kicker}</p>
                <strong>{track.title}</strong>
                <p>{track.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {path === 'backend' ? (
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
      ) : null}
    </div>
  );
}
