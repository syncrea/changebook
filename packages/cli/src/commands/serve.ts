import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { apiPaths } from '@changebook/format/contract';
import { messageOf, type Result } from '@changebook/format';

import { openWithSystem } from '../lib/browser.js';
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
import { loginLink } from './open.js';

/** What `serve` uses of the server's module (`apps/api`'s `server.ts`, bundled into the npm package). */
interface ServerModule {
  readonly readConfig: (
    env: Readonly<Record<string, string | undefined>>,
  ) => Result<unknown, string>;
  readonly startServer: (
    config: unknown,
    options?: { readonly logs?: 'errors' },
  ) => Promise<RunningServer>;
}

/** What `serve` uses of a started server: its address, its end and its one-time login codes. */
interface RunningServer {
  readonly url: string;
  readonly close: () => Promise<void>;
  /** A one-time login code from the server's auth in this process, valid for `ttlMs`. */
  readonly loginCode: (ttlMs: number) => { readonly code: string };
}

/** How long a login link of `serve` logs in (`changebook open`'s live a minute). */
export const SERVE_LOGIN_TTL_MS = 10 * 60_000;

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

/** Resolves on SIGINT or SIGTERM, or when the signal given aborts; `dispose` drops its listeners. */
const stopped = (
  signal: AbortSignal | undefined,
): { readonly done: Promise<void>; readonly dispose: () => void } => {
  let dispose = (): void => undefined;
  const done = new Promise<void>((resolve) => {
    if (signal !== undefined) {
      if (signal.aborted) return resolve();
      const abort = (): void => resolve();
      signal.addEventListener('abort', abort, { once: true });
      dispose = () => signal.removeEventListener('abort', abort);
      return;
    }
    const stop = (): void => {
      dispose();
      resolve();
    };
    dispose = () => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  return { done, dispose: () => dispose() };
};

const CTRL_C = '\u0003';

/**
 * The key shortcuts of `serve` in a terminal: `l` a new login link (only when stdout is a terminal too), `o` the
 * browser logged in, `q` or Ctrl+C stop. Raw mode while it runs; `dispose` restores the terminal.
 */
const shortcuts = (
  ctx: Context,
  running: RunningServer,
  quit: () => void,
): { readonly keys: string; readonly dispose: () => void } => {
  const input = ctx.stdin;
  const links = ctx.stdoutIsTTY === true;
  const link = (): string =>
    loginLink(running.url, running.loginCode(SERVE_LOGIN_TTL_MS).code, '/');
  const open = async (): Promise<void> => {
    const url = link();
    if (await (ctx.openBrowser ?? openWithSystem)(url)) {
      ctx.out(`opened ${running.url} in the browser`);
      return;
    }
    if (!links) {
      ctx.err('no browser could be opened');
      return;
    }
    ctx.err('no browser could be opened; use this link instead:');
    ctx.out(linkLine(url));
  };
  const onData = (chunk: Buffer | string): void => {
    for (const key of chunk.toString()) {
      if (key === 'q' || key === CTRL_C) return quit();
      if (key === 'l' && links) ctx.out(linkLine(link()));
      if (key === 'o')
        void open().catch((error: unknown) =>
          ctx.err(`cannot open the browser: ${messageOf(error)}`),
        );
    }
  };
  input.setRawMode?.(true);
  input.resume();
  input.on('data', onData);
  return {
    keys: `keys: ${links ? 'l a new login link, ' : ''}o open the browser logged in, q stop`,
    dispose: () => {
      input.removeListener('data', onData);
      input.setRawMode?.(false);
      input.pause();
    },
  };
};

/** The line of a login link. */
const linkLine = (url: string): string =>
  `log in (once, within 10 minutes): ${url}`;

/** Where agents find this changebook: on this machine without anything, elsewhere with a token. */
const agentsLine = (host: string): string =>
  isLoopback(host)
    ? 'agents on this machine need nothing; for agents elsewhere (a container, another machine), serve with --host and give each a token: changebook token --name <agent>'
    : 'agents on this machine need nothing; agents elsewhere (a container, another machine) need a token: changebook token --name <agent>';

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
 * where the CLI finds it (D4). In a terminal it prints a login link (one-time, 10 minutes) and, with a terminal on
 * stdin, takes key shortcuts.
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
  let running: RunningServer;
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
  // A login link is a credential: only to a terminal, never into a log or a file.
  if (ctx.stdoutIsTTY === true)
    ctx.out(
      linkLine(
        loginLink(running.url, running.loginCode(SERVE_LOGIN_TTL_MS).code, '/'),
      ),
    );
  else ctx.out('open it with: changebook open');
  ctx.out(agentsLine(host));
  const signals = stopped(ctx.stop);
  let quit = (): void => undefined;
  const pressed = new Promise<void>((resolve) => (quit = resolve));
  const keys =
    ctx.stdin.isTTY === true ? shortcuts(ctx, running, quit) : undefined;
  ctx.out(keys?.keys ?? 'stop with Ctrl+C');
  try {
    await Promise.race([signals.done, pressed]);
  } finally {
    keys?.dispose();
    signals.dispose();
  }
  await running.close();
  ctx.err('changebook stopped');
};
