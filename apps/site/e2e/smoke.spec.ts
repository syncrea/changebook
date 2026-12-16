import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

/** The site's base path: GitHub Pages serves this repository's site at https://syncrea.ch/changebook/. */
const BASE = '/changebook/';

const ROUTES = [
  { path: BASE, heading: 'Own what your agents build.' },
  { path: `${BASE}get-started/`, heading: 'Get started' },
] as const;

/** Errors the page logs, and requests that fail or leave the site's origin. */
const watch = (page: Page, origin: string): string[] => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('request', (request) => {
    if (!request.url().startsWith(origin) && !request.url().startsWith('data:'))
      problems.push(`loads from elsewhere: ${request.url()}`);
  });
  page.on('requestfailed', (request) =>
    problems.push(`failed: ${request.url()}`),
  );
  page.on('response', (response) => {
    if (response.status() >= 400)
      problems.push(`${response.status()}: ${response.url()}`);
  });
  return problems;
};

for (const route of ROUTES) {
  test(`${route.path} renders, under the base, from its own origin only`, async ({
    page,
    baseURL,
  }) => {
    const problems = watch(page, baseURL ?? '');
    const response = await page.goto(route.path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      route.heading,
    );
    await expect(
      page.getByRole('navigation', { name: 'Site' }).getByRole('link', {
        name: 'Get started',
      }),
    ).toHaveAttribute('href', `${BASE}get-started/`);

    // Every image loads, the lazy ones too, once scrolled to.
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    // The page's own fonts, not a fallback.
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.fonts.check('16px "Geist Variable"')),
    ).toBe(true);
    // Nothing wider than the screen (phones).
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(problems).toEqual([]);
  });
}

test('the home page carries its sections and screenshots', async ({ page }) => {
  await page.goto(BASE);
  for (const name of [
    'Do you often push changes just to see your diff?',
    'Verifying is where the work went',
    'Made for reviews, not for reading files',
    'The web, as it is',
    'Try it on your machine',
  ])
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  await expect(page.locator('#screenshots img')).toHaveCount(4);
  // The hook opens the problem band, before the argument about verifying.
  const problem = page.locator('#problem h2');
  await expect(problem.first()).toHaveText(
    'Do you often push changes just to see your diff?',
  );
  await expect(problem).toHaveCount(2);
});

for (const path of [BASE, `${BASE}get-started/`])
  test(`${path} shows the agent's install steps as tabs`, async ({ page }) => {
    await page.goto(path);
    const tablist = page.getByRole('tablist', { name: 'Agent' });
    const tab = (name: string) => tablist.getByRole('tab', { name });
    // Hidden panels are left out of the accessibility tree: exactly one shows.
    const panel = page.getByRole('tabpanel');

    await expect(tab('Claude Code')).toHaveAttribute('aria-selected', 'true');
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText('/plugin install changebook@changebook');

    await tab('Cursor').click();
    await expect(tab('Cursor')).toHaveAttribute('aria-selected', 'true');
    await expect(tab('Claude Code')).toHaveAttribute('aria-selected', 'false');
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText('--skill changebook -a cursor');

    // The arrow keys move the selection and the focus, Home and End jump, the ends wrap round.
    await page.keyboard.press('ArrowRight');
    await expect(tab('Antigravity')).toBeFocused();
    await expect(panel).toContainText('agy plugin install');
    await page.keyboard.press('End');
    await expect(tab('Other agents')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(tab('Claude Code')).toBeFocused();
    await expect(tab('Claude Code')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(tab('Other agents')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tab('Claude Code')).toBeFocused();
    // One focus stop for the tab set: Tab goes on to the panel.
    await page.keyboard.press('Tab');
    await expect(panel).toBeFocused();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

test('without JavaScript every agent’s install steps show, under their names', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${BASE}get-started/`);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  for (const name of [
    'Claude Code',
    'Codex CLI',
    'Cursor',
    'Pi',
    'Other agents',
  ])
    await expect(
      page.getByRole('heading', { level: 3, name, exact: true }),
    ).toBeVisible();
  await context.close();
});

test('unknown paths get the 404 page', async ({ page }) => {
  const response = await page.goto(`${BASE}does-not-exist/`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'This page is not in the book.',
  );
});

test('every internal link, asset and anchor in the build resolves under the base', async ({
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'runs once');
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const pages = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name));

  const broken: string[] = [];
  for (const file of pages) {
    const html = await readFile(file, 'utf8');
    const ids = new Set(
      [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]),
    );
    const targets = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map(
      (match) => match[1] ?? '',
    );
    for (const target of targets) {
      if (target.startsWith('#')) {
        if (!ids.has(target.slice(1))) broken.push(`${file} → ${target}`);
        continue;
      }
      if (!target.startsWith('/')) continue;
      if (!target.startsWith(BASE)) {
        broken.push(`${file} → ${target} (outside ${BASE})`);
        continue;
      }
      const answer = await request.get(target.split('#')[0] ?? target);
      if (answer.status() !== 200)
        broken.push(`${file} → ${target} (${answer.status()})`);
    }
    // Stylesheets name the fonts by URL as well.
    for (const [, sheet] of html.matchAll(/href="([^"]+\.css)"/g)) {
      const css = await (await request.get(sheet ?? '')).text();
      for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) {
        if (!url?.startsWith(BASE)) broken.push(`${sheet} → ${url}`);
        else if ((await request.get(url)).status() !== 200)
          broken.push(`${sheet} → ${url} (not found)`);
      }
    }
  }
  expect(broken).toEqual([]);
});
