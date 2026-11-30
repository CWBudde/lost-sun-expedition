import { DMD_H, DMD_W, type DmdBuffer } from '../core/types';
import { drawText, type Font, measureText } from './dmdFont';

function clampShade(shade: number): number {
  return shade < 0 ? 0 : shade > 3 ? 3 : shade | 0;
}

export function clear(buf: DmdBuffer): void {
  buf.fill(0);
}

export function setDot(buf: DmdBuffer, x: number, y: number, shade: number): void {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= DMD_W || py >= DMD_H) return;
  buf[py * DMD_W + px] = clampShade(shade);
}

/** Horizontal run of `len` dots starting at (x, y). */
export function hline(buf: DmdBuffer, x: number, y: number, len: number, shade: number): void {
  const py = Math.round(y);
  if (py < 0 || py >= DMD_H) return;
  const x0 = Math.max(0, Math.round(x));
  const x1 = Math.min(DMD_W, Math.round(x) + Math.round(len));
  if (x1 <= x0) return;
  buf.fill(clampShade(shade), py * DMD_W + x0, py * DMD_W + x1);
}

/** Vertical run of `len` dots starting at (x, y). */
export function vline(buf: DmdBuffer, x: number, y: number, len: number, shade: number): void {
  const px = Math.round(x);
  if (px < 0 || px >= DMD_W) return;
  const y0 = Math.max(0, Math.round(y));
  const y1 = Math.min(DMD_H, Math.round(y) + Math.round(len));
  const s = clampShade(shade);
  for (let py = y0; py < y1; py++) buf[py * DMD_W + px] = s;
}

/** Outline of the w x h rectangle with its top-left corner at (x, y). */
export function rect(buf: DmdBuffer, x: number, y: number, w: number, h: number, shade: number): void {
  if (w <= 0 || h <= 0) return;
  hline(buf, x, y, w, shade);
  hline(buf, x, y + h - 1, w, shade);
  vline(buf, x, y, h, shade);
  vline(buf, x + w - 1, y, h, shade);
}

export function fillRect(buf: DmdBuffer, x: number, y: number, w: number, h: number, shade: number): void {
  for (let r = 0; r < h; r++) hline(buf, x, y + r, w, shade);
}

/** Midpoint circle outline. */
export function circle(buf: DmdBuffer, cx: number, cy: number, r: number, shade: number): void {
  const xc = Math.round(cx);
  const yc = Math.round(cy);
  let x = Math.round(r);
  let y = 0;
  let err = 1 - x;
  while (x >= y) {
    setDot(buf, xc + x, yc + y, shade);
    setDot(buf, xc - x, yc + y, shade);
    setDot(buf, xc + x, yc - y, shade);
    setDot(buf, xc - x, yc - y, shade);
    setDot(buf, xc + y, yc + x, shade);
    setDot(buf, xc - y, yc + x, shade);
    setDot(buf, xc + y, yc - x, shade);
    setDot(buf, xc - y, yc - x, shade);
    y++;
    if (err < 0) err += 2 * y + 1;
    else {
      x--;
      err += 2 * (y - x) + 1;
    }
  }
}

export function fillCircle(buf: DmdBuffer, cx: number, cy: number, r: number, shade: number): void {
  const xc = Math.round(cx);
  const yc = Math.round(cy);
  const rr = r * r + r * 0.8;
  const ri = Math.ceil(r);
  for (let dy = -ri; dy <= ri; dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, rr - dy * dy)));
    hline(buf, xc - half, yc + dy, 2 * half + 1, shade);
  }
}

/** Bresenham line between two points, both inclusive. */
export function line(buf: DmdBuffer, x0: number, y0: number, x1: number, y1: number, shade: number): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    setDot(buf, x, y, shade);
    if (x === xe && y === ye) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Draws `text` horizontally centred on column `cx`, top at `y`. */
export function drawTextCentered(
  buf: DmdBuffer,
  font: Font,
  text: string,
  cx: number,
  y: number,
  shade = 3,
): void {
  drawText(buf, font, text, Math.round(cx) - Math.floor(measureText(font, text) / 2), y, shade);
}

const CH_DOT = 46; // '.'
const CH_0 = 48; // '0'

/** Sprite rows use `.` for transparent and `0`..`3` for a shade. */
export function drawSprite(buf: DmdBuffer, rows: readonly string[], x: number, y: number): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? '';
    const py = y + r;
    if (py < 0 || py >= DMD_H) continue;
    for (let c = 0; c < row.length; c++) {
      const code = row.charCodeAt(c);
      if (code === CH_DOT) continue;
      const s = code - CH_0;
      if (s < 0 || s > 3) continue;
      const px = x + c;
      if (px >= 0 && px < DMD_W) buf[py * DMD_W + px] = s;
    }
  }
}

/** Integer score with thousands separators: 1234567 -> "1,234,567". */
export function formatScore(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const v = Math.trunc(n);
  const digits = String(Math.abs(v));
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits.charAt(i);
  }
  return v < 0 ? `-${out}` : out;
}
