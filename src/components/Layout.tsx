import { GoExplainPanel } from './GoExplainPanel';
import { StickyNotes } from './StickyNotes';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { usePath } from '../lib/path';
import { PATH_IDS, PATHS } from '../content/paths';
import type { PathId } from '../content/types';
import { useProgress } from '../lib/progress';
import { navigate, useRoute } from '../lib/router';
import { useTheme } from '../lib/theme';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TopNav, TopNavHeading, TopNavItem } from '@astryxdesign/core/TopNav';

const NAV = [
  { label: 'Overview', href: '#/', routes: ['home'], paths: ['backend', 'frontend', 'ai', 'market', 'go'] },
  { label: 'Roadmap', href: '#/roadmap', routes: ['roadmap'], paths: ['backend', 'frontend', 'ai', 'market', 'go'] },
  { label: 'Projects', href: '#/projects', routes: ['projects', 'project'], paths: ['backend', 'frontend', 'ai', 'market'] },
  { label: 'Progress', href: '#/progress', routes: ['progress'], paths: ['backend', 'frontend', 'ai', 'market', 'go'] },
  { label: 'Coverage', href: '#/coverage', routes: ['coverage'], paths: ['backend', 'market'] },
  { label: 'Go guide', href: '#/go-guide', routes: ['goguide'], paths: ['market', 'go'] },
];

export function Layout({ children }: { children: ReactNode }) {
  const route = useRoute();
  const { completedCount, percent, state, dueKeys } = useProgress();
  const [theme, toggleTheme] = useTheme();
  const { path, setPath, info, lessons } = usePath();
  const dueCount = dueKeys().length;
  const studyCount = Object.keys(state.bookmarks).length + dueCount;
  const [query, setQuery] = useState(route.name === 'search' ? route.query : '');

  useEffect(() => {
    document.title = info.pageTitle;
  }, [info.pageTitle]);

  useEffect(() => {
    if (route.name === 'search') setQuery(route.query);
  }, [route]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/roadmap');
  }

  const active = route.name;

  function choosePath(next: PathId) {
    if (next === path && route.name !== 'health') return;
    setPath(next);
    // Pages that belong to one path go back to that path's overview.
    if (['lesson', 'project', 'coverage', 'goguide', 'search', 'health'].includes(route.name)) navigate('/');
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <TopNav
          label="Main"
          heading={
            <TopNavHeading
              heading={info.title}
              subheading={info.subtitle}
              headingHref="#/"
              logo={
                <span className="brand-mark" aria-hidden="true">
                  {info.mark}
                </span>
              }
            />
          }
          startContent={
            <>
              {NAV.filter((item) => item.paths.includes(path)).map((item) => (
                <TopNavItem
                  key={item.href}
                  label={item.label}
                  href={item.href}
                  isSelected={item.routes.includes(active)}
                />
              ))}
              <TopNavItem label="Study" href="#/study" isSelected={active === 'study'}>
                Study{studyCount > 0 ? <span className="nav-badge">{studyCount}</span> : null}
              </TopNavItem>
            </>
          }
          endContent={
            <div className="header-tools">
              <div className="path-switch" role="group" aria-label="Learning path">
                {PATH_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="path-switch-option"
                    aria-pressed={path === id && active !== 'health'}
                    onClick={() => choosePath(id)}
                  >
                    {PATHS[id].label}
                  </button>
                ))}
                <button
                  type="button"
                  className="path-switch-option"
                  aria-pressed={active === 'health'}
                  onClick={() => navigate('/health')}
                >
                  Health
                </button>
              </div>
              <form className="header-search" role="search" onSubmit={submit}>
                <TextInput
                  type="search"
                  label="Search lessons"
                  isLabelHidden
                  size="sm"
                  placeholder={`Search ${lessons.length} ${lessons.length === 1 ? 'lesson' : info.searchHint}…`}
                  value={query}
                  onChange={setQuery}
                />
              </form>
              <IconButton
                variant="ghost"
                size="sm"
                label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                tooltip={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                icon={<span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>}
                onClick={toggleTheme}
              />
              <IconButton
                variant={active === 'settings' ? 'secondary' : 'ghost'}
                size="sm"
                label="Settings"
                tooltip="Settings"
                href="#/settings"
                icon={<span aria-hidden="true">⚙</span>}
              />
              <a className="header-progress" href="#/roadmap" title="Your progress">
                <span className="header-progress-bar">
                  <ProgressBar label="Lessons completed" isLabelHidden value={percent} />
                </span>
                <span className="header-progress-text">
                  {completedCount}/{lessons.length}
                </span>
              </a>
            </div>
          }
        />
      </header>

      <main id="main" className="page">
        {children}
      </main>

      <StickyNotes />
      <GoExplainPanel />

      <footer className="site-footer">
        <div className="footer-inner">
          <p>
            <strong>{info.title}</strong> — {info.footer}
          </p>
          <p className="footer-note">
            Progress is saved in this browser and synced to your account. No tracking.
          </p>
        </div>
      </footer>
    </div>
  );
}
