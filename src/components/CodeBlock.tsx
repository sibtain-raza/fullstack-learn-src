import { useState } from 'react';
import type { CodeSample } from '../content/types';
import { useLessonFiles } from '../lib/lessonCode';
import { canRunInBrowser, isTestFile } from '../lib/pythonFiles';
import { runPython } from '../lib/pythonRunner';

export function CodeBlock({ sample }: { sample: CodeSample }) {
  const [copied, setCopied] = useState(false);
  const lessonFiles = useLessonFiles();
  const [run, setRun] = useState<{ state: 'idle' | 'busy' | 'ok' | 'fail'; text: string }>({ state: 'idle', text: '' });

  // Run next to the other files of the lesson, with this sample's own text taking precedence.
  const file = sample.lang === 'python' ? sample.file : undefined;
  const files = file ? { ...lessonFiles, [file]: sample.code } : {};
  const runnable = Boolean(file?.endsWith('.py') && canRunInBrowser(file, files));

  async function execute() {
    if (!file || run.state === 'busy') return;
    setRun({ state: 'busy', text: 'Starting…' });
    try {
      const result = await runPython(file, files, (text) => setRun({ state: 'busy', text }));
      setRun({ state: result.ok ? 'ok' : 'fail', text: result.output || (result.ok ? '(finished with no output)' : '(failed with no output)') });
    } catch (error) {
      setRun({ state: 'fail', text: error instanceof Error ? error.message : 'Something went wrong.' });
    }
  }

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
        <span className="code-file">{sample.file ?? 'example'}</span>
        <div className="code-actions">
          <span className="code-lang">{sample.lang}</span>
          {runnable ? (
            <button type="button" className="copy-btn run-btn" onClick={() => void execute()} disabled={run.state === 'busy'}>
              {run.state === 'busy' ? 'Running…' : isTestFile(file!) ? '▶ Run tests' : '▶ Run'}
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
      {run.state !== 'idle' ? (
        <div className={`code-output is-${run.state}`} role="status" aria-live="polite">
          <div className="code-output-head">
            <span>{run.state === 'busy' ? run.text : run.state === 'ok' ? 'Finished' : 'Did not finish'}</span>
            {run.state !== 'busy' ? (
              <button type="button" className="copy-btn" onClick={() => setRun({ state: 'idle', text: '' })}>
                Clear
              </button>
            ) : null}
          </div>
          {run.state !== 'busy' ? <pre>{run.text}</pre> : null}
        </div>
      ) : null}
    </div>
  );
}
