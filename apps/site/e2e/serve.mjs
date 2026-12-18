/**
 * Serves `dist/` the way GitHub Pages serves this repository's site: under `/` (the base of
 * astro.config.mjs), directory index files, 404.html for unknown paths. Anything outside the base is a 404, so a link
 * or asset that forgets the base fails the smoke tests. `astro preview` detaches into the background in
 * non-interactive shells, which Playwright cannot manage.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const port = Number(process.env.PORT ?? 4329);
const BASE = '/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** The file a path names under the base, or undefined. */
const resolveFile = async (pathname) => {
  if (!pathname.startsWith(BASE) && pathname !== BASE.slice(0, -1))
    return undefined;
  const inner = normalize(
    decodeURIComponent(pathname.slice(BASE.length - 1)),
  ).replace(/^(\.\.[/\\])+/, '');
  const candidate = join(root, inner);
  if (candidate !== root && !candidate.startsWith(root + sep)) return undefined;
  for (const file of [candidate, join(candidate, 'index.html')]) {
    try {
      if ((await stat(file)).isFile()) return file;
    } catch {
      // Not this candidate; try the next one.
    }
  }
  return undefined;
};

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const file = await resolveFile(pathname);
  const target = file ?? join(root, '404.html');
  const type = TYPES[extname(target)] ?? 'application/octet-stream';
  // Byte ranges, as GitHub Pages answers them: the film is fetched in parts.
  const range = file && /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (range) {
    const { size } = await stat(file);
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end =
      range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    response.writeHead(206, {
      'content-type': type,
      'accept-ranges': 'bytes',
      'content-range': `bytes ${start}-${end}/${size}`,
      'content-length': end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(response);
    return;
  }
  response.writeHead(file ? 200 : 404, {
    'content-type': type,
    'accept-ranges': 'bytes',
  });
  createReadStream(target).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}${BASE}`);
});
