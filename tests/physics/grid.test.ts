import { describe, expect, test } from 'vitest';
import { createRng, type Rng } from '../../src/core/rng';
import { type Bounds, type StaticShape, shapeBounds } from '../../src/physics/colliders';
import { Grid } from '../../src/physics/grid';

function randomShape(rng: Rng, w: number, h: number): StaticShape {
  const kind = rng.int(3);
  if (kind === 0) {
    return {
      type: 'seg',
      ax: rng.range(0, w),
      ay: rng.range(0, h),
      bx: rng.range(0, w),
      by: rng.range(0, h),
    };
  }
  if (kind === 1) {
    const a0 = rng.range(-10, 10);
    return {
      type: 'arc',
      cx: rng.range(0, w),
      cy: rng.range(0, h),
      r: rng.range(5, 150),
      a0,
      a1: a0 + rng.range(0.1, 2 * Math.PI),
    };
  }
  return { type: 'circle', cx: rng.range(0, w), cy: rng.range(0, h), r: rng.range(2, 40) };
}

describe('Grid', () => {
  test('every item is returned for every point inside its inflated bounds', () => {
    const W = 400;
    const H = 700;
    const margin = 18.5;
    const rng = createRng(1234);
    const grid = new Grid<number>(W, H);
    const bounds: Bounds[] = [];
    for (let i = 0; i < 200; i++) {
      const b = shapeBounds(randomShape(rng, W, H));
      bounds.push(b);
      grid.insert(i, b, margin);
    }
    let checked = 0;
    for (let k = 0; k < 2000; k++) {
      const x = rng.range(-50, W + 50);
      const y = rng.range(-50, H + 50);
      const hits = new Set(grid.query(x, y));
      bounds.forEach((b, i) => {
        const inside =
          x >= b.minX - margin && x <= b.maxX + margin && y >= b.minY - margin && y <= b.maxY + margin;
        if (inside) {
          checked++;
          expect(hits.has(i), `item ${i} missing at (${x}, ${y})`).toBe(true);
        }
      });
    }
    expect(checked).toBeGreaterThan(1000);
  });

  test('points on the inflated border are included', () => {
    const grid = new Grid<string>(100, 100, 10);
    grid.insert('a', { minX: 20, minY: 20, maxX: 30, maxY: 30 }, 5);
    expect(grid.query(35, 35)).toContain('a');
    expect(grid.query(15, 15)).toContain('a');
    expect(grid.query(55, 55)).not.toContain('a');
  });

  test('queries outside the grid clamp and do not throw', () => {
    const grid = new Grid<string>(100, 50);
    grid.insert('corner', { minX: 95, minY: 45, maxX: 100, maxY: 50 }, 0);
    grid.insert('outside', { minX: -500, minY: -500, maxX: -400, maxY: -400 }, 0);
    expect(grid.query(1e9, 1e9)).toContain('corner');
    expect(grid.query(-1e9, -1e9)).toContain('outside');
    for (const [x, y] of [
      [Number.NaN, 0],
      [0, Number.NaN],
      [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
      [-1, 51],
    ] as const) {
      expect(() => grid.query(x, y)).not.toThrow();
      expect(Array.isArray(grid.query(x, y))).toBe(true);
    }
  });
});
