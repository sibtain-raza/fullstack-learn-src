import { useEffect, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'lesson'; id: string }
  | { name: 'roadmap' }
  | { name: 'study' }
  | { name: 'review' }
  | { name: 'projects' }
  | { name: 'project'; id: string }
  | { name: 'progress' }
  | { name: 'coverage' }
  | { name: 'goguide'; topic?: string }
  | { name: 'health' }
  | { name: 'settings' }
  | { name: 'search'; query: string };

function parse(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '');
  const [path, search] = clean.split('?');
  const segments = path.split('/').filter(Boolean);

  if (segments[0] === 'lesson' && segments[1]) {
    return { name: 'lesson', id: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === 'roadmap') return { name: 'roadmap' };
  if (segments[0] === 'study') return { name: 'study' };
  if (segments[0] === 'review') return { name: 'review' };
  if (segments[0] === 'projects') return { name: 'projects' };
  if (segments[0] === 'project' && segments[1]) {
    return { name: 'project', id: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === 'progress') return { name: 'progress' };
  if (segments[0] === 'coverage') return { name: 'coverage' };
  if (segments[0] === 'go-guide') return { name: 'goguide', topic: segments[1] ? decodeURIComponent(segments[1]) : undefined };
  if (segments[0] === 'health') return { name: 'health' };
  if (segments[0] === 'settings') return { name: 'settings' };
  if (segments[0] === 'search') {
    const params = new URLSearchParams(search ?? '');
    return { name: 'search', query: params.get('q') ?? '' };
  }
  return { name: 'home' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));

  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}

export function navigate(path: string) {
  const cleaned = path.replace(/^#/, '');
  const next = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  if (window.location.hash === `#${next}`) return;
  window.location.hash = next;
}

export function lessonHref(id: string) {
  return `#/lesson/${encodeURIComponent(id)}`;
}
