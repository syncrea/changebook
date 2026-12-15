import type { LineRange, PatchFile, Side } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { pinTone, type PinTone } from '../comments/pin-tone';
import { FILE_DOCK, hunkKey, lineKey, type CoveringPlace } from './diff-marks';
import {
  hangingIndent,
  lineTarget,
  linesReference,
  markedSpan,
  splitRows,
  type DiffGapRow,
  type DiffLineRow,
  type DiffMark,
  type DiffRow,
} from './diff-rows';
import type { CodeLine } from './highlight';

/** The coloured lines of both sides of a file, by line number − 1 (missing while they load or when uncoloured). */
export interface SideTokens {
  readonly old?: readonly (CodeLine | undefined)[];
  readonly new?: readonly (CodeLine | undefined)[];
}

/** One side of a shown line: what its cells need. */
export interface LineCell {
  readonly key: string;
  readonly kind: DiffLineRow['kind'];
  readonly oldLine: number | null;
  readonly newLine: number | null;
  /** `old:5` or `new:12`: what a click on a number picks (`data-ln`). */
  readonly side: Side;
  readonly line: number;
  readonly text: string;
  readonly tokens: CodeLine | undefined;
  /** The hanging indent in columns (the CSS variable `--hang`). */
  readonly hang: number;
  /** The comment target (`data-cb-target`) and its label (`data-cb-label`). */
  readonly target: string;
  readonly label: string;
  readonly marked: boolean;
  readonly markFirst: boolean;
  readonly markLast: boolean;
  /** The places that refer to this line (the gutter bar), or null. */
  readonly covered: readonly CoveringPlace[] | null;
  /** The key of the threads docked under this line, or null. */
  readonly dock: string | null;
  readonly threadCount: number;
  /** Whether the docked threads are folded (the pin's label says what a click does). */
  readonly dockFolded: boolean;
  /** How the pin looks, as comment mode's pins: open (pencil), only drafts (dashed), only resolved (a check). */
  readonly pinTone: PinTone;
  readonly pinLabel: string;
  /** "Referenced in 2 places", the gutter bar's label. */
  readonly coveredLabel: string;
  readonly noNewline: boolean;
  /** `+`, `−` or nothing. */
  readonly sign: string;
  /** The utility classes of its cells: the row's fill and mark rules, each number, the sign, the code. */
  readonly classes: CellClasses;
}

/** The classes of a line's cells (the diff's colours, DESIGN.md "Context Pane and Diff"). */
export interface CellClasses {
  readonly row: string;
  readonly oldNum: string;
  readonly newNum: string;
  readonly sign: string;
  readonly code: string;
}

const ROW_BG: Readonly<Record<DiffLineRow['kind'], string>> = {
  add: 'bg-add',
  del: 'bg-del',
  context: 'bg-paper',
};
const NUM: Readonly<Record<DiffLineRow['kind'], string>> = {
  add: 'bg-add-num text-add-text',
  del: 'bg-del-num text-del-text',
  context: 'text-gutter',
};
const SIGN_TEXT: Readonly<Record<DiffLineRow['kind'], string>> = {
  add: '+',
  del: '−',
  context: '',
};
const SIGN: Readonly<Record<DiffLineRow['kind'], string>> = {
  add: 'text-add-text',
  del: 'text-del-text',
  context: 'text-gutter',
};

/**
 * The classes of a line: on the marked side, the number takes the highlighter with its gutter rule (or the faint
 * highlighter where that side has no number); the code takes the highlighter over the row's fill.
 */
export const cellClasses = (
  row: DiffLineRow,
  marked: {
    readonly side: Side;
    readonly first: boolean;
    readonly last: boolean;
  } | null,
): CellClasses => {
  const num = (side: Side, n: number | undefined): string => {
    const pointer = n === undefined ? '' : 'cursor-pointer ';
    if (marked === null || marked.side !== side) return pointer + NUM[row.kind];
    return n === undefined
      ? 'bg-mark-line'
      : `${pointer}bg-mark font-semibold text-ink shadow-[inset_-3px_0_0_var(--color-mark-edge)]`;
  };
  const code =
    marked === null
      ? ''
      : row.kind === 'context'
        ? 'bg-mark-line'
        : row.kind === 'add'
          ? 'bg-mark/45'
          : 'bg-mark/40';
  return {
    row: [
      ROW_BG[row.kind],
      marked?.first === true ? 'border-t border-mark-edge' : '',
      marked?.last === true ? 'border-b border-mark-edge' : '',
    ].join(' '),
    oldNum: num('old', row.oldLine),
    newNum: num('new', row.newLine),
    sign: `${SIGN[row.kind]} ${code}`,
    code,
  };
};

