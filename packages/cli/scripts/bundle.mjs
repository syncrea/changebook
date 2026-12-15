// Bundles the CLI into two files in `plugin/bin/` (or the folder given): `changebook`, the command (Node 24, every
// dependency inlined, executable), and `changebook-mermaid.mjs`, Mermaid's parser for `check` (add-plan-phase D8),
// minified, with DOMPurify replaced by a stub (parsing needs no DOM), loaded by the command only when it checks
// diagrams. Both are committed (add-cli D1), so the output must not depend on the machine or the time.
//
// The spec that compares the committed files with a fresh build (src/build.spec.ts) may read them while this runs
// (`nx run-many -t build,test`): a file is left alone when it is already the build's bytes, and is otherwise
// replaced in one rename, so a reader never sees half a file. The Nx target is not cached for the same reason (a
// cache restore would rewrite the files in place).
//
// The notices of the packages inlined into either file go to `plugin/THIRD_PARTY_NOTICES.md` (or into the folder
// given), from esbuild's metafiles (add-public-release D2); the bundles themselves carry no comments.
import { randomBytes } from 'node:crypto';
import {
  chmod,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { build } from 'esbuild';

import { renderNotices } from '../../../scripts/third-party-notices.mjs';

const ROOT = join(import.meta.dirname, '../../..');
// The output folder: `plugin/bin`, or the folder given (the spec that compares with a fresh build).
const OUT = process.argv[2] ?? join(ROOT, 'plugin/bin');
const NOTICES =
  process.argv[2] === undefined
    ? join(ROOT, 'plugin/THIRD_PARTY_NOTICES.md')
    : join(OUT, 'THIRD_PARTY_NOTICES.md');

const REQUIRE =
  'import { createRequire as __changebookRequire } from "node:module";\nconst require = __changebookRequire(import.meta.url);';

const COMMON = {
  write: false,
  // The path comments in the bundle are relative to this folder: the same output from any working folder.
  absWorkingDir: ROOT,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  conditions: ['@changebook/source'],
  legalComments: 'none',
  sourcemap: false,
  logLevel: 'warning',
  metafile: true,
};

/** Writes a file unless it already holds these bytes, in one rename. */
const put = async (file, bytes, mode) => {
  const current = await readFile(file).catch((error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (current !== undefined && current.equals(bytes)) {
    await chmod(file, mode);
    return;
  }
  const temp = join(
    dirname(file),
    `.changebook-${randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    await writeFile(temp, bytes, { mode });
    await chmod(temp, mode);
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
};

await mkdir(OUT, { recursive: true });

const command = await build({
  ...COMMON,
  entryPoints: [join(ROOT, 'packages/cli/src/main.ts')],
  outfile: join(OUT, 'changebook'),
  banner: { js: `#!/usr/bin/env node\n${REQUIRE}` },
});
await put(join(OUT, 'changebook'), command.outputFiles[0].contents, 0o755);

const parser = await build({
  ...COMMON,
  entryPoints: [join(ROOT, 'packages/cli/src/mermaid/parse.ts')],
  outfile: join(OUT, 'changebook-mermaid.mjs'),
  minify: true,
  alias: {
    dompurify: join(ROOT, 'packages/cli/src/mermaid/dompurify-stub.ts'),
  },
  banner: { js: REQUIRE },
});
await put(
  join(OUT, 'changebook-mermaid.mjs'),
  parser.outputFiles[0].contents,
  0o644,
);
await put(
  NOTICES,
  Buffer.from(
    renderNotices({
      root: ROOT,
      metafiles: [command.metafile, parser.metafile],
      title: 'Third-party notices of the changebook CLI',
      intro:
        'The CLI in `bin/` (`changebook` and `changebook-mermaid.mjs`) bundles the packages below. changebook ' +
        'itself is licensed under Apache-2.0 (`LICENSE` and `NOTICE` at the root of the repository). This file is ' +
        'written by `npx nx build cli`; do not edit it.',
    }),
  ),
  0o644,
);
