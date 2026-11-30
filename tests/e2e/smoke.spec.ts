import { expect, test } from '@playwright/test';

const CASES = [
  { name: 'game-landscape', url: '/?seed=1&autoplay=1&q=high', viewport: { width: 1280, height: 800 } },
  { name: 'game-portrait', url: '/?seed=1&autoplay=1&q=low', viewport: { width: 390, height: 844 } },
  { name: 'game-debug', url: '/?seed=1&autoplay=1&debug=1&q=low', viewport: { width: 1280, height: 800 } },
];

for (const c of CASES) {
  test(`${c.name}: boots, starts a game and plays without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.setViewportSize(c.viewport);
    await page.goto(c.url);
    await page.waitForFunction(() => window.__pinball?.ready === true);
    await page.waitForFunction(() => (window.__pinball?.frames ?? 0) > 10);
    const phase = await page.evaluate(() => window.__pinball?.game.view().phase);
    expect(['ready', 'play']).toContain(phase);
    // Plunge and let the ball run for a moment.
    await page.keyboard.down('Space');
    await page.waitForTimeout(700);
    await page.keyboard.up('Space');
    await page.waitForFunction(() => (window.__pinball?.game.view().score ?? 0) > 0, undefined, {
      timeout: 20_000,
    });
    await page.screenshot({ path: `build/e2e/${c.name}.png` });
    // Optional art is allowed to be missing.
    expect(errors.filter((e) => !e.includes('Failed to load resource'))).toEqual([]);
  });
}
