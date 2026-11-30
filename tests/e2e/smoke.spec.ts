import { expect, test } from '@playwright/test';

test('boots without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?seed=1&autoplay=1');
  await page.waitForFunction(() => window.__pinball?.ready === true);
  await page.screenshot({ path: 'build/e2e/boot.png' });
  expect(errors).toEqual([]);
});
