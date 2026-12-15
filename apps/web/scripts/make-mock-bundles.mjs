// Writes the example bundles (examples/hello-bundle{,-v2}, examples/hello-plan{,-v2}) as one JSON file of texts for the web's mock API
// (src/app/data/mock/example-bundles.json): the browser cannot read the examples folder, the mock builds the
// index from these texts with @changebook/format. Run it after `node scripts/make-example.mjs`.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = join(import.meta.dirname, '../../..');
const out = join(
  import.meta.dirname,
  '../src/app/data/mock/example-bundles.json',
);

const readTree = (dir) => {
  const files = {};
  for (const entry of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    files[relative(dir, full).split(sep).join('/')] = readFileSync(
      full,
      'utf8',
    );
  }
  return Object.fromEntries(
    Object.entries(files).sort(([a], [b]) => a.localeCompare(b)),
  );
};

const examples = {
  'hello-bundle': readTree(join(root, 'examples/hello-bundle')),
  'hello-bundle-v2': readTree(join(root, 'examples/hello-bundle-v2')),
  'hello-plan': readTree(join(root, 'examples/hello-plan')),
  'hello-plan-v2': readTree(join(root, 'examples/hello-plan-v2')),
};
writeFileSync(out, `${JSON.stringify(examples, null, 2)}\n`);
console.log(`wrote ${relative(root, out)}`);
