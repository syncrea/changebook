import { textOf, type BundleFiles } from '../files.js';
import { parsePatch, type PatchFile } from '../patch/parse.js';
import { contentPath, contextPath } from './file-targets.js';
import type { FilePart, FileParts, PatchRange } from './types.js';

const NEWLINE = 0x0a;

/**
 * The section of `changes.patch` of each parsed file (lean-version-index D1): from the first byte of its
 * `diff --git` line to the next section's, in the patch's UTF-8 bytes. `files` are `parsePatch`'s answer for the
 * same bytes, in its order.
 */
export const patchRanges = (
  patch: Uint8Array,
  files: readonly Pick<PatchFile, 'line'>[],
): readonly PatchRange[] => {
  const wanted = new Set(files.map((file) => file.line));
  const starts = new Map<number, number>();
  let line = 1;
  if (wanted.has(1)) starts.set(1, 0);
  for (let i = 0; i < patch.length; i++)
    if (patch[i] === NEWLINE) {
      line++;
      if (wanted.has(line)) starts.set(line, i + 1);
    }
  return files.map((file, i) => {
    const next = files[i + 1];
    return {
      start: starts.get(file.line) ?? patch.length,
      end:
        next === undefined
          ? patch.length
          : (starts.get(next.line) ?? patch.length),
      line: file.line,
    };
  });
};

/**
 * One touched file's diff, parsed from its section of `changes.patch` (lean-version-index D3): the same as that
 * file in the whole parsed patch. `undefined` when the range holds no file.
 */
export const diffAt = (
  patch: Uint8Array,
  range: PatchRange,
): PatchFile | undefined => {
  const file = parsePatch(textOf(patch.subarray(range.start, range.end)))
    .files[0];
  return file === undefined ? undefined : { ...file, line: range.line };
};

/**
 * The parts of a bundle's files from its file map (the CLI, the checks, specs): each touched file's diff from the
 * parsed patch and its contents under `files/before` and `files/after` (none for binary files), each context
 * file's content as `new`. A path both touched and bundled for context is the touched file.
 */
export const partsFromFiles = (
  files: BundleFiles,
  patch: readonly PatchFile[],
): FileParts => {
  const touched = new Map<string, PatchFile>();
  for (const file of patch)
    if (!touched.has(file.path)) touched.set(file.path, file);
  const read = (path: string): string | undefined => {
    const bytes = files.get(path);
    return bytes === undefined ? undefined : textOf(bytes);
  };
  const cache = new Map<string, FilePart | undefined>();
  const partOf = (path: string): FilePart | undefined => {
    const diff = touched.get(path);
    if (diff !== undefined) {
      const old = diff.binary ? undefined : read(contentPath(diff, 'old'));
      const after = diff.binary ? undefined : read(contentPath(diff, 'new'));
      return {
        diff,
        contents: {
          ...(old === undefined ? {} : { old }),
          ...(after === undefined ? {} : { new: after }),
        },
      };
    }
    const context = read(contextPath(path));
    return context === undefined ? undefined : { contents: { new: context } };
  };
  return (path) => {
    if (!cache.has(path)) cache.set(path, partOf(path));
    return cache.get(path);
  };
};
