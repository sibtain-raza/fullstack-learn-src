import { useEffect } from 'react';
import { goGuide } from '../content/goGuide';

/** What a reader who is new to Go needs to keep in mind. Code explanations link to a topic here. */
export function GoGuidePage({ topic }: { topic?: string }) {
  useEffect(() => {
    if (!topic) return;
    const timer = window.setTimeout(() => document.getElementById(`go-${topic}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => window.clearTimeout(timer);
  }, [topic]);

  return (
    <div className="go-guide">
      <header className="lesson-header">
        <p className="eyebrow">For readers new to Go</p>
        <h1 className="lesson-title">Go guide</h1>
        <p className="lesson-summary">
          The things to remember when you work with Go, in plain English. Each Go code block in the lessons has an
          Explain button that links here when an idea needs more than a sentence.
        </p>
        <nav className="go-index" aria-label="Topics in this guide">
          {goGuide.map((item) => (
            <a key={item.id} href={`#/go-guide/${item.id}`} className={item.id === topic ? 'is-current' : undefined}>
              {item.title}
            </a>
          ))}
        </nav>
      </header>

      {goGuide.map((item) => (
        <section className={`go-topic${item.id === topic ? ' is-current' : ''}`} id={`go-${item.id}`} key={item.id} aria-labelledby={`go-h-${item.id}`}>
          <h2 id={`go-h-${item.id}`}>{item.title}</h2>
          <p className="go-idea">{item.idea.split('`').map((part, i) => (i % 2 ? <code className="inline-code" key={i}>{part}</code> : part))}</p>
          <ul className="go-remember">
            {item.remember.map((line) => (
              <li key={line}>{line.split('`').map((part, i) => (i % 2 ? <code className="inline-code" key={i}>{part}</code> : part))}</li>
            ))}
          </ul>
          {item.example ? (
            <pre className="go-snippet">
              <code>{item.example}</code>
            </pre>
          ) : null}
        </section>
      ))}
    </div>
  );
}
