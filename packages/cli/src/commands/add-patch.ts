import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  contentPath,
  LIMITS,
  parsePatch,
  textOf,
  type BundleFile,
  type PatchFile,
} from '@changebook/format';

import {
  readBundleRecord,
  writeBundleRecord,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import { syncContext } from '../lib/context-files.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import {
  DIFF_ARGS,
  gitBytes,
  resolveCommit,
  uncommittedPaths,
} from '../lib/git.js';

/** Where `add-patch` takes the change from. */
export interface PatchRange {
  readonly base?: string;
  readonly head?: string;
}

const COMMIT = /^[0-9a-f]{40}$/;

/** A file's content at a commit, as bytes. */
const show = (
  ctx: Context,
  root: string,
  commit: string,
  path: string,
): Promise<Buffer> => gitBytes(ctx, root, ['show', `${commit}:${path}`]);

/** Writes one touched file's before and after copies and answers its entry of `bundle.json`. */
const writeFileCopies = async (
  ctx: Context,
  folder: BundleFolder,
  file: PatchFile,
  commits: { readonly base: string; readonly head: string },
): Promise<BundleFile> => {
  const listing = {
    path: file.path,
    ...(file.oldPath === undefined ? {} : { oldPath: file.oldPath }),
    change: file.change,
  };
  if (file.binary)
    return {
      ...listing,
      binary: true,
      before: false,
      after: false,
      omitted: 'binary',
    };
  const counts = {
    additions: file.additions,
    deletions: file.deletions,
    binary: false,
  };
  const sides: { path: string; bytes: Buffer }[] = [];
  if (file.change !== 'added')
    sides.push({
      path: contentPath(file, 'old'),
      bytes: await show(
        ctx,
        folder.root,
        commits.base,
        file.oldPath ?? file.path,
      ),
    });
  if (file.change !== 'deleted')
    sides.push({
      path: contentPath(file, 'new'),
      bytes: await show(ctx, folder.root, commits.head, file.path),
    });
  if (sides.some((side) => side.bytes.length > LIMITS.fileBytes))
    return {
      ...listing,
      ...counts,
      before: false,
      after: false,
      omitted: 'too-large',
    };
  for (const side of sides) {
    const target = join(folder.dir, side.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, side.bytes);
  }
  return {
    ...listing,
    ...counts,
    before: file.change !== 'added',
    after: file.change !== 'deleted',
  };
};

/**
 * `changebook add-patch` (D4): writes `changes.patch` with the format's git command, the touched files'
 * copies under `files/` (an earlier run's are removed), and `base`, `head` and `files` of `bundle.json`; then the
 * files bundled for context (add-plan-phase D5), so a file the patch now touches leaves `files/context/`.
 */
export const addPatch = async (
  ctx: Context,
  folder: BundleFolder,
  range: PatchRange = {},
): Promise<void> => {
  const record = await readBundleRecord(folder.dir);
  const stored =
    typeof record['base'] === 'string' && COMMIT.test(record['base'])
      ? record['base']
      : undefined;
  const baseRef =
    range.base ??
    stored ??
    fail(EXIT.usage, 'bundle.json has no base: give --base <ref>');
  const base = await resolveCommit(ctx, folder.root, baseRef);
  const head = await resolveCommit(ctx, folder.root, range.head ?? 'HEAD');
  const patchBytes = await gitBytes(ctx, folder.root, [
    ...DIFF_ARGS,
    base,
    head,
  ]);
  const patch = parsePatch(textOf(patchBytes));
  for (const problem of patch.problems)
    ctx.err(`warning: changes.patch:${problem.line} ${problem.message}`);
  await writeFile(join(folder.dir, 'changes.patch'), patchBytes);
  for (const side of ['before', 'after'])
    await rm(join(folder.dir, 'files', side), { recursive: true, force: true });
  const files: BundleFile[] = [];
  for (const file of patch.files)
    files.push(await writeFileCopies(ctx, folder, file, { base, head }));
  await writeBundleRecord(folder.dir, { ...record, base, head, files });
  const dirty = await uncommittedPaths(ctx, folder.root);
  for (const file of patch.files)
    if (
      dirty.has(file.path) ||
      (file.oldPath !== undefined && dirty.has(file.oldPath))
    )
      ctx.err(
        `warning: ${file.path} has uncommitted changes (not in the bundle)`,
      );
  const additions = patch.files.reduce((sum, f) => sum + f.additions, 0);
  const deletions = patch.files.reduce((sum, f) => sum + f.deletions, 0);
  ctx.out(
    `changes.patch: ${patch.files.length} files, +${additions} −${deletions} (${base.slice(0, 7)}..${head.slice(0, 7)})`,
  );
  await syncContext(ctx, folder, ctx.out);
};
