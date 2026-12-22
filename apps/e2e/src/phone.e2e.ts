import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { makeRepo, type AgentRepo } from './repo.js';
import { PASSPHRASE, startServer, type TestServer } from './server.js';
import { shot } from './shots.js';

/**
 * Commenting on a phone: a finger scrolls the page in comment mode without picking anything, a tap opens the
 * composer, and the composer and the place it is about stay above the on-screen keyboard. Chromium has no keyboard
 * here, so the test shrinks `window.visualViewport` the way a phone does; real phones are checked by hand.
 */

/** A table and a sequence diagram wider than the screen, at the end of the example's walkthrough. */
const PARTS = `
## Who says what

| Call | Answer |
| ---- | ------ |
| A name | Hello, Ada |
| No name | Hello, world |

\`\`\`mermaid
sequenceDiagram
  participant T as terminal
  participant M as main
  participant G as greeting
  participant O as output
  T->>M: the arguments
  M->>G: the name
  G->>O: the greeting
\`\`\`
`;
const TABLE = 'walk:who-says-what/1';
const DIAGRAM = 'walk:who-says-what/2';

const SCREEN = { width: 390, height: 760 };
const KEYBOARD = 330;

test.describe.configure({ mode: 'serial' });

let server: TestServer;
let repo: AgentRepo;
let page: Page;

/** Opens (or, with 0, closes) a keyboard of `height` px. */
const keyboard = (height: number): Promise<void> =>
  page.evaluate((h) => {
    const visible = window.visualViewport;
    if (visible === null) return;
    Object.defineProperty(visible, 'height', {
      configurable: true,
      value: window.innerHeight - h,
    });
    visible.dispatchEvent(new Event('resize'));
  }, height);

const boxOf = async (
  locator: Locator,
): Promise<{ readonly top: number; readonly bottom: number }> => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not on the page');
  return { top: box.y, bottom: box.y + box.height };
};

const composer = (): Locator =>
  page.getByRole('dialog', { name: /^Comment on / });

test.beforeAll(async ({ browser }) => {
  server = await startServer();
  repo = makeRepo(server.url);
  await repo.cli(['init', '--openspec', 'add-name', '--base', 'main']);
  repo.copyFromExample('hello-bundle', 'walkthrough.md');
  appendFileSync(join(repo.bundle, 'walkthrough.md'), PARTS);
  repo.editBundle((bundle) => {
    bundle['title'] = 'Greet someone by name';
    bundle['summary'] = '`hello --name Ada` greets Ada.';
  });
  await repo.cli(['publish']);
  page = await browser.newPage({
    viewport: SCREEN,
    hasTouch: true,
    isMobile: true,
  });
  await page.goto(`${server.url}/login`);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: /Greet someone by name/ }).click();
  await expect(page.locator('.cb-diagram svg')).toHaveCount(2);
  await page.getByRole('button', { name: 'Comment', exact: true }).tap();
  await expect(page.getByText('Comment mode', { exact: true })).toBeVisible();
});

test.afterAll(async () => {
  await page?.close();
  repo?.remove();
  await server?.stop();
});

/** A finger moves up from `y` 560 to 260; at every step `check` runs. */
const swipeUp = async (check: () => Promise<void>): Promise<void> => {
  const touch = await page.context().newCDPSession(page);
  const at = (y: number) => [{ x: 180, y }];
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: at(560),
  });
  for (let y = 540; y >= 260; y -= 20) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(y),
    });
    await check();
  }
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
};

const nothingOutlined = (): Promise<void> =>
  expect(page.locator('[data-cb-hover]')).toHaveCount(0);

test('a finger scrolls the page and picks nothing', async () => {
  const before = await page.evaluate(() => window.scrollY);
  await swipeUp(nothingOutlined);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(before + 100);
  await expect(page.locator('[data-cb-hover], [data-cb-picked]')).toHaveCount(
    0,
  );
  await expect(composer()).toBeHidden();
});

