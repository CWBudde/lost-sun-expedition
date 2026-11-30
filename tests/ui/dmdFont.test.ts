import { describe, expect, test } from 'vitest';
import { DMD_W } from '../../src/core/types';
import { drawText, FONT_BIG, FONT_SMALL, type Font, measureText } from '../../src/ui/dmdFont';
import { allInRange, at, litCount, newBuf } from './dmdHelpers';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SMALL_REQUIRED = `${LETTERS}${DIGITS} .,:!?'-+/%()_<>*`;
const BIG_REQUIRED = `${DIGITS}${LETTERS} ,.!-`;

function checkGlyphs(font: Font, chars: string): void {
  for (const ch of chars) {
    const g = font.glyphs[ch];
    expect(g, `glyph ${JSON.stringify(ch)}`).toBeDefined();
    if (!g) continue;
    expect(g.w).toBeGreaterThan(0);
    expect(g.rows).toHaveLength(font.height);
    for (const r of g.rows) {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1 << g.w);
    }
  }
}

function litExtent(buf: Uint8Array): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  buf.forEach((v, i) => {
    if (v === 0) return;
    const x = i % DMD_W;
    min = Math.min(min, x);
    max = Math.max(max, x);
  });
  return { min, max };
}

describe('fonts', () => {
  test('small font covers every required character', () => {
    expect(FONT_SMALL.height).toBe(7);
    checkGlyphs(FONT_SMALL, SMALL_REQUIRED);
    for (const ch of `${LETTERS}${DIGITS}`) expect(FONT_SMALL.glyphs[ch]?.w).toBeLessThanOrEqual(5);
  });

  test('big font covers every required character', () => {
    expect(FONT_BIG.height).toBe(15);
    checkGlyphs(FONT_BIG, BIG_REQUIRED);
    for (const ch of `${LETTERS}${DIGITS}`) expect(FONT_BIG.glyphs[ch]?.w).toBeLessThanOrEqual(9);
  });

  test('every printable glyph lights at least one dot', () => {
    for (const font of [FONT_SMALL, FONT_BIG]) {
      for (const [ch, g] of Object.entries(font.glyphs)) {
        if (ch === ' ') continue;
        expect(
          g.rows.some((r) => r !== 0),
          ch,
        ).toBe(true);
      }
    }
  });

  test('measureText equals the drawn extent', () => {
    for (const font of [FONT_SMALL, FONT_BIG]) {
      // H, M and W fill both edge columns, so the lit extent is the full advance.
      for (const text of ['HMW', 'HELLO WORLD H', 'M8H']) {
        const buf = newBuf();
        const end = drawText(buf, font, text, 0, 0);
        const w = measureText(font, text);
        expect(end).toBe(w);
        const { min, max } = litExtent(buf);
        expect(min).toBe(0);
        expect(max).toBe(w - 1);
      }
    }
    expect(measureText(FONT_SMALL, '')).toBe(0);
  });

  test('no dot is drawn beyond the measured width for any glyph', () => {
    for (const font of [FONT_SMALL, FONT_BIG]) {
      for (const ch of Object.keys(font.glyphs)) {
        const buf = newBuf();
        drawText(buf, font, ch, 3, 0);
        const { max } = litExtent(buf);
        if (Number.isFinite(max)) expect(max).toBeLessThan(3 + measureText(font, ch));
      }
    }
  });

  test('lower case maps to upper case and unknown characters render as a space', () => {
    const a = newBuf();
    const b = newBuf();
    drawText(a, FONT_SMALL, 'Sun', 1, 1);
    drawText(b, FONT_SMALL, 'SUN', 1, 1);
    expect(a).toEqual(b);
    expect(measureText(FONT_SMALL, 'A~B')).toBe(measureText(FONT_SMALL, 'A B'));
    expect(measureText(FONT_BIG, 'A#B')).toBe(measureText(FONT_BIG, 'A B'));
    const c = newBuf();
    const d = newBuf();
    drawText(c, FONT_BIG, 'A~B', 0, 0);
    drawText(d, FONT_BIG, 'A B', 0, 0);
    expect(c).toEqual(d);
  });

  test('text is clipped at every buffer edge without throwing', () => {
    for (const font of [FONT_SMALL, FONT_BIG]) {
      for (const [x, y] of [
        [-20, -5],
        [120, 28],
        [-500, 0],
        [0, -100],
        [100, 20],
      ] as const) {
        const buf = newBuf();
        expect(() => drawText(buf, font, 'EXPEDITION 1,234', x, y, 2)).not.toThrow();
        expect(allInRange(buf)).toBe(true);
      }
    }
    const buf = newBuf();
    drawText(buf, FONT_SMALL, 'HH', -3, 0);
    // The second H starts at x = 3 and its left stem lands in column 3.
    expect(at(buf, 3, 0)).toBe(3);
    expect(litCount(buf)).toBeGreaterThan(0);
  });

  test('shade is applied and clamped', () => {
    const buf = newBuf();
    drawText(buf, FONT_SMALL, 'H', 0, 0, 1);
    expect(at(buf, 0, 0)).toBe(1);
    drawText(buf, FONT_SMALL, 'H', 0, 0, 9);
    expect(at(buf, 0, 0)).toBe(3);
    expect(allInRange(buf)).toBe(true);
  });
});
