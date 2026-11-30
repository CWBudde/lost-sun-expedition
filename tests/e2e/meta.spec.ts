import { expect, test } from '@playwright/test';

interface Manifest {
  name: string;
  start_url: string;
  icons: Array<{ src: string; sizes: string; purpose: string }>;
}

test('manifest, icons and the social image are served', async ({ page, request }) => {
  await page.goto('/?seed=1');
  const hrefs = await page.evaluate(() => ({
    manifest: document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href,
    icons: [
      ...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]'),
    ].map((l) => l.href),
    og: document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content,
    canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href,
  }));
  expect(hrefs.manifest).toBeTruthy();
  const res = await request.get(hrefs.manifest ?? '');
  expect(res.ok()).toBe(true);
  const manifest = (await res.json()) as Manifest;
  expect(manifest.name).toBe('Lost Sun Expedition');
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);

  const urls = [...hrefs.icons, ...manifest.icons.map((i) => new URL(i.src, hrefs.manifest).href)];
  expect(hrefs.icons.length).toBe(3);
  for (const url of urls) {
    const r = await request.get(url);
    expect(r.ok(), url).toBe(true);
    expect(r.headers()['content-type'], url).toMatch(/^image\//);
  }

  // The preview image is referenced by its public URL; check the same file in this build.
  expect(hrefs.og?.startsWith(hrefs.canonical ?? 'missing')).toBe(true);
  const local = new URL((hrefs.og ?? '').slice((hrefs.canonical ?? '').length), page.url().split('?')[0])
    .href;
  const og = await request.get(local);
  expect(og.ok(), local).toBe(true);
  expect(og.headers()['content-type']).toBe('image/jpeg');
});
