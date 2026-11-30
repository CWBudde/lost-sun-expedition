import { describe, expect, test } from 'vitest';
import { createRng } from '../../src/core/rng';
import { fitView, toCanvas, toTable } from '../../src/debug/view';

describe('fitView', () => {
  test('keeps the aspect ratio and centres the table', () => {
    const v = fitView(400, 700, 1000, 800, 12);
    const w = 400 * v.scale;
    const h = 700 * v.scale;
    expect(h).toBeCloseTo(800 - 24);
    expect(w / h).toBeCloseTo(400 / 700);
    expect(v.ox).toBeCloseTo((1000 - w) / 2);
    expect(v.oy).toBeCloseTo(12);
  });

  test('width-limited canvas centres vertically', () => {
    const v = fitView(400, 700, 300, 2000, 10);
    expect(400 * v.scale).toBeCloseTo(280);
    expect(v.ox).toBeCloseTo(10);
    expect(v.oy).toBeCloseTo((2000 - 700 * v.scale) / 2);
  });
});

describe('toCanvas / toTable', () => {
  test('round-trips random points', () => {
    const rng = createRng(7);
    const v = fitView(400, 700, 640, 480);
    for (let i = 0; i < 200; i++) {
      const x = rng.next() * 400;
      const y = rng.next() * 700;
      const [cx, cy] = toCanvas(v, x, y);
      const [tx, ty] = toTable(v, cx, cy);
      expect(tx).toBeCloseTo(x, 9);
      expect(ty).toBeCloseTo(y, 9);
    }
  });

  test('flips y: table origin is the bottom-left of the fitted area', () => {
    const v = fitView(400, 700, 640, 480);
    const [x0, y0] = toCanvas(v, 0, 0);
    expect(x0).toBeCloseTo(v.ox);
    expect(y0).toBeCloseTo(v.oy + 700 * v.scale);
    const [, yTop] = toCanvas(v, 0, 700);
    expect(yTop).toBeCloseTo(v.oy);
    expect(yTop).toBeLessThan(y0);
  });
});
