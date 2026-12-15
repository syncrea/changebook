import { readFileSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  contentPath,
  contextPath,
  diffAt,
  textOf,
  type FilePart,
  type FileParts,
  type FileSummary,
  type PatchFile,
  type PatchRange,
  type VersionIndex,
} from '@changebook/format';

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT';

/** The summary of a touched file by its path (after the change; a deleted file's path it had). */
export const touchedFile = (
  index: VersionIndex,
  path: string,
): FileSummary | undefined => index.files.find((file) => file.path === path);

/** One section of `changes.patch`, read by its byte range: only those bytes leave the disk. */
const readRange = async (
  patchPath: string,
  range: PatchRange,
): Promise<Uint8Array> => {
  const length = Math.max(0, range.end - range.start);
  const handle = await open(patchPath, 'r');
  try {
    const bytes = Buffer.alloc(length);
    let read = 0;
    while (read < length) {
      const { bytesRead } = await handle.read(
        bytes,
        read,
        length - read,
        range.start + read,
      );
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    return bytes.subarray(0, read);
  } finally {
    await handle.close();
  }
};

/**
 * One touched file's diff, parsed from its section of the version's `changes.patch` (lean-version-index D3).
 * `undefined` when the section holds no file.
 */
export const readFileDiff = async (
  folder: string,
  file: FileSummary,
): Promise<PatchFile | undefined> => {
  const bytes = await readRange(join(folder, 'changes.patch'), file.patch);
  return diffAt(bytes, {
    start: 0,
    end: bytes.length,
    line: file.patch.line,
  });
};

const readText = async (path: string): Promise<string | undefined> => {
  try {
    return textOf(await readFile(path));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
};

const readTextSync = (path: string): string | undefined => {
  try {
    return textOf(readFileSync(path));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
};

const contents = (
  old: string | undefined,
  after: string | undefined,
): FilePart['contents'] => ({
  ...(old === undefined ? {} : { old }),
  ...(after === undefined ? {} : { new: after }),
});

/**
 * The parts of one file of a version folder, as `partsFromFiles` makes them from a file map: a touched file's diff
 * (from its byte range) and contents under `files/before|after`, a context file's content as `new`. `undefined`
 * for a path the version neither touches nor bundles for context.
 */
const readPart = async (
  folder: string,
  index: VersionIndex,
  path: string,
): Promise<FilePart | undefined> => {
  const file = touchedFile(index, path);
  if (file !== undefined) {
    const diff = await readFileDiff(folder, file);
    const [old, after] = file.binary
      ? [undefined, undefined]
      : await Promise.all([
          readText(join(folder, contentPath(file, 'old'))),
          readText(join(folder, contentPath(file, 'new'))),
        ]);
    return {
      ...(diff === undefined ? {} : { diff }),
      contents: contents(old, after),
    };
  }
  if (!index.context.includes(path)) return undefined;
  const context = await readText(join(folder, contextPath(path)));
  return context === undefined ? undefined : { contents: { new: context } };
};

/**
 * The parts of the named files of a version folder (lean-version-index D2, D4), read now, one file after the
 * other; the answer is a {@link FileParts} source that knows only those files.
 */
export const readFileParts = async (
  folder: string,
  index: VersionIndex,
  paths: readonly string[],
): Promise<FileParts> => {
  const parts = new Map<string, FilePart | undefined>();
  for (const path of new Set(paths))
    parts.set(path, await readPart(folder, index, path));
  return (path) => parts.get(path);
};

/**
 * A {@link FileParts} source of a version folder that reads a file's contents when it is asked for, synchronously
 * and without keeping them (lean-version-index D5): for `compareVersions`, which reads the contents of only the
 * files whose hashes differ, one at a time, so at most one file's pair is held. It carries no diffs.
 */
export const lazyContents = (
  folder: string,
  index: VersionIndex,
): FileParts => {
  return (path) => {
    const file = touchedFile(index, path);
    if (file === undefined) {
      if (!index.context.includes(path)) return undefined;
      const context = readTextSync(join(folder, contextPath(path)));
      return context === undefined ? undefined : { contents: { new: context } };
    }
    if (file.binary) return { contents: {} };
    return {
      contents: contents(
        readTextSync(join(folder, contentPath(file, 'old'))),
        readTextSync(join(folder, contentPath(file, 'new'))),
      ),
    };
  };
};
