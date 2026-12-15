#!/usr/bin/env node
// Prints the section of one version from CHANGELOG.md, without its heading: the body of the GitHub release that the
// tag's workflow creates (.github/workflows/release.yml). Fails when the changelog has no section for the version.
//
//   node scripts/changelog-section.mjs <version> [changelog]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The lines under `## v<version>` (tools/changelog-renderer.js writes `## v<version> — <date>`) up to the next one. */
export const changelogSection = (changelog, version) => {
  const lines = changelog.split('\n');
  const heading = new RegExp(
    `^## v${version.replace(/^v/, '').replace(/[.+]/g, '\\$&')}(\\s|$)`,
  );
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, file = join(import.meta.dirname, '..', 'CHANGELOG.md')] =
    process.argv.slice(2);
  if (!version) {
    process.stderr.write(
      'Usage: node scripts/changelog-section.mjs <version> [changelog]\n',
    );
    process.exit(2);
  }
  const section = changelogSection(readFileSync(file, 'utf8'), version);
  if (section === undefined) {
    process.stderr.write(`CHANGELOG.md has no section for v${version}.\n`);
    process.exit(1);
  }
  process.stdout.write(`${section}\n`);
}
