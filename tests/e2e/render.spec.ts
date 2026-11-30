import { expect, type Page, test } from '@playwright/test';

async function shoot(page: Page, url: string, file: string): Promise<void> {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__renderDev?.ready === true, undefined, { timeout: 60_000 });
  await page.waitForTimeout(500);
  const stats = await page.evaluate(() => window.__renderDev);
  console.log(`${file}: frames ${stats?.frames} calls ${stats?.calls} triangles ${stats?.triangles}`);
  await page.screenshot({ path: `build/e2e/${file}` });
  expect(errors).toEqual([]);
}

test.describe('renderer dev page', () => {
  test.setTimeout(120_000);

  test('low quality renders without console errors', async ({ page }) => {
    await shoot(page, '/render-dev.html?q=low', 'render-low.png');
  });

  test('high quality renders without console errors', async ({ page }) => {
    await shoot(page, '/render-dev.html?q=high', 'render-high.png');
  });

  test('portrait framing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot(page, '/render-dev.html?q=low', 'render-portrait.png');
  });
});
