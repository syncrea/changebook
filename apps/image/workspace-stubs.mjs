// Writes a stub package.json for every workspace library a pruned lockfile lists under `workspace_modules/`, made
// from the lockfile's own entry (name, version, dependencies), so `npm ci --omit=dev` installs their third-party
// dependencies without the libraries' source. The API bundles the libraries themselves (Dockerfile, stage `deps`).
//
// Usage: node workspace-stubs.mjs <folder with package.json and package-lock.json>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? '.';
const lock = JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'));
for (const [path, entry] of Object.entries(lock.packages ?? {})) {
  if (!path.startsWith('workspace_modules/')) continue;
  const { name, version, dependencies } = entry;
  mkdirSync(join(dir, path), { recursive: true });
  writeFileSync(
    join(dir, path, 'package.json'),
    `${JSON.stringify({ name, version, ...(dependencies ? { dependencies } : {}) }, null, 2)}\n`,
  );
  console.log(`workspace-stubs: ${path}`);
}
