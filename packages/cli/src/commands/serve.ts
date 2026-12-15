import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { apiPaths } from '@changebook/format/contract';
import { messageOf, type Result } from '@changebook/format';

import { EXIT, fail, type Context } from '../lib/context.js';
import {
  ensurePassphrase,
  isLoopback,
  LOCAL_HOST,
  LOCAL_PORT,
  localDataDir,
  localUrl,
  NPM_PACKAGE,
  writeServerFile,
} from '../lib/local-server.js';

/** What `serve` uses of the server's module (`apps/api`'s `server.ts`, bundled into the npm package). */
interface ServerModule {
  readonly readConfig: (
    env: Readonly<Record<string, string | undefined>>,
  ) => Result<unknown, string>;
  readonly startServer: (
    config: unknown,
    options?: { readonly logs?: 'errors' },
  ) => Promise<{ readonly url: string; readonly close: () => Promise<void> }>;
}

/** Options of `changebook serve`. */
export interface ServeOptions {
  readonly port?: number;
  readonly host?: string;
  readonly data?: string;
}

const isServerModule = (value: unknown): value is ServerModule =>
  typeof value === 'object' &&
  value !== null &&
  'readConfig' in value &&
  typeof value.readConfig === 'function' &&
  'startServer' in value &&
  typeof value.startServer === 'function';

const besideCli = (path: string): string =>
  fileURLToPath(new URL(path, import.meta.url));

/** Loads the server's module only now: no other command pays for it. */
const loadServer = async (ctx: Context): Promise<ServerModule> => {
  const file = ctx.serverModule ?? besideCli('../server/server.mjs');
  if (!existsSync(file))
    return fail(
      EXIT.usage,
      `this changebook has no server (it comes with the npm package): npm i -g ${NPM_PACKAGE}, then changebook serve`,
    );
  const loaded: unknown = await import(
    /* @vite-ignore */ pathToFileURL(file).href
  );
  return isServerModule(loaded)
    ? loaded
    : fail(EXIT.refused, `${file} is not changebook's server`);
};

/** Resolves on SIGINT or SIGTERM, or when the signal given aborts. */
const stopped = (signal: AbortSignal | undefined): Promise<void> =>
  new Promise((done) => {
    if (signal !== undefined) {
      if (signal.aborted) done();
      else signal.addEventListener('abort', () => done(), { once: true });
      return;
    }
    const stop = (): void => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      done();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });

/** Whether the port can be listened on now (checked before the server starts, so its framework logs no error). */
const portFree = (host: string, port: number): Promise<boolean> =>
  new Promise((done) => {
    const probe = createServer();
    probe.once('error', (error: NodeJS.ErrnoException) =>
      done(error.code !== 'EADDRINUSE'),
    );
    probe.listen(port, host, () => probe.close(() => done(true)));
  });

/** Whether a changebook answers at a URL (to say who holds a port). */
const changebookAnswers = async (url: string): Promise<boolean> => {
  try {
    const response = await fetch(url + apiPaths.health, {
      signal: AbortSignal.timeout(2000),
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
};

/** The message for a port in use: by a changebook (then it is already running) or by another program. */
const portInUseMessage = (port: number, changebook: boolean): string =>
  changebook
    ? `port ${port} is in use: a changebook answers there already (open it with changebook open), or choose another port with --port`
    : `port ${port} is in use by another program: choose another port with --port`;

/**
 * `changebook serve [--port <n>] [--host <addr>] [--data <dir>]` (add-agent-portability D2): the server and the web
 * in this process, on 127.0.0.1:4380 with the data in `$XDG_DATA_HOME/changebook`, until SIGINT or SIGTERM. The
 * first start makes the passphrase file (0600); it is never printed. The address goes to `<data>/server.json`,
 * where the CLI finds it (D4).
 */
export const serve = async (
  ctx: Context,
  options: ServeOptions,
): Promise<void> => {
  const host = options.host ?? LOCAL_HOST;
  const port = options.port ?? LOCAL_PORT;
  if (port > 65_535) return fail(EXIT.usage, `${port} is no port`);
  const dataDir = resolve(ctx.cwd, options.data ?? localDataDir(ctx));
  const server = await loadServer(ctx);
  if (!isLoopback(host))
    ctx.err(
      `warning: listening on ${host} lets other machines reach this changebook; it is made for one person on their own machine (see SECURITY.md)`,
    );
  if (!(await portFree(host, port)))
    return fail(
      EXIT.refused,
      portInUseMessage(port, await changebookAnswers(localUrl(host, port))),
    );
  const passphrase = await ensurePassphrase(dataDir);
  const webDir = ctx.webDir ?? besideCli('../web');
  if (!existsSync(webDir))
    ctx.err(`warning: no web at ${webDir}; only the API answers`);
  const config = server.readConfig({
    HOST: host,
    PORT: String(port),
    CHANGEBOOK_DATA: dataDir,
    CHANGEBOOK_PASSPHRASE_FILE: passphrase,
    ...(existsSync(webDir) ? { CHANGEBOOK_WEB_DIR: webDir } : {}),
  });
  if (!config.ok) return fail(EXIT.usage, config.error);
  let running: Awaited<ReturnType<ServerModule['startServer']>>;
  try {
    running = await server.startServer(config.value, { logs: 'errors' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE')
      return fail(
        EXIT.refused,
        portInUseMessage(port, await changebookAnswers(localUrl(host, port))),
      );
    return fail(EXIT.refused, `cannot start the server: ${messageOf(error)}`);
  }
  await writeServerFile(dataDir, running.url);
  ctx.out(`changebook serves ${running.url} (data in ${dataDir})`);
  ctx.out('open it with: changebook open (stop with Ctrl+C)');
  await stopped(ctx.stop);
  await running.close();
  ctx.err('changebook stopped');
};
