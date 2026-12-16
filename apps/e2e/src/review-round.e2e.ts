import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo, type CliRun } from './repo.js';
import { PASSPHRASE, ROOT, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * One review round from end to end: an agent publishes v1 with the real CLI, the owner reviews it in the browser
 * (walkthrough, pane, tabs, comment mode, "Review and send" with "Request changes"), the agent gets the round with
 * `comments --wait`, answers a thread and publishes v2, and the owner sees the answer, compares v1 with v2 and
 * approves v2. On the way the owner comments on an open question of the design (a list item) and picks an option
 * of the other one (a quick decision); the agent reads both by their places, decides the question in v2 and
 * answers both threads.
 */

const NOTE = 'An empty name falls back to the world as well.';
const LINE_COMMENT = 'What does an empty `--name ""` give here?';
const BLOCK_COMMENT = 'Say what happens without `--name` in one sentence.';
const REPLY = 'An empty name now falls back to the world too.';
const ITEM_COMMENT = 'Keep the spaces: a name is what the user typed.';
const ITEM_REPLY = 'Decided in the design: `--name` keeps the spaces as given.';
const DECISION_REPLY = 'Done: an empty name falls back to the world.';
const PICK = 'Yes, fall back';

const DESIGN = 'openspec/changes/add-name/design.md';
/** The example's design with a second open question, one without options (add-list-items-and-quick-decisions). */
const DESIGN_V1 = `${readFileSync(
  join(ROOT, 'examples', 'hello-bundle', 'openspec', 'design.md'),
  'utf8',
)}- Should \`--name\` trim the spaces around a name?
`;
/** Version 2 of the design: both questions decided, the option list gone. */
const DESIGN_V2 = `${readFileSync(
  join(ROOT, 'examples', 'hello-bundle-v2', 'openspec', 'design.md'),
  'utf8',
)}- Decided: \`--name\` keeps the spaces as given.
`;

/** A thread as `comments --wait --json` lists it with its review. */
interface WaitedThread {
  readonly id: string;
  readonly body: string;
  readonly anchor: {
    readonly target: string;
    readonly options?: readonly { readonly id: string }[];
  };
  readonly choice?: { readonly option: string; readonly label: string };
  readonly decision?: {
    readonly question: string;
    readonly chosen: string;
  };
}

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;
/** Errors the page logged (the session probe's 401 before logging in aside). */
const errors: string[] = [];
/** The agent's `comments --wait`, started before the review goes out. */
let waited: Promise<CliRun>;
/** The thread the agent answers. */
let thread: WaitedThread;

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url);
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
const writeDraft = async (page: Page, text: string): Promise<void> => {
  const composer = page.getByRole('dialog', { name: /^Comment on / });
  await expect(composer).toBeVisible();
  await composer.getByRole('textbox', { name: 'Comment' }).fill(text);
  await composer
    .getByRole('textbox', { name: 'Comment' })
    .press('Control+Enter');
  await expect(composer).toBeHidden();
};

test('the agent publishes v1 with the CLI', async () => {
  repo.commitFiles({ [DESIGN]: DESIGN_V1 }, 'ask whether --name trims');
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.copyFromExample('hello-bundle', 'walkthrough.md');
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] =
      '`hello --name Ada` greets Ada; without `--name` it still greets the world.';
  });
  await repo.cli(['check']);
  const published = await repo.cli(['publish']);
  expect(published.stdout).toContain('published add-name v1');
});

test('the owner logs in and opens the change', async () => {
  await page.goto(`${server.url}/`);
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  const row = page.getByRole('link', { name: /Greet someone by name/ });
  await expect(row).toBeVisible();
  await shot(page, '01-list');
  await row.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Greet someone by name' }),
  ).toBeVisible();
  const story = page.getByRole('article', { name: 'Walkthrough' });
  await expect(
    story.getByRole('heading', {
      name: 'Then the command line passes it on',
    }),
  ).toBeVisible();
  // The Mermaid diagram, with its clickable nodes.
  await expect(
    story.getByRole('link', { name: /greet name, opens patch:/ }),
  ).toBeVisible();
  await shot(page, '02-walkthrough');
});

test('a reference chip opens the pane with the diff band', async () => {
  const story = page.getByRole('article', { name: 'Walkthrough' });
  await story.getByRole('link', { name: 'greet L1–2' }).click();
  const pane = page.getByRole('complementary', {
    name: 'Reference patch:src/greet.ts#L1-L2',
  });
  await expect(pane).toBeVisible();
  for (const line of ['L1', 'L2'])
    await expect(
      pane.locator(
        `[data-cb-target="patch:src/greet.ts#${line}"][data-marked]`,
      ),
    ).toBeVisible();
  await expect(
    pane.locator('[data-cb-target="patch:src/greet.ts#L4"][data-marked]'),
  ).toHaveCount(0);
  await shot(page, '03-pane-diff-band');
});

