import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { expect, test, type Page } from '@playwright/test';

import { agentEnv, CLI, runCli, type CliRun } from './repo.js';
import { PASSPHRASE, ROOT, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * A large change from end to end (lean-version-index 6.1): `scripts/make-large-bundle.mjs` makes a change of 2 000
 * modified files, the agent publishes it with the CLI, the owner goes to the 1 500th file from the tree of the
 * Changes tab and comments on a line, the agent publishes a second version that moves that line down by two, and the
 * owner finds the thread placed on the moved line.
 */

const SCRIPT = join(ROOT, 'scripts', 'make-large-bundle.mjs');
const ID = 'a-large-change';
const FILES = 2000;
const FILE = 'src/module-1499.ts';
const LINE = 10;
const COMMENT = 'Why does the tenth value of this module get a new name?';

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let root: string;
let dir: string;
let env: Record<string, string | undefined>;
let page: Page;
const errors: string[] = [];

const cli = (args: readonly string[]): Promise<CliRun> =>
  runCli(CLI, dir, env, args);
const script = (...args: string[]) =>
  promisify(execFile)(process.execPath, [SCRIPT, dir, ...args], {
    env,
    encoding: 'utf8',
    timeout: 180_000,
  });

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  root = mkdtempSync(join(tmpdir(), 'changebook-e2e-large-'));
  dir = join(root, 'large');
  env = agentEnv(root, server.url);
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401'))
      errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterAll(async () => {
  await page?.close();
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  await server?.stop();
});

test('the agent publishes a change of 2 000 files', async () => {
  await script('--files', String(FILES));
  const published = await cli(['publish']);
  expect(published.stdout).toContain(`published ${ID} v1`);
});

test('the owner goes to the 1 500th file from the tree and comments on a line', async () => {
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('link', { name: /A large change/ }),
  ).toBeVisible();
  await page.goto(`${server.url}/c/${ID}?tab=changes`);
  const tree = page.getByRole('list', { name: 'Changed files' });
  await expect(tree.getByRole('button')).toHaveCount(FILES, {
    timeout: 60_000,
  });
  const row = tree.getByRole('button', { name: /^module-1499\.ts/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-current', 'true');
  const main = page.getByRole('main');
  const line = main
    .locator(`[data-cb-target="patch:${FILE}#L${LINE}"]`)
    .first();
  await expect(line).toBeVisible();
  await expect(line).toBeInViewport();
  await shot(page, 'large-01-file-1500');

  await page.keyboard.press('c');
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();
  await line.click();
  const composer = page.getByRole('dialog', { name: /^Comment on / });
  await composer.getByRole('textbox', { name: 'Comment' }).fill(COMMENT);
  await composer
    .getByRole('textbox', { name: 'Comment' })
    .press('Control+Enter');
  await expect(composer).toBeHidden();
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  const dialog = page.getByRole('dialog').filter({
    has: page.getByRole('list', { name: 'Your draft comments' }),
  });
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await dialog.getByRole('radio', { name: /Request changes/ }).check();
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(dialog).toBeHidden();
});

test('the agent publishes a second version that moves the line', async () => {
  await script('--v2');
  const published = await cli([
    'publish',
    '--note',
    'Two lines on top of the 1 500th module.',
  ]);
  expect(published.stdout).toContain(`published ${ID} v2`);
});

test('the thread sits on the moved line in version 2', async () => {
  const listed = await page.request.get(
    `${server.url}/api/bundles/${ID}/comments?state=all`,
  );
  expect(listed.ok()).toBe(true);
  const { threads } = (await listed.json()) as {
    threads: {
      id: string;
      body: string;
      anchor: { target: string };
      placement?: { version: number; result: string; target: string };
    }[];
  };
  expect(threads).toHaveLength(1);
  const thread = threads[0];
  expect(thread?.anchor.target).toBe(`patch:${FILE}#L${LINE}`);
  expect(thread?.placement).toEqual({
    version: 2,
    result: 'moved',
    target: `patch:${FILE}#L${LINE + 2}`,
  });

  await page.goto(`${server.url}/c/${ID}?tab=changes`);
  // The first render of 2 000 file headers takes over 10 s on a slow CI runner.
  await expect(
    page.getByRole('button', { name: /Version 2 of 2/ }),
  ).toBeVisible({ timeout: 60_000 });
  await page
    .getByRole('list', { name: 'Changed files' })
    .getByRole('button', { name: /^module-1499\.ts/ })
    .click();
  const main = page.getByRole('main');
  const pin = main.locator(`[data-cb-pin="new:${LINE + 2}"]`).first();
  await expect(pin).toBeVisible();
  const docked = main.locator(`#thread-${thread?.id}`);
  if ((await pin.getAttribute('aria-expanded')) === 'false') await pin.click();
  await expect(docked).toBeVisible();
  await expect(docked).toContainText(COMMENT);
  await docked.evaluate((element) =>
    element.scrollIntoView({ block: 'center' }),
  );
  await shot(page, 'large-02-thread-moved');
});

test('the page logged no errors', () => {
  expect(errors).toEqual([]);
});
