import type { ChangeKind } from '../schema/bundle.js';

/** One line of a hunk with its numbers: old for context and deleted lines, new for context and added ones. */
export interface PatchLine {
  readonly kind: 'context' | 'add' | 'del';
  /** The line's text without its kind marker and without the newline (a `\r` stays). */
  readonly text: string;
  readonly oldLine?: number;
  readonly newLine?: number;
  /** Followed by `\ No newline at end of file`. */
  readonly noNewline?: boolean;
}

/** One hunk of a file's diff, numbered from 1 within the file. */
export interface Hunk {
  readonly n: number;
  readonly header: string;
  readonly oldStart: number;
  readonly oldLines: number;
  readonly newStart: number;
  readonly newLines: number;
  /** The text after the second `@@` (git's function context). */
  readonly section: string;
  readonly lines: readonly PatchLine[];
}

/** One file of a patch. */
export interface PatchFile {
  /** The path after the change; for a deleted file the path it had. */
  readonly path: string;
  /** The path before the change, for renamed and copied files. */
  readonly oldPath?: string;
  readonly change: ChangeKind;
  readonly binary: boolean;
  readonly oldMode?: string;
  readonly newMode?: string;
  /** The `index` line's object ids and mode, as git wrote them. */
  readonly index?: string;
  readonly similarity?: number;
  readonly additions: number;
  readonly deletions: number;
  readonly hunks: readonly Hunk[];
  /** The 1-based line of `diff --git` in the patch. */
  readonly line: number;
}

/** A line of the patch the parser could not read. */
export interface PatchProblem {
  readonly line: number;
  readonly message: string;
}

/** A parsed patch. */
export interface Patch {
  readonly files: readonly PatchFile[];
  readonly problems: readonly PatchProblem[];
}

const ESCAPES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  '\\': 92,
};

/** Unquotes a path git wrote C-quoted (`"sp\303\244ce.ts"` → `späce.ts`); other paths stay as they are. */
export const unquotePath = (raw: string): string => {
  if (!raw.startsWith('"') || !raw.endsWith('"') || raw.length < 2) return raw;
  const bytes: number[] = [];
  const body = raw.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i] ?? '';
    if (c !== '\\') {
      bytes.push(...new TextEncoder().encode(c));
      continue;
    }
    const next = body[i + 1] ?? '';
    const octal = /^[0-7]{3}/.exec(body.slice(i + 1));
    if (octal !== null) {
      bytes.push(parseInt(octal[0], 8));
      i += 3;
    } else {
      bytes.push(ESCAPES[next] ?? next.charCodeAt(0));
      i += 1;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};

/** Splits the two paths of `diff --git a/x b/y`, quoted or not. */
const headerPaths = (rest: string): readonly [string, string] | undefined => {
  if (rest.startsWith('"')) {
    const end = /^"(?:[^"\\]|\\.)*"/.exec(rest);
    if (end === null) return undefined;
    const second = rest.slice(end[0].length + 1);
    return [unquotePath(end[0]), unquotePath(second)];
  }
  if (rest.endsWith('"')) {
    const start = rest.lastIndexOf(' "');
    return start === -1
      ? undefined
      : [rest.slice(0, start), unquotePath(rest.slice(start + 1))];
  }
  // Unquoted and unrenamed: "a/P b/P" with the same P on both sides.
  const half = (rest.length - 1) / 2;
  if (Number.isInteger(half) && rest.slice(2, half) === rest.slice(half + 3))
    return [rest.slice(0, half), rest.slice(half + 1)];
  const space = rest.indexOf(' b/');
  return space === -1
    ? undefined
    : [rest.slice(0, space), rest.slice(space + 1)];
};

const stripPrefix = (path: string, prefix: 'a/' | 'b/'): string =>
  path.startsWith(prefix) ? path.slice(2) : path;

const sidePath = (raw: string, prefix: 'a/' | 'b/'): string | undefined => {
  const path = unquotePath(raw.replace(/\t.*$/, ''));
  return path === '/dev/null' ? undefined : stripPrefix(path, prefix);
};

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

interface Draft {
  line: number;
  oldPath?: string;
  newPath?: string;
  change: ChangeKind;
  binary: boolean;
  oldMode?: string;
  newMode?: string;
  index?: string;
  similarity?: number;
  hunks: Hunk[];
}

const finish = (draft: Draft): PatchFile => {
  const path =
    draft.change === 'deleted'
      ? (draft.oldPath ?? draft.newPath ?? '')
      : (draft.newPath ?? draft.oldPath ?? '');
  const lines = draft.hunks.flatMap((hunk) => hunk.lines);
  return {
    path,
    ...(draft.change === 'renamed' || draft.change === 'copied'
      ? { oldPath: draft.oldPath ?? path }
      : {}),
    change: draft.change,
    binary: draft.binary,
    ...(draft.oldMode === undefined ? {} : { oldMode: draft.oldMode }),
    ...(draft.newMode === undefined ? {} : { newMode: draft.newMode }),
    ...(draft.index === undefined ? {} : { index: draft.index }),
    ...(draft.similarity === undefined ? {} : { similarity: draft.similarity }),
    additions: lines.filter((l) => l.kind === 'add').length,
    deletions: lines.filter((l) => l.kind === 'del').length,
    hunks: draft.hunks,
    line: draft.line,
  };
};

