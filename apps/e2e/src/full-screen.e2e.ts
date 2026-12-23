import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * Comments in a figure viewed full screen: the owner points at the boxes and messages of a diagram there as on the page,
 * a drag still moves it, the pins keep to their places as it zooms, Esc leaves one thing after the other, and on the
 * page the same pins are there. On a phone a tap does it, and the composer stays above the keyboard with its place.
 */

const STORY = `# Greet someone by name

\`hello\` greeted only the world.

## The parts

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads the name] --> greet[greet]
  click main "patch:src/greet.ts#L4-L8"
\`\`\`

[\`greet\`](patch:src/greet.ts#L1-L2) answers.

## Who says what

\`\`\`mermaid
sequenceDiagram
  participant M as main
  participant G as greeting
  M->>G: the name
  G-->>M: the greeting
\`\`\`

See the [requirement](spec:greeting#greet-by-name).
`;
const FLOW = 'walk:the-parts/1';
const TALK = 'walk:who-says-what/1';

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;

const viewer = (): Locator => page.locator('app-figure-viewer');
const place = (ref: string): Locator =>
  viewer().locator(`[data-cb-target="${ref}"]`);
const pin = (ref: string): Locator =>
  viewer().locator(`[data-cb-pin-for="${ref}"]`);
const composer = (): Locator =>
  page.getByRole('dialog', { name: /^Comment on / });

const openLarge = async (step: string): Promise<void> => {
  const button = page
    .getByRole('main')
    .locator(`[data-cb-target="${step}"]`)
    .getByRole('button', { name: /^View large/ });
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await expect(viewer()).toBeVisible();
};

const write = async (on: string, text: string): Promise<void> => {
  await expect(composer()).toHaveAccessibleName(`Comment on ${on}`);
  await composer().getByRole('textbox').fill(text);
  await composer().getByRole('button', { name: 'Add to feedback' }).click();
  await expect(composer()).toBeHidden();
};

/** How far the middle of a place's pin is from the place's top right corner. */
const off = async (ref: string, part = ''): Promise<number> => {
  const at = await pin(ref).boundingBox();
  const box = await place(ref)
    .locator(part || 'xpath=.')
    .first()
    .boundingBox();
  if (at === null || box === null) return Infinity;
  return Math.hypot(
    at.x + at.width / 2 - (box.x + box.width),
    at.y + at.height / 2 - box.y,
  );
};

const logIn = async (): Promise<void> => {
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: /Greet someone by name/ }).click();
  await expect(page.locator('.cb-diagram svg')).toHaveCount(2);
};

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url);
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  writeFileSync(join(repo.bundle, 'walkthrough.md'), STORY);
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  await repo.cli(['publish']);
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await logIn();
});

test.afterAll(async () => {
  await page?.close();
  repo?.remove();
  await server?.stop();
});

test('a box, a linked box and the whole diagram take comments full screen', async () => {
  await openLarge(FLOW);
  await page.keyboard.press('c');
  await expect(
    viewer().getByText('Comment mode', { exact: true }),
  ).toBeVisible();

  await place(`${FLOW}/greet`).hover();
  await expect(place(`${FLOW}/greet`)).toHaveAttribute('data-cb-hover', '');
  await shot(page, 'full-screen-01-pointing');
  await place(`${FLOW}/greet`).click();
  await expect(composer()).toBeVisible();
  await shot(page, 'full-screen-02-composer');
  await write("Node 'greet'", 'Why not greeting?');

  // The linked box is commented on, not followed.
  await place(`${FLOW}/main`).click();
  await write("Node 'main reads the name'", 'And an empty one?');

  await place(FLOW).click({ position: { x: 3, y: 3 } });
  await expect(composer()).toBeVisible();
  await composer().getByRole('textbox').press('Escape');
  await expect(composer()).toBeHidden();
  await expect(viewer()).toBeVisible();
});

test('a drag moves the diagram and comments on nothing; pins keep to their boxes', async () => {
  const node = place(`${FLOW}/greet`);
  await expect.poll(() => off(`${FLOW}/greet`)).toBeLessThan(4);
  const before = await node.boundingBox();
  if (before === null) throw new Error('not on the page');
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(composer()).toBeHidden();
  expect((await node.boundingBox())?.y).toBeCloseTo(before.y + 90, 0);
  expect(await off(`${FLOW}/greet`)).toBeLessThan(4);

  await viewer().getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(async () => (await node.boundingBox())?.width ?? 0)
    .toBeGreaterThan(before.width * 1.1);
  await expect.poll(() => off(`${FLOW}/greet`)).toBeLessThan(4);
  await shot(page, 'full-screen-03-moved-and-zoomed');
});

