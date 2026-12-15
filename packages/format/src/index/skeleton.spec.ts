import { createHash } from 'node:crypto';

import { textOf, type BundleFiles } from '../files.js';
import { parsePatch } from '../patch/parse.js';
import {
  buildBundle,
  numberedLines,
  planBundle,
} from '../testing/build-bundle.js';
import {
  loadExample,
  loadPatchFixture,
  type ExampleName,
} from '../testing/examples.js';
import { changedRuns, indexBundle, versionSource } from './build.js';
import { diffAt } from './file-parts.js';
import {
  contentLines,
  contentPath,
  diffSide,
  diffText,
  inDiff,
  locateReference,
  NO_PARTS,
  readTarget,
  targetsOf,
} from './resolve.js';
import { FILE_TARGET_KINDS, type FileParts } from './types.js';

const EXAMPLES: readonly ExampleName[] = [
  'hello-bundle',
  'hello-bundle-v2',
  'hello-plan',
  'hello-plan-v2',
];
const BUNDLES: readonly (readonly [string, BundleFiles])[] = [
  ...EXAMPLES.map((name) => [name, loadExample(name)] as const),
  ['the patch fixtures', loadPatchFixture()],
];

describe.each(BUNDLES)('the skeleton of %s', (_, files) => {
  const patchBytes = files.get('changes.patch') as Uint8Array;
  const full = parsePatch(textOf(patchBytes)).files;
  const { index, parts } = indexBundle(files);
  const source = versionSource({ index, parts });

  it('summarizes every file as a full parse says', () => {
    expect(index.files.map((f) => f.path)).toEqual(full.map((f) => f.path));
    full.forEach((file, i) => {
      const summary = index.files[i];
      const content = (side: 'old' | 'new') =>
        file.binary ? undefined : files.get(contentPath(file, side));
      const final = content(file.change === 'deleted' ? 'old' : 'new');
      expect(summary).toMatchObject({
        path: file.path,
        change: file.change,
        binary: file.binary,
        added: file.additions,
        deleted: file.deletions,
        runs: changedRuns(file),
        rows: file.hunks.flatMap((h) => h.lines).length,
        hunks: file.hunks.map((h) => ({
          header: h.header,
          oldStart: h.oldStart,
          oldLines: h.oldLines,
          newStart: h.newStart,
          newLines: h.newLines,
          rows: h.lines.length,
        })),
        lines: Object.fromEntries(
          (['old', 'new'] as const).flatMap((side) => {
            const bytes = content(side);
            return bytes === undefined
              ? []
              : [[side, contentLines(textOf(bytes)).length]];
          }),
        ),
      });
      expect(summary?.oldPath).toBe(file.oldPath);
      expect(summary?.index).toBe(final === undefined ? file.index : undefined);
      expect(summary?.hash).toBe(
        final === undefined
          ? undefined
          : createHash('sha256').update(final).digest('hex'),
      );
      // The hunk headers alone say which lines the diff shows.
      for (const side of ['old', 'new'] as const) {
        const shown = [...diffSide(file, side).keys()];
        const max = Math.max(0, ...shown) + 2;
        for (let n = 1; n <= max; n++)
          expect(inDiff(summary as never, side, n)).toBe(shown.includes(n));
      }
    });
  });

  it('parses every byte range of changes.patch to the same file', () => {
    index.files.forEach((summary, i) => {
      expect(diffAt(patchBytes, summary.patch)).toEqual(full[i]);
    });
    expect(index.files.at(-1)?.patch.end).toBe(patchBytes.length);
    expect(index.files[0]?.patch.start).toBe(0);
  });

  it('keeps no diff line and no file content', () => {
    const stored = JSON.stringify(index);
    // An OpenSpec change's documents are in the index as parsed documents; only the other files count.
    for (const file of full.filter((f) => !f.path.startsWith('openspec/')))
      for (const line of file.hunks.flatMap((h) => h.lines))
        if (line.text.length > 30)
          expect(stored).not.toContain(JSON.stringify(line.text).slice(1, -1));
  });

  it('locates every target and reads the text a full parse gives', () => {
    for (const listed of targetsOf(index)) {
      const { text: _stored, ...location } = listed as typeof listed & {
        readonly text?: string;
      };
      expect(locateReference(index, location.ref)).toEqual({
        ok: true,
        value: location,
      });
      const read = readTarget(index, parts, location.ref);
      expect(read.ok).toBe(true);
      if (!read.ok) continue;
      const { text, ...rest } = read.value;
      expect(rest).toEqual(location);
      const file = full.find((f) => f.path === location.path);
      if (location.kind === 'file-diff' && file !== undefined)
        expect(text).toBe(diffText(file));
      if (location.kind === 'file' && file !== undefined)
        expect(text).toBe(textOf(files.get(contentPath(file, 'new'))!));
      if (location.kind === 'hunk' && file !== undefined) {
        const n = Number(location.ref.split('#hunk-')[1]);
        expect(text).toBe(diffText(file, file.hunks.slice(n - 1, n)));
      }
    }
    expect(readTarget(source, source.parts, 'bundle').ok).toBe(true);
  });
});

