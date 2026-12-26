/**
 * Playwright E2E configuration (runs in CI or locally with Chromium installed).
 * Install Playwright once in your environment: npm i -D @playwright/test && npx playwright install chromium
 */
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

export default {
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
};
