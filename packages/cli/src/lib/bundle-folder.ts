import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

import { BUNDLE_ID } from '@changebook/format';
import { readBundleFolder } from '@changebook/format/archive';
import { z } from 'zod';

import { EXIT, fail, type Context } from './context.js';
import { git, tryGit } from './git.js';

/** The folder at a repository's root that holds the bundles in work (add-cli D2). */
export const BUNDLES_DIR = '.changebook';
/** The CLI's own file in a bundle folder; not part of the bundle. */
export const STATE_FILE = '.state.json';

/** What the CLI remembers about a bundle folder (add-cli D2, D10). */
export const folderStateSchema = z.object({
  /** The server it was published to or pulled from. */
  server: z.string().optional(),
  /** The last version published or pulled. */
  version: z.number().int().positive().optional(),
  /** The folder's digest right after that publish or pull: unchanged since when equal. */
  digest: z.string().optional(),
  /** The last review round `comments --wait` printed. */
  seenRound: z.number().int().nonnegative().optional(),
});
export type FolderState = z.infer<typeof folderStateSchema>;

/** A bundle folder in work. */
export interface BundleFolder {
  readonly id: string;
  readonly dir: string;
  /** The repository's root. */
  readonly root: string;
}

/** Writes a file atomically (a temp file renamed over it). */
export const writeAtomic = async (
  file: string,
  content: string | Uint8Array,
  mode?: number,
): Promise<void> => {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, content, mode === undefined ? {} : { mode });
  await rename(temp, file);
};

/** Adds `.changebook/` to the repository's `.git/info/exclude` once (local; nothing in the history changes). */
export const excludeBundles = async (
  ctx: Context,
  root: string,
): Promise<void> => {
  const path = await git(ctx, root, [
    'rev-parse',
    '--git-path',
    'info/exclude',
  ]);
  const file = isAbsolute(path) ? path : join(root, path);
  let current = '';
  try {
    current = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const lines = current.split('\n').map((line) => line.trim());
  if (lines.includes(`${BUNDLES_DIR}/`) || lines.includes(BUNDLES_DIR)) return;
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${current}${separator}${BUNDLES_DIR}/\n`);
};

/** The ids of the bundle folders under `.changebook/`. */
export const bundleIds = async (root: string): Promise<readonly string[]> => {
  try {
    const entries = await readdir(join(root, BUNDLES_DIR), {
      withFileTypes: true,
    });
    return entries
      .filter((entry) => entry.isDirectory() && BUNDLE_ID.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
};

/** Checks a bundle id's shape; exit 2 otherwise. */
export const checkId = (id: string): string =>
  BUNDLE_ID.test(id)
    ? id
    : fail(
        EXIT.usage,
        `${JSON.stringify(id)} is no bundle id (lowercase letters, digits and dashes, at most 64)`,
      );

/**
 * The bundle a command works on: `--bundle <id>`, else the only folder in `.changebook/`, else exit 2.
 * With `mustExist`, a named bundle must have its folder.
 */
export const findBundle = async (
  root: string,
  named: string | undefined,
  mustExist = true,
): Promise<BundleFolder> => {
  const ids = await bundleIds(root);
  if (named !== undefined) {
    const id = checkId(named);
    if (mustExist && !ids.includes(id))
      fail(
        EXIT.usage,
        `there is no bundle ${id} in ${join(root, BUNDLES_DIR)}`,
      );
    return { id, dir: join(root, BUNDLES_DIR, id), root };
  }
  if (ids.length === 1) {
    const id = ids[0] as string;
    return { id, dir: join(root, BUNDLES_DIR, id), root };
  }
  return fail(
    EXIT.usage,
    ids.length === 0
      ? 'there is no bundle here yet: run `changebook init`'
      : `there are several bundles (${ids.join(', ')}): name one with --bundle <id>`,
  );
};

/** Reads `.state.json` of a bundle folder (empty when there is none or it is unreadable). */
export const readState = async (dir: string): Promise<FolderState> => {
  try {
    const parsed = folderStateSchema.safeParse(
      JSON.parse(await readFile(join(dir, STATE_FILE), 'utf8')),
    );
    return parsed.success ? parsed.data : {};
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === 'ENOENT' ||
      error instanceof SyntaxError
    )
      return {};
    throw error;
  }
};

/** Changes `.state.json` of a bundle folder. */
export const updateState = async (
  dir: string,
  change: Partial<FolderState>,
): Promise<FolderState> => {
  const next = { ...(await readState(dir)), ...change };
  await writeAtomic(
    join(dir, STATE_FILE),
    `${JSON.stringify(next, null, 2)}\n`,
  );
  return next;
};

/** `bundle.json` as plain data, for the commands that fill it in step by step (it need not be valid yet). */
export type BundleRecord = Record<string, unknown>;

/** Reads `bundle.json` of a bundle folder as plain data; exit 2 when it is missing, 1 when it is no JSON object. */
export const readBundleRecord = async (dir: string): Promise<BundleRecord> => {
  let text: string;
  try {
    text = await readFile(join(dir, 'bundle.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return fail(EXIT.usage, `${join(dir, 'bundle.json')} is missing`);
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value))
      return value as BundleRecord;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return fail(EXIT.refused, `${join(dir, 'bundle.json')} is not a JSON object`);
};

/** Writes `bundle.json` of a bundle folder. */
export const writeBundleRecord = (
  dir: string,
  record: BundleRecord,
): Promise<void> =>
  writeAtomic(join(dir, 'bundle.json'), `${JSON.stringify(record, null, 2)}\n`);

/** A digest of a bundle folder's files (without `.state.json`): equal digests, equal bundles. */
export const folderDigest = async (dir: string): Promise<string> => {
  const hash = createHash('sha256');
  for (const [path, bytes] of await readBundleFolder(dir)) {
    hash.update(`${path}\0${bytes.length}\0`);
    hash.update(bytes);
  }
  return hash.digest('hex');
};

/**
 * The bundle a server command acts on: `--bundle <id>` (its folder need not exist, nor a repository), else
 * the only folder in `.changebook/`.
 */
export const serverBundle = async (
  ctx: Context,
  named: string | undefined,
): Promise<{ readonly id: string; readonly folder?: BundleFolder }> => {
  const root = await tryGit(ctx, ctx.cwd, ['rev-parse', '--show-toplevel']);
  if (root === undefined) {
    if (named === undefined)
      return fail(
        EXIT.usage,
        `${ctx.cwd} is not in a git repository: name the bundle with --bundle <id>`,
      );
    return { id: checkId(named) };
  }
  const folder = await findBundle(root, named, false);
  return (await bundleIds(root)).includes(folder.id)
    ? { id: folder.id, folder }
    : { id: folder.id };
};
