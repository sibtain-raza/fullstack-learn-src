import type { BuildTask } from '../content/types';
import { useProgress } from '../lib/progress';
import { RichText } from '../lib/RichText';

/** The body of the build side panel: what to build, steps to tick, and the box that says it is done. */
export function BuildChecklist({ lessonId, task }: { lessonId: string; task: BuildTask }) {
  const { isBuildDone, toggleBuild, isBuildStepDone, toggleBuildStep } = useProgress();
  const ticked = task.steps.filter((_, index) => isBuildStepDone(lessonId, index)).length;

  return (
    <>
      <p className="build-brief">
        <RichText text={task.brief} />
      </p>
      <p className="build-count">
        {ticked}/{task.steps.length} steps ticked
      </p>
      <ol className="build-steps">
        {task.steps.map((step, index) => (
          <li key={step}>
            <label>
              <input
                type="checkbox"
                checked={isBuildStepDone(lessonId, index)}
                onChange={() => toggleBuildStep(lessonId, index)}
              />
              <span>
                <RichText text={step} />
              </span>
            </label>
          </li>
        ))}
      </ol>
      <p className="build-check">
        <strong>You are done when: </strong>
        <RichText text={task.check} />
      </p>
      <label className="build-done">
        <input type="checkbox" checked={isBuildDone(lessonId)} onChange={() => toggleBuild(lessonId)} />
        <span>I built it and it works</span>
      </label>
    </>
  );
}
