import { describe, expect, it } from 'vitest';
import { createSaveQueue } from './saveQueue';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createSaveQueue', () => {
  it('runs saves for one habit in order, one at a time', async () => {
    const q = createSaveQueue(() => {});
    const log: string[] = [];
    const a = deferred();
    q.run(1, async () => { log.push('a start'); await a.promise; log.push('a end'); });
    q.run(1, async () => { log.push('b start'); });
    await tick();
    expect(log).toEqual(['a start']);
    a.resolve();
    await tick(); await tick();
    expect(log).toEqual(['a start', 'a end', 'b start']);
  });

  it('runs different habits independently', async () => {
    const q = createSaveQueue(() => {});
    const log: string[] = [];
    q.run(1, () => new Promise(() => { log.push('1'); }));
    q.run(2, async () => { log.push('2'); });
    await tick();
    expect(log).toEqual(['1', '2']);
  });

  it('calls onIdle once, after the last save finishes, and reports failures', async () => {
    const idle: number[] = [];
    const q = createSaveQueue((failed) => idle.push(failed.length));
    const a = deferred();
    q.run(1, () => a.promise);
    q.run(2, async () => { throw new Error('nope'); });
    await tick();
    expect(q.busy()).toBe(true);
    expect(idle).toEqual([]);
    a.resolve();
    await tick(); await tick();
    expect(q.busy()).toBe(false);
    expect(idle).toEqual([1]);
  });

  it('bumps the generation on every save so a load started earlier can be dropped', () => {
    const q = createSaveQueue(() => {});
    const g = q.generation();
    q.run(1, async () => {});
    expect(q.generation()).toBeGreaterThan(g);
  });
});
