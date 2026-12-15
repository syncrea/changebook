import { execFile } from 'node:child_process';

import { CliFailure, EXIT, fail, type Context } from './context.js';

/** The git command of the bundle format (add-bundle-format D5). */
export const DIFF_ARGS: readonly string[] = [
  'diff',
  '--no-color',
  '--no-ext-diff',
  '--find-renames',
  '--full-index',
];

/** Why git failed: its exit code and what it wrote on stderr. */
export class GitError extends Error {
  constructor(
    readonly args: readonly string[],
    readonly stderr: string,
  ) {
    super(`git ${args.join(' ')}: ${stderr.trim() || 'failed'}`);
    this.name = 'GitError';
  }
}

/** Runs git with an argument array (never a shell) in a folder and answers its stdout as bytes. */
export const gitBytes = (
  ctx: Pick<Context, 'env'>,
  cwd: string,
  args: readonly string[],
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        cwd,
        env: { ...ctx.env, GIT_TERMINAL_PROMPT: '0' },
        encoding: 'buffer',
        maxBuffer: 1 << 28,
      },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else reject(new GitError(args, stderr.toString()));
      },
    );
  });

/** Runs git and answers its stdout as trimmed text. */
export const git = async (
  ctx: Pick<Context, 'env'>,
  cwd: string,
  args: readonly string[],
): Promise<string> => (await gitBytes(ctx, cwd, args)).toString('utf8').trim();

/** Runs git and answers `undefined` when it fails (a ref that does not exist, no remote). */
export const tryGit = async (
  ctx: Pick<Context, 'env'>,
  cwd: string,
  args: readonly string[],
): Promise<string | undefined> => {
  try {
    return await git(ctx, cwd, args);
  } catch (error) {
    if (error instanceof GitError) return undefined;
    throw error;
  }
};

/** The root of the repository the context's folder is in; exit 2 outside a repository. */
export const repositoryRoot = async (ctx: Context): Promise<string> => {
  const root = await tryGit(ctx, ctx.cwd, ['rev-parse', '--show-toplevel']);
  return root ?? fail(EXIT.usage, `${ctx.cwd} is not in a git repository`);
};

/** A ref as a full commit hash; exit 2 when it names no commit. */
export const resolveCommit = async (
  ctx: Context,
  root: string,
  ref: string,
): Promise<string> => {
  const hash = await tryGit(ctx, root, [
    'rev-parse',
    '--verify',
    '--quiet',
    `${ref}^{commit}`,
  ]);
  if (hash === undefined || !/^[0-9a-f]{40}$/.test(hash))
    throw new CliFailure(EXIT.usage, `${ref} names no commit`);
  return hash;
};

/** The default branch: origin's HEAD, else a local `main` or `master`. */
export const defaultBranch = async (
  ctx: Context,
  root: string,
): Promise<string | undefined> => {
  const remoteHead = await tryGit(ctx, root, [
    'symbolic-ref',
    '--quiet',
    'refs/remotes/origin/HEAD',
  ]);
  if (remoteHead !== undefined && remoteHead !== '')
    return remoteHead.replace(/^refs\/remotes\//, '');
  for (const name of ['main', 'master'])
    if (
      (await tryGit(ctx, root, [
        'rev-parse',
        '--verify',
        '--quiet',
        `refs/heads/${name}`,
      ])) !== undefined
    )
      return name;
  return undefined;
};

/** The current branch, or `undefined` on a detached HEAD. */
export const currentBranch = async (
  ctx: Context,
  root: string,
): Promise<string | undefined> => {
  const name = await tryGit(ctx, root, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'HEAD',
  ]);
  return name === undefined || name === '' ? undefined : name;
};

/** The paths with uncommitted changes (staged, unstaged or untracked), relative to the root. */
export const uncommittedPaths = async (
  ctx: Context,
  root: string,
): Promise<ReadonlySet<string>> => {
  const raw = (
    await gitBytes(ctx, root, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
    ])
  ).toString('utf8');
  const paths = new Set<string>();
  const entries = raw.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? '';
    if (entry.length < 4) continue;
    paths.add(entry.slice(3));
    // A rename or copy is followed by its source path.
    if (entry[0] === 'R' || entry[0] === 'C') i++;
  }
  return paths;
};
