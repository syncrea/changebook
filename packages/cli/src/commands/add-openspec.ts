import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

import { BUNDLE_ID } from '@changebook/format';

import {
  readBundleRecord,
  writeBundleRecord,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import { EXIT, fail, type Context } from '../lib/context.js';

const DOCUMENTS = new Set(['proposal.md', 'design.md', 'tasks.md']);
const SPEC = /^specs\/[^/]+\/spec\.md$/;
const ARCHIVED = /^\d{4}-\d{2}-\d{2}-(.+)$/;

const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
};

/**
 * The folder of an OpenSpec change in a repository: `openspec/changes/<change>/`, else its newest archived
 * copy `openspec/changes/archive/<date>-<change>/`; exit 2 when there is neither.
 */
export const findOpenSpecChange = async (
  root: string,
  change: string,
): Promise<string> => {
  if (!BUNDLE_ID.test(change) || change === 'archive')
    fail(EXIT.usage, `${JSON.stringify(change)} is no OpenSpec change name`);
  const open = join(root, 'openspec/changes', change);
  if (await isDirectory(open)) return open;
  const archive = join(root, 'openspec/changes/archive');
  const archived = (await isDirectory(archive))
    ? (await readdir(archive))
        .filter((name) => ARCHIVED.exec(name)?.[1] === change)
        .sort()
    : [];
  const newest = archived.at(-1);
  return newest === undefined
    ? fail(
        EXIT.usage,
        `there is no OpenSpec change ${change} in ${join(root, 'openspec/changes')}`,
      )
    : join(archive, newest);
};

/** The files of a change folder, relative and `/`-separated. */
const filesOf = async (dir: string): Promise<readonly string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'),
    )
    .sort();

/** Which files of a change folder belong in a bundle (D5): the documents and the delta specs. */
export const openSpecFiles = (
  paths: readonly string[],
): {
  readonly copied: readonly string[];
  readonly left: readonly string[];
} => ({
  copied: paths.filter((path) => DOCUMENTS.has(path) || SPEC.test(path)),
  left: paths.filter((path) => !DOCUMENTS.has(path) && !SPEC.test(path)),
});

/** `changebook add-openspec <change>` (D5): copies the change into the bundle's `openspec/`, replacing it. */
export const addOpenSpec = async (
  ctx: Context,
  folder: BundleFolder,
  change: string,
): Promise<void> => {
  const source = await findOpenSpecChange(folder.root, change);
  const { copied, left } = openSpecFiles(await filesOf(source));
  const target = join(folder.dir, 'openspec');
  await rm(target, { recursive: true, force: true });
  for (const path of copied) {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await cp(join(source, path), join(target, path));
  }
  for (const path of left)
    ctx.err(`warning: left out openspec ${path} (not part of a bundle)`);
  const record = await readBundleRecord(folder.dir);
  await writeBundleRecord(folder.dir, { ...record, openspec: change });
  ctx.out(
    `openspec/: ${copied.length} files of ${relative(folder.root, source)}`,
  );
};
