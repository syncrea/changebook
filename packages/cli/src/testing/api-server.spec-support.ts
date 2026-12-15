// The real API for the CLI's specs (add-cli task 3.4): the built backend (apps/api/dist/main.js, `nx test cli`
// builds it first) as a child process on a temp data folder, and the owner's side of a review through its routes
// with a session cookie, as the web sends them. A package never imports an app, so the API runs as a program here.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  apiPaths,
  bundleDetailSchema,
  CSRF_HEADER,
  reviewSchema,
  threadListSchema,
  threadSchema,
  tokenListSchema,
  type BundleDetail,
  type Review,
  type Thread,
  type TokenList,
} from '@changebook/format/contract';
import type { z } from 'zod';

import { ROOT } from './repo.spec-support.js';

/** The built backend. */
export const API_MAIN = join(ROOT, 'apps/api/dist/main.js');
/** The built backend's module with `startServer` (what `changebook serve` loads). */
export const API_SERVER = join(ROOT, 'apps/api/dist/server.js');

/** The real API and the owner's hands on it. */
export interface ApiServer {
  readonly url: string;
  readonly passphrase: string;
  /** The owner comments on a version: a draft until {@link ApiServer.review} sends it. */
  readonly comment: (
    id: string,
    input: { version: number; target: string; body: string },
  ) => Promise<Thread>;
  /** The owner sends the drafts as a review round of `version` (the latest by default). */
  readonly review: (
    id: string,
    input: {
      verdict: Review['verdict'];
      body?: string;
      version?: number;
    },
  ) => Promise<Review>;
  readonly bundle: (id: string) => Promise<BundleDetail>;
  readonly threads: (id: string) => Promise<Thread[]>;
  readonly tokens: () => Promise<TokenList['tokens']>;
  /** Restarts the backend on the same data folder and port with another passphrase (the owner changed it). */
  readonly restart: (passphrase: string) => Promise<void>;
  readonly close: () => Promise<void>;
}

/** A port of 127.0.0.1 that was free a moment ago. */
export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

const waitForHealth = async (
  url: string,
  child: ChildProcess,
  output: () => string,
): Promise<void> => {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    if (child.exitCode !== null)
      throw new Error(`the API stopped (${child.exitCode}): ${output()}`);
    try {
      if ((await fetch(url + apiPaths.health)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`the API did not become healthy: ${output()}`);
};

/** The backend as a child process on `port`; `stop` keeps its data folder. */
const launch = async (
  data: string,
  port: number,
  passphrase: string,
): Promise<() => Promise<void>> => {
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [API_MAIN], {
    env: {
      PATH: process.env['PATH'],
      HOST: '127.0.0.1',
      PORT: String(port),
      CHANGEBOOK_DATA: data,
      CHANGEBOOK_PASSPHRASE: passphrase,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    await exited;
  };
  try {
    await waitForHealth(url, child, () => log);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
};

/** The owner's session cookie: a login as the web does it. */
const ownerLogin = async (url: string, passphrase: string): Promise<string> => {
  const login = await fetch(url + apiPaths.session, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  const cookie = (login.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
  if (login.status !== 204 || cookie === '')
    throw new Error(`the owner's login answered ${login.status}`);
  return cookie;
};

/** Starts the built API on a free port of 127.0.0.1 with a fresh data folder. */
export const startApiServer = async (
  passphrase = 'a long test passphrase',
): Promise<ApiServer> => {
  if (!existsSync(API_MAIN))
    throw new Error(`no built API at ${API_MAIN}: run \`npx nx build api\``);
  const data = mkdtempSync(join(tmpdir(), 'changebook-cli-api-'));
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let stop: () => Promise<void> = () => Promise.resolve();
  let cookie = '';
  const close = async (): Promise<void> => {
    await stop();
    rmSync(data, { recursive: true, force: true });
  };
  const start = async (secret: string): Promise<void> => {
    stop = await launch(data, port, secret);
    cookie = await ownerLogin(url, secret);
  };
  try {
    await start(passphrase);
  } catch (error) {
    await close();
    throw error;
  }

  /** A call as the owner (cookie, CSRF header, the server's own origin); throws unless the status is `expected`. */
  const owner = async <T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    expected: number,
    body?: unknown,
  ): Promise<T> => {
    const answer = await fetch(url + path, {
      method,
      headers: {
        cookie,
        [CSRF_HEADER]: '1',
        origin: url,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await answer.text();
    if (answer.status !== expected)
      throw new Error(`${method} ${path} answered ${answer.status}: ${text}`);
    return schema.parse(JSON.parse(text));
  };
  const detail = (id: string): Promise<BundleDetail> =>
    owner('GET', apiPaths.bundle(id), bundleDetailSchema, 200);

  return {
    url,
    passphrase,
    comment: (id, input) =>
      owner('POST', apiPaths.comments(id), threadSchema, 201, input),
    review: async (id, { verdict, body, version }) =>
      owner('POST', apiPaths.reviews(id), reviewSchema, 201, {
        version: version ?? (await detail(id)).latestVersion,
        verdict,
        ...(body === undefined ? {} : { body }),
      }),
    bundle: detail,
    threads: async (id) =>
      (
        await owner(
          'GET',
          `${apiPaths.comments(id)}?state=all`,
          threadListSchema,
          200,
        )
      ).threads,
    tokens: async () =>
      (await owner('GET', apiPaths.tokens, tokenListSchema, 200)).tokens,
    restart: async (secret) => {
      await stop();
      await start(secret);
    },
    close,
  };
};