test('the Changes and Spec tabs', async () => {
  const tabs = page.getByRole('navigation', { name: 'Change' });
  await tabs.getByRole('link', { name: /Changes/ }).click();
  await expect(page).toHaveURL(/tab=changes/);
  await expect(
    page
      .getByRole('main')
      .locator('[data-cb-target="patch:src/greet.ts#L4"]')
      .first(),
  ).toBeVisible();
  await shot(page, '04-changes');
  // The files of one step, kept in the URL; "Not in the story" holds the OpenSpec documents no step refers to.
  const main = page.getByRole('main');
  const greet = main.locator('[data-file="src/greet.ts"]');
  const steps = page.getByLabel('Show the files of');
  await steps.selectOption({
    label: '2 · Then the command line passes it on (1)',
  });
  await expect(page).toHaveURL(/step=then-the-command-line-passes-it-on/);
  await expect(page).toHaveURL(/tab=changes/);
  await expect(main.locator('[data-file]')).toHaveCount(1);
  await expect(greet).toBeVisible();
  await page.reload();
  await expect(steps).toHaveValue('then-the-command-line-passes-it-on');
  await expect(greet).toBeVisible();
  await shot(page, '04b-changes-by-step');
  await steps.selectOption({ label: 'Not in the story (4)' });
  await expect(page).toHaveURL(/step=none/);
  await expect(main.locator(`[data-file="${DESIGN}"]`)).toBeVisible();
  await expect(greet).toHaveCount(0);
  await steps.selectOption({ label: 'All changes (5)' });
  await expect(page).not.toHaveURL(/step=/);
  await expect(main.locator('[data-file]')).toHaveCount(5);
  await tabs.getByRole('link', { name: 'Spec' }).click();
  await expect(page).toHaveURL(/tab=spec/);
  await page
    .getByRole('main')
    .getByRole('button', { name: /^greeting/ })
    .click();
  await expect(
    page.locator('[data-cb-target="spec:greeting#greet-by-name"]'),
  ).toBeVisible();
  await shot(page, '05-spec');
  await tabs.getByRole('link', { name: 'Walkthrough' }).click();
  await expect(page).toHaveURL(/\/c\/add-name(\?|$)/);
});

test('comment mode: a diff line and a walkthrough block', async () => {
  // The agent waits for the review meanwhile.
  waited = repo.cli(['comments', '--wait', '120', '--json']);
  await page.keyboard.press('c');
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();

  const pane = page.getByRole('complementary');
  await expect(pane).toBeVisible();
  await pane.locator('[data-cb-target="patch:src/greet.ts#L4"]').click();
  await expect(
    pane.getByRole('dialog', { name: /^Comment on / }),
  ).toBeVisible();
  await shot(page, '06-composer-in-pane');
  await writeDraft(page, LINE_COMMENT);

  const story = page.getByRole('article', { name: 'Walkthrough' });
  await story.locator('[data-cb-target^="walk:intro/"]').first().click();
  await writeDraft(page, BLOCK_COMMENT);
  await shot(page, '07-drafts');
});

test('comment mode: an open question of the design, and a quick decision', async () => {
  await page
    .getByRole('navigation', { name: 'Change' })
    .getByRole('link', { name: 'Spec' })
    .click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Design/ })
    .click();
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();
  // The second open question is a list item of its own: a comment sits on it.
  await page
    .getByRole('main')
    .locator('[data-cb-target="openspec:design#open-questions~2"]')
    .click();
  await writeDraft(page, ITEM_COMMENT);
  // The first one asks with options: one pick answers it.
  const decide = page.getByRole('radiogroup', {
    name: /^Decide: Should an empty name/,
  });
  await expect(decide.getByRole('radio')).toHaveCount(2);
  await decide.getByRole('radio', { name: PICK }).click();
  await expect(decide.getByRole('radio', { name: PICK })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await shot(page, '07b-item-and-decision');
});

test('"Review and send" with "Request changes"', async () => {
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  const dialog = page.getByRole('dialog').filter({
    has: page.getByRole('list', { name: 'Your draft comments' }),
  });
  await expect(dialog.getByRole('listitem')).toHaveCount(4);
  await expect(dialog).toContainText(PICK);
  await dialog.getByRole('radio', { name: /Request changes/ }).check();
  await dialog
    .getByRole('textbox', { name: 'Overall' })
    .fill('Two small things, then it is good.');
  await shot(page, '08-review-dialog');
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Changes requested').first()).toBeVisible();
});

