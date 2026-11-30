import { DMD_H, DMD_W, type DmdBuffer } from '../core/types';

const BACKGROUND = '#140a02';
/** Fill per shade: off dots stay faintly visible, full is bright amber. */
const SHADE_FILL = ['#2a1404', '#6e3c0e', '#b8701e', '#ffb030'] as const;

/** Paints the buffer as round amber dots, one fill call per shade to keep state changes low. */
export function paintDmd(ctx: CanvasRenderingContext2D, buf: DmdBuffer, dotPx: number): void {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, DMD_W * dotPx, DMD_H * dotPx);
  const r = 0.4 * dotPx;
  const half = 0.5 * dotPx;
  const tau = Math.PI * 2;
  for (let s = 0; s < 4; s++) {
    ctx.fillStyle = SHADE_FILL[s] ?? BACKGROUND;
    ctx.beginPath();
    let any = false;
    for (let y = 0; y < DMD_H; y++) {
      const cy = y * dotPx + half;
      const row = y * DMD_W;
      for (let x = 0; x < DMD_W; x++) {
        if (buf[row + x] !== s) continue;
        const cx = x * dotPx + half;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, tau);
        any = true;
      }
    }
    if (any) ctx.fill();
  }
}

export function createDmdCanvas(dotPx: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = DMD_W * dotPx;
  canvas.height = DMD_H * dotPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return { canvas, ctx };
}
