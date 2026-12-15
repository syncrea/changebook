import { err, ok, type Result } from '../result.js';
import type { PatchFile } from './parse.js';

/** Where applying a patch to a file's before-content went wrong. */
export interface ApplyProblem {
  /** The 1-based line of the before-content that differs from the patch. */
  readonly line: number;
  readonly message: string;
}

const splitLines = (
  text: string,
): { readonly lines: readonly string[]; readonly endsWithNewline: boolean } => {
  if (text === '') return { lines: [], endsWithNewline: false };
  const lines = text.split('\n');
  const endsWithNewline = lines.at(-1) === '';
  if (endsWithNewline) lines.pop();
  return { lines, endsWithNewline };
};

/**
 * Applies a text file's hunks to its before-content (`''` for an added file) and answers the after-content,
 * line endings kept byte for byte; or where the before-content does not match the patch.
 */
export const applyHunks = (
  before: string,
  file: PatchFile,
): Result<string, ApplyProblem> => {
  const source = splitLines(before);
  const out: string[] = [];
  let at = 0;
  let endsWithNewline = source.endsWithNewline;
  for (const hunk of file.hunks) {
    const start = hunk.oldLines === 0 ? hunk.oldStart : hunk.oldStart - 1;
    if (start < at || start > source.lines.length)
      return err({
        line: start + 1,
        message: `hunk ${hunk.n} starts outside the file`,
      });
    out.push(...source.lines.slice(at, start));
    at = start;
    for (const line of hunk.lines) {
      if (line.kind === 'add') {
        out.push(line.text);
        continue;
      }
      if (source.lines[at] !== line.text)
        return err({
          line: at + 1,
          message: `line ${at + 1} differs from hunk ${hunk.n}`,
        });
      at++;
      if (line.kind === 'context') out.push(line.text);
    }
    if (at === source.lines.length) {
      const lastNew = hunk.lines.filter((line) => line.kind !== 'del').at(-1);
      endsWithNewline =
        lastNew === undefined
          ? source.endsWithNewline
          : lastNew.noNewline !== true;
    }
  }
  out.push(...source.lines.slice(at));
  if (out.length === 0) return ok('');
  return ok(out.join('\n') + (endsWithNewline ? '\n' : ''));
};
