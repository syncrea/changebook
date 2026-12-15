import {
  indexBundle,
  snapshotOf,
  type Anchor,
  type BundleIndex,
} from '@changebook/format';
import { buildBundle, numberedLines } from '@changebook/format/testing';

import { createPlacer } from './placement.js';

const BASE = numberedLines(30);
const WALK =
  '# T\n\n## Guard\n\nIt guards the [lines](code:src/guard.ts#L12-L13).\n';
const versionOf = (n: number, after: string): BundleIndex =>
  indexBundle(
    buildBundle({
      version: n,
      files: { 'src/guard.ts': { before: BASE, after } },
      walkthrough: WALK,
    }),
  );

const on = (index: BundleIndex, target: string): Anchor => {
  const snapshot = snapshotOf(index, target);
  if (!snapshot.ok) throw new Error(snapshot.error.reason);
  return { version: 1, target, snapshot: snapshot.value };
};

const V1 = BASE.replace('line 12\n', 'line 12 checks the key\n');
const V2 = `header a\n${V1}`;
const V3 = `header b\nheader c\n${V2}`;

describe('placing a thread along the versions', () => {
  it('follows lines that moved down in each version, accumulating the moves', async () => {
    const indexes = [versionOf(1, V1), versionOf(2, V2), versionOf(3, V3)];
    const anchor = on(indexes[0] as BundleIndex, 'code:src/guard.ts#L12-L13');
    const placer = createPlacer();
    const indexOf = (v: number) =>
      Promise.resolve(indexes[v - 1] as BundleIndex);
    expect(await placer.place('c1', anchor, 1, indexOf)).toEqual({
      result: 'same',
      target: anchor.target,
    });
    expect(await placer.place('c1', anchor, 3, indexOf)).toEqual({
      result: 'moved',
      target: 'code:src/guard.ts#L15-L16',
    });
  });

  it('stays changed once the text changed and outdated once the file is gone', async () => {
    const changed = BASE.replace('line 12\n', 'line 12 checks nothing\n');
    const indexes = [
      versionOf(1, V1),
      versionOf(2, changed),
      versionOf(3, `header\n${changed}`),
    ];
    const anchor = on(indexes[0] as BundleIndex, 'code:src/guard.ts#L12-L13');
    const placer = createPlacer();
    const indexOf = (v: number) =>
      Promise.resolve(indexes[v - 1] as BundleIndex);
    expect((await placer.place('c1', anchor, 3, indexOf)).result).toBe(
      'changed',
    );
    const gone = indexBundle(
      buildBundle({
        version: 2,
        files: { 'src/other.ts': { before: BASE, after: V1 } },
        walkthrough: WALK.replace('guard', 'other'),
      }),
    );
    const outdated = await createPlacer().place('c2', anchor, 3, (v) =>
      Promise.resolve(v === 1 ? (indexes[0] as BundleIndex) : gone),
    );
    expect(outdated).toEqual({ result: 'outdated' });
  });
});
