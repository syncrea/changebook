import { expect, test, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * From plan to build (add-plan-phase): an agent publishes the hello change's plan as v1 (`init --plan`, a
 * walkthrough that links the unchanged `src/greet.ts` with `code:`); the owner comments on a plan block and on a
 * line of that unchanged file, and approves the plan with "Approve plan"; the agent builds it, runs
 * `phase build` and publishes v2 on the same bundle; both threads sit at their places in v2, and the header says
 * "Change". The walkthroughs and the code are those of `examples/hello-plan{,-v2}`.
 */

const BLOCK_COMMENT = 'Does main keep working when argv is empty?';
const LINE_COMMENT = 'This is the line the name goes into, right?';
const NOTE =
  'Built as planned; an empty name falls back to the world, as recommended.';
const BLOCK = 'walk:the-command-line-passes-it-on/2';
const LINE = 'code:src/greet.ts#L1';

/** A thread as `comments --json` lists it. */
interface ListedThread {
  readonly id: string;
  readonly body: string;
  readonly anchor: { readonly target: string; readonly version: number };
  readonly placement: {
    readonly version: number;
    readonly result: string;
    readonly target?: string;
  };
}

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;
/** Errors the page logged (the session probe's 401 before logging in aside). */
const errors: string[] = [];

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url, 'plan');
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401'))
      errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterAll(async () => {
  await page?.close();
  repo?.remove();
  await server?.stop();
});

/** Saves the open composer's text as a draft (Ctrl+Enter). */
const writeDraft = async (text: string): Promise<void> => {
  const composer = page.getByRole('dialog', { name: /^Comment on / });
  await expect(composer).toBeVisible();
  await composer.getByRole('textbox', { name: 'Comment' }).fill(text);
  await composer
    .getByRole('textbox', { name: 'Comment' })
    .press('Control+Enter');
  await expect(composer).toBeHidden();
};

/** The threads of the change as `comments --json` places them. */
const listed = async (): Promise<readonly ListedThread[]> => {
  const run = await repo.cli(['comments', '--state', 'all', '--json']);
  return (JSON.parse(run.stdout) as { threads: ListedThread[] }).threads;
};

test('the agent publishes the plan as v1', async () => {
  await repo.cli([
    'init',
    '--plan',
    '--openspec',
    'add-name',
    '--base',
    'main',
  ]);
  expect((await repo.cli(['phase'])).stdout).toContain('plan');
  repo.copyFromExample('hello-plan', 'walkthrough.md');
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] =
      '`hello --name Ada` greets Ada; without `--name` it still greets the world.';
  });
  const checked = await repo.cli(['check']);
  expect(checked.stdout).toContain('context: 1 file (src/greet.ts)');
  const published = await repo.cli(['publish']);
  expect(published.stdout).toContain('published add-name v1');
});

test('the owner opens the plan', async () => {
  await page.goto(`${server.url}/`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  const row = page.getByRole('link', { name: /Greet someone by name/ });
  await expect(row).toContainText('Plan');
  await row.click();
  await expect(page.locator('app-change-header app-phase-chip')).toHaveText(
    'Plan',
  );
  await expect(
    page
      .locator('app-change-header')
      .getByRole('button', { name: 'Approve plan', exact: true }),
  ).toBeVisible();
  await shot(page, 'p01-plan');
});

test('comment mode: a plan block and a line of the unchanged file', async () => {
  await page.keyboard.press('c');
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();
  const story = page.getByRole('article', { name: 'Walkthrough' });
  await story.locator(`[data-cb-target="${BLOCK}"]`).click();
  await writeDraft(BLOCK_COMMENT);

  // The reference into src/greet.ts opens the whole, unchanged file in the pane.
  await page.keyboard.press('c');
  await story.locator(`[data-ref="${LINE}"]`).first().click();
  const pane = page.getByRole('complementary');
  await expect(pane).toBeVisible();
  await expect(pane).toContainText('Unchanged');
  await page.keyboard.press('c');
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();
  await pane.locator(`[data-cb-target="${LINE}"]`).first().click();
  await writeDraft(LINE_COMMENT);
  await shot(page, 'p02-drafts-on-plan');
});

test('"Approve plan" sends the drafts along as notes', async () => {
  await page.keyboard.press('c');
  await page
    .locator('app-change-header')
    .getByRole('button', { name: 'Approve plan', exact: true })
    .click();
  const dialog = page.getByRole('dialog').filter({
    has: page.getByRole('list', { name: 'Your draft comments' }),
  });
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await expect(
    dialog.getByRole('radio', { name: /Approve plan/ }),
  ).toBeChecked();
  await expect(dialog).toContainText('The agent may build it');
  await shot(page, 'p03-approve-plan');
  await dialog.getByRole('button', { name: 'Approve plan' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .locator('app-change-header')
      .getByRole('button', { name: 'Plan approved', exact: true }),
  ).toBeVisible();
});

test('the agent builds it and publishes v2 on the same bundle', async () => {
  const threads = await listed();
  expect(threads.map((t) => t.anchor.target).sort()).toEqual(
    [BLOCK, LINE].sort(),
  );
  repo.commitBuild();
  await repo.cli(['phase', 'build']);
  await repo.cli(['add-patch']);
  await repo.cli(['add-openspec', 'add-name']);
  repo.copyFromExample('hello-plan-v2', 'walkthrough.md');
  const checked = await repo.cli(['check']);
  expect(checked.stdout).not.toContain('error');
  const published = await repo.cli(['publish', '--note', NOTE]);
  expect(published.stdout).toContain('published add-name v2');
});

test('both threads sit at their places in v2', async () => {
  const threads = await listed();
  const byBody = (body: string) =>
    threads.find((t) => t.body === body) as ListedThread;
  expect(byBody(BLOCK_COMMENT).placement).toEqual({
    version: 2,
    result: 'changed',
    target: BLOCK,
  });
  // The line was rewritten by the build: the thread sits on it, changed, now in the after-content.
  expect(byBody(LINE_COMMENT).placement).toEqual({
    version: 2,
    result: 'changed',
    target: LINE,
  });

  await page.goto(`${server.url}/c/add-name?tab=feedback`);
  await expect(
    page.getByRole('button', { name: /Version 2 of 2/ }),
  ).toBeVisible();
  for (const body of [BLOCK_COMMENT, LINE_COMMENT]) {
    const card = page.locator('[id^="thread-"]').filter({ hasText: body });
    await expect(card.first()).toContainText(/Changed since v1|Moved from/);
  }
  await expect(
    page
      .locator('app-change-header')
      .getByRole('button', { name: 'Approve', exact: true }),
  ).toBeVisible();
  await shot(page, 'p04-build-feedback');
});

test('the header says Change', async () => {
  await page.goto(`${server.url}/c/add-name`);
  const header = page.locator('app-change-header');
  await expect(header.locator('app-phase-chip')).toHaveText('Change');
  await shot(page, 'p05-build');
});

test('the page logged no errors', () => {
  expect(errors).toEqual([]);
});
