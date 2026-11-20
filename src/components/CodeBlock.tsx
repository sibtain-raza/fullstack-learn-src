import { useState, type KeyboardEvent } from 'react';
import type { CodeSample } from '../content/types';
import { javaRuns } from '../content/javaRuns';
import { useLessonCode } from '../lib/lessonCode';
import { canRunInBrowser, isTestFile } from '../lib/pythonFiles';
import { runPython } from '../lib/pythonRunner';
import { explanationFor } from '../content/goExplain';
import { codeKey } from '../lib/codeKey';
import { openGoPanel } from '../lib/goPanel';
import { RecordedOutput } from './RecordedOutput';

export function CodeBlock({ sample }: { sample: CodeSample }) {
  const [copied, setCopied] = useState(false);
  const lesson = useLessonCode();
  const [run, setRun] = useState<{ state: 'idle' | 'busy' | 'ok' | 'fail'; text: string }>({ state: 'idle', text: '' });
  const [editing, setEditing] = useState(false);
  const [leaveOnTab, setLeaveOnTab] = useState(false);
  // Outside a lesson (the Projects page) there is no shared store, so an edit lives in this block only.
  const [localEdit, setLocalEdit] = useState<string | null>(null);
  // Java cannot run in the browser, so a lesson's Demo.java shows the output recorded from a real run.
  const recorded = sample.lang === 'java' && sample.file === 'Demo.java' && lesson ? javaRuns[lesson.lessonId] : undefined;
  const [replay, setReplay] = useState(0);
  // Go blocks that have a written explanation get an Explain button that opens it beside the lesson.
  const explained = sample.lang === 'go' ? explanationFor(sample.code) : undefined;

  const file = sample.lang === 'python' ? sample.file : undefined;
  const edited = file ? (lesson ? lesson.edits[file] : localEdit) ?? null : null;
  const code = edited ?? sample.code;
  const setEdit = (value: string | null) => {
    if (!file) return;
    if (lesson) lesson.setEdit(file, value);
    else setLocalEdit(value === sample.code ? null : value);
  };

  // Run next to the other files of the lesson and the reader's edits, with this block's own text taking precedence.
  const files = file ? { ...(lesson?.files ?? {}), ...(lesson?.edits ?? {}), [file]: code } : {};
  const runnable = Boolean(file?.endsWith('.py') && canRunInBrowser(file, files));

  // Python needs its indentation, so Tab inserts spaces. Escape lets the next Tab move on, so the keyboard is never trapped.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      setLeaveOnTab(true);
      return;
    }
    if (event.key !== 'Tab' || leaveOnTab || event.shiftKey) return;
    event.preventDefault();
    const box = event.currentTarget;
    const { selectionStart: start, selectionEnd: end, value } = box;
    setEdit(`${value.slice(0, start)}    ${value.slice(end)}`);
    window.requestAnimationFrame(() => box.setSelectionRange(start + 4, start + 4));
  }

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
      await navigator.clipboard.writeText(code);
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
            <button
              type="button"
              className="copy-btn"
              onClick={() => {
                setEditing(!editing);
                setLeaveOnTab(false);
              }}
              aria-pressed={editing}
            >
              {editing ? 'Done' : 'Edit'}
            </button>
          ) : null}
          {edited !== null ? (
            <button
              type="button"
              className="copy-btn"
              onClick={() => {
                setEdit(null);
                setEditing(false);
              }}
            >
              Reset
            </button>
          ) : null}
          {recorded ? (
            <button type="button" className="copy-btn run-btn" onClick={() => setReplay(replay + 1)}>
              {replay > 0 ? '↺ Run again' : '▶ Run'}
            </button>
          ) : null}
          {runnable ? (
            <button type="button" className="copy-btn run-btn" onClick={() => void execute()} disabled={run.state === 'busy'}>
              {run.state === 'busy' ? 'Running…' : isTestFile(file!) ? '▶ Run tests' : '▶ Run'}
            </button>
          ) : null}
          {explained ? (
            <button
              type="button"
              className="copy-btn explain-btn"
              onClick={() => openGoPanel({ key: codeKey(sample.code), file: sample.file ?? 'Go code' })}
            >
              Explain
            </button>
          ) : null}
          <button type="button" className="copy-btn" onClick={copy} aria-label="Copy code">
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      {editing ? (
        <div className="code-edit-wrap">
          <textarea
            className="code-edit"
            value={code}
            onChange={(event) => setEdit(event.target.value)}
            onKeyDown={onKeyDown}
            rows={Math.min(40, code.split('\n').length + 1)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={`Edit ${file}`}
          />
          <p className="code-edit-hint">
            Edit freely, then press Run. Your changes stay in this page only. Press Esc, then Tab, to leave the box
            {edited !== null ? '. This file differs from the lesson.' : '.'}
          </p>
        </div>
      ) : (
        <pre className="code-body">
          <code>{code}</code>
        </pre>
      )}
      {recorded && replay > 0 ? <RecordedOutput key={replay} run={recorded} onClear={() => setReplay(0)} /> : null}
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
