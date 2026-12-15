// `startServer`'s own answer (the entry of `changebook serve`): the start-up login code it issues in this process.
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { apiPaths } from '@changebook/format/contract';

import { readConfig, startServer, type RunningServer } from './server.js';

const PASSPHRASE = 'a test passphrase of some length';
const TEN_MINUTES = 10 * 60_000;

let data: string;
let running: RunningServer | undefined;

beforeEach(async () => {
  data = await mkdtemp(join(tmpdir(), 'changebook-server-'));
});
afterEach(async () => {
  await running?.close();
  running = undefined;
  await rm(data, { recursive: true, force: true });
});

/** A port of 127.0.0.1 that was free a moment ago. */
const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

const start = async (): Promise<RunningServer> => {
  const config = readConfig({
    HOST: '127.0.0.1',
    PORT: String(await freePort()),
    CHANGEBOOK_DATA: data,
    CHANGEBOOK_PASSPHRASE: PASSPHRASE,
  });
  if (!config.ok) throw new Error(config.error);
  running = await startServer(config.value, { logs: false });
  return running;
};

const exchange = (url: string, code: string) =>
  fetch(url + apiPaths.session, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });

describe('startServer', () => {
  it('issues a login code in this process that lives as long as asked and logs a browser in once', async () => {
    const server = await start();
    const before = Date.now();
    const issued = server.loginCode(TEN_MINUTES);
    const lives = Date.parse(issued.expiresAt) - before;
    expect(lives).toBeGreaterThan(TEN_MINUTES - 5_000);
    expect(lives).toBeLessThanOrEqual(TEN_MINUTES + 1_000);
    expect((await exchange(server.url, issued.code)).status).toBe(204);
    expect((await exchange(server.url, issued.code)).status).toBe(401);
  });

  it('refuses a login code without a positive lifetime', async () => {
    const server = await start();
    expect(() => server.loginCode(0)).toThrow(/positive time/);
    expect(() => server.loginCode(Number.NaN)).toThrow(/positive time/);
  });
});
