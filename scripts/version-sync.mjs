#!/usr/bin/env node
// The version-sync step of a release (add-public-release D6): writes the one version of changebook into every
// manifest that carries it, so the CLI, the plugin and the marketplace never drift apart. `npm run release`
// (scripts/release.mjs) runs it after Nx has versioned `packages/cli/package.json` and before the release commit.
//
//   node scripts/version-sync.mjs <version>   writes the version into every manifest present
//   node scripts/version-sync.mjs --check     fails when the manifests present disagree
//   --dry-run                                 says what it would write, writes nothing
//   --root <dir>                              another workspace root (the spec's temp folders)
//
// Manifests that do not exist (yet) are skipped: `plugin/plugin.json` and `.claude-plugin/marketplace.json` come
// with add-agent-portability.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const PLUGIN = 'changebook';

/**
 * The manifests and where their version is: `read` answers the versions a manifest holds, `write` sets them.
 * The CLI's package.json is the source (Nx release versions it); the others follow it.
 */
export const MANIFESTS = [
  {
    file: 'packages/cli/package.json',
    read: (json) => [json.version],
    write: (json, version) => ({ ...json, version }),
  },
  {
    // The server's: `GET /api/meta` answers it as `serverVersion`, and the web shows it.
    file: 'apps/api/package.json',
    read: (json) => [json.version],
    write: (json, version) => ({ ...json, version }),
  },
  {
    // The lock's entry of the server's workspace (Nx updates the CLI's own entry, not this one).
    file: 'package-lock.json',
    read: (json) => [json.packages?.['apps/api']?.version].filter(Boolean),
    write: (json, version) =>
      json.packages?.['apps/api'] === undefined
        ? json
        : {
            ...json,
            packages: {
              ...json.packages,
              'apps/api': { ...json.packages['apps/api'], version },
            },
          },
  },
  {
    file: 'plugin/.claude-plugin/plugin.json',
    read: (json) => [json.version],
    write: (json, version) => ({ ...json, version }),
  },
  {
    file: 'plugin/plugin.json',
    read: (json) => [json.version],
    write: (json, version) => ({ ...json, version }),
  },
  {
    // The marketplace's entry of the plugin (and its own version, if it has one).
    file: '.claude-plugin/marketplace.json',
    read: (json) => [
      ...(json.metadata?.version === undefined ? [] : [json.metadata.version]),
      ...(json.plugins ?? [])
        .filter((p) => p.name === PLUGIN && p.version !== undefined)
        .map((p) => p.version),
    ],
    write: (json, version) => ({
      ...json,
      ...(json.metadata?.version === undefined
        ? {}
        : { metadata: { ...json.metadata, version } }),
      plugins: (json.plugins ?? []).map((p) =>
        p.name === PLUGIN && p.version !== undefined ? { ...p, version } : p,
      ),
    }),
  },
];

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** The versions of the manifests present under `root`: `[{ file, versions }]`. */
export const readVersions = (root) =>
  MANIFESTS.filter((m) => existsSync(join(root, m.file))).map((m) => ({
    file: m.file,
    versions: m.read(readJson(join(root, m.file))),
  }));

/** Problems with the versions under `root`: none when every manifest present says the same version. */
export const checkVersions = (root) => {
  const found = readVersions(root);
  const all = new Set(found.flatMap((f) => f.versions));
  if (all.size <= 1) return [];
  return found.map((f) => `${f.file}: ${f.versions.join(', ') || 'none'}`);
};

/**
 * Writes `version` into every manifest present under `root` (formatted with the workspace's Prettier) and answers
 * the files it changed; with `dryRun`, the files it would change.
 */
export const syncVersion = async (root, version, { dryRun = false } = {}) => {
  // Loaded here, so that `--check` runs without the workspace's packages installed (the release workflow).
  const { format, resolveConfig } = await import('prettier');
  const changed = [];
  for (const manifest of MANIFESTS) {
    const path = join(root, manifest.file);
    if (!existsSync(path)) continue;
    const json = readJson(path);
    if (manifest.read(json).every((v) => v === version)) continue;
    const text = await format(
      JSON.stringify(manifest.write(json, version), null, 2),
      { ...(await resolveConfig(path)), filepath: path },
    );
    if (!dryRun) writeFileSync(path, text);
    changed.push(manifest.file);
  }
  return changed;
};

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      check: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      root: { type: 'string', default: join(import.meta.dirname, '..') },
    },
  });
  if (values.check) {
    const problems = checkVersions(values.root);
    if (problems.length === 0) {
      process.stdout.write('The manifests agree on one version.\n');
      return;
    }
    process.stderr.write(
      `The manifests disagree on the version:\n${problems.map((p) => `  ${p}\n`).join('')}` +
        'Run node scripts/version-sync.mjs <version>.\n',
    );
    process.exitCode = 1;
    return;
  }
  const [version] = positionals;
  if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    process.stderr.write(
      'Usage: node scripts/version-sync.mjs <version> | --check\n',
    );
    process.exitCode = 2;
    return;
  }
  const changed = await syncVersion(values.root, version, {
    dryRun: values['dry-run'],
  });
  const verb = values['dry-run'] ? 'Would write' : 'Wrote';
  process.stdout.write(
    changed.length === 0
      ? `Every manifest already says ${version}.\n`
      : changed.map((file) => `${verb} ${version} into ${file}\n`).join(''),
  );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
