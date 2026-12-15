import { parsePatch, type PatchFile } from '@changebook/format';

import {
  extendRange,
  hangingIndent,
  lineTarget,
  linesReference,
  markedSpan,
  splitLines,
  splitRows,
  unifiedRows,
  type DiffLineRow,
  type DiffRow,
} from './diff-rows';

const numbered = (count: number, at = 1): string[] =>
  Array.from({ length: count }, (_, i) => `line ${at + i}`);

/** A file of 60 lines where line 5 and line 50 change: two hunks with 38 hidden lines between and 7 after. */
const BEFORE = numbered(60);
const AFTER = BEFORE.map((line, i) =>
  i === 4 || i === 49 ? `${line} changed` : line,
);
const PATCH = `diff --git a/src/guard.ts b/src/guard.ts
index 1111111..2222222 100644
--- a/src/guard.ts
+++ b/src/guard.ts
@@ -2,7 +2,7 @@
 line 2
 line 3
 line 4
-line 5
+line 5 changed
 line 6
 line 7
 line 8
@@ -47,7 +47,7 @@
 line 47
 line 48
 line 49
-line 50
+line 50 changed
 line 51
 line 52
 line 53
`;
const file = parsePatch(PATCH).files[0] as PatchFile;
const contents = { before: BEFORE, after: AFTER };

const lines = (rows: readonly DiffRow[]): DiffLineRow[] =>
  rows.filter((row): row is DiffLineRow => row.type === 'line');

describe('the rows of a diff', () => {
  it('shows the lines between and around the hunks as gaps with their counts', () => {
    const gaps = unifiedRows(file, contents).filter((r) => r.type === 'gap');
    expect(gaps).toEqual([
      expect.objectContaining({
        key: 'gap-1',
        oldFirst: 1,
        newFirst: 1,
        count: 1,
      }),
      expect.objectContaining({
        key: 'gap-2',
        oldFirst: 9,
        newFirst: 9,
        count: 38,
      }),
      expect.objectContaining({
        key: 'gap-end',
        oldFirst: 54,
        newFirst: 54,
        count: 7,
      }),
    ]);
  });

  it('expands hidden lines from the bundle’s file with their numbers', () => {
    const rows = unifiedRows(file, contents, new Set(['gap-2']));
    const shown = lines(rows).filter((row) => row.hunk === 0);
    expect(shown).toHaveLength(38);
    expect(shown[0]).toMatchObject({
      oldLine: 9,
      newLine: 9,
      text: 'line 9',
      kind: 'context',
    });
    expect(shown.at(-1)).toMatchObject({
      oldLine: 46,
      newLine: 46,
      text: 'line 46',
    });
    expect(rows.some((row) => row.key === 'gap-2')).toBe(false);
  });

  it('keeps gaps that cannot be expanded when the bundle lacks the file, and knows no end gap then', () => {
    const rows = unifiedRows(file, {});
    const gaps = rows.filter((row) => row.type === 'gap');
    expect(gaps.map((gap) => gap.type === 'gap' && gap.expandable)).toEqual([
      false,
      false,
    ]);
    expect(unifiedRows(file, {}, new Set(['gap-2']))).toEqual(rows);
  });

  it('shows an added and a deleted file without gaps', () => {
    const [added, deleted] = parsePatch(`diff --git a/a.ts b/a.ts
new file mode 100644
--- /dev/null
+++ b/a.ts
@@ -0,0 +1,2 @@
+one
+two
diff --git a/b.ts b/b.ts
deleted file mode 100644
--- a/b.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-one
-two
`).files as [PatchFile, PatchFile];
    expect(
      unifiedRows(added, { after: ['one', 'two'] }).map((r) => r.type),
    ).toEqual(['hunk', 'line', 'line']);
    expect(
      lines(unifiedRows(deleted, { before: ['one', 'two'] })).map((r) => [
        r.side,
        r.line,
      ]),
    ).toEqual([
      ['old', 1],
      ['old', 2],
    ]);
  });

  it('pairs deleted with added lines in a split diff and keeps context on both sides', () => {
    const pairs = splitRows(unifiedRows(file, contents)).filter(
      (row) => row.type === 'pair',
    );
    const change = pairs.find(
      (pair) => pair.type === 'pair' && pair.left?.kind === 'del',
    );
    expect(change).toMatchObject({
      left: { oldLine: 5, kind: 'del' },
      right: { newLine: 5, kind: 'add' },
    });
    const context = pairs[0];
    expect(context?.type === 'pair' && context.left === context.right).toBe(
      true,
    );
  });

  it('marks one band from the first to the last named line, the deleted lines between included', () => {
    const rows = unifiedRows(file, contents);
    const span = markedSpan(rows, {
      lines: { side: 'new', first: 4, last: 6 },
    });
    const marked = rows.slice(span?.first, (span?.last ?? 0) + 1);
    expect(
      marked.map((row) => row.type === 'line' && `${row.kind}:${row.line}`),
    ).toEqual(['context:4', 'del:5', 'add:5', 'context:6']);
    expect(
      markedSpan(rows, { lines: { side: 'new', first: 30, last: 31 } }),
    ).toBeNull();
    expect(markedSpan(rows, { hunk: 2 })).not.toBeNull();
  });

  it('writes the reference of a line on its side and of a picked range', () => {
    const [, del, add] = lines(unifiedRows(file, contents)).slice(2);
    expect(lineTarget('src/guard.ts', del as DiffLineRow)).toBe(
      'patch:src/guard.ts#old-L5',
    );
    expect(lineTarget('src/a b.ts', add as DiffLineRow)).toBe(
      'patch:src/a%20b.ts#L5',
    );
    // "clicks new line number 12 and Shift-clicks 14"
    const range = extendRange(
      { side: 'new', line: 12 },
      { side: 'new', line: 14 },
    );
    expect(linesReference('patch', 'src/guard.ts', range)).toBe(
      'patch:src/guard.ts#L12-L14',
    );
    expect(
      extendRange({ side: 'new', line: 14 }, { side: 'new', line: 12 }),
    ).toEqual({ side: 'new', first: 12, last: 14 });
    expect(
      extendRange({ side: 'new', line: 12 }, { side: 'old', line: 14 }),
    ).toEqual({ side: 'new', first: 12, last: 12 });
  });

  it.each([
    ['const a = 1;', 2],
    ['    return x;', 6],
    ['\t\treturn x;', 6],
    ['', 2],
  ])('indents the continuation of %j by %i columns', (text, columns) => {
    expect(hangingIndent(text)).toBe(columns);
  });

  it('splits a file into lines without a last empty one', () => {
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
    expect(splitLines('a\r\nb')).toEqual(['a\r', 'b']);
    expect(splitLines('')).toEqual([]);
  });
});
