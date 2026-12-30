// Run with: npx playwright test (requires @playwright/test and Chromium installed).
// In CI (.github/workflows/ci.yml), this suite verifies live rendering, auth flows,
// navbar layout, feedback submission, and zero console/CSP errors.
import { test, expect } from '@playwright/test';

test.describe('BriefReady critical flows', () => {
  test('home loads cleanly with previous navbar, For organizers, tutorial section, and page order', async ({ page }) => {
    const errors: string[] = [];
    const externalFontRequests: string[] = [];
    const videoRequests: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (/fonts\.(googleapis|gstatic)\.com/i.test(url)) externalFontRequests.push(url);
      if (/\/tutorial\.mp4/i.test(url)) videoRequests.push(url);
    });

    await page.goto('/');
    await expect(page.getByText('BriefReady').filter({ visible: true }).first()).toBeVisible();

    const nav = page.locator('nav[aria-label="Primary"]');
    const isDesktop = (page.viewportSize()?.width ?? 1280) >= 768;

    // My Projects must live inside the profile menu / mobile menu, not directly in the navbar.
    await expect(nav.getByRole('link', { name: /my projects/i })).toHaveCount(0);

    if (isDesktop) {
      await expect(nav.getByRole('button', { name: 'Explore', exact: true })).toBeVisible();
      await expect(nav.getByRole('button', { name: /for organizers/i })).toBeVisible();
      await nav.getByRole('button', { name: 'Explore', exact: true }).click();
      const panel = page.locator('#explore-nav-panel');
      await expect(panel).toBeVisible();
      await expect(panel.getByRole('link', { name: /tutorial/i })).toBeVisible();
      await expect(panel.getByRole('link', { name: /meetings/i })).toBeVisible();
      await expect(panel.getByRole('link', { name: /how it works/i })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    } else {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      const panel = page.locator('#explore-nav-panel');
      await expect(panel).toBeVisible();
      await expect(panel.getByRole('button', { name: /for organizers/i })).toBeVisible();
      await expect(panel.getByRole('link', { name: /tutorial/i })).toBeVisible();
      await expect(panel.getByRole('link', { name: /meetings/i })).toBeVisible();
      await expect(panel.getByRole('link', { name: /how it works/i })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    }

    // Verify landing section order: hero -> tutorial -> meeting-to-brief -> how-it-works.
    await expect(page.locator('#tutorial')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#meeting-to-brief')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#how-it-works')).toBeVisible({ timeout: 10_000 });

    const sectionOrder = await page.evaluate(() => {
      const ids = ['hero-intake', 'tutorial', 'meeting-to-brief', 'how-it-works'];
      return ids.map((id) => {
        const el = document.getElementById(id);
        return { id, top: el ? el.getBoundingClientRect().top + window.scrollY : -1 };
      });
    });
    expect(sectionOrder[0].top).toBeGreaterThanOrEqual(0);
    expect(sectionOrder[1].top).toBeGreaterThan(sectionOrder[0].top);
    expect(sectionOrder[2].top).toBeGreaterThan(sectionOrder[1].top);
    expect(sectionOrder[3].top).toBeGreaterThan(sectionOrder[2].top);

    // Verify tutorial section content and lazy video loading (zero eager MP4 requests).
    const tutorial = page.locator('#tutorial');
    await expect(tutorial.getByRole('heading', { name: 'See how it works' })).toBeVisible();
    await expect(tutorial.locator('ol li')).toHaveCount(5);
    expect(videoRequests).toEqual([]);
    expect(externalFontRequests).toEqual([]);

    const playBtn = tutorial.getByRole('button', { name: /play walkthrough video/i });
    await expect(playBtn).toBeVisible();
    await page.route('**/tutorial.mp4', () => {});
    await playBtn.click();
    const video = tutorial.locator('video');
    await expect(video).toHaveAttribute('src', '/tutorial.mp4');
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('playsinline', '');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).not.toHaveAttribute('autoplay', '');

    // Verify no horizontal overflow.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(overflow).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Explore/Menu links and For organizers work on first click across desktop and mobile', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const isDesktop = (page.viewportSize()?.width ?? 1280) >= 768;
    const clickMenuLink = async (labelPattern: RegExp) => {
      const triggerName = isDesktop ? 'Explore' : 'Menu';
      await page.getByRole('button', { name: triggerName, exact: true }).click();
      await page.locator('#explore-nav-panel').getByRole('link', { name: labelPattern }).click();
      await expect(page.locator('#explore-nav-panel')).toBeHidden();
    };

    await clickMenuLink(/^tutorial/i);
    await expect(page.locator('#tutorial')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(450);
    const tutorialTop = await page.locator('#tutorial-section-title').evaluate((el) => el.getBoundingClientRect().top);
    expect(tutorialTop).toBeGreaterThanOrEqual(72);

    await clickMenuLink(/^meetings/i);
    await expect(page.locator('#meeting-to-brief')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(450);
    const meetingTop = await page.locator('#meeting-to-brief h2').first().evaluate((el) => el.getBoundingClientRect().top);
    expect(meetingTop).toBeGreaterThanOrEqual(72);

    await clickMenuLink(/^how it works/i);
    await expect(page.locator('#how-it-works')).toBeVisible({ timeout: 10_000 });

    if (isDesktop) {
      await page.getByRole('button', { name: /for organizers/i }).click();
    } else {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page.locator('#explore-nav-panel').getByRole('button', { name: /for organizers/i }).click();
    }
    await page.waitForURL('/organizers');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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

    // On mobile, verify menu drawer is 100% opaque top-to-bottom and anchor links are prefixed with /.
    const isMobile = (page.viewportSize()?.width ?? 1280) < 768;
    if (isMobile) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      const panel = page.locator('#explore-nav-panel');
      await expect(panel).toBeVisible();
      const drawerCheck = await panel.evaluate((el) => {
        const bg = getComputedStyle(el).backgroundColor;
        const links = Array.from(el.querySelectorAll('a[href*="#"]')).map((a) => a.getAttribute('href') || '');
        return {
          bg,
          bottomGap: Math.abs(window.innerHeight - el.getBoundingClientRect().bottom),
          allPrefixed: links.every((h) => h.startsWith('/#')),
        };
      });
      expect(drawerCheck.bg).not.toBe('rgba(0, 0, 0, 0)');
      expect(drawerCheck.bottomGap).toBeLessThanOrEqual(2);
      expect(drawerCheck.allPrefixed).toBe(true);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    }
  });

  test('static routes avoid workspace splash flash and /organizers reveals section 01 immediately', async ({ page }) => {
    for (const path of ['/pricing', '/contact']) {
      await page.goto(path);
      await expect(page.getByText(/preparing your workspace/i)).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }

    await page.goto('/organizers');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const firstRevealOpacity = await page
      .locator('#org-tour [data-org-reveal]')
      .first()
      .evaluate((el) => getComputedStyle(el).opacity);
    expect(firstRevealOpacity).toBe('1');

    const isDesktop = (page.viewportSize()?.width ?? 1280) >= 768;
    if (isDesktop) {
      const honestBtn = page
        .locator('aside nav[aria-label="Page sections"]')
        .getByRole('button', { name: /honest limits/i });
      await honestBtn.click();
      await expect(honestBtn).toHaveAttribute('aria-current', 'location');
    }
  });
});