/** What a diff shows, row by row. */
export type DiffItem =
  | { readonly type: 'hunk'; readonly key: string; readonly header: string }
  | {
      readonly type: 'gap';
      readonly key: string;
      readonly count: number;
      /** "Show 30 hidden lines", or "30 unchanged lines" when the bundle lacks the file. */
      readonly text: string;
      readonly expandable: boolean;
    }
  | {
      readonly type: 'line';
      readonly key: string;
      readonly cell: LineCell;
      /** One number column (a whole file) instead of old and new. */
      readonly single?: boolean;
    }
  | {
      readonly type: 'pair';
      readonly key: string;
      readonly left: LineCell | null;
      readonly right: LineCell | null;
      readonly markFirst: boolean;
    }
  | {
      readonly type: 'dock';
      readonly key: string;
      readonly dock: string;
      readonly target: string;
      readonly threads: readonly Thread[];
    };

/** What the items are built from. */
export interface DiffViewSource {
  readonly file: PatchFile;
  readonly rows: readonly DiffRow[];
  readonly mode: 'unified' | 'split';
  readonly mark: DiffMark;
  readonly tokens: SideTokens;
  readonly coverage: ReadonlyMap<string, readonly CoveringPlace[]>;
  readonly docked: ReadonlyMap<string, readonly Thread[]>;
  /** Docks the reader toggled with the line's pin (from folded for resolved ones, see {@link isFolded}). */
  readonly folded: ReadonlySet<string>;
}

/**
 * Whether a line's docked threads are folded: a dock of resolved threads only starts folded (its pin shows the
 * check and unfolds it, as comment mode's resolved pins do), any other starts open; the pin toggles from there.
 */
export const isFolded = (
  source: {
    readonly docked: ReadonlyMap<string, readonly Thread[]>;
    readonly folded: ReadonlySet<string>;
  },
  dock: string,
): boolean =>
  source.folded.has(dock) !== (pinToneOf(source.docked.get(dock)) === 'done');

const pinToneOf = (threads: readonly Thread[] | undefined): PinTone =>
  threads === undefined || threads.length === 0 ? 'open' : pinTone(threads);

/** The keys a line answers to: its own side, and for context lines the old side too. */
const keysOf = (row: DiffLineRow): readonly string[] => {
  const keys: string[] = [];
  if (row.newLine !== undefined) keys.push(lineKey('new', row.newLine));
  if (row.oldLine !== undefined) keys.push(lineKey('old', row.oldLine));
  return keys;
};

/** "1 thread", "3 threads". */
export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const baseName = (path: string): string => path.split('/').at(-1) ?? path;

/** What a cell needs beyond its row: where it is, what refers to it, what docks under it, what is marked. */
interface CellContext {
  readonly target: string;
  readonly fileName: string;
  readonly tokens: CodeLine | undefined;
  readonly covered: readonly CoveringPlace[] | undefined;
  readonly dock: string | null;
  readonly threadCount: number;
  readonly dockFolded: boolean;
  readonly pinTone: PinTone;
  /** The mark on this line: the marked side and whether the line opens or closes the band; null when unmarked. */
  readonly mark: {
    readonly side: Side;
    readonly first: boolean;
    readonly last: boolean;
  } | null;
}

