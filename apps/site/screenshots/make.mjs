/**
 * Remakes the website's screenshots (public/shots/*.webp) from the current web, with the demo change in demo/: an
 * invented timesheet API whose agent added a rate limit, v1 and the v2 it published after a review (the change of
 * the product film). It starts a throwaway server of the npm package build, publishes v1 as the agent "Claude Code",
 * goes through one review round in the browser (three comments, "Request changes"), publishes v2 with its answers and
 * takes the five pictures on the way, at 1440x900 drawn at 4/3 (1920x1200), as WebP.
 *
 *   npx nx build-npm cli && node apps/site/screenshots/make.mjs
 *
 * Needs ffmpeg (for WebP) and Playwright's Chromium (`npx playwright install chromium`).
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

const here = import.meta.dirname;
const root = join(here, '..', '..', '..');
const cli = join(root, 'packages', 'cli', 'dist', 'bin', 'changebook');
const out = join(here, '..', 'public', 'shots');
const port = 4385;
const base = `http://127.0.0.1:${port}`;
const id = 'rate-limit';

const data = mkdtempSync(join(tmpdir(), 'changebook-shots-'));
const env = { ...process.env, CHANGEBOOK_DATA: data, CHANGEBOOK_URL: '' };
const server = spawn(process.execPath, [cli, 'serve', '--port', String(port)], {
  env,
  stdio: ['pipe', 'ignore', 'inherit'],
});

/** Waits until the server answers. */
const up = async () => {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      // not yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('the server did not start');
};

/** Publishes demo/v<n> as the agent; v2's answers name their thread by target and are mapped onto this server's. */
const publish = async (n, auth) => {
  const dir = mkdtempSync(join(tmpdir(), 'changebook-bundle-'));
  cpSync(join(here, 'demo', `v${n}`), dir, { recursive: true });
  const bundle = JSON.parse(readFileSync(join(dir, 'bundle.json'), 'utf8'));
  bundle.createdAt = new Date().toISOString();
  if (bundle.addresses) {
    const { threads } = await (
      await fetch(`${base}/api/bundles/${id}/comments`, { headers: auth })
    ).json();
    const byTarget = Object.fromEntries(
      threads.map((t) => [t.anchor.target, t.id]),
    );
    bundle.addresses = bundle.addresses
      .map((a) => ({ ...a, comment: byTarget[a.comment] }))
      .filter((a) => a.comment);
  }
  writeFileSync(join(dir, 'bundle.json'), JSON.stringify(bundle, null, 2));
  const archive = join(dir, 'bundle.tar.gz');
  execFileSync('tar', [
    'czf',
    archive,
    '-C',
    dir,
    'bundle.json',
    'changes.patch',
    'files',
    'walkthrough.md',
  ]);
  const response = await fetch(`${base}/api/bundles/${id}/versions`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/gzip' },
    body: readFileSync(archive),
  });
  rmSync(dir, { recursive: true });
  if (!response.ok)
    throw new Error(`v${n}: ${response.status} ${await response.text()}`);
};

/** Takes one screenshot and writes it as WebP. */
const shot = async (page, name) => {
  await page.mouse.move(1439, 899);
  await page.waitForTimeout(600);
  const png = join(data, `${name}.png`);
  await page.screenshot({ path: png, animations: 'disabled' });
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    png,
    '-c:v',
    'libwebp',
    '-quality',
    '82',
    join(out, `${name}.webp`),
  ]);
  console.log(`${name}.webp`);
};

try {
  await up();
  const token = JSON.parse(
    execFileSync(
      process.execPath,
      [cli, 'token', '--name', 'Claude Code', '--json'],
      { env },
    ).toString(),
  );
  const bearer =
    token.token ??
    Object.values(token).find((v) => typeof v === 'string' && v.length > 30);
  const auth = { authorization: `Bearer ${bearer}` };
  await publish(1, auth);

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 4 / 3,
    colorScheme: 'light',
    locale: 'en-GB',
    timezoneId: 'Europe/Zurich',
  });
  const passphrase = readFileSync(join(data, 'passphrase'), 'utf8').trim();
  const login = await context.request.post(`${base}/api/session`, {
    data: { passphrase },
    headers: { origin: base },
  });
  if (!login.ok()) throw new Error(`login: ${login.status()}`);
  const page = await context.newPage();
  const story = page.getByRole('article', { name: 'Walkthrough' });
  const composer = page.getByRole('dialog', { name: /^Comment on / });
  const comment = async (text, send = true) => {
    const box = composer.getByRole('textbox', { name: 'Comment' });
    await box.fill(text);
    if (send) {
      await box.press('Control+Enter');
      await composer.waitFor({ state: 'hidden' });
    }
  };

  // The walkthrough: a box of the diagram picked, its code open beside the story.
  await page.goto(`${base}/c/${id}`, { waitUntil: 'networkidle' });
  const hit = story.locator('[data-cb-target="walk:intro/2/hit"]');
  await hit.click();
  await page.getByRole('complementary').waitFor();
  await shot(page, 'walkthrough');

  // Comment mode: the box outlined and a comment being written on it.
  await page.keyboard.press('c');
  await page.waitForTimeout(500);
  await hit.click();
  await comment(
    'Limit per API key, not per IP. Use the IP only when there is no key.',
    false,
  );
  await shot(page, 'comment');
  await composer
    .getByRole('textbox', { name: 'Comment' })
    .press('Control+Enter');
  await composer.waitFor({ state: 'hidden' });
  // two more: a sentence of the intro, and a line of the code
  const sentence = story.locator('[data-cb-target="walk:intro/1"]');
  await sentence.click();
  await comment('Which client? Say what the key is.');
  await page.keyboard.press('c');
  await story
    .getByRole('link', { name: /WINDOW_MS and LIMIT/ })
    .first()
    .click();
  await page.waitForTimeout(800);
  await page.keyboard.press('c');
  await page
    .getByRole('complementary')
    .locator('[data-cb-target="patch:src/rate-limit.ts#L2"]')
    .click();
  await comment('Take the window and the limit from config, not a constant.');
  // the review: changes requested
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  const review = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('list', { name: 'Your draft comments' }) });
  await review.getByRole('radio', { name: /Request changes/ }).click();
  await review.getByRole('button', { name: 'Request changes' }).click();
  await review.waitFor({ state: 'hidden' });

  // The agent answers with v2.
  await publish(2, auth);

  // Feedback: the comment, the agent's answer and the round it came from.
  await page.goto(`${base}/c/${id}/v/2?tab=feedback`, {
    waitUntil: 'networkidle',
  });
  await page.getByRole('checkbox', { name: 'Show resolved' }).check();
  await page.waitForTimeout(400);
  await shot(page, 'feedback');

  // The Changes tab, narrowed to the files of one step of the story.
  await page.goto(
    `${base}/c/${id}/v/2?tab=changes&step=the-client-is-the-api-key-the-ip-only-without-one`,
    { waitUntil: 'networkidle' },
  );
  await shot(page, 'changes-by-step');

  // Two versions compared: the answered threads and what changed.
  await page.goto(`${base}/c/${id}/compare/1/2`, { waitUntil: 'networkidle' });
  await page.getByRole('list', { name: 'Threads v2 answered' }).waitFor();
  await shot(page, 'compare');

  await browser.close();
} finally {
  server.kill();
  rmSync(data, { recursive: true, force: true });
}
