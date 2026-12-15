// The check that nothing private is published (add-public-release D4): fails, naming the file and line, when a
// tracked or new (not ignored) text file names one of the owner's private hosts, addresses, home paths or his server
// repository, outside the allowlist below. `npm run check:private`; CI runs it.
//
// The made-up addresses in the API's specs (192.168.1.x other than the server's) do not match and need no entry.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

/** What must not appear. */
// The owner's domain is kept out of the tree even here: it is stored reversed and turned around at run time.
const OWNER_DOMAIN = [...'erawdirg'].reverse().join('');

const TERMS = [
  { name: "the owner's domain", pattern: new RegExp(OWNER_DOMAIN, 'i') },
  { name: '192.168.1.152', pattern: /192\.168\.1\.152/ },
  { name: "the owner's home", pattern: /\/home\/gion\b/i },
  { name: 'syncrea-server', pattern: /syncrea-server/i },
];

/** Files that must name some of the terms (the check itself, the decision that lists them, its scenario). */
const ALLOWED = {
  'scripts/check-private.mjs': TERMS.map((term) => term.name),
  'openspec/changes/add-public-release/design.md': TERMS.map(
    (term) => term.name,
  ),
};

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { cwd: ROOT, encoding: 'utf8' },
)
  .split('\0')
  .filter((file) => file !== '');

const found = [];
for (const file of files) {
  let bytes;
  try {
    bytes = readFileSync(join(ROOT, file));
  } catch (error) {
    // Deleted in the working tree, not yet in the index.
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  // Binary files (images, fonts) are left out.
  if (bytes.subarray(0, 8000).includes(0)) continue;
  const allowed = ALLOWED[file] ?? [];
  bytes
    .toString('utf8')
    .split('\n')
    .forEach((line, index) => {
      for (const term of TERMS)
        if (!allowed.includes(term.name) && term.pattern.test(line))
          found.push(`${file}:${index + 1}: ${term.name}`);
    });
}

if (found.length > 0) {
  for (const hit of found) console.error(`check-private: ${hit}`);
  console.error(
    `check-private: ${found.length} private detail(s); write "the owner's server" (or similar) instead, or extend the allowlist in scripts/check-private.mjs`,
  );
  process.exitCode = 1;
} else {
  console.log(`check-private: ${files.length} files, nothing private`);
}
