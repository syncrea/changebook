import {
  encodePath,
  type Hunk,
  type LineRange,
  type PatchFile,
  type PatchLine,
  type Side,
} from '@changebook/format';

/** A line of a diff as the view shows it: its kind, its numbers, its text and its comment target. */
export interface DiffLineRow {
  readonly type: 'line';
  readonly key: string;
  readonly kind: PatchLine['kind'];
  readonly oldLine?: number;
  readonly newLine?: number;
  readonly text: string;
  /** The side its reference counts on: new for added and context lines, old for deleted ones (add-web D9). */
  readonly side: Side;
  /** Its number on {@link DiffLineRow.side}. */
  readonly line: number;
  /** The hunk it belongs to, or 0 for context shown from the file. */
  readonly hunk: number;
  readonly noNewline: boolean;
}

/** A hunk's header line (`@@ -1,5 +1,8 @@ section`). */
export interface DiffHunkRow {
  readonly type: 'hunk';
  readonly key: string;
  readonly n: number;
  readonly header: string;
}

/** Lines the diff does not show: before the first hunk, between two, or after the last. */
export interface DiffGapRow {
  readonly type: 'gap';
  /** Stable across expansions: `gap-<hunk after it>` (or `gap-end`). */
  readonly key: string;
  readonly oldFirst: number;
  readonly newFirst: number;
  readonly count: number;
  /** Whether the lines can be shown (the bundle holds the file's content). */
  readonly expandable: boolean;
}

/** A row of a unified diff. */
export type DiffRow = DiffLineRow | DiffHunkRow | DiffGapRow;

/** The contents of a touched file, split into lines, when the bundle holds them. */
export interface FileContents {
  readonly before?: readonly string[];
  readonly after?: readonly string[];
}

