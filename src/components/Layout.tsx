import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { lessons } from '../content';
import { useProgress } from '../lib/progress';
import { navigate, useRoute } from '../lib/router';
import { useTheme } from '../lib/theme';

export function Layout({ children }: { children: ReactNode }) {
  const route = useRoute();
  const { completedCount, percent, state, dueKeys } = useProgress();
  const [theme, toggleTheme] = useTheme();
  const dueCount = dueKeys().length;
  const studyCount = Object.keys(state.bookmarks).length + dueCount;
  const [query, setQuery] = useState(route.name === 'search' ? route.query : '');

  useEffect(() => {
    if (route.name === 'search') setQuery(route.query);
  }, [route]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/roadmap');
  }

  const active = route.name;

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#/">
            <span className="brand-mark" aria-hidden="true">
              J
            </span>
            <span className="brand-text">
              <span className="brand-name">JVM Path</span>
              <span className="brand-tag">java → backend → systems</span>
            </span>
          </a>

          <nav className="header-nav" aria-label="Main">
            <a className={`nav-link${active === 'home' ? ' is-active' : ''}`} href="#/">
              Overview
            </a>
            <a className={`nav-link${active === 'roadmap' ? ' is-active' : ''}`} href="#/roadmap">
              Roadmap
            </a>
            <a
              className={`nav-link${active === 'projects' || active === 'project' ? ' is-active' : ''}`}
              href="#/projects"
            >
              Projects
            </a>
            <a className={`nav-link${active === 'progress' ? ' is-active' : ''}`} href="#/progress">
              Progress
            </a>
            <a className={`nav-link${active === 'coverage' ? ' is-active' : ''}`} href="#/coverage">
              Coverage
            </a>
            <a className={`nav-link${active === 'study' ? ' is-active' : ''}`} href="#/study">
              Study{studyCount > 0 ? <span className="nav-badge">{studyCount}</span> : null}
            </a>
          </nav>

          <form className="header-search" role="search" onSubmit={submit}>
            <label className="sr-only" htmlFor="lesson-search">
              Search lessons
            </label>
            <input
              id="lesson-search"
              className="search-input"
              type="search"
              placeholder={`Search ${lessons.length} lessons…`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>

          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>

          <a className="header-progress" href="#/roadmap" title="Your progress">
            <span className="header-progress-bar" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </span>
            <span className="header-progress-text">
              {completedCount}/{lessons.length}
            </span>
          </a>
        </div>
      </header>

      <main id="main" className="page">
        {children}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <p>
            {/* Unmarked on purpose: this line is the only way into the private health page. */}
            <a className="footer-door" href="#/health">
              <strong>JVM Path</strong> — a curriculum for Java and the backend systems around it.
            </a>
          </p>
          <p className="footer-note">
            Progress is stored in this browser only. No account, no tracking.
          </p>
        </div>
      </footer>
    </div>
  );
}
