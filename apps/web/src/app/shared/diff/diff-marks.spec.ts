import {
  filesFromTexts,
  indexBundle,
  type FileSummary,
  type PatchFile,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { planVersionOf, versionOf } from '../../data/mock/mock-data';
import { SHOUT_PLAN } from '../../data/mock/plan-bundles';
import {
  changedLines,
  contentsOf,
  contextFileOf,
  dockedThreads,
  FILE_DOCK,
  hunkKey,
  lineCoverage,
  lineKey,
  markOf,
} from './diff-marks';
import { unifiedRows } from './diff-rows';
import { diffItems, type LineCell } from './diff-view-model';

const version = versionOf('hello-bundle-v2');
const index = version.index;
/** The touched file's summary (what marks and docks key on) and its parsed diff (what the rows are made of). */
const greet = index.files[0] as FileSummary;
const greetDiff = version.parts(greet.path)?.diff as PatchFile;

const thread = (target: string, patch: Partial<Thread> = {}): Thread => ({
  id: `c_${target.length}${patch.state ?? ''}`,
  anchor: { target, version: 2, snapshot: '' },
  author: { name: 'Owner', kind: 'person' },
  body: 'x',
  createdAt: '2026-12-14T10:00:00Z',
  draft: false,
  state: 'open',
  replies: [],
  placement: { version: 2, result: 'same', target },
  ...patch,
});

describe('what marks the lines of a diff', () => {
  it('lists the places that refer to a line, also inside a referenced range', () => {
    const coverage = lineCoverage(index, greet);
    const line5 = coverage.get(lineKey('new', 5))?.map((p) => p.place) ?? [];
    // The diagram's node `main` and the paragraph after it link L4-L8.
    expect(line5).toEqual([
      'walk:then-the-command-line-passes-it-on/2',
      'walk:then-the-command-line-passes-it-on/1/main',
    ]);
    expect(coverage.get(lineKey('new', 2))?.length).toBeGreaterThanOrEqual(2);
    expect(coverage.has(lineKey('old', 1))).toBe(false);
  });

  it('marks and docks on a file the change does not touch on its one side, whichever side a reference names', () => {
    const plan = planVersionOf(SHOUT_PLAN).index;
    const context = contextFileOf(plan, 'src/greet.ts');
    expect(context).toEqual({ context: 'src/greet.ts' });
    expect(contextFileOf(index, 'src/greet.ts')).toBeUndefined();
    if (context === undefined) return;
    const coverage = lineCoverage(plan, context);
    expect(coverage.get(lineKey('new', 5))?.map((p) => p.place)).toEqual([
      'walk:main-reads-the-flag/2',
      'walk:main-reads-the-flag/1/main',
    ]);
    expect([...coverage.keys()].every((key) => key.startsWith('new:'))).toBe(
      true,
    );
    const docked = dockedThreads(
      plan,
      [thread('code:src/greet.ts#old-L5'), thread('code:src/greet.ts#L2')],
      context,
      'code',
    );
    expect([...docked.keys()].sort()).toEqual([
      lineKey('new', 2),
      lineKey('new', 5),
    ]);
  });

  it('docks open threads under the last line of their range, on hunks and on the file; never resolved or outdated ones', () => {
    const docked = dockedThreads(
      index,
      [
        thread('patch:src/greet.ts#L4-L6'),
        thread('patch:src/greet.ts#old-L1'),
        thread('patch:src/greet.ts#hunk-1'),
        thread('patch:src/greet.ts'),
        thread('patch:src/greet.ts#L2', { state: 'resolved' }),
        thread('patch:src/greet.ts#L3', {
          placement: { version: 2, result: 'outdated' },
        }),
        thread('code:src/greet.ts#L2'),
        thread('walk:intro'),
      ],
      greet,
      'patch',
    );
    expect([...docked.keys()].sort()).toEqual(
      [lineKey('new', 6), lineKey('old', 1), hunkKey(1), FILE_DOCK].sort(),
    );
    expect([
      ...dockedThreads(
        index,
        [thread('code:src/greet.ts#L2')],
        greet,
        'code',
      ).keys(),
    ]).toEqual([lineKey('new', 2)]);
    expect([
      ...dockedThreads(
        index,
        [thread('patch:src/greet.ts#L2', { state: 'resolved' })],
        greet,
        'patch',
        true,
      ).keys(),
    ]).toEqual([lineKey('new', 2)]);
  });

  it('draws a dashed pin for drafts and docks resolved threads folded behind a check', () => {
    const items = (folded: ReadonlySet<string>) =>
      diffItems({
        file: greetDiff,
        rows: unifiedRows(greetDiff, {}, new Set()),
        mode: 'unified',
        mark: null,
        tokens: {},
        coverage: new Map(),
        docked: dockedThreads(
          index,
          [
            thread('patch:src/greet.ts#L2', { draft: true }),
            thread('patch:src/greet.ts#L4', { state: 'resolved' }),
          ],
          greet,
          'patch',
          true,
        ),
        folded,
      });
    const cell = (all: ReturnType<typeof items>, line: number) =>
      all.flatMap((i) =>
        i.type === 'line' && i.cell.newLine === line ? [i.cell] : [],
      )[0] as LineCell;
    const docks = (all: ReturnType<typeof items>) =>
      all.flatMap((i) => (i.type === 'dock' ? [i.dock] : []));
    const closed = items(new Set());
    expect(cell(closed, 2).pinTone).toBe('draft');
    expect(cell(closed, 4)).toMatchObject({
      pinTone: 'done',
      dockFolded: true,
    });
    expect(docks(closed)).toEqual([lineKey('new', 2)]);
    const opened = items(new Set([lineKey('new', 4)]));
    expect(cell(opened, 4).dockFolded).toBe(false);
    expect(docks(opened)).toEqual([lineKey('new', 2), lineKey('new', 4)]);
  });

  it('marks the lines or the hunk a reference names, and nothing for a whole file', () => {
    expect(
      markOf({
        kind: 'patch',
        path: 'a',
        lines: { side: 'old', first: 1, last: 2 },
      }),
    ).toEqual({
      lines: { side: 'old', first: 1, last: 2 },
    });
    expect(markOf({ kind: 'patch', path: 'a', hunk: 2 })).toEqual({ hunk: 2 });
    expect(markOf({ kind: 'code', path: 'a' })).toBeNull();
  });

  it('reads the contents of both sides from the loaded parts of a file, none before an added file or before it loads', () => {
    expect(contentsOf(version.parts(greet.path)).after?.[0]).toBe(
      'export const greet = (name?: string): string =>',
    );
    expect(contentsOf(undefined)).toEqual({});
    const added = indexBundle(
      filesFromTexts({
        'changes.patch':
          'diff --git a/n.ts b/n.ts\nnew file mode 100644\n--- /dev/null\n+++ b/n.ts\n@@ -0,0 +1 @@\n+x\n',
        'files/after/n.ts': 'x\n',
      }),
    );
    const file = added.index.files[0] as FileSummary;
    expect(contentsOf(added.parts(file.path))).toEqual({ after: ['x'] });
    expect([...changedLines(file, 'new')]).toEqual([1]);
  });
});
