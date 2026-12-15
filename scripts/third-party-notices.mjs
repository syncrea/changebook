// The third-party notices of what changebook ships (add-public-release D2).
//
// - `renderNotices` writes the notices of a bundle from esbuild's metafiles: every package whose files ended up in
//   it, with its name, version, licence and the licence texts from the package itself (one text per distinct
//   licence and copyright). `packages/cli/scripts/bundle.mjs` writes `plugin/THIRD_PARTY_NOTICES.md` with it.
// - `checkShipped` checks the licence of every package the workspace ships (the non-dev packages of the lockfile:
//   the API's and the web's) against the allowlist.
//
// Run directly (`node scripts/third-party-notices.mjs [root]`), it checks the shipped packages and exits with 1 on a licence
// outside the allowlist, naming the package and its licence.
//
// The output depends only on the installed packages: sorted, line breaks normalized, no dates.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, sep } from 'node:path';

/**
 * The licences a shipped package may have. A licence outside it fails the check: adding one is a decision of the
 * owner, not an accident of an update.
 */
export const LICENCE_ALLOWLIST = [
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'BlueOak-1.0.0',
  'Unlicense',
  'CC0-1.0',
  'OFL-1.1',
  'EPL-2.0',
  'MPL-2.0 OR Apache-2.0',
  'Python-2.0',
  'CC-BY-4.0',
];

/** Packages whose `package.json` declares no licence, with the licence their licence file states. */
const UNDECLARED = {
  // `license` file: "The MIT License (MIT)".
  khroma: 'MIT',
};

const LICENCE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

/** A package's licence as one SPDX expression, without outer parentheses. */
const licenceOf = (manifest) => {
  const declared =
    manifest.license ??
    (Array.isArray(manifest.licenses)
      ? manifest.licenses.map((l) => l.type ?? l).join(' OR ')
      : undefined);
  const value =
    typeof declared === 'object' && declared !== null
      ? declared.type
      : declared;
  const licence = value ?? UNDECLARED[manifest.name];
  return licence === undefined
    ? 'UNKNOWN'
    : licence.replace(/^\((.*)\)$/, '$1').trim();
};

/** Whether `licence` is on the allowlist. */
export const isAllowed = (licence) => LICENCE_ALLOWLIST.includes(licence);

/** The package folder (relative to the root, `/`-separated) a file of `node_modules` belongs to, or undefined. */
const packageDirOf = (file) => {
  const parts = file.split(/[\\/]/);
  const last = parts.lastIndexOf('node_modules');
  if (last < 0 || last + 1 >= parts.length) return undefined;
  const length = parts[last + 1].startsWith('@') ? 3 : 2;
  return parts.slice(0, last + length).join('/');
};

const normalize = (text) =>
  `${text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()}\n`;

/** A package's name, version, licence and licence texts, read from its folder under `root`. */
const readPackage = (root, dir) => {
  const path = join(root, ...dir.split('/'));
  const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  const texts = readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENCE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .map((name) => normalize(readFileSync(join(path, name), 'utf8')));
  return {
    name: manifest.name,
    version: manifest.version,
    licence: licenceOf(manifest),
    texts,
  };
};

/** Throws naming every package whose licence is outside the allowlist. */
const assertAllowed = (packages) => {
  const refused = packages.filter((pkg) => !isAllowed(pkg.licence));
  if (refused.length > 0)
    throw new Error(
      `licence not on the allowlist (scripts/third-party-notices.mjs): ${refused
        .map((pkg) => `${pkg.name}@${pkg.version} (${pkg.licence})`)
        .join(', ')}`,
    );
};

/** The third-party packages in esbuild's metafiles (inputs under `node_modules`), sorted by name and version. */
export const packagesOfMetafiles = (root, metafiles) => {
  const dirs = new Set();
  for (const metafile of metafiles)
    for (const input of Object.keys(metafile.inputs)) {
      const dir = packageDirOf(input.split(sep).join(posix.sep));
      if (dir !== undefined) dirs.add(dir);
    }
  const packages = new Map();
  for (const dir of dirs) {
    const pkg = readPackage(root, dir);
    packages.set(`${pkg.name}@${pkg.version}`, pkg);
  }
  return [...packages.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'en') ||
      a.version.localeCompare(b.version, 'en'),
  );
};

/**
 * The notices of a bundle as Markdown: a table of the packages, then each distinct licence text once with the
 * packages it covers. Throws when a package's licence is outside the allowlist.
 */
export const renderNotices = ({ root, metafiles, title, intro }) => {
  const packages = packagesOfMetafiles(root, metafiles);
  assertAllowed(packages);
  const byText = new Map();
  for (const pkg of packages) {
    const text =
      pkg.texts.length > 0
        ? pkg.texts.join('\n')
        : `The package holds no licence file; its package.json declares ${pkg.licence}.\n`;
    const names = byText.get(text) ?? [];
    names.push(`${pkg.name} ${pkg.version}`);
    byText.set(text, names);
  }
  const lines = [
    `# ${title}`,
    '',
    intro,
    '',
    '| Package | Version | Licence |',
    '| ------- | ------- | ------- |',
    ...packages.map(
      (pkg) => `| ${pkg.name} | ${pkg.version} | ${pkg.licence} |`,
    ),
    '',
    '## Licence texts',
    '',
  ];
  for (const [text, names] of byText) {
    lines.push(
      `### ${names.join(', ')}`,
      '',
      '```text',
      text.trimEnd(),
      '```',
      '',
    );
  }
  return `${lines.join('\n').trimEnd()}\n`;
};

/**
 * The packages the workspace ships (the non-dev packages of `package-lock.json`, read from their installed
 * `package.json`), with the ones whose licence is outside the allowlist.
 */
export const checkShipped = (root) => {
  const lock = JSON.parse(
    readFileSync(join(root, 'package-lock.json'), 'utf8'),
  );
  const packages = Object.entries(lock.packages)
    .filter(
      ([path, entry]) =>
        path.includes('node_modules/') &&
        !entry.dev &&
        !entry.link &&
        // An optional package for another platform is not installed here.
        (!entry.optional || existsSync(join(root, path, 'package.json'))),
    )
    .map(([path]) => readPackage(root, path));
  return {
    packages,
    refused: packages.filter((pkg) => !isAllowed(pkg.licence)),
  };
};

if (import.meta.filename === process.argv[1]) {
  const { packages, refused } = checkShipped(
    process.argv[2] ?? join(import.meta.dirname, '..'),
  );
  if (refused.length > 0) {
    for (const pkg of refused)
      console.error(
        `third-party-notices: ${pkg.name}@${pkg.version} has the licence ${pkg.licence}, not on the allowlist`,
      );
    process.exitCode = 1;
  } else {
    console.log(
      `third-party-notices: ${packages.length} shipped packages, every licence on the allowlist`,
    );
  }
}