const makeCell = (row: DiffLineRow, context: CellContext): LineCell => ({
  key: row.key,
  kind: row.kind,
  oldLine: row.oldLine ?? null,
  newLine: row.newLine ?? null,
  side: row.side,
  line: row.line,
  text: row.text,
  tokens: context.tokens,
  hang: hangingIndent(row.text),
  target: context.target,
  label: `${row.side === 'new' ? 'Line' : 'Old line'} ${row.line} · ${context.fileName}`,
  marked: context.mark !== null,
  markFirst: context.mark?.first === true,
  markLast: context.mark?.last === true,
  covered: context.covered ?? null,
  dock: context.dock,
  threadCount: context.threadCount,
  dockFolded: context.dockFolded,
  pinTone: context.pinTone,
  pinLabel: `${context.dockFolded ? 'Show' : 'Hide'} ${plural(context.threadCount, context.pinTone === 'done' ? 'resolved thread' : context.pinTone === 'draft' ? 'draft' : 'thread')}`,
  coveredLabel:
    context.covered === undefined
      ? ''
      : `Referenced in ${plural(context.covered.length, 'place')}`,
  noNewline: row.noNewline,
  sign: SIGN_TEXT[row.kind],
  classes: cellClasses(row, context.mark),
});

const cellOf = (
  source: DiffViewSource,
  row: DiffLineRow,
  index: number,
  span: { readonly first: number; readonly last: number } | null,
): LineCell => {
  const keys = keysOf(row);
  const dock = keys.find((k) => source.docked.has(k)) ?? null;
  const marked = span !== null && index >= span.first && index <= span.last;
  return makeCell(row, {
    target: lineTarget(source.file.path, row),
    fileName: baseName(source.file.path),
    tokens: (row.side === 'new' ? source.tokens.new : source.tokens.old)?.[
      row.line - 1
    ],
    covered: keys
      .map((k) => source.coverage.get(k))
      .find((places) => places !== undefined),
    dock,
    threadCount: dock === null ? 0 : (source.docked.get(dock)?.length ?? 0),
    dockFolded: dock !== null && isFolded(source, dock),
    pinTone: pinToneOf(dock === null ? undefined : source.docked.get(dock)),
    mark: marked
      ? {
          side: markSide(source.mark),
          first: span.first === index,
          last: span.last === index,
        }
      : null,
  });
};

const markSide = (mark: DiffMark): Side =>
  mark !== null && 'lines' in mark ? mark.lines.side : 'new';

const gapItem = (row: DiffGapRow): DiffItem => ({
  type: 'gap',
  key: row.key,
  count: row.count,
  text: row.expandable
    ? `Show ${plural(row.count, 'hidden line')}`
    : plural(row.count, 'unchanged line'),
  expandable: row.expandable,
});

/** The dock row under a line or header, unless there is none or it is folded (only a line's pin folds). */
const dockItem = (
  source: DiffViewSource,
  dock: string | null,
  target: string,
  pinned = true,
): DiffItem | undefined => {
  if (dock === null || (pinned && isFolded(source, dock))) return undefined;
  const threads = source.docked.get(dock);
  return threads === undefined
    ? undefined
    : { type: 'dock', key: `dock-${dock}`, dock, target, threads };
};

const fileDock = (source: DiffViewSource): readonly DiffItem[] => {
  const item = dockItem(
    source,
    source.docked.has(FILE_DOCK) ? FILE_DOCK : null,
    `patch:${source.file.path}`,
    false,
  );
  return item === undefined ? [] : [item];
};

/**
 * The items of a file's diff (add-web D6, D9): hunk headers, gaps, lines (or pairs in split view) with their
 * colours, marks, back-link bars and pins, and the docking rows of open threads under their line.
 */
export const diffItems = (source: DiffViewSource): readonly DiffItem[] => {
  const span = markedSpan(source.rows, source.mark);
  const cells = new Map<string, LineCell>();
  source.rows.forEach((row, i) => {
    if (row.type === 'line') cells.set(row.key, cellOf(source, row, i, span));
  });
  const items: DiffItem[] = [...fileDock(source)];
  const pushDock = (cell: LineCell | null | undefined): void => {
    const item =
      cell === null || cell === undefined
        ? undefined
        : dockItem(source, cell.dock, cell.target);
    if (item !== undefined && !items.some((i) => i.key === item.key))
      items.push(item);
  };
  const hunkDock = (n: number): void => {
    const item = dockItem(
      source,
      source.docked.has(hunkKey(n)) ? hunkKey(n) : null,
      `patch:${source.file.path}#hunk-${n}`,
      false,
    );
    if (item !== undefined) items.push(item);
  };
  if (source.mode === 'unified') {
    for (const row of source.rows) {
      if (row.type === 'gap') items.push(gapItem(row));
      else if (row.type === 'hunk') {
        items.push({ type: 'hunk', key: row.key, header: row.header });
        hunkDock(row.n);
      } else {
        const cell = cells.get(row.key) as LineCell;
        items.push({ type: 'line', key: row.key, cell });
        pushDock(cell);
      }
    }
    return items;
  }
  for (const row of splitRows(source.rows)) {
    if (row.type === 'gap') items.push(gapItem(row));
    else if (row.type === 'hunk') {
      items.push({ type: 'hunk', key: row.key, header: row.header });
      hunkDock(row.n);
    } else {
      const left = row.left === undefined ? null : cells.get(row.left.key);
      const right = row.right === undefined ? null : cells.get(row.right.key);
      items.push({
        type: 'pair',
        key: row.key,
        left: left ?? null,
        right: right ?? null,
        markFirst: left?.markFirst === true || right?.markFirst === true,
      });
      pushDock(left);
      pushDock(right);
    }
  }
  return items;
};

