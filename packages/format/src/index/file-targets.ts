import type { PatchFile } from '../patch/parse.js';
import {
  formatReference,
  type LineRange,
  type Reference,
  type Side,
} from '../references/parse.js';
import { ok, type Result } from '../result.js';
import type {
  FilePart,
  FileParts,
  FileSummary,
  Location,
  VersionIndex,
} from './types.js';
import {
  closest,
  notLoaded,
  unresolved,
  type Found,
  type ResolveSource,
  type Unresolved,
} from './unresolved.js';

const span = (first: number, last: number): string =>
  first === last ? `${first}` : `${first}–${last}`;

const linesLabel = (
  lines: LineRange,
  path: string,
  what: 'diff' | 'file',
): string => {
  const noun = lines.first === lines.last ? 'Line' : 'Lines';
  const side =
    lines.side === 'old'
      ? what === 'diff'
        ? ' (old side)'
        : ' (before the change)'
      : '';
  return `${noun} ${span(lines.first, lines.last)} of ${path}${side}`;
};

const MARK = { context: ' ', add: '+', del: '-' } as const;

/** The text of a diff's lines with their markers. */
export const diffText = (file: PatchFile, hunks = file.hunks): string =>
  hunks
    .flatMap((hunk) => [
      hunk.header,
      ...hunk.lines.map((l) => `${MARK[l.kind]}${l.text}`),
    ])
    .join('\n');

/** The touched file a path names: its path after the change, else its old path. */
export const findTouchedFile = (
  source: Pick<VersionIndex, 'files'>,
  path: string,
): FileSummary | undefined =>
  source.files.find((f) => f.path === path) ??
  source.files.find((f) => f.oldPath === path);

/** The lines of one side of a file's diff, by number. */
export const diffSide = (
  file: PatchFile,
  side: Side,
): ReadonlyMap<number, string> => {
  const lines = new Map<number, string>();
  for (const hunk of file.hunks)
    for (const line of hunk.lines) {
      const n = side === 'new' ? line.newLine : line.oldLine;
      if (n !== undefined) lines.set(n, line.text);
    }
  return lines;
};

/** Whether a line of one side is shown in a file's diff, by its hunk headers. */
export const inDiff = (file: FileSummary, side: Side, n: number): boolean =>
  file.hunks.some((hunk) =>
    side === 'new'
      ? n >= hunk.newStart && n < hunk.newStart + hunk.newLines
      : n >= hunk.oldStart && n < hunk.oldStart + hunk.oldLines,
  );

/** The bundle path of a touched file's content on one side, e.g. `files/after/src/a.ts`. */
export const contentPath = (
  file: { readonly path: string; readonly oldPath?: string },
  side: Side,
): string =>
  side === 'new'
    ? `files/after/${file.path}`
    : `files/before/${file.oldPath ?? file.path}`;

/** The folder of the files the story refers to that the patch does not touch (add-plan-phase D4). */
export const CONTEXT_FOLDER = 'files/context/';

/** The bundle path of a context file, e.g. `files/context/src/a.ts`. */
export const contextPath = (path: string): string => `${CONTEXT_FOLDER}${path}`;

/** The lines of a file's content (a last newline ends the last line, it does not start another). */
export const contentLines = (text: string): readonly string[] => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

const pickLines = (
  lines: LineRange,
  get: (n: number) => string | undefined,
): readonly string[] | undefined => {
  const picked: string[] = [];
  for (let n = lines.first; n <= lines.last; n++) {
    const line = get(n);
    if (line === undefined) return undefined;
    picked.push(line);
  }
  return picked;
};

/**
 * Adds a file target's text to its location: nothing when only locating (`parts` undefined), `not-loaded` when
 * the file's parts are missing.
 */
const withText = (
  location: Location,
  parts: FileParts | undefined,
  path: string,
  read: (part: FilePart) => string | undefined,
  missing: () => Result<never, Unresolved> = () => notLoaded(path),
): Result<Found, Unresolved> => {
  if (parts === undefined) return ok(location);
  const part = parts(path);
  if (part === undefined) return notLoaded(path);
  const text = read(part);
  return text === undefined ? missing() : ok({ ...location, text });
};

