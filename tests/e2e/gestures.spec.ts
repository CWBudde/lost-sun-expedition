import { expect, test } from '@playwright/test';

// The iOS magnifier itself cannot be reproduced here; this pins the mechanism that prevents it.
test('long-press gestures are cancelled on the table but not on controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?seed=1&q=low');
  await page.waitForFunction(() => window.__pinball?.ready === true);
  const prevented = await page.evaluate(() => {
    const fire = (el: Element, type: string): boolean => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const canvas = document.querySelector('canvas');
    const button = document.querySelector('button');
    if (!canvas || !button) throw new Error('missing canvas or button');
    return {
      touch: fire(canvas, 'touchstart'),
      menu: fire(canvas, 'contextmenu'),
      buttonTouch: fire(button, 'touchstart'),
    };
  });
  expect(prevented).toEqual({ touch: true, menu: true, buttonTouch: false });
  expect(await page.evaluate(() => getComputedStyle(document.body).userSelect)).toBe('none');
});