/** Cuts the items into chunks that render one after another and skip layout off screen. */
export const chunksOf = <T>(
  items: readonly T[],
  size: number,
): readonly (readonly T[])[] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    chunks.push(items.slice(i, i + size));
  return chunks;
};

/**
 * A chunk's estimated height in pixels, for `contain-intrinsic-size` until it is laid out once: a hunk header or a gap
 * is 25.4 px, any other item a row of 20 px (the desktop measures of lean-version-index D8).
 */
export const chunkHeight = (chunk: readonly DiffItem[]): number =>
  chunk.reduce(
    (height, item) =>
      height + (item.type === 'hunk' || item.type === 'gap' ? 25.4 : 20),
    0,
  );

/** What the items of a whole file are built from (add-web D6, `code:` references). */
export interface WholeFileSource {
  readonly path: string;
  /** The file's lines on `side`: after the change, or before it for `old-` references. */
  readonly lines: readonly string[];
  readonly side: Side;
  /** The lines of that side the diff changed. */
  readonly changed: ReadonlySet<number>;
  readonly mark: LineRange | null;
  readonly tokens: readonly (CodeLine | undefined)[] | undefined;
  readonly coverage: ReadonlyMap<string, readonly CoveringPlace[]>;
  readonly docked: ReadonlyMap<string, readonly Thread[]>;
  readonly folded: ReadonlySet<string>;
}

/**
 * The items of a whole file: every line with its number on its side, the lines the diff changed in the diff's
 * colours, the marked range as the highlighter band, back-link bars, and docked threads. Comment targets are
 * `code:<path>#L12` (`#old-L12` before the change).
 */
export const wholeFileItems = (
  source: WholeFileSource,
): readonly DiffItem[] => {
  const items: DiffItem[] = [];
  const name = baseName(source.path);
  const { mark } = source;
  const markOn = mark !== null && mark.side === source.side ? mark : null;
  source.lines.forEach((text, i) => {
    const line = i + 1;
    const kind: DiffLineRow['kind'] = !source.changed.has(line)
      ? 'context'
      : source.side === 'new'
        ? 'add'
        : 'del';
    const row: DiffLineRow = {
      type: 'line',
      key: `f${line}`,
      kind,
      ...(source.side === 'new' ? { newLine: line } : { oldLine: line }),
      text,
      side: source.side,
      line,
      hunk: 0,
      noNewline: false,
    };
    const key = lineKey(source.side, line);
    const threads = source.docked.get(key);
    const dockFolded = threads !== undefined && isFolded(source, key);
    const marked =
      markOn !== null && line >= markOn.first && line <= markOn.last;
    const cell = makeCell(row, {
      target: linesReference('code', source.path, {
        side: source.side,
        first: line,
        last: line,
      }),
      fileName: name,
      tokens: source.tokens?.[i],
      covered: source.coverage.get(key),
      dock: threads === undefined ? null : key,
      threadCount: threads?.length ?? 0,
      dockFolded,
      pinTone: pinToneOf(threads),
      mark: marked
        ? {
            side: source.side,
            first: line === markOn.first,
            last: line === markOn.last,
          }
        : null,
    });
    items.push({ type: 'line', key: row.key, cell, single: true });
    if (threads !== undefined && !dockFolded)
      items.push({
        type: 'dock',
        key: `dock-${key}`,
        dock: key,
        target: cell.target,
        threads,
      });
  });
  return items;
};
