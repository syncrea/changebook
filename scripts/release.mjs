#!/usr/bin/env node
// `npm run release` (add-public-release D6): turns the pending version plans into the next version of changebook,
// writes it into every manifest (scripts/version-sync.mjs) and the CLI bundle (`nx build cli`), adds its entry to
// `CHANGELOG.md`, and makes the release commit and the tag `v<version>`. It publishes nothing and pushes nothing:
// `git push --follow-tags` does, and the tag's workflow (.github/workflows/release.yml) publishes.
//
// A release is made only on `main` with a clean working tree, so the tag points at a commit everyone has;
// `npm run release:dry` (`--dry-run`) shows what would happen from anywhere. A version given as an argument
// (`npm run release -- 0.5.0-rc.1`) replaces the one the version plans would give.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { releaseChangelog, releaseVersion } from 'nx/release';

import { syncVersion } from './version-sync.mjs';

const ROOT = join(import.meta.dirname, '..');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', short: 'd', default: false },
    verbose: { type: 'boolean', default: false },
  },
});
const dryRun = values['dry-run'];
const verbose = values.verbose;
const [specifier] = positionals;

/** Runs a command; stops the release when it fails. Answers its trimmed output (when not inherited). */
const run = (command, args, { inherit = false } = {}) => {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
  });
  if (result.status !== 0) {
    process.stderr.write(
      `${command} ${args.join(' ')} failed${inherit ? '' : `: ${result.stderr}`}\n`,
    );
    process.exit(1);
  }
  return inherit ? '' : result.stdout.trim();
};

if (!dryRun) {
  // npm of an older Node rewrites package-lock.json beyond the version (Nx updates the lock with it).
  if (Number(process.versions.node.split('.')[0]) < 24) {
    process.stderr.write(
      `A release needs the Node of .nvmrc (24), not ${process.versions.node}.\n`,
    );
    process.exit(1);
  }
  const branch = run('git', ['branch', '--show-current']);
  if (branch !== 'main') {
    process.stderr.write(
      `A release is made on main only (this is ${branch || 'a detached HEAD'}). Try npm run release:dry.\n`,
    );
    process.exit(1);
  }
  if (run('git', ['status', '--porcelain']) !== '') {
    process.stderr.write(
      'The working tree has changes: commit or set them aside before a release.\n',
    );
    process.exit(1);
  }
}

// 1. The version: from the version plans (or the argument), written into packages/cli/package.json and the lock.
const { workspaceVersion, projectsVersionData, releaseGraph } =
  await releaseVersion({ specifier, dryRun, verbose, stageChanges: true });
if (!workspaceVersion) {
  process.stdout.write(
    'Nothing to release: no version plan is pending (npm run release:plan adds one).\n',
  );
  process.exit(0);
}

// 2. The other manifests and the CLI bundle (it carries the version), staged for the release commit.
// (In a dry run Nx has not written packages/cli/package.json, so it is left out of the report.)
const synced = (await syncVersion(ROOT, workspaceVersion, { dryRun })).filter(
  (file) => !dryRun || file !== 'packages/cli/package.json',
);
for (const file of synced)
  process.stdout.write(
    `${dryRun ? 'Would write' : 'Wrote'} ${workspaceVersion} into ${file}\n`,
  );
if (dryRun) {
  process.stdout.write(
    'Would rebuild the CLI (npx nx build cli) and add plugin/ to the release commit\n',
  );
} else {
  run('npx', ['nx', 'build', 'cli', '--skip-nx-cache'], { inherit: true });
  run('git', ['add', '--', 'plugin', ...synced]);
}

// 3. The changelog entry, the commit and the tag (the version plans are removed in the same commit).
await releaseChangelog({
  version: workspaceVersion,
  versionData: projectsVersionData,
  releaseGraph,
  dryRun,
  verbose,
});

process.stdout.write(
  dryRun
    ? `\nDry run: v${workspaceVersion} would be committed and tagged. Nothing was changed.\n`
    : `\nv${workspaceVersion} is committed and tagged. Push it: git push --follow-tags\n`,
);
