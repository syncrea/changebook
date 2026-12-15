import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The workspace's root folder. */
export const ROOT = join(import.meta.dirname, '..', '..', '..');

/** The passphrase of the test server (web and CLI). */
export const PASSPHRASE = 'e2e-check-passphrase';

/** A running server: its URL, and how to stop it and remove its data. */
export interface TestServer {
  readonly url: string;
  readonly log: () => string;
  readonly stop: () => Promise<void>;
}

/** A port of 127.0.0.1 that was free a moment ago. */
export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });

/** Waits until a server answers `/api/health`; throws when its process ends first or after 20 s. */
export const waitHealthy = async (
  url: string,
  child: ChildProcess,
  log: () => string,
): Promise<void> => {
  const until = Date.now() + 20_000;
  while (Date.now() < until) {
    if (child.exitCode !== null)
      throw new Error(`the server stopped (${child.exitCode}):\n${log()}`);
    const answer = await fetch(new URL('/api/health', url)).catch(
      () => undefined,
    );
    if (answer?.ok === true) return;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error(`the server did not become healthy:\n${log()}`);
};

/**
 * Starts the built API (`apps/api/dist/main.js`) serving the built web (`apps/web/dist/browser`) on a free port,
 * with {@link PASSPHRASE} and a fresh data folder.
 */
export const startServer = async (): Promise<TestServer> => {
  const data = mkdtempSync(join(tmpdir(), 'changebook-e2e-data-'));
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let output = '';
  const child = spawn(
    process.execPath,
    [join(ROOT, 'apps', 'api', 'dist', 'main.js')],
    {
      cwd: ROOT,
      env: {
        PATH: process.env['PATH'] ?? '',
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        CHANGEBOOK_DATA: data,
        CHANGEBOOK_PASSPHRASE: PASSPHRASE,
        CHANGEBOOK_WEB_DIR: join(ROOT, 'apps', 'web', 'dist', 'browser'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  child.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const log = (): string => output;
  try {
    await waitHealthy(url, child, log);
  } catch (error) {
    child.kill();
    rmSync(data, { recursive: true, force: true });
    throw error;
  }
  return {
    url,
    log,
    stop: async () => {
      if (child.exitCode === null) {
        const exited = new Promise((done) => child.once('exit', done));
        child.kill();
        await exited;
      }
      rmSync(data, { recursive: true, force: true });
    },
  };
};