export const resolvePatch = (
  source: ResolveSource,
  parts: FileParts | undefined,
  ref: Extract<Reference, { kind: 'patch' }>,
): Result<Found, Unresolved> => {
  const file = findTouchedFile(source, ref.path);
  if (file === undefined)
    return unresolved(
      `${ref.path} is not in the patch`,
      closest(
        ref.path,
        source.files.map((f) => f.path),
      ),
    );
  const base = { path: file.path };
  if (ref.hunk !== undefined) {
    const n = ref.hunk;
    const hunk = file.hunks[n - 1];
    if (hunk === undefined)
      return unresolved(
        `${file.path} has ${file.hunks.length} hunk(s) in the diff`,
      );
    return withText(
      {
        ...base,
        ref: formatReference({ ...ref, path: file.path }),
        kind: 'hunk',
        label: `${hunk.header} in ${file.path}`,
      },
      parts,
      file.path,
      ({ diff }) =>
        diff === undefined
          ? undefined
          : diffText(diff, diff.hunks.slice(n - 1, n)),
    );
  }
  if (ref.lines !== undefined) {
    const wanted = ref.lines;
    const notInDiff = (): Result<never, Unresolved> =>
      unresolved(
        `lines ${span(wanted.first, wanted.last)} are not in the diff; use ${formatReference(
          { kind: 'code', path: file.path, lines: wanted },
        )}`,
      );
    for (let n = wanted.first; n <= wanted.last; n++)
      if (!inDiff(file, wanted.side, n)) return notInDiff();
    let malformed = false;
    const found = withText(
      {
        ...base,
        ref: formatReference({ kind: 'patch', path: file.path, lines: wanted }),
        kind: 'diff-lines',
        label: linesLabel(wanted, file.path, 'diff'),
        lines: wanted,
      },
      parts,
      file.path,
      ({ diff }) => {
        if (diff === undefined) return undefined;
        const side = diffSide(diff, wanted.side);
        const picked = pickLines(wanted, (n) => side.get(n));
        malformed = picked === undefined;
        return picked?.join('\n');
      },
      () => (malformed ? notInDiff() : notLoaded(file.path)),
    );
    return found;
  }
  return withText(
    {
      ...base,
      ref: formatReference({ kind: 'patch', path: file.path }),
      kind: 'file-diff',
      label: `Diff of ${file.path} (${file.change}, +${file.added} −${file.deleted})`,
    },
    parts,
    file.path,
    ({ diff }) => (diff === undefined ? undefined : diffText(diff)),
  );
};

/** A `code:` reference into a file's content; a context file's is the same on both sides, canonical on the new (D4). */
const resolveContent = (
  path: string,
  count: number,
  wanted: LineRange | undefined,
  unchanged: boolean,
  parts: FileParts | undefined,
  read: (part: FilePart) => string | undefined,
): Result<Found, Unresolved> => {
  const suffix = unchanged ? ' (unchanged)' : '';
  if (wanted === undefined)
    return withText(
      {
        ref: formatReference({ kind: 'code', path }),
        kind: 'file',
        label: `${path}${suffix}`,
        path,
      },
      parts,
      path,
      read,
    );
  const lines: LineRange = unchanged ? { ...wanted, side: 'new' } : wanted;
  if (lines.first < 1 || lines.last > count)
    return unresolved(
      `${path} has ${count} lines${unchanged ? '' : ' on that side'}`,
    );
  return withText(
    {
      ref: formatReference({ kind: 'code', path, lines }),
      kind: 'file-lines',
      label: `${linesLabel(lines, path, 'file')}${suffix}`,
      path,
      lines,
    },
    parts,
    path,
    (part) => {
      const content = read(part);
      return content === undefined
        ? undefined
        : contentLines(content)
            .slice(lines.first - 1, lines.last)
            .join('\n');
    },
  );
};

export const resolveCode = (
  source: ResolveSource,
  parts: FileParts | undefined,
  ref: Extract<Reference, { kind: 'code' }>,
): Result<Found, Unresolved> => {
  const side: Side = ref.lines?.side ?? 'new';
  const file =
    side === 'new'
      ? source.files.find((f) => f.path === ref.path)
      : findTouchedFile(source, ref.path);
  if (file === undefined) {
    const context = source.contextFiles.find((c) => c.path === ref.path);
    if (context !== undefined)
      return resolveContent(
        ref.path,
        context.lines,
        ref.lines,
        true,
        parts,
        (part) => part.contents?.new,
      );
    return unresolved(
      `${ref.path} is not a touched file and not bundled for context (${contextPath(ref.path)})`,
      closest(ref.path, [
        ...source.files.map((f) => f.path),
        ...source.context,
      ]),
    );
  }
  const count = file.lines[side];
  return count === undefined
    ? unresolved(
        `the bundle holds no ${side === 'new' ? 'after' : 'before'}-content of ${file.path}`,
      )
    : resolveContent(
        file.path,
        count,
        ref.lines,
        false,
        parts,
        (part) => part.contents?.[side],
      );
};

/** The references of a touched file's targets: its diff, each hunk, each run, its after-content when bundled. */
export const fileTargetRefs = (file: FileSummary): readonly string[] => [
  formatReference({ kind: 'patch', path: file.path }),
  ...file.hunks.map((_, i) =>
    formatReference({ kind: 'patch', path: file.path, hunk: i + 1 }),
  ),
  ...file.runs.map((lines) =>
    formatReference({ kind: 'patch', path: file.path, lines }),
  ),
  ...(file.lines.new === undefined
    ? []
    : [formatReference({ kind: 'code', path: file.path })]),
];
