import { useEffect } from 'react';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { findLesson } from '../content';
import { findProject, pathProjects, type Project } from '../content/projects';
import { usePath } from '../lib/path';
import { RichText } from '../lib/RichText';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';
import { CodeBlock } from '../components/CodeBlock';

function useProjectStats() {
  const { isStepDone } = useProgress();
  return (project: Project) => {
    const done = project.steps.filter((_, index) => isStepDone(project.id, index)).length;
    return { done, total: project.steps.length, percent: Math.round((done / project.steps.length) * 100) };
  };
}

export function ProjectsPage() {
  const stats = useProjectStats();
  const { path, info } = usePath();

  return (
    <div className="study-page">
      <header className="lesson-header">
        <p className="eyebrow">Build it</p>
        <h1 className="lesson-title">Projects</h1>
        <p className="lesson-summary">{info.projectsIntro}</p>
      </header>

      <div className="project-list">
        {pathProjects(path).map((project) => {
          const { done, total, percent } = stats(project);
          const parent = project.after ? findProject(project.after) : undefined;
          return (
            <a className="project-card" href={`#/project/${project.id}`} key={project.id}>
              <p className="eyebrow">
                {project.kicker} · about {project.hours} h
              </p>
              <h2>{project.title}</h2>
              <p>{project.summary}</p>
              {parent ? <p className="project-after">Builds on: {parent.title}</p> : null}
              <div className="project-bar" aria-hidden="true">
                <span style={{ width: `${percent}%` }} />
              </div>
              <p className="project-count">
                {done}/{total} steps done
              </p>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function ProjectPage({ id }: { id: string }) {
  const project = findProject(id);
  const { isStepDone, toggleStep } = useProgress();
  const stats = useProjectStats();
  const { path, setPath } = usePath();
  const projectPath = project?.path;

  useEffect(() => {
    if (projectPath && projectPath !== path) setPath(projectPath);
  }, [projectPath, path, setPath]);

  if (!project) {
    return (
      <div className="notfound">
        <p className="eyebrow">404</p>
        <h1>That project does not exist</h1>
        <a className="btn btn-primary" href="#/projects">
          See all projects
        </a>
      </div>
    );
  }

  const { done, total } = stats(project);
  const parent = project.after ? findProject(project.after) : undefined;
  const nextIndex = project.steps.findIndex((_, index) => !isStepDone(project.id, index));

  return (
    <div className="study-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <a href="#/projects">Projects</a>
        <span aria-hidden="true">/</span>
        <span>{project.kicker}</span>
      </nav>
      <header className="lesson-header">
        <p className="eyebrow">
          {project.kicker} · about {project.hours} h · {done}/{total} steps
        </p>
        <h1 className="lesson-title">{project.title}</h1>
        <p className="lesson-summary">{project.summary}</p>
        {parent ? (
          <p className="project-after">
            Builds on <a href={`#/project/${parent.id}`}>{parent.title}</a>. Keep working in the same
            codebase.
          </p>
        ) : null}
      </header>

      <section className="objectives" aria-labelledby="outcomes-title">
        <h2 id="outcomes-title">You will be able to</h2>
        <ul>
          {project.outcomes.map((outcome) => (
            <li key={outcome}>{outcome}</li>
          ))}
        </ul>
      </section>

      <ol className="project-steps">
        {project.steps.map((step, index) => {
          const complete = isStepDone(project.id, index);
          return (
            <li
              className={`project-step${complete ? ' is-done' : ''}${index === nextIndex ? ' is-next' : ''}`}
              key={step.title}
            >
              {step.phase && step.phase !== project.steps[index - 1]?.phase ? (
                <p className="project-phase">{step.phase}</p>
              ) : null}
              <div className="project-step-head">
                <span className="exercise-number">{String(index + 1).padStart(2, '0')}</span>
                <h2>{step.title}</h2>
                {index === nextIndex ? <span className="pill">Next up</span> : null}
              </div>
              <p>
                <RichText text={step.body} />
              </p>
              {step.sample ? <CodeBlock sample={step.sample} /> : null}
              <p className="project-label">Read first</p>
              <ul className="project-lessons">
                {step.lessons.map((lessonId) => {
                  const found = findLesson(lessonId);
                  return found ? (
                    <li key={lessonId}>
                      <a href={lessonHref(lessonId)}>{found.lesson.title}</a>
                    </li>
                  ) : null;
                })}
              </ul>
              <p className="project-label">Done when</p>
              <ul className="project-done">
                {step.doneWhen.map((item) => (
                  <li key={item}>
                    <RichText text={item} />
                  </li>
                ))}
              </ul>
              <CheckboxInput
                label="Every “done when” is true"
                value={complete}
                onChange={() => toggleStep(project.id, index)}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
