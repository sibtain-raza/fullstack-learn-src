import { useSyncExternalStore } from 'react';

/** Which code block's explanation is open. One panel at a time, shared by every code block on the page. */
export interface OpenGoPanel {
  key: string;
  file: string;
}

let current: OpenGoPanel | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function openGoPanel(panel: OpenGoPanel) {
  current = panel;
  emit();
}

export function closeGoPanel() {
  if (current === null) return;
  current = null;
  emit();
}

export function useGoPanel(): OpenGoPanel | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}
