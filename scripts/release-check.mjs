#!/usr/bin/env node
// `npm run release:check` (add-public-release D6, copied from origami): is a version plan pending for a change people
// notice? Run it before opening a pull request; CI runs it on every pull request. It takes every file changed since the
// branch left the base (`main`, or the ref given with `--base`; committed, staged, unstaged and new), leaves out the
// ignore patterns of `release.versionPlans.ignorePatternsForPlanCheck` in nx.json, and asks Nx which projects the rest
// affects, following dependencies. When that reaches something people run (the CLI, the API, the web, the image) or
// the plugin (`plugin/`: the skill and the bundled CLI), a plan naming `changebook` must be pending in
// `.nx/version-plans/`.
//
// `nx release plan:check` alone is not enough here: it counts only the projects that own a changed file (a change in
// `packages/format`, which is bundled into the CLI and the API, would pass), only committed changes, and not the
// plugin's skill.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import { parseArgs } from 'node:util';

const RELEASED = 'changebook';
/** The projects whose changes people never see on their own (the end-to-end check, the website). */
const NOT_SHIPPED = new Set(['e2e', 'site']);

const { values } = parseArgs({
  options: { base: { type: 'string', default: 'main' } },
});

/** Runs a command and answers its output; stops the check when it fails. */
const run = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    process.stderr.write(
      `${command} ${args.join(' ')} failed:\n${result.stderr}`,
    );
    process.exit(2);
  }
  return result.stdout;
};

const lines = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

const root = run('git', ['rev-parse', '--show-toplevel']).trim();
const nx = JSON.parse(readFileSync(join(root, 'nx.json'), 'utf8'));
const ignore = nx.release?.versionPlans?.ignorePatternsForPlanCheck ?? [];

const base = run('git', ['merge-base', values.base, 'HEAD']).trim();
const changed = [
  ...new Set([
    ...lines(run('git', ['diff', '--name-only', base])),
    ...lines(run('git', ['ls-files', '--others', '--exclude-standard'])),
  ]),
];
const counted = changed.filter(
  (file) => !ignore.some((pattern) => matchesGlob(file, pattern)),
);

if (counted.length === 0) {
  process.stdout.write(
    'No change needs a version plan (only ignored files changed).\n',
  );
  process.exit(0);
}

const npx = (args) => JSON.parse(run('npx', ['nx', ...args]));
const affected = npx([
  'show',
  'projects',
  '--affected',
  `--files=${counted.join(',')}`,
  '--json',
]);
const apps = new Set(npx(['show', 'projects', '--type', 'app', '--json']));
const reached = [
  ...affected.filter(
    (project) =>
      (apps.has(project) || project === 'cli') && !NOT_SHIPPED.has(project),
  ),
  ...(counted.some((file) => file.startsWith('plugin/')) ? ['plugin'] : []),
];

if (reached.length === 0) {
  process.stdout.write(
    'No change reaches what people run; no version plan is needed.\n',
  );
  process.exit(0);
}

const plansDir = join(root, '.nx', 'version-plans');
const planNames = existsSync(plansDir)
  ? readdirSync(plansDir).filter((name) => name.endsWith('.md'))
  : [];
/** A plan names the release group in its front matter (`changebook: minor`). */
const namesReleased = (name) => {
  const text = readFileSync(join(plansDir, name), 'utf8');
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  return new RegExp(`^\\s*['"]?${RELEASED}['"]?\\s*:`, 'm').test(front);
};
const plans = planNames.filter(namesReleased);

if (plans.length > 0) {
  process.stdout.write(
    `A version plan for ${RELEASED} is pending: ${plans.map((name) => `.nx/version-plans/${name}`).join(', ')}.\n`,
  );
  process.exit(0);
}

process.stderr.write(
  [
    `These changes reach ${[...new Set(reached)].join(', ')}, but no version plan for ${RELEASED} is pending:`,
    ...counted.slice(0, 20).map((file) => `  - ${file}`),
    ...(counted.length > 20 ? [`  … and ${counted.length - 20} more`] : []),
    '',
    `Add one with npm run release:plan (or .nx/version-plans/<descriptive-name>.md with "${RELEASED}: patch" or`,
    `"${RELEASED}: minor" in its front matter and one entry written for people), or leave it out when nobody`,
    'notices the change. See docs/releasing.md.',
    '',
  ].join('\n'),
);
process.exit(1);
