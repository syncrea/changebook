import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/** Finding the way in a long change: the step rail scrolls, home stays in reach, the list says what it filters by. */

const STEPS = 40;
const story = `# Greet someone by name

Now it greets who you name.

${Array.from(
  { length: STEPS },
  (_, i) =>
    `## Part ${i + 1} of the story\n\n[\`greet\`](patch:src/greet.ts#L1-L2) is told once more.\n\nAnd again.\n`,
).join('\n')}`;

let server: TestServer;
let repo: AgentRepo;

test.beforeAll(async () => {
  server = await startServer();
  repo = makeRepo(server.url);
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  writeFileSync(join(repo.bundle, 'walkthrough.md'), story);
  await repo.cli(['publish']);
});

test.afterAll(async () => {
  repo?.remove();
  await server?.stop();
});

const open = async (page: Page): Promise<void> => {
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: /Greet someone by name/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Part 1 of the story' }),
  ).toBeVisible();
};

test('a long step rail scrolls and keeps the step in view in sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page);
  const steps = page.getByRole('navigation', { name: 'Steps' });
  const step = (n: number) =>
    steps.getByRole('button', { name: `Step ${n}: ` });
  await expect(step(30)).not.toBeInViewport();

  await page
    .getByRole('heading', { name: 'Part 30 of the story' })
    .evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
  const current = steps.locator('[aria-current="step"]');
  await expect(current).not.toHaveText('');
  await expect(current).toBeInViewport({ ratio: 1 });
  expect(Number(await current.textContent())).toBeGreaterThan(20);

  await steps.getByRole('button', { name: 'Intro' }).scrollIntoViewIfNeeded();
  await step(3).hover();
  await expect(steps.getByText('Part 3 of the story')).toBeInViewport({
    ratio: 1,
  });
  await shot(page, 'way-01-rail');
  await step(3).click();
  await expect(step(3)).toHaveAttribute('aria-current', 'step');
  await expect(step(3)).toBeInViewport({ ratio: 1 });
});

for (const [name, viewport] of [
  ['a laptop', { width: 1440, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const)
  test(`home stays in reach on ${name} once the header is out`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await open(page);
    const home = page.getByRole('link', { name: 'All changes' });
    await expect(home).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect(home).toBeVisible();
    await shot(page, `way-02-home-${viewport.width}`);
    await home.click();
    await expect(
      page.getByRole('heading', { name: 'Changes', level: 1 }),
    ).toBeVisible();
  });

test('the list opened with a repository says so', async ({ page }) => {
  await open(page);
  await page.goto(`${server.url}/?repo=hello`);
  await expect(page.getByLabel('Repository')).toHaveValue('hello');
  await page.getByLabel('Repository').selectOption('');
  await expect(page).toHaveURL(`${server.url}/`);
  await expect(page.getByLabel('Repository')).toHaveValue('');
});