describe('reading a file target without its parts', () => {
  const { index, parts } = indexBundle(loadExample('hello-bundle'));

  it.each([
    'patch:src/greet.ts',
    'patch:src/greet.ts#hunk-1',
    'patch:src/greet.ts#L1-L2',
    'code:src/greet.ts',
    'code:src/greet.ts#old-L1',
  ])('answers not-loaded for %s, never a text', (ref) => {
    expect(readTarget(index, NO_PARTS, ref)).toEqual({
      ok: false,
      error: {
        code: 'not-loaded',
        reason: 'the diff and contents of src/greet.ts are not loaded',
      },
    });
    expect(readTarget(index, parts, ref).ok).toBe(true);
  });

  it('reads only the file the reference names', () => {
    const asked: string[] = [];
    const counted: FileParts = (path) => {
      asked.push(path);
      return parts(path);
    };
    readTarget(index, counted, 'patch:src/greet.ts#L1-L2');
    readTarget(index, counted, 'walk:first-the-greeting-takes-a-name');
    expect(asked).toEqual(['src/greet.ts']);
  });

  it('still says why a reference does not resolve', () => {
    expect(readTarget(index, NO_PARTS, 'code:src/greet.ts#L9')).toEqual(
      locateReference(index, 'code:src/greet.ts#L9'),
    );
  });
});

describe('a summary (bundle-references)', () => {
  it('knows the diff of two hunks of 7 and 12 lines has 19 rows', () => {
    const before = numberedLines(40);
    const after = before
      .replace('line 5\n', '')
      .replace(
        'line 30\nline 31\nline 32\n',
        'thirty\nthirty-one\nthirty-two\n',
      );
    const { index } = indexBundle(
      buildBundle({
        files: { 'src/guard.ts': { before, after } },
        walkthrough: '# T\n',
      }),
    );
    const [file] = index.files;
    expect(file?.hunks.map((h) => [h.header, h.rows])).toEqual([
      ['@@ -2,7 +2,6 @@', 7],
      ['@@ -27,9 +26,9 @@', 12],
    ]);
    expect(file?.rows).toBe(19);
  });

  it('locates lines past the end of a file with the reason a full read gives', () => {
    const { index, parts } = indexBundle(
      buildBundle({
        files: {
          'src/guard.ts': { before: 'a\n', after: numberedLines(30) },
        },
        walkthrough: '# T\n',
      }),
    );
    const located = locateReference(index, 'code:src/guard.ts#L40-L45');
    expect(located).toEqual({
      ok: false,
      error: {
        code: 'unresolved-reference',
        reason: 'src/guard.ts has 30 lines on that side',
      },
    });
    expect(readTarget(index, parts, 'code:src/guard.ts#L40-L45')).toEqual(
      located,
    );
  });

  it('labels a hunk without reading its diff', () => {
    const { index } = indexBundle(
      buildBundle({
        files: {
          'src/guard.ts': {
            before: numberedLines(40),
            after: numberedLines(40)
              .replace('line 5\n', 'five\n')
              .replace('line 30\n', 'thirty\n'),
          },
        },
        walkthrough: '# T\n',
      }),
    );
    expect(locateReference(index, 'patch:src/guard.ts#hunk-2')).toEqual({
      ok: true,
      value: {
        ref: 'patch:src/guard.ts#hunk-2',
        kind: 'hunk',
        label: '@@ -27,7 +27,7 @@ in src/guard.ts',
        path: 'src/guard.ts',
      },
    });
  });

  it('stores no target of a file, and lists them from the summaries', () => {
    const { index } = indexBundle(planBundle());
    expect(
      index.targets.filter((t) => FILE_TARGET_KINDS.includes(t.kind)),
    ).toEqual([]);
    expect(
      targetsOf(index)
        .filter((t) => FILE_TARGET_KINDS.includes(t.kind))
        .map((t) => t.ref),
    ).toEqual([
      'patch:openspec/changes/add-name/design.md',
      'patch:openspec/changes/add-name/design.md#hunk-1',
      'patch:openspec/changes/add-name/design.md#L1-L13',
      'code:openspec/changes/add-name/design.md',
      'code:src/greet.ts',
    ]);
  });
});
