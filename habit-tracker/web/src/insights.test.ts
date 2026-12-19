import { describe, expect, it } from 'vitest';
import { mostMissed } from './insights';

describe('mostMissed', () => {
  it('names the single worst weekday', () => {
    expect(mostMissed([0, 1, 0, 3, 0, 0, 0])).toBe('You miss Thu most often.');
  });
  it('names every weekday tied for worst', () => {
    expect(mostMissed([0, 1, 0, 1, 0, 0, 0])).toBe('You miss Tue and Thu equally often.');
    expect(mostMissed([2, 0, 2, 0, 2, 0, 0])).toBe('You miss Mon, Wed and Fri equally often.');
  });
  it('says nothing when there are no misses', () => {
    expect(mostMissed([0, 0, 0, 0, 0, 0, 0])).toBe('');
  });
});
