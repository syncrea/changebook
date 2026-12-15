import { defineConfig } from '@playwright/test';

/**
 * The end-to-end check (`npx nx e2e e2e`): the built API serving the built web, the built CLI in a throwaway git
 * repository, Chromium from Playwright's own cache (`npx playwright install chromium` once). No Docker, no network.
 */
export default defineConfig({
  testDir: './src',
  testMatch: '*.e2e.ts',
  outputDir: './test-output',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
