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

  test('meeting banner, recorder modal, and workspace stay within card and viewport bounds', async ({ page }) => {
    await page.goto('/');

    // Recorder modal tabs must not overflow on narrow viewports
    await page.getByRole('button', { name: /record meeting/i }).click();
    const tablist = page.getByRole('tablist', { name: /audio input method/i });
    await expect(tablist).toBeVisible();
    const modalFits = await tablist.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('button')).every(
        (btn) => btn.getBoundingClientRect().right <= box.right + 1
      );
    });
    expect(modalFits).toBe(true);
    await page.getByRole('button', { name: /close meeting recorder/i }).click();

    // Sample meeting -> Quick check -> Get results -> meeting source banner
    await page.locator('#hero-intake').getByRole('button', { name: 'Try sample meeting' }).click();
    const quickCheck = page.getByRole('region', { name: /quick check meeting transcript/i });
    await expect(quickCheck).toBeVisible();
    const quickCheckFits = await quickCheck.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('button')).every(
        (btn) => btn.getBoundingClientRect().right <= box.right + 1
      );
    });
    expect(quickCheckFits).toBe(true);

    await quickCheck.getByRole('button', { name: /get results/i }).click();
    const banner = page
      .getByText(/transcribed from/i)
      .locator('xpath=ancestor::div[contains(@class,"rounded-[16px]")]')
      .first();
    await expect(banner).toBeVisible({ timeout: 20_000 });

    const bannerCheck = await banner.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const buttons = Array.from(el.querySelectorAll('button')).map((b) => ({
        text: b.textContent?.trim() ?? '',
        right: b.getBoundingClientRect().right,
        cardRight: box.right,
      }));
      return {
        pageScrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        overflowingButtons: buttons.filter((b) => b.right > b.cardRight + 1),
      };
    });
    expect(bannerCheck.overflowingButtons).toEqual([]);
    expect(bannerCheck.pageScrollWidth).toBeLessThanOrEqual(bannerCheck.viewportWidth + 1);

    const railTablist = page.getByRole('tablist', { name: /workspace views/i });
    await expect(railTablist).toBeVisible();
    const railFits = await railTablist.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('button')).every(
        (btn) => btn.getBoundingClientRect().right <= box.right + 1
      );
    });
    expect(railFits).toBe(true);
  });
});
