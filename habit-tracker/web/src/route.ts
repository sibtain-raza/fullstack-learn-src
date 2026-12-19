import { useEffect, useState } from 'react';

export type Route = { name: 'today' } | { name: 'habits' } | { name: 'habit'; id: number };

export function parseHash(hash: string): Route {
  const m = hash.match(/^#\/habit\/(\d+)$/);
  if (m) return { name: 'habit', id: Number(m[1]) };
  if (hash === '#/habits') return { name: 'habits' };
  return { name: 'today' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
