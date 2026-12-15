import {
  findTouchedFile,
  locateReference,
  parseReference,
  type FilePart,
  type FileSummary,
  type Reference,
  type Side,
  type VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { splitLines, type DiffMark, type FileContents } from './diff-rows';

/** The key of a line on one side, for the maps below: `new:12`, `old:5`. */
export const lineKey = (side: Side, line: number): string => `${side}:${line}`;

/**
 * A file a view shows: a touched file of the patch (its summary), or a file the story refers to that the change
 * does not touch, by its path (a context file, add-plan-phase D4). A context file is the same on both sides: its
 * lines key on the new side, whichever side a reference names.
 */
export type ShownFile = FileSummary | { readonly context: string };

/** Whether a reference's path names `file` (a touched file under its old or new path, or the context file). */
const names = (index: VersionIndex, path: string, file: ShownFile): boolean =>
  'context' in file
    ? path === file.context && findTouchedFile(index, path) === undefined
    : findTouchedFile(index, path)?.path === file.path;

/** The side a line of `file` keys on: its own, but always the new one for a context file. */
const sideIn = (file: ShownFile, side: Side): Side =>
  'context' in file ? 'new' : side;

/** The context file a `code:` path names in `index`, or undefined when the patch touches it or none is bundled. */
export const contextFileOf = (
  index: VersionIndex,
  path: string,
): { readonly context: string } | undefined =>
  findTouchedFile(index, path) === undefined && index.context.includes(path)
    ? { context: path }
    : undefined;

/** A place that refers to a line, ready to list ("Step 2 · block 1", the place's reference). */
export interface CoveringPlace {
  readonly place: string;
  readonly label: string;
}

/** The most lines one reference marks as covered; a range over a whole large file stays cheap. */
const MAX_COVERED = 5000;

/**
 * Which lines of a touched file (or a context file) the bundle refers to (add-web D6, the gutter bars): per line
 * key, the places that link it with a `patch:` or `code:` reference to lines of this file, on either side. Lines
 * inside a referenced range count, as in the index's back-links.
 */
export const lineCoverage = (
  index: VersionIndex,
  file: ShownFile,
): ReadonlyMap<string, readonly CoveringPlace[]> => {
  const covered = new Map<string, CoveringPlace[]>();
  const labels = new Map<string, string>();
  const labelOf = (place: string): string => {
    let label = labels.get(place);
    if (label === undefined) {
      const target = locateReference(index, place);
      label = target.ok ? target.value.label : place;
      labels.set(place, label);
    }
    return label;
  };
  for (const use of index.refs) {
    if (use.target === undefined) continue;
    const parsed = parseReference(use.target);
    if (!parsed.ok) continue;
    const ref = parsed.value;
    if (ref.kind !== 'patch' && ref.kind !== 'code') continue;
    if (ref.lines === undefined || !names(index, ref.path, file)) continue;
    const side = sideIn(file, ref.lines.side);
    const last = Math.min(ref.lines.last, ref.lines.first + MAX_COVERED);
    for (let n = ref.lines.first; n <= last; n++) {
      const key = lineKey(side, n);
      const places = covered.get(key) ?? [];
      if (!places.some((p) => p.place === use.place))
        places.push({ place: use.place, label: labelOf(use.place) });
      covered.set(key, places);
    }
  }
  return covered;
};

/** What a `patch:` or `code:` reference marks in its file's view: its lines, its hunk, or nothing (the whole file). */
export const markOf = (reference: Reference): DiffMark => {
  if (reference.kind !== 'patch' && reference.kind !== 'code') return null;
  if (reference.lines !== undefined) return { lines: reference.lines };
  if (reference.kind === 'patch' && reference.hunk !== undefined)
    return { hunk: reference.hunk };
  return null;
};

/** Where a thread sits in the version shown: its placed target, else its own. */
const targetOf = (thread: Thread): string | undefined =>
  thread.placement.result === 'outdated'
    ? undefined
    : (thread.placement.target ?? thread.anchor.target);

/** The key under which the threads on a hunk dock: under its header. */
export const hunkKey = (n: number): string => `hunk:${n}`;

/** The key under which the threads on a whole file dock: above its first line. */
export const FILE_DOCK = 'file';

/**
 * The threads on a touched file (or on a context file's whole view), by where they dock in its diff (add-web D9): under the last line of their range
 * on its side (`lineKey`), under a hunk's header (`hunkKey`), or {@link FILE_DOCK} for a comment on the whole file.
 * Open threads and drafts dock; resolved ones only with `showResolved` (folded, as their pin shows them, the way
 * comment mode does); outdated ones never. `kind` picks the threads on the diff (`patch:`) or the whole-file view
 * (`code:`).
 */
export const dockedThreads = (
  index: VersionIndex,
  threads: readonly Thread[],
  file: ShownFile,
  kind: 'patch' | 'code',
  showResolved = false,
): ReadonlyMap<string, readonly Thread[]> => {
  const docked = new Map<string, Thread[]>();
  for (const thread of threads) {
    if (thread.state !== 'open' && !showResolved) continue;
    const target = targetOf(thread);
    if (target === undefined) continue;
    const parsed = parseReference(target);
    if (!parsed.ok || parsed.value.kind !== kind) continue;
    const ref = parsed.value;
    if (!names(index, ref.path, file)) continue;
    const key =
      ref.lines !== undefined
        ? lineKey(sideIn(file, ref.lines.side), ref.lines.last)
        : ref.kind === 'patch' && ref.hunk !== undefined
          ? hunkKey(ref.hunk)
          : FILE_DOCK;
    docked.set(key, [...(docked.get(key) ?? []), thread]);
  }
  return docked;
};

const split = new WeakMap<FilePart, FileContents>();

/**
 * A file's before and after contents from its loaded parts, split into lines (absent when not in the bundle, or not
 * loaded). The same part answers the same lines: a part never changes once loaded.
 */
export const contentsOf = (part: FilePart | undefined): FileContents => {
  if (part === undefined) return {};
  const known = split.get(part);
  if (known !== undefined) return known;
  const { old: before, new: after } = part.contents ?? {};
  const contents = {
    ...(before === undefined ? {} : { before: splitLines(before) }),
    ...(after === undefined ? {} : { after: splitLines(after) }),
  };
  split.set(part, contents);
  return contents;
};

/** The lines of one side the diff changes (added on the new side, deleted on the old one), from its summary. */
export const changedLines = (
  file: Pick<FileSummary, 'runs'>,
  side: Side,
): ReadonlySet<number> => {
  const lines = new Set<number>();
  for (const run of file.runs)
    if (run.side === side)
      for (let n = run.first; n <= run.last; n++) lines.add(n);
  return lines;
};
