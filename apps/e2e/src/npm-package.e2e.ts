import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { freePort, ROOT, waitHealthy } from './server.js';

/**
 * The npm package from end to end (add-agent-portability 4.3): `npm pack`'s tarball of `packages/cli`
 * (`nx build-npm cli`) installed into a temporary prefix, `changebook serve` from it with nothing set, an agent
 * publishing with that CLI and no changebook variable, `changebook open` logging the browser in with a one-time
 * link, a review by the owner, and the agent reading it with `changebook comments`.
 */

const COMMENT = 'Does an empty name fall back as well?';

test.describe.configure({ mode: 'serial' });

let top: string;
let cli: string;
let repo: AgentRepo;
let serving: ChildProcess;
let output = '';
let url: string;
let page: Page;
/** Where the stand-in for the system's browser opener writes the link it was given. */
let opened: string;

const npm = (args: readonly string[]): string =>
  execFileSync('npm', [...args], {
    cwd: top,
    encoding: 'utf8',
    env: { ...process.env, npm_config_update_notifier: 'false' },
  });

test.beforeAll(async ({ browser }) => {
  top = mkdtempSync(join(tmpdir(), 'changebook-e2e-npm-'));
  const tarball = npm([
    'pack',
    join(ROOT, 'packages', 'cli'),
    '--pack-destination',
    top,
    '--ignore-scripts',
    '--silent',
  ]).trim();
  const prefix = join(top, 'prefix');
  npm([
    'install',
    '--global',
    '--prefix',
    prefix,
    '--ignore-scripts',
    '--offline',
    '--no-audit',
    '--no-fund',
    join(top, tarball),
  ]);
  cli = join(prefix, 'bin', 'changebook');

  // The browser opener: a script that writes down the link instead of opening a browser.
  const bin = join(top, 'opener');
  opened = join(top, 'opened-link');
  mkdirSync(bin);
  for (const name of ['xdg-open', 'open']) {
    writeFileSync(
      join(bin, name),
      `#!/bin/sh\nprintf '%s' "$1" > '${opened}'\n`,
    );
    chmodSync(join(bin, name), 0o755);
  }

  repo = makeRepo('', 'change', {
    cli,
    env: {
      CHANGEBOOK_URL: undefined,
      CHANGEBOOK_PASSPHRASE: undefined,
      PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    },
  });
  const port = await freePort();
  url = `http://127.0.0.1:${port}`;
  // The owner's serve, with the same home as the agent: the data folder is the default one under it.
  serving = spawn(process.execPath, [cli, 'serve', '--port', String(port)], {
    env: { PATH: process.env['PATH'] ?? '', HOME: repo.home },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serving.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  serving.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await waitHealthy(url, serving, () => output);
  page = await browser.newPage();
});

test.afterAll(async () => {
  await page?.close();
  if (serving?.exitCode === null) serving.kill();
  repo?.remove();
  if (top !== undefined) rmSync(top, { recursive: true, force: true });
});

test('the package’s changebook is the plugin’s, byte for byte', () => {
  expect(readFileSync(cli)).toEqual(
    readFileSync(join(ROOT, 'plugin', 'bin', 'changebook')),
  );
  expect(output).toContain(url);
  expect(output).toContain('changebook open');
});

test('the agent publishes to the local server with nothing set', async () => {
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.copyFromExample('hello-bundle', 'walkthrough.md');
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  const published = await repo.cli(['publish']);
  expect(published.stdout).toContain('published add-name v1');
});

test('changebook open logs the browser in with a one-time link', async () => {
  const run = await repo.cli(['open', 'add-name']);
  expect(run.stdout).toContain(`opened ${url}/c/add-name`);
  const link = readFileSync(opened, 'utf8');
  expect(link).toMatch(/\/login\?code=/);
  await page.goto(link);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Greet someone by name' }),
  ).toBeVisible();
  expect(page.url()).toBe(`${url}/c/add-name`);
  // The code was used: the same link only shows the login form.
  const again = await page.context().browser()?.newPage();
  if (again === undefined) throw new Error('no second page');
  await again.goto(link);
  await expect(again.getByText('used or has expired')).toBeVisible();
  await again.close();
});

test('the owner’s review reaches the agent', async () => {
  const headers = { 'x-changebook': '1', origin: url };
  const comment = await page.request.post(
    `${url}/api/bundles/add-name/comments`,
    {
      headers,
      data: { version: 1, target: 'bundle', body: COMMENT, draft: true },
    },
  );
  expect(comment.status()).toBe(201);
  const review = await page.request.post(
    `${url}/api/bundles/add-name/reviews`,
    { headers, data: { version: 1, verdict: 'request-changes' } },
  );
  expect(review.status()).toBe(201);
  const comments = await repo.cli(['comments']);
  expect(comments.stdout).toContain(COMMENT);
  expect(comments.stdout).toContain('request-changes');
});

test('serve stops on SIGINT and never showed its passphrase', async () => {
  const exited = new Promise<number | null>((done) =>
    serving.once('exit', (code) => done(code)),
  );
  serving.kill('SIGINT');
  expect(await exited).toBe(0);
  expect(output).toContain('changebook stopped');
  const passphrase = readFileSync(
    join(repo.home, '.local', 'share', 'changebook', 'passphrase'),
    'utf8',
  ).trim();
  expect(output).not.toContain(passphrase);
  const none = await repo.cli(['comments'], true);
  expect(none.code).toBe(1);
  expect(none.stderr).toContain(`no changebook server at ${url}`);
});
