// Remakes the app's icons in apps/web/public from the wordmark's open book: the favicon (icon.svg) and the PNGs
// the web manifest and iOS ask for (icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png).
// Run once after changing the book: node apps/web/scripts/make-icons.mjs (needs Playwright's Chromium).
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const INK = '#161616';
const PAPER = '#ffffff';

/** The wordmark's book (app-bar.component.ts), drawn in a 24 × 24 box; its ink spans x 3–21, y 4.5–21. */
const BOOK = [
  'M12 7.5a3 3 0 0 0-3-3H3v14h6.5a2.5 2.5 0 0 1 2.5 2.5',
  'M12 7.5a3 3 0 0 1 3-3h6v14h-6.5a2.5 2.5 0 0 0-2.5 2.5z',
  'M15.5 9h2.5M15.5 12.5h2.5',
];

/**
 * An icon of `size` px: the book in paper on ink, `bookWidth` of the side wide, centred. `radius` rounds the
 * square (0 for a full bleed the platform masks itself).
 */
const icon = ({ size, bookWidth, radius }) => {
  const scale = (size * bookWidth) / 18;
  const x = size / 2 - 12 * scale;
  const y = size / 2 - 12.75 * scale;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${radius}" fill="${INK}"/>`,
    `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke="${PAPER}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">`,
    ...BOOK.map((d) => `<path d="${d}"/>`),
    '</g></svg>',
  ].join('');
};

const PNGS = [
  // Rounded like a desktop app's icon; the book fills most of it.
  { name: 'icon-192.png', size: 192, bookWidth: 0.56, radius: 42 },
  { name: 'icon-512.png', size: 512, bookWidth: 0.56, radius: 112 },
  // Full bleed; the book stays inside the safe circle (80 % of the side) whatever the mask.
  { name: 'icon-maskable-512.png', size: 512, bookWidth: 0.5, radius: 0 },
  // iOS rounds it itself.
  { name: 'apple-touch-icon.png', size: 180, bookWidth: 0.58, radius: 0 },
];

await writeFile(
  join(PUBLIC, 'icon.svg'),
  `${icon({ size: 32, bookWidth: 0.7, radius: 7 })}\n`,
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { name, ...spec } of PNGS) {
    await page.setViewportSize({ width: spec.size, height: spec.size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}</style>${icon(spec)}`,
    );
    await page.locator('svg').screenshot({
      path: join(PUBLIC, name),
      omitBackground: true,
    });
  }
} finally {
  await browser.close();
}
console.log(`icons written to ${PUBLIC}`);
