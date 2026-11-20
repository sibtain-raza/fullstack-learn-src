import { useState } from 'react';
import { findLesson } from '../content';
import {
  primerCoverage,
  roadmapCoverage,
  type CoverageGroup,
  type CoverageTopic,
} from '../content/coverage';
import { marketRoadmapCoverage } from '../content/marketCoverage';
import { usePath } from '../lib/path';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

type Source = 'roadmap' | 'primer';

const SOURCES: Record<Source, { label: string; url: string; groups: CoverageGroup[] }> = {
  roadmap: {
    label: 'roadmap.sh/backend',
    url: 'https://roadmap.sh/backend',
    groups: roadmapCoverage,
  },
  primer: {
    label: 'System design primer',
    url: 'https://github.com/donnemartin/system-design-primer',
    groups: primerCoverage,
  },
};

function topicState(topic: CoverageTopic, isComplete: (id: string) => boolean) {
  if (topic.lessons.length === 0) return 'gap' as const;
  return topic.lessons.every(isComplete) ? ('done' as const) : ('open' as const);
}

export function CoveragePage() {
  const { isComplete } = useProgress();
  const { path } = usePath();
  const [chosen, setSource] = useState<Source>('roadmap');
  // The Marketplace path is mapped to roadmap.sh/backend only; the primer is mapped to the Backend path.
  const market = path === 'market';
  const source: Source = market ? 'roadmap' : chosen;
  const base = SOURCES[source];
  const { label, url } = base;
  const groups = market ? marketRoadmapCoverage : base.groups;

  const all = groups.flatMap((group) => group.topics);
  const covered = all.filter((topic) => topic.lessons.length > 0).length;
  const done = all.filter((topic) => topicState(topic, isComplete) === 'done').length;

  return (
    <div className="coverage-page">
      <header className="lesson-header">
        <p className="eyebrow">Alignment</p>
        <h1 className="lesson-title">Topic coverage</h1>
        <p className="lesson-summary">
          {market
            ? 'Every section of the backend roadmap, mapped to the Marketplace lesson that teaches it, with the gaps shown plainly. '
            : 'Every topic from two reference curricula, mapped to the lesson that teaches it. '}
          Open a lesson from any row; a topic turns green when all of its lessons are complete.
        </p>
        {market ? null : (
        <div className="coverage-tabs" role="tablist" aria-label="Reference curriculum">
          {(Object.keys(SOURCES) as Source[]).map((key) => (
            <button
              type="button"
              role="tab"
              key={key}
              aria-selected={source === key}
              className={`coverage-tab${source === key ? ' is-active' : ''}`}
              onClick={() => setSource(key)}
            >
              {SOURCES[key].label}
            </button>
          ))}
        </div>
        )}
        <p className="coverage-summary">
          <a href={url} target="_blank" rel="noreferrer">
            {label}
          </a>
          : {covered} of {all.length} topics have a lesson, {done} finished by you.
        </p>
      </header>

      {groups.map((group) => {
        const groupDone = group.topics.filter((t) => topicState(t, isComplete) === 'done').length;
        return (
          <section className="coverage-group" key={group.title}>
            <div className="coverage-group-head">
              <h2>{group.title}</h2>
              <span className="coverage-count">
                {groupDone}/{group.topics.length}
              </span>
            </div>
            <ul className="coverage-list">
              {group.topics.map((topic) => {
                const state = topicState(topic, isComplete);
                return (
                  <li className={`coverage-row is-${state}`} key={topic.topic}>
                    <span className="coverage-mark" aria-hidden="true">
                      {state === 'done' ? '✓' : state === 'gap' ? '–' : ''}
                    </span>
                    <div className="coverage-body">
                      <span className="coverage-topic">{topic.topic}</span>
                      {topic.lessons.length > 0 ? (
                        <span className="coverage-lessons">
                          {topic.lessons.map((id) => {
                            const found = findLesson(id);
                            return found ? (
                              <a
                                key={id}
                                className={`coverage-chip${isComplete(id) ? ' is-done' : ''}`}
                                href={lessonHref(id)}
                              >
                                {found.lesson.title}
                              </a>
                            ) : null;
                          })}
                        </span>
                      ) : (
                        <span className="coverage-gap">Not covered</span>
                      )}
                      {topic.note ? <span className="coverage-note">{topic.note}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
