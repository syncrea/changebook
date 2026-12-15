import { chunkHeight, type DiffItem } from './diff-view-model';

const cell = { number: 1, text: 'a' } as unknown as Extract<
  DiffItem,
  { type: 'line' }
>['cell'];

describe('the estimated height of a chunk', () => {
  it('counts hunk headers and gaps at 25.4 px and other rows at 20 px', () => {
    const chunk: DiffItem[] = [
      { type: 'gap', key: 'g', count: 6, text: '', expandable: true },
      { type: 'hunk', key: 'h', header: '@@ -7,7 +7,7 @@' },
      { type: 'line', key: 'l1', cell },
      { type: 'line', key: 'l2', cell },
      { type: 'pair', key: 'p', left: cell, right: null, markFirst: false },
    ];
    expect(chunkHeight(chunk)).toBeCloseTo(2 * 25.4 + 3 * 20);
    expect(chunkHeight([])).toBe(0);
  });
});
