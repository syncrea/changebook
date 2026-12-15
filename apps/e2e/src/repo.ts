import { execFile, execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { PASSPHRASE, ROOT } from './server.js';

const EXAMPLES = join(ROOT, 'examples');
export const CLI = join(ROOT, 'plugin', 'bin', 'changebook');
const GREET = 'src/greet.ts';

/** What the CLI printed, and how it ended. */
export interface CliRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * A throwaway git repository built like `examples/hello-bundle` (scripts/make-example.mjs): `main` with the
 * greeting, `feat/name` with the change and its OpenSpec change `add-name`; or, started as a plan, like
 * `examples/hello-plan`: `feat/name` with the OpenSpec change only. The CLI runs in it as an agent would, with its
 * own config folder and the server's URL and passphrase in the environment.
 */
export interface AgentRepo {
  readonly dir: string;
  /** The agent's home folder (the local server's data folder is under it by default). */
  readonly home: string;
  /** The bundle folder `.changebook/add-name`. */
  readonly bundle: string;
  /** Runs `changebook <args>`; fails on a non-zero exit unless `allowFail`. */
  readonly cli: (
    args: readonly string[],
    allowFail?: boolean,
  ) => Promise<CliRun>;
  /** Commits the example's second version of the code (an empty name falls back too). */
  readonly commitV2: () => void;
  /** Commits the build of the example plan (`examples/hello-plan-v2`): the code and the decided OpenSpec change. */
  readonly commitBuild: () => void;
  /** Writes files of the repository (paths relative to its root) and commits them. */
  readonly commitFiles: (
    files: Readonly<Record<string, string>>,
    message: string,
  ) => void;
  /** Copies a file of an example bundle into the bundle folder. */
  readonly copyFromExample: (example: string, path: string) => void;
  /** Changes `bundle.json`. */
  readonly editBundle: (
    change: (bundle: Record<string, unknown>) => void,
  ) => void;
  readonly remove: () => void;
}

/** How the repository starts: with the whole change, or with its plan only. */
export type RepoStart = 'change' | 'plan';

/** How the agent's CLI differs from the plugin's with the server in the environment. */
export interface RepoOptions {
  /** The `changebook` file to run (default: `plugin/bin/changebook`). */
  readonly cli?: string;
  /** Variables to set, or to leave out (`undefined`). */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * The environment of an agent whose folders are under `root`: its own home and config folder, a fixed git
 * identity, and the server's URL and passphrase.
 */
export const agentEnv = (
  root: string,
  serverUrl: string,
  extra: Readonly<Record<string, string | undefined>> = {},
): Record<string, string | undefined> => ({
  PATH: process.env['PATH'] ?? '',
  HOME: join(root, 'home'),
  XDG_CONFIG_HOME: join(root, 'config'),
  GIT_AUTHOR_NAME: 'Example',
  GIT_AUTHOR_EMAIL: 'example@example.org',
  GIT_COMMITTER_NAME: 'Example',
  GIT_COMMITTER_EMAIL: 'example@example.org',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  CHANGEBOOK_URL: serverUrl,
  CHANGEBOOK_PASSPHRASE: PASSPHRASE,
  CHANGEBOOK_AUTHOR: 'claude (e2e)',
  ...extra,
});

/** Runs `node <cli> <args>` in `dir`; fails on a non-zero exit unless `allowFail`. */
export const runCli = (
  cli: string,
  dir: string,
  env: Readonly<Record<string, string | undefined>>,
  args: readonly string[],
  allowFail = false,
): Promise<CliRun> =>
  new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [cli, ...args],
      { cwd: dir, env, encoding: 'utf8', timeout: 180_000 },
      (error, stdout, stderr) => {
        const code =
          error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
        const run = { code, stdout, stderr };
        if (code !== 0 && !allowFail)
          reject(
            new Error(
              `changebook ${args.join(' ')} exited ${code}:\n${stdout}\n${stderr}`,
            ),
          );
        else resolve(run);
      },
    );
  });

export const makeRepo = (
  serverUrl: string,
  start: RepoStart = 'change',
  options: RepoOptions = {},
): AgentRepo => {
  const root = mkdtempSync(join(tmpdir(), 'changebook-e2e-agent-'));
  const dir = join(root, 'hello');
  mkdirSync(dir);
  const env = agentEnv(root, serverUrl, options.env);
  const home = join(root, 'home');
  mkdirSync(home);
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' });
  const put = (path: string, from: string): void => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    cpSync(from, join(dir, path), { recursive: true });
  };
  git('init', '--quiet', '--initial-branch=main');
  put(GREET, join(EXAMPLES, 'hello-bundle', 'files', 'before', GREET));
  git('add', '--all');
  git('commit', '--quiet', '-m', 'hello');
  git('checkout', '--quiet', '-b', 'feat/name');
  if (start === 'plan') {
    put('openspec/changes/add-name', join(EXAMPLES, 'hello-plan', 'openspec'));
    git('add', '--all');
    git('commit', '--quiet', '-m', 'plan: add-name');
  } else {
    put(GREET, join(EXAMPLES, 'hello-bundle', 'files', 'after', GREET));
    put(
      'openspec/changes/add-name',
      join(EXAMPLES, 'hello-bundle', 'openspec'),
    );
    git('add', '--all');
    git('commit', '--quiet', '-m', 'greet by name');
  }

  const bundle = join(dir, '.changebook', 'add-name');
  const cli = options.cli ?? CLI;
  return {
    dir,
    home,
    bundle,
    cli: (args, allowFail = false) => runCli(cli, dir, env, args, allowFail),
    commitV2: () => {
      put(GREET, join(EXAMPLES, 'hello-bundle-v2', 'files', 'after', GREET));
      git('add', '--all');
      git('commit', '--quiet', '-m', 'an empty name falls back too');
    },
    commitBuild: () => {
      put(GREET, join(EXAMPLES, 'hello-plan-v2', 'files', 'after', GREET));
      put(
        'openspec/changes/add-name',
        join(EXAMPLES, 'hello-plan-v2', 'openspec'),
      );
      git('add', '--all');
      git('commit', '--quiet', '-m', 'greet by name');
    },
    commitFiles: (files, message) => {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
      }
      git('add', '--all');
      git('commit', '--quiet', '-m', message);
    },
    copyFromExample: (example, path) =>
      cpSync(join(EXAMPLES, example, path), join(bundle, path)),
    editBundle: (change) => {
      const file = join(bundle, 'bundle.json');
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<
        string,
        unknown
      >;
      change(data);
      writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
};
