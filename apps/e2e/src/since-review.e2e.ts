import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * What is new since the last review: the owner reviews v1, the agent publishes v2 and v3 without a review in between,
 * and v3 marks what changed since v1, not since v2.
 */

const step = (heading: string, text: string): string =>
  `## ${heading}\n\n${text}\n`;
const GREETING = step(
  'The greeting takes a name',
  '[`greet`](patch:src/greet.ts#L1-L2) gets an optional name and falls back to the world.',
);
const NOTES = step(
  'The notes say how to use it',
  'The [usage notes](patch:docs/usage.md) show both calls.',
);
const COMMAND = 'The command line passes it on';
const CHECKED = step(
  'How it was verified',
  'By hand, see the [requirement](spec:greeting#greet-by-name).',
);
const story = (...steps: readonly string[]): string =>
  `# Greet someone by name\n\n\`hello\` greeted only the world. Now it greets who you name.\n\n${steps.join('\n')}`;

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;

const publish = async (walkthrough: string, note?: string): Promise<void> => {
  writeFileSync(join(repo.bundle, 'walkthrough.md'), walkthrough);
  await repo.cli(['publish', ...(note === undefined ? [] : ['--note', note])]);
};

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url);
  repo.commitFiles({ 'docs/usage.md': 'hello --name Ada\n' }, 'usage');
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  await publish(
    story(
      GREETING,
      step(COMMAND, '[`main`](patch:src/greet.ts#L4-L8) looks for `--name`.'),
      NOTES,
      CHECKED,
    ),
  );
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: /Greet someone by name/ }).click();
});

test.afterAll(async () => {
  await page?.close();
  repo?.remove();
  await server?.stop();
});

test('the first version marks nothing', async () => {
  await expect(
    page.getByRole('heading', { name: COMMAND, exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Since your review')).toHaveCount(0);
  await page.getByRole('button', { name: 'Request changes' }).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('Say what an empty name does.');
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(dialog).toBeHidden();
});

test('a later version marks what is new since the review, across versions in between', async () => {
  const command = step(
    COMMAND,
    '[`main`](patch:src/greet.ts#L4-L8) looks for `--name` and hands the next argument on.',
  );
  await publish(story(GREETING, command, NOTES, CHECKED), 'The command step.');
  repo.commitFiles(
    { 'docs/usage.md': 'hello\nhello --name Ada\n' },
    'both calls',
  );
  await repo.cli(['add-patch']);
  const empty = step(
    'An empty name greets the world',
    'A script that passes an unset variable keeps working: [`greet`](patch:src/greet.ts#L1-L2) falls back.',
  );
  await publish(
    story(GREETING, command, empty, NOTES, CHECKED),
    'What an empty name does.',
  );

  await page.goto(`${server.url}/c/add-name`);
  await expect(page.getByRole('note')).toContainText(
    'Since your review of v1: 2 steps changed, 1 new.',
  );
  const tagOf = (heading: string) =>
    page
      .getByRole('heading', { name: heading, exact: true })
      .locator('xpath=following-sibling::span[@data-cb-ui="news"]');
  await expect(tagOf(COMMAND)).toHaveText('Changed');
  await expect(tagOf('An empty name greets the world')).toHaveText('New');
  await expect(tagOf('The notes say how to use it')).toHaveText('Code changed');
  await expect(tagOf('The greeting takes a name')).toHaveCount(0);
  await expect(tagOf('How it was verified')).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: `Step 2: ${COMMAND} (changed since v1)`,
    }),
  ).toBeVisible();
  await shot(page, 'since-01-marks');

  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'since-02-phone');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('link', { name: 'See the differences' }).click();
  await expect(page).toHaveURL(/\/c\/add-name\/compare\/1\/3/);
});
