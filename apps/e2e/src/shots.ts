import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

/** Where the run's screenshots go (gitignored); one PNG per key step, numbered in order. */
export const SHOTS = join(import.meta.dirname, '..', 'shots');

/** Takes the screenshot `<name>.png` of the page as it is. */
export const shot = async (page: Page, name: string): Promise<void> => {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({
    path: join(SHOTS, `${name}.png`),
    animations: 'disabled',
  });
};
