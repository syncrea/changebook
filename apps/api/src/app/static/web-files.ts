import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { ApiError } from '@changebook/format/contract';

/** The headers of every page and file of the web (add-api D9); inline styles because Mermaid writes them. */
export const PAGE_HEADERS = {
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
} as const;

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** A file of the web as it is served. */
export interface WebFile {
  /** Where it is on disk. */
  readonly path: string;
  readonly type: string;
  /** The build named it by its content hash (`main-AB12CD34.js`): it never changes. */
  readonly immutable: boolean;
}

/** True for the names the Angular build gives by content hash. */
export const isHashed = (name: string): boolean =>
  /-[A-Z0-9]{8,}\.[a-z0-9]+$/.test(name);

/**
 * The web's files by their URL path (`/main-AB12CD34.js`), listed once at start. Requests are looked up here by
 * exact name; a URL is never joined onto the disk.
 */
export const listWebFiles = async (
  dir: string,
): Promise<ReadonlyMap<string, WebFile>> => {
  const files = new Map<string, WebFile>();
  for (const entry of await readdir(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(`/${relative(dir, path).split(sep).join('/')}`, {
      path,
      type:
        TYPES[extname(entry.name).toLowerCase()] ?? 'application/octet-stream',
      immutable: isHashed(entry.name),
    });
  }
  return files;
};

/** What a GET outside `/api` answers: the file of that exact name, else `index.html` (the web routes itself). */
export const webFileFor = (
  files: ReadonlyMap<string, WebFile>,
  url: string,
): WebFile | undefined => {
  let path: string;
  try {
    path = decodeURIComponent(url.split(/[?#]/)[0] ?? '/');
  } catch {
    path = '/';
  }
  return (
    (path === '/' ? undefined : files.get(path)) ?? files.get('/index.html')
  );
};

const isApi = (url: string): boolean =>
  url === '/api' || /^\/api[/?#]/.test(url);

/**
 * Serves the built web of `dir` at `/` (add-api D9): files by exact name (hashed ones `immutable`, the rest
 * `no-cache`), `index.html` for every other GET outside `/api`, with the page's headers. A GET of an unknown
 * `/api` path still answers the API's 404.
 */
export const serveWeb = async (
  fastify: FastifyInstance,
  dir: string,
): Promise<void> => {
  const files = await listWebFiles(dir);
  fastify.get('/*', (request: FastifyRequest, reply: FastifyReply) => {
    if (isApi(request.url))
      return reply
        .status(404)
        .send({ code: 'not-found', message: 'not found' } satisfies ApiError);
    const file = webFileFor(files, request.url);
    if (file === undefined)
      return reply.status(404).send({
        code: 'not-found',
        message: 'the web is not built',
      } satisfies ApiError);
    return reply
      .headers({
        ...PAGE_HEADERS,
        'content-type': file.type,
        'cache-control': file.immutable
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      })
      .send(createReadStream(file.path));
  });
};
