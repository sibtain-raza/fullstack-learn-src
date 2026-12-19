import { describe, expect, it } from 'vitest';
import { moveItem } from './reorder';
import { parseHash } from './route';

describe('moveItem', () => {
  const list = ['a', 'b', 'c'];
  it('movesDown', () => expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a']));
  it('movesUp', () => expect(moveItem(list, 2, 0)).toEqual(['c', 'a', 'b']));
  it('sameIndexIsACopy', () => {
    const out = moveItem(list, 1, 1);
    expect(out).toEqual(list);
    expect(out).not.toBe(list);
  });
  it('outOfRangeIsUnchanged', () => {
    expect(moveItem(list, 5, 0)).toEqual(list);
    expect(moveItem(list, 0, -1)).toEqual(list);
  });
  it('doesNotChangeTheInput', () => {
    moveItem(list, 0, 2);
    expect(list).toEqual(['a', 'b', 'c']);
  });
});

describe('parseHash', () => {
  it('habitsWithEdit', () => expect(parseHash('#/habits?edit=3')).toEqual({ name: 'habits', edit: 3 }));
  it('habitsPlain', () => expect(parseHash('#/habits')).toEqual({ name: 'habits' }));
  it('badEditIgnored', () => expect(parseHash('#/habits?edit=x')).toEqual({ name: 'habits' }));
});
