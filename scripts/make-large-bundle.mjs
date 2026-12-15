// Makes a large change (lean-version-index 6.1): a throwaway git repository whose branch `feat/large` changes every
// tenth line of 2 000 TypeScript modules of 40 lines (the shape of the format's `largeBundle`), and its bundle folder
// `.changebook/a-large-change` started with the built CLI, with a walkthrough and a summary, checked. With `--v2` it
// commits a second version in a repository it made before: two lines on top of the 1 500th module (so a thread on
// it moves down by two lines), and refreshes the patch. Publishing is the caller's (the e2e check, the image's smoke
// check), with the server in the environment.
//
// Usage: node scripts/make-large-bundle.mjs <folder> [--files <n>] [--lines <n>] [--v2]
//        The CLI is plugin/bin/changebook (npx nx build cli), or CHANGEBOOK_CLI.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = join(import.meta.dirname, '..');
const CLI =
  process.env.CHANGEBOOK_CLI ?? join(ROOT, 'plugin', 'bin', 'changebook');

/** The bundle's id. */
export const LARGE_ID = 'a-large-change';
/** The path of the i-th module (from 0), as the format's `largeBundlePath`. */
export const largePath = (i) => `src/module-${String(i).padStart(4, '0')}.ts`;
/** The module version 2 changes: the 1 500th. */
export const MOVED = largePath(1499);

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'Example',
  GIT_AUTHOR_EMAIL: 'example@example.org',
  GIT_COMMITTER_NAME: 'Example',
  GIT_COMMITTER_EMAIL: 'example@example.org',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

const codeLine = (file, line, variant = '') =>
  `export const value${line}${variant} = compute(${line}, 'module ${file}');\n`;

const moduleText = (file, lines, changed) =>
  Array.from({ length: lines }, (_, j) => j + 1)
    .map((j) => codeLine(file, j, changed && j % 10 === 0 ? 'Changed' : ''))
    .join('');

const walkthrough = (files) => `# A large change

Every tenth line of ${files} modules changes its name, so the change touches ${files} files with a hunk every ten
lines.

## The first and the 1 500th

[The first module](patch:${largePath(0)}) changes like all the others; [the 1 500th](patch:${MOVED}#L10) is where
the review looks.

\`\`\`mermaid
flowchart LR
  first[the first module] --> later[the 1 500th module]
  click first "patch:${largePath(0)}"
  click later "patch:${MOVED}#L10"
\`\`\`
`;

const tools = (dir, base = process.env) => {
  const env = { ...base, ...GIT_ENV };
  return {
    git: (...args) =>
      execFileSync('git', args, {
        cwd: dir,
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      }),
    // Quiet unless it fails: `check` warns that the walkthrough names 2 of the files.
    cli: (...args) =>
      execFileSync(process.execPath, [CLI, ...args], {
        cwd: dir,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    write: (path, text) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    },
  };
};

/**
 * Makes the repository and the checked bundle folder in `dir` (created; must not hold a repository yet). The CLI
 * runs with `env` (default: this process's), with a fixed git identity.
 */
export const makeLargeChange = (
  dir,
  { files = 2000, lines = 40, env = process.env } = {},
) => {
  if (files < 1500)
    throw new Error(
      `the walkthrough refers to the 1 500th module: --files ${files} is too few`,
    );
  if (existsSync(join(dir, '.git')))
    throw new Error(`${dir} already holds a repository`);
  mkdirSync(dir, { recursive: true });
  const { git, cli, write } = tools(dir, env);
  git('init', '--quiet', '--initial-branch=main');
  for (let i = 0; i < files; i++)
    write(largePath(i), moduleText(i, lines, false));
  git('add', '--all');
  git('commit', '--quiet', '-m', 'modules');
  git('checkout', '--quiet', '-b', 'feat/large');
  for (let i = 0; i < files; i++)
    write(largePath(i), moduleText(i, lines, true));
  git('add', '--all');
  git('commit', '--quiet', '-m', 'rename every tenth value');
  cli('init', LARGE_ID, '--base', 'main');
  const bundle = join(dir, '.changebook', LARGE_ID);
  writeFileSync(join(bundle, 'walkthrough.md'), walkthrough(files));
  const meta = JSON.parse(readFileSync(join(bundle, 'bundle.json'), 'utf8'));
  meta.title = 'A large change';
  meta.summary = `Every tenth value of ${files} modules gets a new name.`;
  writeFileSync(
    join(bundle, 'bundle.json'),
    `${JSON.stringify(meta, null, 2)}\n`,
  );
  cli('check');
  return bundle;
};

/** Commits version 2 in a repository {@link makeLargeChange} made: two lines on top of {@link MOVED}. */
export const commitLargeV2 = (dir, { env = process.env } = {}) => {
  const { git, cli, write } = tools(dir, env);
  const text = readFileSync(join(dir, MOVED), 'utf8');
  write(MOVED, `// version 2\n// moves every line down by two\n${text}`);
  git('add', '--all');
  git('commit', '--quiet', '-m', 'two lines on top of the 1 500th module');
  cli('add-patch');
  cli('check');
};

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      files: { type: 'string', default: '2000' },
      lines: { type: 'string', default: '40' },
      v2: { type: 'boolean', default: false },
    },
  });
  const [folder] = positionals;
  if (folder === undefined) {
    console.error(
      'usage: node scripts/make-large-bundle.mjs <folder> [--files <n>] [--lines <n>] [--v2]',
    );
    process.exit(2);
  }
  const dir = resolve(folder);
  const started = Date.now();
  if (values.v2) commitLargeV2(dir);
  else
    makeLargeChange(dir, {
      files: Number(values.files),
      lines: Number(values.lines),
    });
  console.log(
    `${values.v2 ? 'version 2 of' : 'made'} ${LARGE_ID} in ${dir} (${Date.now() - started} ms)`,
  );
}
