import { defineConfig, devices } from '@playwright/test';

const port = 4329;

/**
 * The smoke tests of the built site (`npx nx e2e site` builds it first), served under /changebook/ as GitHub Pages
 * serves it. Chromium from Playwright's own cache (`npx playwright install chromium` once).
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://127.0.0.1:${port}/changebook/`,
    env: { PORT: String(port) },
    reuseExistingServer: !process.env['CI'],
  },
});
