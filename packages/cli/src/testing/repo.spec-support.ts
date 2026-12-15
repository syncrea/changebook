// A throwaway repository whose commits produce the example bundle (examples/hello-bundle), and a way to run
// the CLI in it: fixed names and times, so the commits come out as the example's on every machine.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable, Writable } from 'node:stream';

import type { Context } from '../lib/context.js';
import { runCli } from '../program.js';

/** The repository's root. */
export const ROOT = join(import.meta.dirname, '../../../..');
/** Mermaid's parser as built into the plugin (the committed file; `build.spec.ts` keeps it fresh). */
export const BUILT_MERMAID = join(ROOT, 'plugin/bin/changebook-mermaid.mjs');
/** The example bundle's folder. */
export const EXAMPLE = join(ROOT, 'examples/hello-bundle');

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'Example',
  GIT_AUTHOR_EMAIL: 'example@example.org',
  GIT_COMMITTER_NAME: 'Example',
  GIT_COMMITTER_EMAIL: 'example@example.org',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

/** A temp folder; removed by {@link Repository.done}. */
export const tempDir = (prefix = 'changebook-cli-'): string =>
  mkdtempSync(join(tmpdir(), prefix));

/** What a run of the CLI gave. */
export interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** A throwaway repository with the CLI's environment (its own config folder, no global git config). */
export interface Repository {
  readonly dir: string;
  readonly env: Record<string, string | undefined>;
  readonly git: (...args: string[]) => string;
  readonly write: (path: string, content: string | Uint8Array) => void;
  readonly read: (path: string) => string;
  readonly commit: (message: string) => string;
  /** Runs `changebook <args>` in the repository (or in `cwd`). */
  readonly run: (
    args: readonly string[],
    options?: {
      cwd?: string;
      env?: Record<string, string | undefined>;
      stdin?: string;
      /** Mermaid's parser file (default: {@link BUILT_MERMAID}). */
      mermaid?: string;
      /** More of the context: the browser opener, the server's module, the stop signal, the CLI's file, a terminal. */
      context?: ContextExtras;
    },
  ) => Promise<Run>;
  readonly done: () => void;
}

const sink = (chunks: string[]): Writable =>
  new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });

/** The parts of a {@link Context} a spec may set beyond the folder, the environment and the streams. */
export type ContextExtras = Partial<
  Pick<
    Context,
    | 'openBrowser'
    | 'serverModule'
    | 'webDir'
    | 'stop'
    | 'cliFile'
    | 'stdin'
    | 'stdoutIsTTY'
  >
>;

/** Runs the CLI in-process with its own folder, environment and streams. */
export const runIn = async (
  cwd: string,
  args: readonly string[],
  env: Record<string, string | undefined>,
  stdin = '',
  mermaid = BUILT_MERMAID,
  extras: ContextExtras = {},
): Promise<Run> => {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(args, {
    cwd,
    env,
    out: (text) => out.push(`${text}\n`),
    err: (text) => err.push(`${text}\n`),
    stdin: Readable.from([stdin]),
    stderr: sink(err),
    mermaid,
    ...extras,
  });
  return { code, stdout: out.join(''), stderr: err.join('') };
};

/** An empty repository on `main`. */
export const repository = (): Repository => {
  const top = tempDir();
  const dir = join(top, 'hello');
  mkdirSync(dir);
  const env: Record<string, string | undefined> = {
    PATH: process.env['PATH'],
    HOME: join(top, 'home'),
    XDG_CONFIG_HOME: join(top, 'config'),
    ...GIT_ENV,
  };
  let commits = 0;
  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: dir,
      env: env as NodeJS.ProcessEnv,
      encoding: 'utf8',
    }).trim();
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'core.autocrlf', 'false');
  return {
    dir,
    env,
    git,
    write: (path, content) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    },
    read: (path) => readFileSync(join(dir, path), 'utf8'),
    commit: (message) => {
      commits++;
      const date = `2026-12-01T10:${String(commits).padStart(2, '0')}:00Z`;
      git('add', '--all', '--', '.', ':!openspec');
      execFileSync(
        'git',
        ['commit', '--quiet', '--allow-empty', '-m', message],
        {
          cwd: dir,
          env: {
            ...env,
            GIT_AUTHOR_DATE: date,
            GIT_COMMITTER_DATE: date,
          } as NodeJS.ProcessEnv,
        },
      );
      return git('rev-parse', 'HEAD');
    },
    run: (args, options = {}) =>
      runIn(
        options.cwd ?? dir,
        args,
        { ...env, ...options.env },
        options.stdin,
        options.mermaid,
        options.context,
      ),
    done: () => rmSync(top, { recursive: true, force: true }),
  };
};

/**
 * The example's repository: `main` with the greeting before, branch `feat/name` with the commit after (the
 * same commits as the example's), and the OpenSpec change `add-name` in the working tree (not committed).
 */
export const exampleRepository = (): Repository => {
  const repo = repository();
  repo.write(
    'src/greet.ts',
    readFileSync(join(EXAMPLE, 'files/before/src/greet.ts')),
  );
  repo.commit('hello');
  repo.git('checkout', '--quiet', '-b', 'feat/name');
  repo.write(
    'src/greet.ts',
    readFileSync(join(EXAMPLE, 'files/after/src/greet.ts')),
  );
  repo.commit('greet by name');
  cpSync(
    join(EXAMPLE, 'openspec'),
    join(repo.dir, 'openspec/changes/add-name'),
    { recursive: true },
  );
  return repo;
};

/** The example's walkthrough. */
export const exampleWalkthrough = (): string =>
  readFileSync(join(EXAMPLE, 'walkthrough.md'), 'utf8');

/** Makes a bundle of the example repository ready to check: the example's walkthrough and a summary. */
export const finishBundle = (repo: Repository, id: string): void => {
  const dir = `.changebook/${id}`;
  repo.write(`${dir}/walkthrough.md`, exampleWalkthrough());
  const json = JSON.parse(repo.read(`${dir}/bundle.json`)) as Record<
    string,
    unknown
  >;
  repo.write(
    `${dir}/bundle.json`,
    JSON.stringify({ ...json, summary: 'Greets a name.' }, null, 2),
  );
};

/** A program on a PATH folder: a shell script. */
export const writeProgram = (
  dir: string,
  name: string,
  script: string,
): void => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), `#!/bin/sh\n${script}\n`);
  chmodSync(join(dir, name), 0o755);
};
