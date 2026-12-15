// `changebook serve`, the local defaults and `changebook open` (add-agent-portability 3.1–3.3) against the built
// backend's module (apps/api/dist/server.js, what the npm package bundles), run in this process with a stop signal.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { apiPaths } from '@changebook/format/contract';

import { API_SERVER, freePort } from '../testing/api-server.spec-support.js';
import {
  exampleRepository,
  finishBundle,
  type ContextExtras,
  type Repository,
  type Run,
} from '../testing/repo.spec-support.js';

const ID = 'hello-name';

let repo: Repository;
let web: string;
let data: string;

beforeEach(async () => {
  repo = exampleRepository();
  expect((await repo.run(['init', ID, '--openspec', 'add-name'])).code).toBe(0);
  finishBundle(repo, ID);
  // Nothing set: the default data folder under the spec's own HOME.
  data = join(repo.env['HOME'] as string, '.local/share/changebook');
  web = join(repo.env['HOME'] as string, 'web');
  mkdirSync(web, { recursive: true });
  writeFileSync(join(web, 'index.html'), '<!doctype html><p>the web</p>');
});
afterEach(() => repo.done());

/** A running `changebook serve`: its output so far, and how to stop it. */
interface Serving {
  readonly url: string;
  readonly stop: () => Promise<Run>;
}

const health = async (url: string): Promise<boolean> => {
  try {
    return (await fetch(url + apiPaths.health)).ok;
  } catch {
    return false;
  }
};

const serve = async (
  port: number,
  extra: readonly string[] = [],
  context: ContextExtras = {},
): Promise<Serving> => {
  const controller = new AbortController();
  const running = repo.run(['serve', '--port', String(port), ...extra], {
    context: {
      serverModule: API_SERVER,
      webDir: web,
      stop: controller.signal,
      ...context,
    },
  });
  const url = `http://127.0.0.1:${port}`;
  const until = Date.now() + 15_000;
  // Ready once it answers and has written its address (`serve` writes `server.json` just after it listens).
  while (!((await health(url)) && existsSync(join(data, 'server.json')))) {
    const early = await Promise.race([
      running,
      new Promise<undefined>((resolve) =>
        setTimeout(() => resolve(undefined), 50),
      ),
    ]);
    if (early !== undefined)
      throw new Error(`serve ended: ${early.code} ${early.stderr}`);
    if (Date.now() > until) throw new Error('serve did not answer');
  }
  return {
    url,
    stop: () => {
      controller.abort();
      return running;
    },
  };
};

/** Runs the CLI with a browser opener that records the link instead of opening it. */
const openWith = async (
  args: readonly string[],
  opens: boolean,
): Promise<{ readonly run: Run; readonly links: readonly string[] }> => {
  const links: string[] = [];
  const run = await repo.run(args, {
    context: {
      openBrowser: (url) => {
        links.push(url);
        return Promise.resolve(opens);
      },
    },
  });
  return { run, links };
};

const exchange = (url: string, code: string) =>
  fetch(url + apiPaths.session, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });

describe('changebook serve on this machine', () => {
  it('starts with nothing set, serves the CLI and the browser, and keeps its passphrase across a restart', async () => {
    const port = await freePort();
    const first = await serve(port);
    const passphrase = readFileSync(join(data, 'passphrase'), 'utf8').trim();
    expect(statSync(join(data, 'passphrase')).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(join(data, 'server.json'), 'utf8'))).toEqual(
      { url: first.url },
    );
    expect(await (await fetch(`${first.url}/c/${ID}`)).text()).toContain(
      'the web',
    );

    // The CLI finds the local server and its passphrase without any variable.
    const published = await repo.run(['publish']);
    expect(published.code, published.stderr).toBe(0);

    // `open` logs the browser in once with a code, on the list or on a change.
    const list = await openWith(['open'], true);
    expect(list.run.code, list.run.stderr).toBe(0);
    const link = new URL(list.links[0] ?? '');
    expect(`${link.origin}${link.pathname}`).toBe(`${first.url}/login`);
    expect(link.searchParams.get('next')).toBeNull();
    const code = link.searchParams.get('code') ?? '';
    expect((await exchange(first.url, code)).status).toBe(204);
    expect((await exchange(first.url, code)).status).toBe(401);
    const change = await openWith(['open', ID], false);
    expect(change.run.code).toBe(0);
    expect(change.run.stdout).toContain(`next=%2Fc%2F${ID}`);

    const stopped = await first.stop();
    expect(stopped.code).toBe(0);
    expect(stopped.stdout).toContain(first.url);
    // No terminal: no login link (a credential never goes into a log), no keys; the hints of before.
    expect(stopped.stdout).toContain('open it with: changebook open');
    expect(stopped.stdout).toContain('stop with Ctrl+C');
    expect(stopped.stdout).toContain('changebook token --name <agent>');
    expect(stopped.stdout + stopped.stderr).not.toContain('code=');
    expect(stopped.stdout).not.toContain('keys:');
    const said = [published, list.run, change.run, stopped]
      .map((r) => r.stdout + r.stderr)
      .join('');
    expect(said).not.toContain(passphrase);
    expect(await health(first.url)).toBe(false);

    // Stopped: the CLI names the address serve recorded and the command to start it.
    const none = await repo.run(['comments']);
    expect(none.code).toBe(1);
    expect(none.stderr).toContain(
      `no changebook server at ${first.url} — start one with changebook serve`,
    );

    // Restarted: the same passphrase, and the token stored before still works.
    const second = await serve(port);
    expect(readFileSync(join(data, 'passphrase'), 'utf8').trim()).toBe(
      passphrase,
    );
    const listed = await repo.run(['comments']);
    expect(listed.code, listed.stderr).toBe(0);
    await second.stop();
  });

  it('says whether the port it wants is held by a changebook or by another program, and exits 1', async () => {
    const port = await freePort();
    const running = await serve(port);
    const twice = await repo.run(['serve', '--port', String(port)], {
      context: { serverModule: API_SERVER, webDir: web },
    });
    expect(twice.code).toBe(1);
    expect(twice.stderr).toContain('a changebook answers there');
    await running.stop();

    const other = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) =>
      other.listen(port, '127.0.0.1', resolve),
    );
    onTestFinished(
      () => new Promise<void>((resolve) => other.close(() => resolve())),
    );
    const blocked = await repo.run(['serve', '--port', String(port)], {
      context: { serverModule: API_SERVER, webDir: web },
    });
    expect(blocked.code).toBe(1);
    expect(blocked.stderr).toContain('in use by another program');
  });

  it('refuses to serve without the server’s module, naming the npm package', async () => {
    const missing = await repo.run(['serve'], {
      context: { serverModule: join(web, 'none.mjs') },
    });
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain('npm i -g @syncrea/changebook');
  });
});

