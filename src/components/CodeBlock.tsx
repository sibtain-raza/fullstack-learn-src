import { useState } from 'react';
import type { CodeSample } from '../content/types';

export function CodeBlock({ sample }: { sample: CodeSample }) {
  const [copied, setCopied] = useState(false);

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
          <button type="button" className="copy-btn" onClick={copy} aria-label="Copy code">
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <pre className="code-body">
        <code>{sample.code}</code>
      </pre>
    </div>
  );
}
