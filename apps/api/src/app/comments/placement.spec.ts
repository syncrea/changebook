import {
  indexBundle,
  snapshotOf,
  versionSource,
  type Anchor,
  type IndexedBundle,
} from '@changebook/format';
import {
  buildBundle,
  largeBundle,
  largeBundlePath,
  numberedLines,
} from '@changebook/format/testing';

import { createPlacer, type PlaceVersions } from './placement.js';

const BASE = numberedLines(30);
const WALK =
  '# T\n\n## Guard\n\nIt guards the [lines](code:src/guard.ts#L12-L13).\n';
const versionOf = (n: number, after: string): IndexedBundle =>
  indexBundle(
    buildBundle({
      version: n,
      files: { 'src/guard.ts': { before: BASE, after } },
      walkthrough: WALK,
    }),
  );

const on = (indexed: IndexedBundle, target: string): Anchor => {
  const snapshot = snapshotOf(versionSource(indexed), target);
  if (!snapshot.ok) throw new Error(snapshot.error.reason);
  return {
    version: indexed.index.bundle?.version ?? 1,
    target,
    snapshot: snapshot.value,
  };
};

/** The versions as the placer reads them, recording every file it asks for. */
const versionsOf = (
  indexed: readonly IndexedBundle[],
  asked: string[] = [],
): PlaceVersions => {
  const at = (v: number): IndexedBundle => {
    const found = indexed[v - 1];
    if (found === undefined) throw new Error(`no version ${v}`);
    return found;
  };
  return {
    index: (v) => Promise.resolve(at(v).index),
    parts: (v, paths) => {
      asked.push(...paths.map((path) => `${v}:${path}`));
      const known = new Set(paths);
      return Promise.resolve((path) =>
        known.has(path) ? at(v).parts(path) : undefined,
      );
    },
  };
};

const V1 = BASE.replace('line 12\n', 'line 12 checks the key\n');
const V2 = `header a\n${V1}`;
const V3 = `header b\nheader c\n${V2}`;

describe('placing a thread along the versions', () => {
  it('follows lines that moved down in each version, accumulating the moves', async () => {
    const indexes = [versionOf(1, V1), versionOf(2, V2), versionOf(3, V3)];
    const anchor = on(indexes[0] as IndexedBundle, 'code:src/guard.ts#L12-L13');
    const placer = createPlacer();
    expect(await placer.place('c1', anchor, 1, versionsOf(indexes))).toEqual({
      result: 'same',
      target: anchor.target,
    });
    expect(await placer.place('c1', anchor, 3, versionsOf(indexes))).toEqual({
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
    const anchor = on(indexes[0] as IndexedBundle, 'code:src/guard.ts#L12-L13');
    const placer = createPlacer();
    expect(
      (await placer.place('c1', anchor, 3, versionsOf(indexes))).result,
    ).toBe('changed');
    const gone = indexBundle(
      buildBundle({
        version: 2,
        files: { 'src/other.ts': { before: BASE, after: V1 } },
        walkthrough: WALK.replace('guard', 'other'),
      }),
    );
    const outdated = await createPlacer().place(
      'c2',
      anchor,
      3,
      versionsOf([indexes[0] as IndexedBundle, gone, gone]),
    );
    expect(outdated).toEqual({ result: 'outdated' });
  });

  it('reads only the file of a line anchor in each step, and no file for a walkthrough anchor', async () => {
    const path = largeBundlePath(7);
    // Every version puts one more line on top of that file: the lines move down by one each time.
    const indexed = [1, 2, 3, 4, 5, 6].map((version) =>
      indexBundle(
        largeBundle({
          files: 40,
          lines: 30,
          version,
          change: 'modified',
          edit: (p, content) =>
            p === path
              ? `// v${version}\n`.repeat(version - 1) + content
              : content,
        }),
      ),
    );
    const anchor = on(indexed[0] as IndexedBundle, `code:${path}#L12`);
    const asked: string[] = [];
    expect(
      await createPlacer().place('c1', anchor, 6, versionsOf(indexed, asked)),
    ).toEqual({ result: 'moved', target: `code:${path}#L17` });
    expect(asked).toEqual([2, 3, 4, 5, 6].map((v) => `${v}:${path}`));

    const walk: string[] = [];
    const step = on(indexed[0] as IndexedBundle, 'walk:the-first-and-the-last');
    expect(
      (await createPlacer().place('c2', step, 6, versionsOf(indexed, walk)))
        .result,
    ).toBe('same');
    expect(walk).toEqual([]);
  });

  it('keeps a box with its own diagram when another one with the same box is put above it (add-rows-and-diagram-parts D8)', async () => {
    const flow = (line: string) =>
      `\`\`\`mermaid\nflowchart LR\n  ${line}\n\`\`\``;
    const own = flow('api[The API] --> store[The store]');
    const other = flow('page[The page] --> api[The API]');
    const versions = [[own], [other, own], ['Both use it.', other, own]].map(
      (blocks, i) =>
        indexBundle(
          buildBundle({
            version: i + 1,
            files: { 'src/a.ts': { after: 'a\n' } },
            walkthrough: `# T\n\n## Guard\n\n${blocks.join('\n\n')}\n`,
          }),
        ),
    );
    const anchor = on(versions[0] as IndexedBundle, 'walk:guard/1/api');
    const placer = createPlacer();
    // Before this change it went to the box of the new diagram, `walk:guard/1/api`.
    expect(await placer.place('c1', anchor, 2, versionsOf(versions))).toEqual({
      result: 'moved',
      target: 'walk:guard/2/api',
    });
    expect(await placer.place('c1', anchor, 3, versionsOf(versions))).toEqual({
      result: 'moved',
      target: 'walk:guard/3/api',
    });
  });
});
