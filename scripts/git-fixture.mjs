// Throwaway git repositories for the example bundles and the patch fixtures: fixed names and times, so
// commits (and with them the patches) come out the same on every machine.
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  chmodSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Example',
  GIT_AUTHOR_EMAIL: 'example@example.org',
  GIT_COMMITTER_NAME: 'Example',
  GIT_COMMITTER_EMAIL: 'example@example.org',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

/** The git command of the bundle format (add-bundle-format D5). */
export const DIFF_ARGS = [
  'diff',
  '--no-color',
  '--no-ext-diff',
  '--find-renames',
  '--full-index',
];

/** A repository in a temp folder; `done()` removes it. */
export const repository = () => {
  const dir = mkdtempSync(join(tmpdir(), 'changebook-fixture-'));
  let commits = 0;
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      env: ENV,
      encoding: 'buffer',
      maxBuffer: 1 << 26,
    });
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.quotePath', 'true');
  return {
    dir,
    git,
    write: (path, content, mode) => {
      const file = join(dir, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
      if (mode !== undefined) chmodSync(file, mode);
    },
    remove: (path) => git('rm', '--quiet', path),
    commit: (message) => {
      commits++;
      const date = `2026-12-01T10:${String(commits).padStart(2, '0')}:00Z`;
      git('add', '--all');
      execFileSync(
        'git',
        ['commit', '--quiet', '--allow-empty', '-m', message],
        {
          cwd: dir,
          env: { ...ENV, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
        },
      );
      return git('rev-parse', 'HEAD').toString().trim();
    },
    show: (rev, path) => git('show', `${rev}:${path}`),
    done: () => rmSync(dir, { recursive: true, force: true }),
  };
};

/** Writes a file and its folders. */
export const writeOut = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};
