import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

import { unsafePathReason, type BundleFiles } from '../files.js';
import { err, ok, type Result } from '../result.js';

/** Files in a bundle folder that are not part of the bundle (the CLI's state). */
export const FOLDER_STATE_FILES: readonly string[] = ['.state.json'];

/** Reads a bundle folder into a file map; symbolic links and other non-regular entries are left out. */
export const readBundleFolder = async (dir: string): Promise<BundleFiles> => {
  const files = new Map<string, Uint8Array>();
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = relative(dir, join(entry.parentPath, entry.name))
      .split(sep)
      .join('/');
    if (FOLDER_STATE_FILES.includes(path)) continue;
    files.set(path, new Uint8Array(await readFile(join(dir, path))));
  }
  return new Map([...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
};

/** Writes a file map into a folder (which should be new or empty); refuses any unsafe path before writing. */
export const writeBundleFolder = async (
  dir: string,
  files: BundleFiles,
): Promise<Result<void, string>> => {
  for (const path of files.keys()) {
    const unsafe = unsafePathReason(path);
    if (unsafe !== undefined) return err(`${JSON.stringify(path)}: ${unsafe}`);
  }
  for (const [path, bytes] of files) {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: 'wx' });
  }
  return ok(undefined);
};
