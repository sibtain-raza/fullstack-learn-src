import { useState } from 'react';
import type { CodeSample } from '../content/types';
import { javaRuns } from '../content/javaRuns';
import { pythonRuns } from '../content/pythonRuns';
import { useLessonCode } from '../lib/lessonCode';
import { isTestFile } from '../lib/pythonFiles';
import { RecordedOutput } from './RecordedOutput';

export function CodeBlock({ sample }: { sample: CodeSample }) {
  const [copied, setCopied] = useState(false);
  const lesson = useLessonCode();
  const file = sample.file;
  // Java and Python do not run in the page. Run shows the output recorded from a real run when the lesson was built.
  const java = sample.lang === 'java' && file === 'Demo.java' && lesson ? javaRuns[lesson.lessonId] : undefined;
  const python = sample.lang === 'python' && file?.endsWith('.py') && lesson ? pythonRuns[`${lesson.lessonId}/${file}`] : undefined;
  const recorded = java
    ? { output: java.output, heading: `Output · recorded from a real run on Java ${java.java}`, command: java.command, note: 'To change it and run it yourself:' }
    : python
      ? {
          output: python.output,
          heading: `Output · recorded from a real run on Python ${python.python}`,
          command: python.command,
          note: python.volatile ? 'Numbers that depend on chance or timing will differ when you run it. To change it and run it yourself:' : 'To change it and run it yourself:',
        }
      : undefined;
  const [replay, setReplay] = useState(0);

  async function copy() {
    try {
      await navigator.clipboard.writeText(sample.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-file">{file ?? 'example'}</span>
        <div className="code-actions">
          <span className="code-lang">{sample.lang}</span>
          {recorded ? (
            <button type="button" className="copy-btn run-btn" onClick={() => setReplay(replay + 1)}>
              {replay > 0 ? '↺ Run again' : python && isTestFile(file!) ? '▶ Run tests' : '▶ Run'}
            </button>
          ) : null}
          <button type="button" className="copy-btn" onClick={copy} aria-label="Copy code">
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <pre className="code-body">
        <code>{sample.code}</code>
      </pre>
      {recorded && replay > 0 ? <RecordedOutput key={replay} run={recorded} onClear={() => setReplay(0)} /> : null}
    </div>
  );
}
