// Run with: npx playwright test (requires @playwright/test and Chromium installed).
// In CI (.github/workflows/ci.yml), this suite verifies live rendering, auth flows,
// navbar layout, feedback submission, and zero console/CSP errors.
import { test, expect } from '@playwright/test';

test.describe('BriefReady critical flows', () => {
  test('home loads cleanly with zero console or page errors and no My Projects in navbar', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('BriefReady').filter({ visible: true }).first()).toBeVisible();
    // My Projects must not appear directly in the navbar; it lives inside the profile menu.
    const nav = page.locator('nav[aria-label="Primary"]');
    await expect(nav.getByRole('link', { name: /my projects/i })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('demo login, profile menu My projects link, and sign out work with zero auth network calls', async ({ page }) => {
    const authNetworkCalls: string[] = [];
    page.on('request', (req) => {
      if (/\/api\/(auth|login|signup|session)/i.test(req.url())) {
        authNetworkCalls.push(req.url());
      }
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await page.getByRole('button', { name: /log in as demo/i }).click();
    await page.waitForURL('/');

    const menuTrigger = page.getByRole('button', { name: /account menu for demo@briefready\.example/i });
    if (await menuTrigger.isVisible()) {
      await menuTrigger.click();
      await expect(page.getByRole('menuitem', { name: 'My projects', exact: true })).toBeVisible();
      await page.getByRole('menuitem', { name: /sign out/i }).click();
    } else {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(page.getByRole('link', { name: 'My projects', exact: true })).toBeVisible();
      await page.getByRole('button', { name: /sign out/i }).click();
    }

    expect(authNetworkCalls).toEqual([]);
  });

  test('contact page quick feedback form submits cleanly', async ({ page }) => {
    await page.goto('/contact');
    await page.getByLabel(/what worked or felt unclear/i).fill(
      'E2E check confirming the quick feedback form validates and returns a reference ID.'
    );
    await page.getByRole('button', { name: /send feedback/i }).click();
    await expect(page.getByText(/feedback received/i)).toBeVisible();
  });
});
