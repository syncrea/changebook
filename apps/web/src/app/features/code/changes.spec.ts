import type { PatchFile } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { planVersionOf, versionOf } from '../../data/mock/mock-data';
import { SHOUT_PLAN } from '../../data/mock/plan-bundles';
import {
  markedLines,
  openThreadsByFile,
  placeOf,
  startsCollapsed,
  stepFile,
} from './changes';

const index = versionOf('hello-bundle-v2').index;

const sized = (lines: number): PatchFile => ({
  path: 'a.ts',
  change: 'modified',
  binary: false,
  additions: lines,
  deletions: 0,
  line: 1,
  hunks: [
    {
      n: 1,
      header: '@@',
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: lines,
      section: '',
      lines: Array.from({ length: lines }, (_, i) => ({
        kind: 'add' as const,
        text: '',
        newLine: i + 1,
      })),
    },
  ],
});

describe('the Changes tab', () => {
  it('names the file, the view and the lines of a ?at= reference, and nothing for other places', () => {
    expect(placeOf(index, 'patch:src/greet.ts#L4-L8')).toEqual({
      path: 'src/greet.ts',
      view: 'patch',
      mark: { lines: { side: 'new', first: 4, last: 8 } },
    });
    const whole = placeOf(index, 'code:src/greet.ts#old-L2');
    expect(whole?.view).toBe('code');
    expect(markedLines(whole)).toEqual({ side: 'old', first: 2, last: 2 });
    expect(placeOf(index, 'patch:src/greet.ts#hunk-1')?.mark).toEqual({
      hunk: 1,
    });
    expect(placeOf(index, 'walk:intro')).toBeNull();
    expect(placeOf(index, 'patch:src/other.ts')).toBeNull();
    expect(placeOf(index, null)).toBeNull();
  });

  it.each([
    [10, 0, false],
    [1001, 0, true],
    [10, 20, true],
  ])(
    'starts a diff of %i lines at position %i folded: %s',
    (lines, position, folded) => {
      expect(startsCollapsed(sized(lines), position)).toBe(folded);
    },
  );

  it('steps to the next and previous file and stays at the ends', () => {
    const order = ['a', 'b', 'c'];
    expect(stepFile(order, null, 1)).toBe('a');
    expect(stepFile(order, null, -1)).toBe('c');
    expect(stepFile(order, 'b', 1)).toBe('c');
    expect(stepFile(order, 'c', 1)).toBe('c');
    expect(stepFile(order, 'a', -1)).toBe('a');
    expect(stepFile([], 'a', 1)).toBeUndefined();
  });

  it('counts the open threads per file, on its diff and its whole content', () => {
    const at = (target: string, state: Thread['state'] = 'open'): Thread => ({
      id: 'c_1',
      anchor: { target, version: 2, snapshot: '' },
      author: { name: 'Owner', kind: 'person' },
      body: 'x',
      createdAt: '2026-12-14T10:00:00Z',
      draft: false,
      state,
      replies: [],
      placement: { version: 2, result: 'same', target },
    });
    expect(
      openThreadsByFile(index, [
        at('patch:src/greet.ts#L2'),
        at('code:src/greet.ts#L1'),
        at('patch:src/greet.ts#L3', 'resolved'),
        at('walk:intro'),
      ]),
    ).toEqual(new Map([['src/greet.ts', 2]]));
    // A plan's context file (add-plan-phase D6) counts by its path; it has no diff.
    expect(
      openThreadsByFile(planVersionOf(SHOUT_PLAN).index, [
        at('code:src/greet.ts#L5'),
        at('code:src/elsewhere.ts#L1'),
      ]),
    ).toEqual(new Map([['src/greet.ts', 1]]));
  });
});
