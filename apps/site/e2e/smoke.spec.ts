import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

/** The site's base path: GitHub Pages serves this repository's site at https://changebook.syncrea.ch/. */
const BASE = '/';

const ROUTES = [
  { path: BASE, heading: 'Own what your agents build.' },
  { path: `${BASE}get-started/`, heading: 'Get started' },
  { path: `${BASE}changelog/`, heading: 'Changelog' },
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
  page.on('requestfailed', (request) => {
    // A browser cancels its own requests for a film as it fetches it in parts, pauses it or scrolls past it.
    if (
      request.resourceType() === 'media' &&
      request.failure()?.errorText === 'net::ERR_ABORTED'
    )
      return;
    problems.push(`failed: ${request.url()}`);
  });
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
  await expect(page.locator('#screenshots img')).toHaveCount(5);
  // The hook opens the problem band, before the argument about verifying.
  const problem = page.locator('#problem h2');
  await expect(problem.first()).toHaveText(
    'Do you often push changes just to see your diff?',
  );
  await expect(problem).toHaveCount(2);
});

test('the problem band tells its argument as two paths that fit the screen', async ({
  page,
  isMobile,
}) => {
  await page.goto(BASE);
  const paths = page.locator('#problem figure.paths');
  await expect(paths).toBeVisible();
  for (const [name, first, last] of [
    ['Today', 'Commit and push', 'Copy your feedback back to the agent'],
    [
      'With changebook',
      'The agent publishes a changebook',
      'Then the pull request, for others',
    ],
  ] as const) {
    // Real text in reading order: a list of five stations under the path's name.
    const steps = page.getByRole('list', { name }).getByRole('listitem');
    await expect(steps).toHaveCount(5);
    await expect(steps.first()).toHaveText(first);
    await expect(steps.last()).toHaveText(last);
  }
  // Nothing in the picture is wider than its box, nor the box wider than the screen.
  expect(
    await paths.evaluate(
      (figure) =>
        figure.scrollWidth <= figure.clientWidth &&
        figure.getBoundingClientRect().right <= window.innerWidth,
    ),
  ).toBe(true);
  // A row of stations on a desktop, a column on a phone.
  const tops = await page
    .getByRole('list', { name: 'With changebook' })
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().top),
    );
  if (isMobile) expect(tops).toEqual([...tops].sort((a, b) => a - b));
  else expect(new Set(tops.map(Math.round)).size).toBe(1);
  if (isMobile) expect(new Set(tops).size).toBe(5);
});

test('the bands use paper, one grey and ink, the hero on paper', async ({
  page,
}) => {
  await page.goto(BASE);
  const grounds = await page
    .locator('main > section')
    .evaluateAll((sections) =>
      sections.map((section) => getComputedStyle(section).backgroundColor),
    );
  expect(grounds[0]).toBe('rgb(255, 255, 255)');
  expect(new Set(grounds)).toEqual(
    new Set(['rgb(255, 255, 255)', 'rgb(237, 237, 237)', 'rgb(22, 22, 22)']),
  );
  // No gradient on any band.
  expect(
    await page
      .locator('main > section')
      .evaluateAll((sections) =>
        sections.every(
          (section) => getComputedStyle(section).backgroundImage === 'none',
        ),
      ),
  ).toBe(true);
  // No two neighbours on the same ground.
  for (let i = 1; i < grounds.length; i++)
    expect(grounds[i]).not.toBe(grounds[i - 1]);
});

