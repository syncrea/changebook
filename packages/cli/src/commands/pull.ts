import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { readArchive, writeBundleFolder } from '@changebook/format/archive';
import { apiPaths } from '@changebook/format/contract';

import {
  BUNDLES_DIR,
  checkId,
  excludeBundles,
  findBundle,
  folderDigest,
  readBundleRecord,
  readState,
  updateState,
  writeBundleRecord,
} from '../lib/bundle-folder.js';
import { createClient } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { repositoryRoot } from '../lib/git.js';
import { bundleOnServer } from './publish.js';

/** The options of `changebook pull`. */
export interface PullOptions {
  readonly version?: number;
  readonly force?: boolean;
  readonly server?: string;
}

const entriesOf = async (dir: string): Promise<readonly string[]> => {
  try {
    return await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
};

/** Whether a bundle folder holds work that was never published or pulled as it is now. */
const hasUnpublishedWork = async (dir: string): Promise<boolean> => {
  if ((await entriesOf(dir)).length === 0) return false;
  const { digest } = await readState(dir);
  return digest === undefined || digest !== (await folderDigest(dir));
};

/**
 * `changebook pull [<id>] [--version <n>]` (D10): unpacks a published version into `.changebook/<id>/`,
 * refusing to overwrite work since the last publish unless `--force`. The answers of that version are left
 * out of `bundle.json`, so the next round starts empty, as after a publish.
 */
export const pull = async (
  ctx: Context,
  idArg: string | undefined,
  options: PullOptions,
): Promise<void> => {
  const root = await repositoryRoot(ctx);
  const id =
    idArg === undefined
      ? (await findBundle(root, undefined)).id
      : checkId(idArg);
  const dir = join(root, BUNDLES_DIR, id);
  if (options.force !== true && (await hasUnpublishedWork(dir)))
    fail(
      EXIT.refused,
      `${join(BUNDLES_DIR, id)} has changes since its last publish: --force overwrites them`,
    );
  const client = await createClient(ctx, options.server);
  const meta = await client.meta();
  const version =
    options.version ??
    (await bundleOnServer(client, id))?.latestVersion ??
    fail(EXIT.refused, `the server has no bundle ${id}`);
  const answer = await client.call('GET', apiPaths.archive(id, version));
  const files = await readArchive(
    answer.bytes ?? new Uint8Array(),
    meta.limits,
  );
  if (!files.ok)
    return fail(
      EXIT.refused,
      `the archive of ${id} v${version} is unreadable: ${files.error.message}`,
    );
  const { seenRound } = await readState(dir);
  await rm(dir, { recursive: true, force: true });
  const written = await writeBundleFolder(dir, files.value);
  if (!written.ok) return fail(EXIT.refused, written.error);
  const {
    addresses: _a,
    versionNote: _n,
    ...record
  } = await readBundleRecord(dir);
  await writeBundleRecord(dir, record);
  await excludeBundles(ctx, root);
  await updateState(dir, {
    server: client.server,
    version,
    digest: await folderDigest(dir),
    ...(seenRound === undefined ? {} : { seenRound }),
  });
  ctx.out(`pulled ${id} v${version} into ${join(BUNDLES_DIR, id)}`);
};
