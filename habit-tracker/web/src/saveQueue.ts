// Saves for one habit run strictly one after another, so the server receives values in the order
// they were tapped. Different habits save in parallel. When everything has settled, onIdle runs
// once, so the page can reload fresh numbers (streaks) without a stale response overwriting a
// newer optimistic value.

export interface SaveQueue {
  run(key: number, task: () => Promise<unknown>): void;
  busy(): boolean;
  /** Increases with every save; a load that started at an older generation is stale. */
  generation(): number;
}

export function createSaveQueue(onIdle: (failed: unknown[]) => void): SaveQueue {
  const tails = new Map<number, Promise<void>>();
  let pending = 0;
  let gen = 0;
  let failed: unknown[] = [];

  return {
    run(key, task) {
      gen++;
      pending++;
      const prev = tails.get(key) ?? Promise.resolve();
      const next = prev.then(task).then(
        () => {},
        (e) => {
          failed.push(e);
        },
      ).finally(() => {
        if (tails.get(key) === next) tails.delete(key);
        if (--pending === 0) {
          const f = failed;
          failed = [];
          onIdle(f);
        }
      });
      tails.set(key, next);
    },
    busy: () => pending > 0,
    generation: () => gen,
  };
}