for (const path of [
  `${BASE}get-started/`,
  `${BASE}changelog/`,
  `${BASE}does-not-exist/`,
])
  test(`${path} reads on one plain ground, no sheet`, async ({ page }) => {
    await page.goto(path);
    const heading = page.getByRole('heading', { level: 1 });
    // From the heading up to main, nothing draws a box of its own: no shadow, no border, no other background.
    const boxes = await heading.evaluate((element) => {
      const found: string[] = [];
      for (
        let node = element.parentElement;
        node && node.tagName !== 'MAIN';
        node = node.parentElement
      ) {
        const style = getComputedStyle(node);
        if (style.boxShadow !== 'none' || style.borderTopWidth !== '0px')
          found.push(node.className);
      }
      return found;
    });
    expect(boxes).toEqual([]);
    const width = await heading.evaluate(
      (element) => element.parentElement?.getBoundingClientRect().width ?? 0,
    );
    // The line length stays readable (64ch at 16px is well under 720px).
    expect(width).toBeLessThanOrEqual(720);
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

test('the hero shows the film, muted and playing by itself, with captions', async ({
  page,
}) => {
  await page.goto(BASE);
  const film = page.locator('.hero video');
  await expect(film).toBeVisible();
  await expect(page.locator('.hero img')).toHaveCount(0);
  await expect(film.locator('track[kind="captions"]')).toHaveAttribute(
    'src',
    `${BASE}video/changebook.en.vtt`,
  );
  // Browsers start a film by itself only muted: it plays, and a button offers the sound.
  await expect
    .poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeGreaterThan(0.5);
  expect(await film.evaluate((video: HTMLVideoElement) => video.muted)).toBe(
    true,
  );
  const soundOn = page.getByRole('button', { name: 'Watch with sound' });
  await soundOn.click();
  await expect(soundOn).toBeHidden();
  expect(await film.evaluate((video: HTMLVideoElement) => video.muted)).toBe(
    false,
  );
});

test('the first click on the page turns the film’s sound on, where it is', async ({
  page,
}) => {
  await page.goto(BASE);
  const film = page.locator('.hero video');
  await expect
    .poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeGreaterThan(0.5);
  await page.locator('.lede').click();
  await expect
    .poll(() => film.evaluate((video: HTMLVideoElement) => video.muted))
    .toBe(false);
  const at = await film.evaluate(
    (video: HTMLVideoElement) => video.currentTime,
  );
  expect(at).toBeGreaterThan(0.5);
  await expect(
    page.getByRole('button', { name: 'Watch with sound' }),
  ).toBeHidden();
  expect(await film.evaluate((video: HTMLVideoElement) => video.paused)).toBe(
    false,
  );
});

test('the film stays still for visitors who asked for less motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(BASE);
  const film = page.locator('.hero video');
  await expect(film).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await film.evaluate((video: HTMLVideoElement) => video.paused)).toBe(
    true,
  );
});

test('a screenshot opens large in the lightbox, and the arrows go through them', async ({
  page,
}) => {
  await page.goto(BASE);
  const shots = page.locator('#screenshots a[data-shot]');
  await expect(shots).toHaveCount(5);
  await shots.nth(1).click();
  const lightbox = page.getByRole('dialog', { name: 'Screenshot' });
  await expect(lightbox).toBeVisible();
  const image = lightbox.locator('img');
  await expect(image).toHaveAttribute('src', /shots\/comment\.webp$/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1920);
  await expect(lightbox.locator('figcaption')).toHaveText(/^Comment mode/);
  await page.keyboard.press('ArrowRight');
  await expect(image).toHaveAttribute('src', /shots\/feedback\.webp$/);
  await lightbox.getByRole('button', { name: 'Previous screenshot' }).click();
  await expect(image).toHaveAttribute('src', /shots\/comment\.webp$/);
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
  // The page stays where it was, the link that opened it focused again.
  await expect(shots.nth(1)).toBeFocused();
});

test('the changelog shows every release of CHANGELOG.md, newest first', async ({
  page,
}) => {
  await page.goto(`${BASE}changelog/`);
  const releases = page.locator('.changelog h2');
  await expect(releases.first()).toHaveText(
    /^v\d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$/,
  );
  expect(await releases.count()).toBeGreaterThan(1);
  await expect(
    page.getByRole('navigation', { name: 'Site' }).getByRole('link', {
      name: 'Changelog',
    }),
  ).toHaveAttribute('aria-current', 'page');
});