test('a tap opens the composer, which stays above the keyboard with its place', async () => {
  const target = page
    .getByRole('article', { name: 'Walkthrough' })
    .locator('p[data-cb-target], [data-cb-target^="walk:"]')
    .last();
  await target.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await target.tap({ position: { x: 4, y: 4 } });
  await expect(composer()).toBeVisible();
  await shot(page, 'phone-01-composer');
  await keyboard(KEYBOARD);
  const visible = SCREEN.height - KEYBOARD;
  await expect
    .poll(async () => (await boxOf(composer())).bottom)
    .toBeLessThanOrEqual(visible);
  const picked = page.locator('[data-cb-picked]').first();
  await expect
    .poll(async () => (await boxOf(picked)).bottom)
    .toBeLessThanOrEqual((await boxOf(composer())).top);
  await shot(page, 'phone-02-composer-above-keyboard');
  await composer().getByRole('textbox').fill('Say it in one sentence.');
  await composer().getByRole('button', { name: 'Add to feedback' }).tap();
  await expect(composer()).toBeHidden();
  await keyboard(0);
});

test('a tap on a row and on a message opens the composer for it, and nothing stays outlined', async () => {
  const row = page.locator(`[data-cb-target="${TABLE}~r2"]`);
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await row.tap();
  await expect(composer()).toHaveAccessibleName(
    "Comment on Row 2 'No name' · Who says what",
  );
  await composer().getByRole('button', { name: 'Cancel' }).tap();
  await expect(composer()).toBeHidden();
  await nothingOutlined();
  await swipeUp(nothingOutlined);

  const message = page.locator(`[data-cb-target="${DIAGRAM}~m2"]`);
  await message.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const area = message.locator('.cb-area');
  const box = await boxOf(area);
  expect(box.bottom - box.top).toBeGreaterThanOrEqual(24);
  await message.locator('.messageText').tap();
  await expect(composer()).toHaveAccessibleName(
    "Comment on Message 2 'the name'",
  );
  await composer().getByRole('textbox').fill('Trimmed?');
  await composer().getByRole('button', { name: 'Add to feedback' }).tap();
  await expect(composer()).toBeHidden();
  await nothingOutlined();
});

test('the pin stays at its message when the diagram scrolls sideways', async () => {
  const pin = page.locator(`[data-cb-pin-for="${DIAGRAM}~m2"]`);
  await expect(pin).toBeVisible();
  /** How far the pin's middle is from the message's top right corner, and where the message is. */
  const measure = async (): Promise<{ off: number; x: number }> => {
    const area = await page
      .locator(`[data-cb-target="${DIAGRAM}~m2"] > .cb-area`)
      .boundingBox();
    const at = await pin.boundingBox();
    if (area === null || at === null) throw new Error('not on the page');
    return {
      off: Math.hypot(
        at.x + at.width / 2 - (area.x + area.width),
        at.y + at.height / 2 - area.y,
      ),
      x: area.x,
    };
  };
  const before = await measure();
  expect(before.off).toBeLessThan(3);
  // The tap may have scrolled it already: to the left, or else to the right.
  await pin.evaluate((el) => {
    const frame = el.parentElement;
    frame?.scrollBy({ left: frame.scrollLeft > 60 ? -90 : 90 });
  });
  await expect
    .poll(async () => Math.abs((await measure()).x - before.x))
    .toBeGreaterThan(50);
  expect((await measure()).off).toBeLessThan(3);
  await shot(page, 'phone-05-message-pin-scrolled');
});

test('the review dialog and the pane stay above the keyboard too', async () => {
  const visible = SCREEN.height - KEYBOARD;
  await page
    .getByRole('button', { name: /Review/ })
    .first()
    .tap();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Overall' });
  await expect(dialog).toBeVisible();
  await keyboard(KEYBOARD);
  await expect
    .poll(async () => (await boxOf(dialog)).bottom)
    .toBeLessThanOrEqual(visible);
  expect((await boxOf(dialog)).top).toBeGreaterThanOrEqual(0);
  await shot(page, 'phone-03-review-above-keyboard');
  await keyboard(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.goto(
    `${server.url}/c/add-name?ref=${encodeURIComponent('patch:src/greet.ts#L1-L2')}`,
  );
  const pane = page.getByRole('complementary');
  await expect(pane).toBeVisible();
  if (!(await page.getByText('Comment mode', { exact: true }).isVisible()))
    await page.keyboard.press('c');
  await pane.locator('[data-cb-target="patch:src/greet.ts#L2"]').first().tap();
  await expect(composer()).toBeVisible();
  await keyboard(KEYBOARD);
  await expect
    .poll(async () => (await boxOf(composer())).bottom)
    .toBeLessThanOrEqual(visible);
  expect((await boxOf(pane)).top).toBeGreaterThanOrEqual(0);
  await shot(page, 'phone-04-pane-above-keyboard');
});
