import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { FORMAT, slug } from '@changebook/format';

import {
  BUNDLES_DIR,
  checkId,
  excludeBundles,
  writeBundleRecord,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import { CLI_VERSION } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { defaultTokenName, readCredentials } from '../lib/credentials.js';
import {
  currentBranch,
  defaultBranch,
  repositoryRoot,
  resolveCommit,
  tryGit,
} from '../lib/git.js';
import { addOpenSpec, findOpenSpecChange } from './add-openspec.js';
import { addPatch } from './add-patch.js';

/** The options of `changebook init`. */
export interface InitOptions {
  readonly base?: string;
  readonly openspec?: string;
  readonly author?: string;
  /** Start a plan (add-plan-phase D3): `phase: plan`; else `build`. */
  readonly plan?: boolean;
}

/** The writing rules' short form, the walkthrough's first comment. */
const RULES =
  '<!-- Tell the change as a story: one ## step per stage, in the order it was built or is best understood; link every claim to `changebook refs` references; draw a Mermaid diagram where structure helps; then remove this line. -->';

/** A branch name as a bundle id: its slug, at most 64 characters. */
export const idFromBranch = (branch: string): string =>
  slug(branch.replace(/^(feat|fix|chore|docs|refactor)\//, ''))
    .slice(0, 64)
    .replace(/-+$/, '');

/** The title of an OpenSpec proposal: its first heading without a `Proposal:` prefix. */
export const proposalTitle = (source: string): string | undefined => {
  const heading = /^#\s+(.+?)\s*#*\s*$/m.exec(source)?.[1];
  return heading?.replace(/^proposal:\s*/i, '').trim() || undefined;
};

/** The step headings an OpenSpec change's task groups suggest (`## 1. The option` → `The option`). */
export const taskGroups = (tasks: string): readonly string[] =>
  [...tasks.matchAll(/^##\s+(.+?)\s*$/gm)]
    .map((match) => (match[1] ?? '').replace(/^\d+(\.\d+)*\.?\s+/, ''))
    .filter((heading) => heading !== '');

/** The walkthrough a bundle starts with. */
export const walkthroughSkeleton = (
  title: string,
  steps: readonly string[],
): string =>
  [
    `# ${title}`,
    '',
    RULES,
    '',
    ...steps.flatMap((step) => [`## ${step}`, '']),
  ].join('\n');

const readOptional = async (path: string): Promise<string | undefined> => {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
};

const exists = async (path: string): Promise<boolean> => {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
};

/** The author: `--author`, else `CHANGEBOOK_AUTHOR`, else the token's name (stored, or the one it will get). */
const authorOf = async (
  ctx: Context,
  flag: string | undefined,
): Promise<string> => {
  const named = flag ?? ctx.env['CHANGEBOOK_AUTHOR'];
  if (named !== undefined && named !== '') return named.slice(0, 120);
  const stored = await readCredentials(ctx);
  const server = ctx.env['CHANGEBOOK_URL']?.replace(/\/+$/, '');
  const credential =
    stored.find((c) => c.server === server) ??
    (stored.length === 1 ? stored[0] : undefined);
  return (credential?.name ?? defaultTokenName()).slice(0, 120);
};

/** The merge base of HEAD with the default branch, or `--base`. */
const baseOf = async (
  ctx: Context,
  root: string,
  flag: string | undefined,
): Promise<string> => {
  if (flag !== undefined) return resolveCommit(ctx, root, flag);
  const branch = await defaultBranch(ctx, root);
  if (branch === undefined)
    return fail(
      EXIT.usage,
      'no default branch (main, master, origin/HEAD): give --base <ref>',
    );
  const base = await tryGit(ctx, root, ['merge-base', branch, 'HEAD']);
  return (
    base ??
    fail(EXIT.usage, `HEAD has no merge base with ${branch}: give --base <ref>`)
  );
};

/** The product's name and where it lives: the remote's last path part, else the root folder's name. */
const repoOf = async (
  ctx: Context,
  root: string,
  branch: string | undefined,
): Promise<Record<string, string>> => {
  const remote = await tryGit(ctx, root, ['remote', 'get-url', 'origin']);
  const fromRemote = remote
    ?.replace(/\/+$/, '')
    .split(/[/:]/)
    .at(-1)
    ?.replace(/\.git$/, '');
  const name = (
    fromRemote !== undefined && fromRemote !== '' ? fromRemote : basename(root)
  ).slice(0, 80);
  return {
    name,
    ...(remote === undefined || remote === '' ? {} : { remote }),
    ...(branch === undefined ? {} : { branch }),
  };
};

/** `changebook init [<id>]` (D2, D3): starts a bundle from what git knows, then adds the patch and the change. */
export const init = async (
  ctx: Context,
  idArg: string | undefined,
  options: InitOptions,
): Promise<void> => {
  const root = await repositoryRoot(ctx);
  const changeDir =
    options.openspec === undefined
      ? undefined
      : await findOpenSpecChange(root, options.openspec);
  const branch = await currentBranch(ctx, root);
  const idSource =
    idArg ??
    options.openspec ??
    (branch === undefined ? undefined : idFromBranch(branch));
  const id = checkId(
    idSource ??
      fail(EXIT.usage, 'no branch to name the bundle after: give an id'),
  );
  const folder: BundleFolder = { id, dir: join(root, BUNDLES_DIR, id), root };
  if (await exists(folder.dir))
    fail(EXIT.refused, `${join(BUNDLES_DIR, id)} exists already`);
  const base = await baseOf(ctx, root, options.base);
  const head = await resolveCommit(ctx, root, 'HEAD');
  const proposal =
    changeDir === undefined
      ? undefined
      : await readOptional(join(changeDir, 'proposal.md'));
  const tasks =
    changeDir === undefined
      ? undefined
      : await readOptional(join(changeDir, 'tasks.md'));
  const title = (
    (proposal === undefined ? undefined : proposalTitle(proposal)) ??
    branch ??
    id
  ).slice(0, 120);
  await excludeBundles(ctx, root);
  await mkdir(folder.dir, { recursive: true });
  await writeBundleRecord(folder.dir, {
    format: FORMAT,
    phase: options.plan === true ? 'plan' : 'build',
    id,
    version: 1,
    title,
    summary: '',
    repo: await repoOf(ctx, root, branch),
    base,
    head,
    author: await authorOf(ctx, options.author),
    status: 'in-review',
    createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    files: [],
    tool: { name: 'changebook', version: CLI_VERSION },
  });
  await writeFile(
    join(folder.dir, 'walkthrough.md'),
    walkthroughSkeleton(title, tasks === undefined ? [] : taskGroups(tasks)),
  );
  ctx.out(
    `started ${join(BUNDLES_DIR, id)} (${options.plan === true ? 'plan, ' : ''}${base.slice(0, 7)}..${head.slice(0, 7)})`,
  );
  await addPatch(ctx, folder, { base, head });
  if (options.openspec !== undefined)
    await addOpenSpec(ctx, folder, options.openspec);
  ctx.out(
    'next: write walkthrough.md and the summary in bundle.json, then `changebook check`',
  );
};
