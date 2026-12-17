import { clampTreeWidth, storedTreeWidth, TREE_MIN } from './tree-width';

describe('tree width', () => {
  it('keeps a dragged width between the default and what leaves the diffs room', () => {
    expect(clampTreeWidth(400.4, 1200)).toBe(400);
    expect(clampTreeWidth(100, 1200)).toBeNull();
    expect(clampTreeWidth(TREE_MIN, 1200)).toBeNull();
    expect(clampTreeWidth(2000, 1200)).toBe(1200 - 20 - 480);
    expect(clampTreeWidth(2000, 600)).toBeNull();
    expect(clampTreeWidth(Number.NaN, 1200)).toBeNull();
  });

  it('reads back only a sensible stored width', () => {
    expect([
      storedTreeWidth('420'),
      storedTreeWidth('12'),
      storedTreeWidth('x'),
      storedTreeWidth(null),
    ]).toEqual([420, null, null, null]);
  });
});
