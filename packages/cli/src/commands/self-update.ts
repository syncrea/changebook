import { execFile } from 'node:child_process';
import { access, constants, readFile, realpath } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { EXIT, fail, type Context } from '../lib/context.js';
import { NPM_PACKAGE } from '../lib/local-server.js';

/** How the running CLI was installed (add-agent-portability D7). */
export type InstallChannel = 'claude-plugin' | 'npx' | 'npm-global' | 'unknown';

/** The marketplace of the public plugin (`changebook@changebook`, D5). */
export const PUBLIC_MARKETPLACE = 'changebook';

/** Claude Code's commands that update the plugin from a marketplace (add-cli D1). */
export const updateCommands = (
  marketplace: string,
): readonly (readonly string[])[] => [
  ['plugin', 'marketplace', 'update', marketplace],
  ['plugin', 'update', `changebook@${marketplace}`],
];

const NPM_UPDATE = ['i', '-g', `${NPM_PACKAGE}@latest`] as const;

const AFTER =
  'then reload the plugins (/reload-plugins) or start a new session, so the new CLI and skill are used';

const slashed = (path: string): string => path.replaceAll('\\', '/');

const isUnder = (path: string, folder: string): boolean => {
  const root = slashed(folder).replace(/\/+$/, '');
  return root !== '' && slashed(path).startsWith(`${root}/`);
};

/** What {@link installChannel} decides from. */
export interface ChannelInput {
  /** The CLI's own file, symbolic links resolved. */
  readonly cliFile: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** `npm root -g`, when npm answered. */
  readonly npmRoot?: string;
}

/**
 * How the CLI was installed, from its own path (D7): a Claude Code plugin folder (under `.claude/plugins`, or
 * under `CLAUDE_PLUGIN_ROOT`), npx's cache (`_npx`), a global npm install (under `npm root -g`); else, with
 * `CLAUDE_PLUGIN_ROOT` set, the plugin; else unknown.
 */
export const installChannel = ({
  cliFile,
  env,
  npmRoot,
}: ChannelInput): InstallChannel => {
  const path = slashed(cliFile);
  const pluginRoot = env['CLAUDE_PLUGIN_ROOT'];
  const hasPluginRoot = pluginRoot !== undefined && pluginRoot !== '';
  if (
    path.includes('/.claude/plugins/') ||
    (hasPluginRoot && isUnder(path, pluginRoot))
  )
    return 'claude-plugin';
  if (path.includes('/_npx/')) return 'npx';
  if (npmRoot !== undefined && isUnder(path, npmRoot)) return 'npm-global';
  return hasPluginRoot ? 'claude-plugin' : 'unknown';
};

/** The marketplace a Claude Code plugin came from (`~/.claude/plugins/cache/<marketplace>/changebook/…`). */
export const marketplaceOf = (cliFile: string): string =>
  /\/\.claude\/plugins\/cache\/([^/]+)\/changebook\//.exec(
    slashed(cliFile),
  )?.[1] ?? PUBLIC_MARKETPLACE;

/** A program on the PATH, if there is one. */
export const findProgram = async (
  ctx: Pick<Context, 'env'>,
  name: string,
): Promise<string | undefined> => {
  for (const dir of (ctx.env['PATH'] ?? '')
    .split(delimiter)
    .filter((d) => d !== '')) {
    const candidate = join(dir, name);
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // not in this folder
    }
  }
  return undefined;
};

const run = (
  ctx: Context,
  program: string,
  args: readonly string[],
  quiet = false,
): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile(
      program,
      args,
      // npm is a `.cmd` on Windows, which only a shell runs.
      { env: { ...ctx.env }, shell: process.platform === 'win32' },
      (error, stdout, stderr) => {
        if (!quiet && stdout !== '') ctx.err(stdout.trimEnd());
        if (!quiet && stderr !== '') ctx.err(stderr.trimEnd());
        if (error === null) resolve(stdout);
        else reject(error);
      },
    );
  });

/** `npm root -g`, symbolic links resolved; undefined without npm. */
const npmRootOf = async (
  ctx: Context,
  npm: string | undefined,
): Promise<string | undefined> => {
  if (npm === undefined) return undefined;
  try {
    return await realpath((await run(ctx, npm, ['root', '-g'], true)).trim());
  } catch {
    return undefined;
  }
};

const cliFileOf = async (ctx: Context): Promise<string> => {
  const file = ctx.cliFile ?? fileURLToPath(import.meta.url);
  return realpath(file).catch(() => file);
};

const updatePlugin = async (ctx: Context, cliFile: string): Promise<void> => {
  const commands = updateCommands(marketplaceOf(cliFile));
  const claude = await findProgram(ctx, 'claude');
  if (claude === undefined) {
    ctx.out('claude is not on the PATH; update the plugin with:');
    for (const args of commands) ctx.out(`  claude ${args.join(' ')}`);
    ctx.out(AFTER);
    return;
  }
  for (const args of commands) {
    ctx.err(`claude ${args.join(' ')}`);
    try {
      await run(ctx, claude, args);
    } catch {
      fail(EXIT.refused, `\`claude ${args.join(' ')}\` failed`);
    }
  }
  ctx.out(`updated the changebook plugin; ${AFTER}`);
};

const updateNpm = async (
  ctx: Context,
  npm: string,
  npmRoot: string,
): Promise<void> => {
  ctx.err(`npm ${NPM_UPDATE.join(' ')}`);
  try {
    await run(ctx, npm, NPM_UPDATE);
  } catch {
    fail(EXIT.refused, `\`npm ${NPM_UPDATE.join(' ')}\` failed`);
  }
  let version = 'the latest version';
  try {
    const manifest = JSON.parse(
      await readFile(join(npmRoot, NPM_PACKAGE, 'package.json'), 'utf8'),
    ) as { readonly version?: unknown };
    if (typeof manifest.version === 'string') version = manifest.version;
  } catch {
    // the install said nothing went wrong; the version stays unnamed
  }
  ctx.out(`updated ${NPM_PACKAGE} to ${version}`);
};

/**
 * `changebook self-update` (add-agent-portability D7): updates the CLI the way it was installed, never by
 * overwriting itself: Claude Code's plugin commands (printed without `claude` on the PATH), `npm i -g` for a global
 * npm install, a hint for npx; otherwise it prints every way.
 */
export const selfUpdate = async (ctx: Context): Promise<void> => {
  const cliFile = await cliFileOf(ctx);
  const npm = await findProgram(
    ctx,
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
  );
  const npmRoot = await npmRootOf(ctx, npm);
  const channel = installChannel({
    cliFile,
    env: ctx.env,
    ...(npmRoot === undefined ? {} : { npmRoot }),
  });
  if (channel === 'claude-plugin') return updatePlugin(ctx, cliFile);
  if (channel === 'npm-global' && npm !== undefined && npmRoot !== undefined)
    return updateNpm(ctx, npm, npmRoot);
  if (channel === 'npx') {
    ctx.out(
      `this changebook runs from npx's cache: npx -y ${NPM_PACKAGE}@latest <command> runs the newest`,
    );
    return;
  }
  ctx.out('update changebook the way it was installed:');
  ctx.out(`  npm:          npm ${NPM_UPDATE.join(' ')}`);
  ctx.out(`  npx:          npx -y ${NPM_PACKAGE}@latest <command>`);
  for (const args of updateCommands(PUBLIC_MARKETPLACE))
    ctx.out(`  Claude Code:  claude ${args.join(' ')}`);
  ctx.out('  the skill (npx skills):  npx skills update');
};
