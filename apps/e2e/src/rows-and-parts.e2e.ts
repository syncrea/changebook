import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * Comments on one table row and on the parts of a sequence diagram (add-rows-and-diagram-parts): the owner points at a
 * row (by mouse and by keyboard), a participant by its lower box, and a message; the agent reads their names; and in
 * version 2, with a row and a message inserted above them and the participant renamed, every pin is on its own.
 */

/** The walkthrough; `more` adds a row and a message above those commented on and renames the participant. */
const story = (more: boolean): string => `# Greet someone by name

\`hello\` greeted only the world. Now it greets who you name.

## The page asks the greeting

\`\`\`mermaid
sequenceDiagram
  participant P as page
  participant G as ${more ? 'greeting service' : 'greeting'}
${more ? '  P->>P: read the name\n' : ''}  P->>G: ask with a name
  G-->>P: the greeting
\`\`\`

[\`greet\`](patch:src/greet.ts#L1-L2) answers.

## What it answers

See the [requirement](spec:greeting#greet-by-name), and [the row without a name](walk:what-it-answers/2~r${more ? 3 : 2}).

| Call | Answer |
| ---- | ------ |
${more ? '| Two names | the first one |\n' : ''}| A name | Hello, Ada |
| No name | Hello, world |
| An empty name | Hello, world |
`;

const DIAGRAM = 'walk:the-page-asks-the-greeting/1';
const TABLE = 'walk:what-it-answers/2';
const ON_ROW = 'Say why it is the world.';
const ON_KEYBOARD_ROW = 'Is an empty name a mistake?';
const ON_PARTICIPANT = 'Is this a process of its own?';
const ON_MESSAGE = 'As JSON or as text?';

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;

const publish = async (more: boolean): Promise<void> => {
  writeFileSync(join(repo.bundle, 'walkthrough.md'), story(more));
  await repo.cli(['check']);
  await repo.cli(['publish', ...(more ? ['--note', 'One more case.'] : [])]);
};

const place = (ref: string): Locator =>
  page.getByRole('main').locator(`[data-cb-target="${ref}"]`);

/** Writes a draft in the open composer, which names the place `on`. */
const write = async (on: string, text: string): Promise<void> => {
  const composer = page.getByRole('dialog', { name: `Comment on ${on}` });
  await expect(composer).toBeVisible();
  await composer.getByRole('textbox', { name: 'Comment' }).fill(text);
  await composer
    .getByRole('textbox', { name: 'Comment' })
    .press('Control+Enter');
  await expect(composer).toBeHidden();
};

/** Opens the thread of the pin at `ref` and expects `text` in it. */
const expectThread = async (ref: string, text: string): Promise<void> => {
  const pin = page.getByRole('main').locator(`[data-cb-pin-for="${ref}"]`);
  await expect(pin).toHaveCount(1);
  await pin.click();
  await expect(
    page.locator('[id^="thread-"]').filter({ hasText: text }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
};

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url);
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  await publish(false);
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: /Greet someone by name/ }).click();
  await expect(page.locator('.cb-diagram svg')).toBeVisible();
});

test.afterAll(async () => {
  await page?.close();
  repo?.remove();
  await server?.stop();
});

test('a reference to a row opens its table with the row marked', async () => {
  await page.getByRole('link', { name: 'the row without a name' }).click();
  const row = page
    .getByRole('complementary')
    .locator(`tr[data-cb-target="${TABLE}~r2"]`);
  await expect(row).toContainText('No name');
  await expect(row).toHaveClass(/cb-active/);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Close' })
    .click();
});

test('the owner comments on a row, a participant by its lower box, and a message', async () => {
  await page.keyboard.press('c');
  await place(`${TABLE}~r2`).click();
  await write("Row 2 'No name' · What it answers", ON_ROW);

  await place(`${DIAGRAM}/G`).and(page.locator('[data-cb-twin]')).click();
  await write("Participant 'greeting'", ON_PARTICIPANT);

  await place(`${DIAGRAM}~m2`).locator('.messageText').click();
  await write("Message 2 'the greeting'", ON_MESSAGE);
  await shot(page, 'parts-01-drafts');
});

test('the same by keyboard for a row', async () => {
  await place(`${TABLE}~r2`).focus();
  // The row's own pin comes first, then the next row.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(place(`${TABLE}~r3`)).toBeFocused();
  await page.keyboard.press('Enter');
  await write("Row 3 'An empty name' · What it answers", ON_KEYBOARD_ROW);

  await page.getByRole('button', { name: 'Review and send' }).first().click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Overall' });
  await dialog.getByRole('radio', { name: /Request changes/ }).check();
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(dialog).toBeHidden();
});

test('the agent reads the name of every place', async () => {
  const { stdout } = await repo.cli(['comments']);
  const table = 'walkthrough step "What it answers", table 2';
  const diagram = 'walkthrough step "The page asks the greeting", diagram 1';
  for (const name of [
    `${table}, row 2 ("No name")`,
    `${table}, row 3 ("An empty name")`,
    `${diagram}, participant greeting`,
    `${diagram}, message 2 (greeting → page: the greeting)`,
  ])
    expect(stdout).toContain(name);
});

test('in version 2 every pin is on its own row, participant and message', async () => {
  await publish(true);
  await page.goto(`${server.url}/c/add-name`);
  await expect(place(`${TABLE}~r1`)).toContainText('Two names');
  await expect(place(`${DIAGRAM}/G`).first()).toContainText('greeting service');
  await expect(page.locator('[data-cb-pin-for]')).toHaveCount(4);

  await expect(
    place(`${TABLE}~r3`).locator('[data-cb-pin-for]'),
  ).toHaveAttribute('data-cb-pin-for', `${TABLE}~r3`);
  await expect(place(`${TABLE}~r3`)).toContainText('No name');
  await expectThread(`${TABLE}~r3`, ON_ROW);
  await expect(place(`${TABLE}~r4`)).toContainText('An empty name');
  await expectThread(`${TABLE}~r4`, ON_KEYBOARD_ROW);
  await expectThread(`${DIAGRAM}/G`, ON_PARTICIPANT);
  await expect(place(`${DIAGRAM}~m3`)).toContainText('the greeting');
  await expectThread(`${DIAGRAM}~m3`, ON_MESSAGE);

  // The pin of the message is drawn over the diagram: at the top right corner of that message.
  const off = (): Promise<number> =>
    place(`${DIAGRAM}~m3`)
      .locator('.cb-area')
      .evaluate((area, ref) => {
        const pin = document
          .querySelector(`[data-cb-pin-for="${ref}"]`)
          ?.getBoundingClientRect();
        const box = area.getBoundingClientRect();
        return pin === undefined
          ? Infinity
          : Math.hypot(
              pin.x + pin.width / 2 - box.right,
              pin.y + pin.height / 2 - box.top,
            );
      }, `${DIAGRAM}~m3`);
  await expect.poll(off).toBeLessThan(3);
  await shot(page, 'parts-02-v2-pins');
});