test('the agent gets the round, answers a thread and publishes v2', async () => {
  const round = JSON.parse((await waited).stdout) as {
    reviews: { verdict: string; threads: WaitedThread[] }[];
  };
  expect(round.reviews.map((r) => r.verdict)).toEqual(['request-changes']);
  const threads = round.reviews[0]?.threads ?? [];
  expect(threads).toHaveLength(4);
  expect(
    threads
      .filter((t) => t.choice === undefined)
      .map((t) => t.body)
      .sort(),
  ).toEqual([BLOCK_COMMENT, ITEM_COMMENT, LINE_COMMENT].sort());
  thread = threads.find((t) => t.body === LINE_COMMENT) as WaitedThread;
  expect(thread.anchor.target).toBe('patch:src/greet.ts#L4');
  const item = threads.find((t) => t.body === ITEM_COMMENT) as WaitedThread;
  expect(item.anchor.target).toBe('openspec:design#open-questions~2');
  const decision = threads.find((t) => t.choice !== undefined) as WaitedThread;
  expect(decision.anchor.target).toBe('openspec:design#open-questions~1');
  expect(decision.anchor.options?.map((o) => o.id)).toEqual([
    'yes-fall-back',
    'no-greet-the-empty-name',
  ]);
  expect(decision.choice).toEqual({ option: 'yes-fall-back', label: PICK });
  expect(decision.decision?.chosen).toBe('yes-fall-back');

  // What an agent reads first: the places by name, the decision with its pick.
  const listed = (await repo.cli(['comments'])).stdout;
  expect(listed).toContain('design "Open Questions", item 2');
  expect(listed).toContain('ref: openspec:design#open-questions~2');
  expect(listed).toContain('design "Open Questions", item 1');
  expect(listed).toContain(
    'decision: Should an empty name (--name "") fall back to the world too?',
  );
  expect(listed).toMatch(/\(x\) Yes, fall back\s+<- picked/);
  expect(listed).toContain('( ) No, greet the empty name');

  await repo.cli(['address', thread.id, REPLY]);
  await repo.cli(['address', item.id, ITEM_REPLY]);
  await repo.cli(['address', decision.id, DECISION_REPLY]);
  repo.commitV2();
  repo.commitFiles({ [DESIGN]: DESIGN_V2 }, 'decide the open questions');
  await repo.cli(['add-openspec', 'add-name']);
  await repo.cli(['add-patch']);
  repo.copyFromExample('hello-bundle-v2', 'walkthrough.md');
  await repo.cli(['check']);
  const published = await repo.cli(['publish', '--note', NOTE]);
  expect(published.stdout).toContain('published add-name v2');
});

test('v2 shows, with the thread answered', async () => {
  await page.goto(`${server.url}/c/add-name?tab=feedback`);
  await expect(
    page.getByRole('button', { name: /Version 2 of 2/ }),
  ).toBeVisible();
  await expect(page.getByText('1 open · 3 resolved')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Show resolved' }).check();
  const card = page.locator(`#thread-${thread.id}`).first();
  await expect(card).toContainText('answered in v2');
  await expect(card).toContainText(REPLY);
  const picked = page
    .locator('[id^="thread-"]')
    .filter({ hasText: DECISION_REPLY })
    .first();
  await expect(picked).toContainText(PICK);
  await expect(picked).toContainText('answered in v2');
  await shot(page, '09-v2-feedback');
  // With "Show resolved" the answered thread docks folded in the diff, behind a check pin.
  await page
    .getByRole('navigation', { name: 'Change' })
    .getByRole('link', { name: /Changes/ })
    .click();
  const pin = page.getByRole('main').locator('[data-cb-pin="new:4"]').first();
  await expect(pin).toHaveAttribute('data-cb-tone', 'done');
  await expect(pin).toHaveAttribute('aria-expanded', 'false');
  await pin.click();
  const docked = page.getByRole('main').locator(`#thread-${thread.id}`);
  await expect(docked).toBeVisible();
  await pin.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await shot(page, '10-v2-resolved-in-diff');
});

test('compare v1 with v2', async () => {
  await page.goto(`${server.url}/c/add-name/compare/1/2`);
  const answered = page.getByRole('list', { name: 'Threads v2 answered' });
  await expect(answered).toContainText(LINE_COMMENT.replace(/`/g, ''));
  await expect(answered).toContainText(REPLY);
  await expect(answered).toContainText(DECISION_REPLY);
  // v2 changed the code and decided the design's questions: a diff for each.
  const diffs = page.locator('[data-slot="inter-version-diff"]');
  const code = diffs.getByRole('group', { name: 'Diff of src/greet.ts' });
  await expect(code).toBeVisible();
  await expect(code).toContainText("name || 'world'");
  await shot(page, '11-compare');
});

test('approve v2 through the dialog; the list says Approved', async () => {
  await page.goto(`${server.url}/c/add-name`);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: /Approve/ })).toBeChecked();
  await shot(page, '12-approve-dialog');
  await dialog.getByRole('button', { name: 'Approve v2' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Approved', exact: true }),
  ).toBeVisible();
  await page.goto(`${server.url}/`);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const row = page.getByRole('link', { name: /Greet someone by name/ });
  await expect(row).toContainText('Approved');
  await shot(page, '13-list-approved');
});

test('the page logged no errors', () => {
  expect(errors).toEqual([]);
});
