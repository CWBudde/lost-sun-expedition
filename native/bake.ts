// Prepares native/assets for the ThreeRT build:
// - the art the page loads as webp, converted to png (the renderer decodes png and jpeg);
// - the procedural canvases (cabinet wood, temple floor and wall with their relief maps), drawn by the page's own
//   code in a headless browser and saved as png, since QuickJS has no canvas.
//
//   bun native/bake.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(import.meta.dir, '..');
const out = join(import.meta.dir, 'assets');
mkdirSync(join(out, 'tex'), { recursive: true });
mkdirSync(join(out, 'baked'), { recursive: true });

for (const f of readdirSync(join(root, 'public/assets/tex'))) {
  if (!f.endsWith('.webp')) continue;
  execFileSync('vips', [
    'copy',
    join(root, 'public/assets/tex', f),
    join(out, 'tex', f.replace(/\.webp$/, '.png')),
  ]);
}

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://localhost:5199/';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // A same-origin page to import the modules from; the game itself is not needed.
  await page.goto(`${url}favicon.ico`);
  const pngs = await page.evaluate(async () => {
    const m = await import('/src/render/materials.ts');
    const p = m.browserTextures('assets/');
    const png = (t: { image: unknown }): string => (t.image as HTMLCanvasElement).toDataURL('image/png');
    const floor = p.floor();
    const wall = p.wall();
    return {
      wood: png(p.wood()),
      'floor-map': png(floor.map),
      'floor-normal': png(floor.normalMap),
      'floor-rough': png(floor.roughnessMap),
      'wall-map': png(wall.map),
      'wall-normal': png(wall.normalMap),
      'wall-rough': png(wall.roughnessMap),
    };
  });
  for (const [name, data] of Object.entries(pngs)) {
    writeFileSync(
      join(out, 'baked', `${name}.png`),
      Buffer.from(data.replace(/^data:image\/png;base64,/, ''), 'base64'),
    );
  }
  console.log(`baked ${Object.keys(pngs).length} procedural textures into ${join(out, 'baked')}`);
} finally {
  await browser.close();
  await server.close();
}
