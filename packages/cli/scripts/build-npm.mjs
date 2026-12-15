// Assembles the npm package `@syncrea/changebook` in `packages/cli/dist/` (add-agent-portability D1, D2):
//
// - `bin/changebook` and `bin/changebook-mermaid.mjs`: copies of `plugin/bin/` (built by `nx build cli`), so the
//   plugin's and npm's CLI are byte-identical;
// - `server/server.mjs`: the API (`apps/api`'s `server.ts` as `tsc` compiled it, for its decorators' metadata) with
//   every third-party package bundled; the CLI loads it only for `changebook serve`;
// - `web/`: the built web (`apps/web/dist/browser`);
// - `LICENSE` and `NOTICE` of the repository, when they are there.
//
// The inputs of the server bundle go to `packages/cli/out-tsc/npm-server.meta.json` (esbuild's metafile), for the
// third-party notices.
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { build } from 'esbuild';

const ROOT = join(import.meta.dirname, '../../..');
const OUT = join(ROOT, 'packages/cli/dist');

const REQUIRE =
  'import { createRequire as __changebookRequire } from "node:module";\nconst require = __changebookRequire(import.meta.url);';

// What NestJS and its Fastify adapter load only when an app uses them (microservices, websockets, validation,
// Express, multipart, views): changebook uses none of them, so they are never reached and stay out of the bundle.
const NEVER_LOADED = [
  '@nestjs/microservices',
  '@nestjs/microservices/*',
  '@nestjs/websockets',
  '@nestjs/websockets/*',
  '@nestjs/platform-express',
  'class-validator',
  'class-transformer',
  'class-transformer/*',
  '@fastify/static',
  '@fastify/view',
  '@fastify/multipart',
];

const need = (path, hint) => {
  if (!existsSync(path)) throw new Error(`${path} is missing: ${hint}`);
};

const CLI_FILES = ['changebook', 'changebook-mermaid.mjs'];
const SERVER_ENTRY = join(ROOT, 'apps/api/out-tsc/app/src/server.js');
const WEB = join(ROOT, 'apps/web/dist/browser');

for (const file of CLI_FILES)
  need(join(ROOT, 'plugin/bin', file), 'run `npx nx build cli`');
need(SERVER_ENTRY, 'run `npx nx build api`');
need(join(WEB, 'index.html'), 'run `npx nx build web`');

await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, 'bin'), { recursive: true });

for (const file of CLI_FILES) {
  const to = join(OUT, 'bin', file);
  await copyFile(join(ROOT, 'plugin/bin', file), to);
  await chmod(to, file === 'changebook' ? 0o755 : 0o644);
}

const server = await build({
  absWorkingDir: ROOT,
  entryPoints: [SERVER_ENTRY],
  outfile: join(OUT, 'server/server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  conditions: ['@changebook/source'],
  external: NEVER_LOADED,
  minify: true,
  // NestJS reads class names (modules, providers, the logger's context).
  keepNames: true,
  legalComments: 'none',
  sourcemap: false,
  metafile: true,
  logLevel: 'warning',
  banner: { js: REQUIRE },
});
await mkdir(join(ROOT, 'packages/cli/out-tsc'), { recursive: true });
await writeFile(
  join(ROOT, 'packages/cli/out-tsc/npm-server.meta.json'),
  JSON.stringify(server.metafile),
);

await cp(WEB, join(OUT, 'web'), { recursive: true });

for (const file of ['LICENSE', 'NOTICE'])
  if (existsSync(join(ROOT, file)))
    await copyFile(join(ROOT, file), join(OUT, file));

const pkg = JSON.parse(
  await readFile(join(ROOT, 'packages/cli/package.json'), 'utf8'),
);
process.stdout.write(`${pkg.name}@${pkg.version} assembled in ${OUT}\n`);
