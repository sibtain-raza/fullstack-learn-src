import { useCallback, useState } from 'react';

type OpenMap = Record<string, boolean>;

function read(key: string): OpenMap {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as OpenMap) : {};
  } catch {
    return {};
  }
}

/**
 * Remembers which items the visitor opened or closed. Items never touched fall back to the
 * default passed to `isOpen`.
 */
export function useCollapse(storageKey: string) {
  const [map, setMap] = useState<OpenMap>(() => read(storageKey));

  const save = useCallback(
    (next: OpenMap) => {
      setMap(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Preference just will not persist.
      }
    },
    [storageKey],
  );

  const isOpen = (id: string, fallback = true) => map[id] ?? fallback;
  const toggle = (id: string, fallback = true) => save({ ...map, [id]: !isOpen(id, fallback) });
  const setAll = (ids: string[], open: boolean) =>
    save({ ...map, ...Object.fromEntries(ids.map((id) => [id, open])) });

  return { isOpen, toggle, setAll };
}