/** Reads one extended header line of git into the draft; false when it is none. */
const readExtendedHeader = (draft: Draft, text: string): boolean => {
  const header =
    /^(new file mode|deleted file mode|old mode|new mode|rename from|rename to|copy from|copy to|similarity index|dissimilarity index|index) (.*)$/.exec(
      text,
    );
  if (header === null) return false;
  const [, key, value = ''] = header;
  switch (key) {
    case 'new file mode':
      draft.change = 'added';
      draft.newMode = value;
      break;
    case 'deleted file mode':
      draft.change = 'deleted';
      draft.oldMode = value;
      break;
    case 'old mode':
      draft.oldMode = value;
      break;
    case 'new mode':
      draft.newMode = value;
      break;
    case 'rename from':
      draft.change = 'renamed';
      draft.oldPath = unquotePath(value);
      break;
    case 'rename to':
      draft.newPath = unquotePath(value);
      break;
    case 'copy from':
      draft.change = 'copied';
      draft.oldPath = unquotePath(value);
      break;
    case 'copy to':
      draft.newPath = unquotePath(value);
      break;
    case 'similarity index':
      draft.similarity = Number.parseInt(value, 10);
      break;
    case 'dissimilarity index':
      break;
    case 'index':
      draft.index = value;
      break;
  }
  return true;
};

/** Reads a hunk's lines from `at` (the line after its header); answers the hunk and the next line to read. */
const readHunk = (
  lines: readonly string[],
  at: number,
  header: RegExpExecArray,
  n: number,
  problems: PatchProblem[],
): { readonly hunk: Hunk; readonly next: number } => {
  const oldStart = Number(header[1]);
  const oldLines = header[2] === undefined ? 1 : Number(header[2]);
  const newStart = Number(header[3]);
  const newLines = header[4] === undefined ? 1 : Number(header[4]);
  const body: PatchLine[] = [];
  let oldLine = oldStart;
  let newLine = newStart;
  let oldLeft = oldLines;
  let newLeft = newLines;
  let i = at;
  while (
    i < lines.length &&
    (oldLeft > 0 || newLeft > 0 || lines[i]?.startsWith('\\'))
  ) {
    const text = lines[i] ?? '';
    if (text.startsWith('\\')) {
      const last = body.pop();
      if (last !== undefined) body.push({ ...last, noNewline: true });
    } else if (text.startsWith('+')) {
      body.push({ kind: 'add', text: text.slice(1), newLine: newLine++ });
      newLeft--;
    } else if (text.startsWith('-')) {
      body.push({ kind: 'del', text: text.slice(1), oldLine: oldLine++ });
      oldLeft--;
    } else if (text.startsWith(' ') || text === '') {
      body.push({
        kind: 'context',
        text: text.slice(1),
        oldLine: oldLine++,
        newLine: newLine++,
      });
      oldLeft--;
      newLeft--;
    } else {
      problems.push({
        line: i + 1,
        message: 'the hunk ends before its line counts say',
      });
      break;
    }
    i++;
  }
  if (oldLeft > 0 || newLeft > 0)
    problems.push({
      line: at,
      message: 'the hunk is shorter than its header says',
    });
  return {
    hunk: {
      n,
      header: lines[at - 1] ?? '',
      oldStart,
      oldLines,
      newStart,
      newLines,
      section: header[5] ?? '',
      lines: body,
    },
    next: i,
  };
};

/**
 * Parses the output of `git diff --no-color --no-ext-diff --find-renames --full-index` (add-bundle-format D5).
 * Lines it cannot read become problems instead of throwing.
 */
export const parsePatch = (text: string): Patch => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const files: PatchFile[] = [];
  const problems: PatchProblem[] = [];
  let draft: Draft | undefined;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.startsWith('diff --git ')) {
      if (draft !== undefined) files.push(finish(draft));
      const paths = headerPaths(line.slice('diff --git '.length));
      if (paths === undefined)
        problems.push({
          line: i + 1,
          message: 'cannot read the paths of diff --git',
        });
      draft = {
        line: i + 1,
        change: 'modified',
        binary: false,
        hunks: [],
        ...(paths === undefined
          ? {}
          : {
              oldPath: stripPrefix(paths[0], 'a/'),
              newPath: stripPrefix(paths[1], 'b/'),
            }),
      };
      i++;
      continue;
    }
    if (draft === undefined) {
      problems.push({
        line: i + 1,
        message: 'text before the first diff --git',
      });
      i++;
      continue;
    }
    const hunkHeader = HUNK_HEADER.exec(line);
    if (hunkHeader !== null) {
      const { hunk, next } = readHunk(
        lines,
        i + 1,
        hunkHeader,
        draft.hunks.length + 1,
        problems,
      );
      draft.hunks.push(hunk);
      i = next;
      continue;
    }
    if (line.startsWith('--- ')) {
      const path = sidePath(line.slice(4), 'a/');
      if (path !== undefined) draft.oldPath = path;
    } else if (line.startsWith('+++ ')) {
      const path = sidePath(line.slice(4), 'b/');
      if (path !== undefined) draft.newPath = path;
    } else if (
      line.startsWith('Binary files ') ||
      line === 'GIT binary patch'
    ) {
      draft.binary = true;
    } else if (!readExtendedHeader(draft, line)) {
      problems.push({
        line: i + 1,
        message: `unexpected line: ${line.slice(0, 80)}`,
      });
    }
    i++;
  }
  if (draft !== undefined) files.push(finish(draft));
  return { files, problems };
};
