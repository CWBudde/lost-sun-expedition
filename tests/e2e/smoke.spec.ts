import { expect, test } from '@playwright/test';

test('boots, starts a game and simulates without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?seed=1&autoplay=1&debug=1');
  await page.waitForFunction(() => window.__pinball?.ready === true);
  await page.waitForFunction(() => (window.__pinball?.frames ?? 0) > 30);
  const phase = await page.evaluate(() => window.__pinball?.game.view().phase);
  expect(['ready', 'play']).toContain(phase);
  // Plunge and let the ball run for a moment.
  await page.keyboard.down('Space');
  await page.waitForTimeout(700);
  await page.keyboard.up('Space');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'build/e2e/boot.png' });
  expect(errors).toEqual([]);
});