/** Splits a file's text into lines (no trailing empty line for a final newline). */
export const splitLines = (text: string): readonly string[] => {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/** The first and last line a hunk covers on one side (an empty side covers nothing after `start`). */
const span = (
  start: number,
  count: number,
): { readonly begin: number; readonly end: number } =>
  count === 0
    ? { begin: start + 1, end: start }
    : { begin: start, end: start + count - 1 };

const lineRow = (line: PatchLine, hunk: number, i: number): DiffLineRow => {
  const side: Side = line.kind === 'del' ? 'old' : 'new';
  return {
    type: 'line',
    key: `h${hunk}-${i}`,
    kind: line.kind,
    ...(line.oldLine === undefined ? {} : { oldLine: line.oldLine }),
    ...(line.newLine === undefined ? {} : { newLine: line.newLine }),
    text: line.text,
    side,
    line: (side === 'new' ? line.newLine : line.oldLine) ?? 0,
    hunk,
    noNewline: line.noNewline === true,
  };
};

/** The hidden lines as context rows, their text from the file after (else before) the change. */
const contextRows = (
  gap: DiffGapRow,
  contents: FileContents,
): readonly DiffLineRow[] => {
  const rows: DiffLineRow[] = [];
  for (let i = 0; i < gap.count; i++) {
    const oldLine = gap.oldFirst + i;
    const newLine = gap.newFirst + i;
    const text =
      contents.after?.[newLine - 1] ?? contents.before?.[oldLine - 1] ?? '';
    rows.push({
      type: 'line',
      key: `x${oldLine}-${newLine}`,
      kind: 'context',
      oldLine,
      newLine,
      text,
      side: 'new',
      line: newLine,
      hunk: 0,
      noNewline: false,
    });
  }
  return rows;
};

const gapRow = (
  key: string,
  oldFirst: number,
  newFirst: number,
  count: number,
  contents: FileContents,
): DiffGapRow => ({
  type: 'gap',
  key,
  oldFirst,
  newFirst,
  count,
  expandable: contents.after !== undefined || contents.before !== undefined,
});

/** The gap before `hunk`, after lines `oldEnd`/`newEnd` of the previous one; undefined when there is none. */
const gapBefore = (
  hunk: Hunk,
  oldEnd: number,
  newEnd: number,
  contents: FileContents,
): DiffGapRow | undefined => {
  const count = span(hunk.newStart, hunk.newLines).begin - newEnd - 1;
  return count > 0
    ? gapRow(`gap-${hunk.n}`, oldEnd + 1, newEnd + 1, count, contents)
    : undefined;
};

/** The gap after the last hunk, known only when the bundle holds the file. */
const gapAfter = (
  file: PatchFile,
  oldEnd: number,
  newEnd: number,
  contents: FileContents,
): DiffGapRow | undefined => {
  if (file.change === 'deleted') return undefined;
  const total = contents.after?.length;
  if (total === undefined || total <= newEnd) return undefined;
  return gapRow('gap-end', oldEnd + 1, newEnd + 1, total - newEnd, contents);
};

/**
 * The rows of a file's unified diff (add-web D6): each hunk's header and lines, with the hidden lines between
 * them as gaps, or, for the gaps in `expanded`, as context lines from the bundle's files.
 */
export const unifiedRows = (
  file: PatchFile,
  contents: FileContents,
  expanded: ReadonlySet<string> = new Set(),
): readonly DiffRow[] => {
  const rows: DiffRow[] = [];
  let oldEnd = 0;
  let newEnd = 0;
  const addGap = (gap: DiffGapRow | undefined): void => {
    if (gap === undefined) return;
    if (expanded.has(gap.key) && gap.expandable)
      rows.push(...contextRows(gap, contents));
    else rows.push(gap);
  };
  for (const hunk of file.hunks) {
    addGap(gapBefore(hunk, oldEnd, newEnd, contents));
    rows.push({
      type: 'hunk',
      key: `hunk-${hunk.n}`,
      n: hunk.n,
      header: hunk.header,
    });
    hunk.lines.forEach((line, i) => rows.push(lineRow(line, hunk.n, i)));
    oldEnd = span(hunk.oldStart, hunk.oldLines).end;
    newEnd = span(hunk.newStart, hunk.newLines).end;
  }
  addGap(gapAfter(file, oldEnd, newEnd, contents));
  return rows;
};

/** A row of a split diff: the old side on the left, the new side on the right. */
export type SplitRow =
  | DiffHunkRow
  | DiffGapRow
  | {
      readonly type: 'pair';
      readonly key: string;
      readonly left?: DiffLineRow;
      readonly right?: DiffLineRow;
    };

/**
 * The rows of a split diff from the unified rows: context lines on both sides, and in each change the deleted
 * lines beside the added ones, in order.
 */
export const splitRows = (rows: readonly DiffRow[]): readonly SplitRow[] => {
  const out: SplitRow[] = [];
  let dels: DiffLineRow[] = [];
  let adds: DiffLineRow[] = [];
  const flush = (): void => {
    for (let i = 0; i < Math.max(dels.length, adds.length); i++) {
      const left = dels[i];
      const right = adds[i];
      out.push({
        type: 'pair',
        key: `${left?.key ?? ''}|${right?.key ?? ''}`,
        ...(left === undefined ? {} : { left }),
        ...(right === undefined ? {} : { right }),
      });
    }
    dels = [];
    adds = [];
  };
  for (const row of rows) {
    if (row.type === 'line' && row.kind === 'del') {
      if (adds.length > 0) flush();
      dels.push(row);
    } else if (row.type === 'line' && row.kind === 'add') adds.push(row);
    else {
      flush();
      out.push(
        row.type === 'line'
          ? { type: 'pair', key: row.key, left: row, right: row }
          : row,
      );
    }
  }
  flush();
  return out;
};

/** A line range written as a reference fragment: `L12`, `L12-L14`, `old-L5`. */
const linesFragment = (range: LineRange): string =>
  `${range.side === 'old' ? 'old-' : ''}L${range.first}${range.last === range.first ? '' : `-L${range.last}`}`;

/** The reference of lines of a file: `patch:src/a.ts#L12-L14` (or `code:` for the whole-file view). */
export const linesReference = (
  kind: 'patch' | 'code',
  path: string,
  range: LineRange,
): string => `${kind}:${encodePath(path)}#${linesFragment(range)}`;

/** The comment target of a diff line (add-web D9): `patch:<path>#L22`, deleted lines `#old-L5`. */
export const lineTarget = (path: string, row: DiffLineRow): string =>
  linesReference('patch', path, {
    side: row.side,
    first: row.line,
    last: row.line,
  });

/**
 * The range from an anchor line to a second one picked with Shift (add-web D6): on the anchor's side, in order.
 * A second line on the other side keeps the anchor alone.
 */
export const extendRange = (
  anchor: { readonly side: Side; readonly line: number },
  to: { readonly side: Side; readonly line: number },
): LineRange =>
  anchor.side === to.side
    ? {
        side: anchor.side,
        first: Math.min(anchor.line, to.line),
        last: Math.max(anchor.line, to.line),
      }
    : { side: anchor.side, first: anchor.line, last: anchor.line };

/** What a diff marks with the highlighter: lines on one side, or a whole hunk. */
export type DiffMark =
  | { readonly lines: LineRange }
  | { readonly hunk: number }
  | null;

const hits = (row: DiffLineRow, mark: NonNullable<DiffMark>): boolean => {
  if ('hunk' in mark) return row.hunk === mark.hunk;
  const n = mark.lines.side === 'new' ? row.newLine : row.oldLine;
  return n !== undefined && n >= mark.lines.first && n <= mark.lines.last;
};

/**
 * The span of rows a mark covers, as indexes into `rows`: from the first line it names to the last, deleted (or
 * added) lines in between included, so the highlighter reads as one band. Null when no shown line is marked.
 */
export const markedSpan = (
  rows: readonly DiffRow[],
  mark: DiffMark,
): { readonly first: number; readonly last: number } | null => {
  if (mark === null) return null;
  let first = -1;
  let last = -1;
  rows.forEach((row, i) => {
    if (row.type !== 'line' || !hits(row, mark)) return;
    if (first === -1) first = i;
    last = i;
  });
  return first === -1 ? null : { first, last };
};

/** How far a wrapped line's continuation is indented, in columns: its own indentation plus two (tabs count 2). */
export const hangingIndent = (text: string): number => {
  let columns = 0;
  for (const c of text) {
    if (c === ' ') columns += 1;
    else if (c === '\t') columns += 2;
    else break;
  }
  return columns + 2;
};