test('by keyboard: Tab brings a box into view, Enter comments, and the focus stays', async () => {
  for (let i = 0; i < 8; i++)
    await viewer().getByRole('button', { name: 'Zoom in' }).click();
  const visible = async (ref: string): Promise<number> => {
    const box = await place(ref).boundingBox();
    return box === null || box.x < 0 || box.y < 52 ? -1 : box.x;
  };
  await viewer().locator('[data-autofocus]').focus();
  // To the box on the far right, and back to the one on the far left.
  await page.keyboard.press('Shift+Tab');
  await place(`${FLOW}/greet`).focus();
  await expect.poll(() => visible(`${FLOW}/greet`)).toBeGreaterThan(-1);
  await place(`${FLOW}/argv`).focus();
  await expect.poll(() => visible(`${FLOW}/argv`)).toBeGreaterThan(-1);
  expect(
    await viewer()
      .locator('[data-autofocus]')
      .evaluate((el) => [el.scrollLeft, el.scrollTop]),
  ).toEqual([0, 0]);
  await page.keyboard.press('Enter');
  await write("Node 'argv'", 'Which shell?');
  await expect(place(`${FLOW}/argv`)).toBeFocused();
  await page.keyboard.press('0');
});

test('Esc leaves the thread, comment mode, then the viewer; the page has the pins', async () => {
  await pin(`${FLOW}/greet`).click();
  const thread = page
    .locator('[id^="thread-"]')
    .filter({ hasText: 'Why not greeting?' });
  await expect(thread).toBeVisible();
  await shot(page, 'full-screen-04-thread');
  await page.keyboard.press('Escape');
  await expect(thread).toBeHidden();
  await expect(viewer()).toHaveAttribute('data-commenting', '');
  await page.keyboard.press('Escape');
  await expect(viewer()).not.toHaveAttribute('data-commenting', '');
  await page.keyboard.press('Escape');
  await expect(viewer()).toBeHidden();
  await expect(page.getByRole('main').locator('[data-cb-pin-for]')).toHaveCount(
    3,
  );
});

test('typed text is asked about before the viewer closes', async () => {
  await openLarge(FLOW);
  await page.keyboard.press('c');
  await place(`${FLOW}/greet`).click();
  await composer().getByRole('textbox').fill('Half a thou');
  await viewer().getByRole('button', { name: 'Close' }).click();
  const ask = page
    .getByRole('dialog')
    .or(page.getByRole('alertdialog'))
    .filter({ hasText: 'Discard this comment?' });
  await expect(ask).toBeVisible();
  await expect(viewer()).toBeVisible();
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(composer()).toBeHidden();
  await viewer().getByRole('button', { name: 'Close' }).click();
  await expect(viewer()).toBeHidden();
});

test('outside comment mode a linked box is followed as before', async () => {
  await page.keyboard.press('c');
  await openLarge(FLOW);
  await place(`${FLOW}/main`).click();
  await expect(viewer()).toBeHidden();
  await expect(page).toHaveURL(/ref=/);
});

test('on a phone a tap comments on a message, above the keyboard', async ({
  browser,
}) => {
  await page.close();
  page = await browser.newPage({
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
  });
  await logIn();
  await openLarge(TALK);
  await viewer().getByRole('button', { name: 'Comment', exact: true }).tap();
  await place(`${TALK}~m2`).locator('.messageText').tap();
  await expect(composer()).toHaveAccessibleName(
    "Comment on Message 2 'the greeting'",
  );
  await page.evaluate(() => {
    const visible = window.visualViewport;
    if (visible === null) return;
    Object.defineProperty(visible, 'height', {
      configurable: true,
      value: window.innerHeight - 330,
    });
    visible.dispatchEvent(new Event('resize'));
  });
  await expect
    .poll(async () => {
      const box = await composer().boundingBox();
      return box === null ? Infinity : box.y + box.height;
    })
    .toBeLessThanOrEqual(430);
  await expect
    .poll(async () => {
      const area = await place(`${TALK}~m2`).locator('.cb-area').boundingBox();
      const box = await composer().boundingBox();
      return area === null || box === null
        ? Infinity
        : area.y + area.height - box.y;
    })
    .toBeLessThanOrEqual(0);
  expect((await viewer().boundingBox())?.y).toBe(0);
  await shot(page, 'full-screen-05-phone');
  await write("Message 2 'the greeting'", 'As text?');
  await expect.poll(() => off(`${TALK}~m2`, '.cb-area')).toBeLessThan(4);
  await expect(viewer().locator('[data-cb-hover]')).toHaveCount(0);
  await expect(place(`${TALK}~m2`)).toHaveCSS('outline-style', 'none');
  await shot(page, 'full-screen-06-phone-pin');
});