/** A terminal on stdin: keys can be typed into it, and it records its raw mode and whether it was paused. */
const terminal = () => {
  const input = new PassThrough();
  const modes: boolean[] = [];
  return {
    stdin: Object.assign(input, {
      isTTY: true,
      setRawMode: (mode: boolean) => modes.push(mode),
    }),
    modes,
    type: (keys: string) => input.write(keys),
  };
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('changebook serve in a terminal', () => {
  it('prints a one-time login link and takes l, o and q, restoring the terminal', async () => {
    const port = await freePort();
    const keys = terminal();
    const opened: string[] = [];
    const running = await serve(port, [], {
      stdin: keys.stdin,
      stdoutIsTTY: true,
      openBrowser: (url) => {
        opened.push(url);
        return Promise.resolve(true);
      },
    });
    keys.type('l');
    keys.type('o');
    await pause(100);
    keys.type('q');
    const run = await running.stop();
    expect(run.code, run.stderr).toBe(0);
    expect(keys.modes).toEqual([true, false]);
    expect(keys.stdin.isPaused()).toBe(true);
    expect(await health(running.url)).toBe(false);

    const links = [
      ...run.stdout.matchAll(/^log in \(once, within 10 minutes\): (\S+)$/gm),
    ].map((m) => m[1] ?? '');
    // The start-up link and the one of `l`, each with its own code; `o` opened a third.
    expect(links).toHaveLength(2);
    expect(opened).toHaveLength(1);
    const codes = [...links, ...opened].map(
      (link) => new URL(link).searchParams.get('code') ?? '',
    );
    expect(new Set(codes).size).toBe(3);
    expect(new URL(links[0] ?? '').origin).toBe(running.url);
    expect(run.stdout).toContain(`opened ${running.url} in the browser`);
    expect(run.stdout).toContain(
      'keys: l a new login link, o open the browser logged in, q stop',
    );
    expect(run.stdout).toContain('serve with --host');
    expect(run.stdout).toContain('changebook token --name <agent>');
    expect(run.stdout).not.toContain('changebook open');
  });

  it('logs a browser in once with a code of its own, and stops on Ctrl+C', async () => {
    const port = await freePort();
    const keys = terminal();
    const opened: string[] = [];
    const running = await serve(port, [], {
      stdin: keys.stdin,
      stdoutIsTTY: true,
      openBrowser: (url) => {
        opened.push(url);
        return Promise.resolve(true);
      },
    });
    keys.type('o');
    await pause(100);
    const code = new URL(opened[0] ?? '').searchParams.get('code') ?? '';
    expect(code).toMatch(/^cbl_/);
    expect((await exchange(running.url, code)).status).toBe(204);
    expect((await exchange(running.url, code)).status).toBe(401);
    keys.type('\u0003');
    const run = await running.stop();
    expect(run.code, run.stderr).toBe(0);
    expect(keys.modes).toEqual([true, false]);
  });

  it('prints no link when stdout is no terminal, and its keys print none either', async () => {
    const port = await freePort();
    const keys = terminal();
    const opened: string[] = [];
    const running = await serve(port, [], {
      stdin: keys.stdin,
      stdoutIsTTY: false,
      openBrowser: (url) => {
        opened.push(url);
        return Promise.resolve(false);
      },
    });
    keys.type('l');
    keys.type('o');
    await pause(100);
    keys.type('q');
    const run = await running.stop();
    expect(run.code, run.stderr).toBe(0);
    expect(opened).toHaveLength(1);
    expect(run.stdout + run.stderr).not.toContain('code=');
    expect(run.stderr).toContain('no browser could be opened');
    expect(run.stdout).toContain('open it with: changebook open');
    expect(run.stdout).toContain('keys: o open the browser logged in, q stop');
  });
});
