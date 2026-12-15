import {
  filesFromTexts,
  indexBundle,
  type FileSummary,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { planVersionOf, versionOf } from '../../data/mock/mock-data';
import { SHOUT_PLAN } from '../../data/mock/plan-bundles';
import { contentsOf } from '../../shared/diff/diff-marks';
import { unifiedRows } from '../../shared/diff/diff-rows';
import {
  estimatedHeight,
  gapsOf,
  markedLines,
  openThreadsByFile,
  placeOf,
  startsCollapsed,
  stepFile,
} from './changes';

const index = versionOf('hello-bundle-v2').index;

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
    [10, 49, false],
    [1001, 0, true],
    [10, 50, true],
  ])(
    'starts a diff of %i rows at position %i folded: %s (the fifty-first file and large diffs)',
    (rows, position, folded) => {
      expect(startsCollapsed({ rows }, position)).toBe(folded);
    },
  );

  it('counts the gaps of a diff from its summary as the diff shows them', () => {
    // Two hunks far apart in a file of 60 lines: a gap before, between and after them.
    const lines = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`);
    const after = lines.map((l, i) => (i === 9 || i === 39 ? `${l}!` : l));
    const patch = [
      'diff --git a/a.ts b/a.ts',
      'index 1111111111111111111111111111111111111111..2222222222222222222222222222222222222222 100644',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -7,7 +7,7 @@',
      ...lines.slice(6, 9).map((l) => ` ${l}`),
      '-line 10',
      '+line 10!',
      ...lines.slice(10, 13).map((l) => ` ${l}`),
      '@@ -37,7 +37,7 @@',
      ...lines.slice(36, 39).map((l) => ` ${l}`),
      '-line 40',
      '+line 40!',
      ...lines.slice(40, 43).map((l) => ` ${l}`),
      '',
    ].join('\n');
    const { index, parts } = indexBundle(
      filesFromTexts({
        'changes.patch': patch,
        'files/before/a.ts': `${lines.join('\n')}\n`,
        'files/after/a.ts': `${after.join('\n')}\n`,
      }),
    );
    const file = index.files[0] as FileSummary;
    const part = parts('a.ts');
    const diff = part?.diff;
    if (diff === undefined) throw new Error('no diff');
    const shown = unifiedRows(diff, contentsOf(part)).filter(
      (row) => row.type === 'gap',
    ).length;
    expect(gapsOf(file)).toBe(3);
    expect(gapsOf(file)).toBe(shown);
    // The spike's measure: 16 rows, 2 hunk headers and 3 gaps at desktop width.
    expect(estimatedHeight(file, 'patch', 'unified', false)).toBe(
      Math.round(16 * 20 + 5 * 25.4),
    );
    expect(estimatedHeight(file, 'code', 'unified', false)).toBe(60 * 20);
    expect(estimatedHeight(file, 'patch', 'split', false)).toBeGreaterThan(
      estimatedHeight(file, 'patch', 'unified', false),
    );
    expect(estimatedHeight(file, 'patch', 'unified', true)).toBeGreaterThan(
      estimatedHeight(file, 'patch', 'split', false),
    );
  });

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
