import { describe, expect, test } from 'vitest';
import {
  type Contact,
  circleVsArc,
  circleVsCircle,
  circleVsSegment,
  collideShape,
  newContact,
  type StaticShape,
  segmentsCross,
  shapeBounds,
  sideOfSegment,
} from '../../src/physics/colliders';

const C = 6;

function expectContact(c: Contact, nx: number, ny: number, depth: number, px: number, py: number): void {
  expect(c.nx).toBeCloseTo(nx, C);
  expect(c.ny).toBeCloseTo(ny, C);
  expect(c.depth).toBeCloseTo(depth, C);
  expect(c.px).toBeCloseTo(px, C);
  expect(c.py).toBeCloseTo(py, C);
}

function expectFinite(c: Contact): void {
  for (const v of [c.nx, c.ny, c.depth, c.px, c.py]) expect(Number.isFinite(v)).toBe(true);
  expect(Math.hypot(c.nx, c.ny)).toBeCloseTo(1, C);
}

describe('circleVsSegment', () => {
  const out = newContact();

  test('above the middle (left side of a->b)', () => {
    expect(circleVsSegment(5, 3, 4, 0, 0, 10, 0, out)).toBe(true);
    expectContact(out, 0, 1, 1, 5, 0);
  });

  test('below the middle (right side of a->b)', () => {
    expect(circleVsSegment(5, -3, 4, 0, 0, 10, 0, out)).toBe(true);
    expectContact(out, 0, -1, 1, 5, 0);
  });

  test('no overlap when distance >= r', () => {
    expect(circleVsSegment(5, 4, 4, 0, 0, 10, 0, out)).toBe(false);
    expect(circleVsSegment(5, 10, 4, 0, 0, 10, 0, out)).toBe(false);
  });

  test('end point contacts behave as points', () => {
    expect(circleVsSegment(13, 4, 6, 0, 0, 10, 0, out)).toBe(true);
    expectContact(out, 0.6, 0.8, 1, 10, 0);
    expect(circleVsSegment(-3, 0, 4, 0, 0, 10, 0, out)).toBe(true);
    expectContact(out, -1, 0, 1, 0, 0);
    expect(circleVsSegment(13, 4, 5, 0, 0, 10, 0, out)).toBe(false);
  });

  test('centre on the segment uses the left-hand normal', () => {
    expect(circleVsSegment(5, 0, 4, 0, 0, 10, 0, out)).toBe(true);
    expectContact(out, 0, 1, 4, 5, 0);
    expect(circleVsSegment(5, 0, 4, 10, 0, 0, 0, out)).toBe(true);
    expectContact(out, 0, -1, 4, 5, 0);
  });

  test('diagonal segment', () => {
    // Segment along y = x; point (0,2) is sqrt(2) from (1,1).
    expect(circleVsSegment(0, 2, 2, 0, 0, 4, 4, out)).toBe(true);
    const s = Math.SQRT1_2;
    expectContact(out, -s, s, 2 - Math.SQRT2, 1, 1);
  });

  test('zero-length segment is a point, no NaN', () => {
    expect(circleVsSegment(3, 4, 6, 0, 0, 0, 0, out)).toBe(true);
    expectContact(out, 0.6, 0.8, 1, 0, 0);
    expect(circleVsSegment(0, 0, 6, 0, 0, 0, 0, out)).toBe(true);
    expectFinite(out);
    expect(out.depth).toBeCloseTo(6, C);
  });
});

describe('circleVsArc', () => {
  const out = newContact();
  // Upper half circle of radius 10 around the origin.
  const a0 = 0;
  const a1 = Math.PI;

  test('outside the arc inside the span', () => {
    expect(circleVsArc(0, 13, 4, 0, 0, 10, a0, a1, out)).toBe(true);
    expectContact(out, 0, 1, 1, 0, 10);
  });

  test('inside the arc inside the span', () => {
    expect(circleVsArc(0, 7, 4, 0, 0, 10, a0, a1, out)).toBe(true);
    expectContact(out, 0, -1, 1, 0, 10);
  });

  test('no overlap far from the arc', () => {
    expect(circleVsArc(0, 15, 4, 0, 0, 10, a0, a1, out)).toBe(false);
    expect(circleVsArc(0, 5, 4, 0, 0, 10, a0, a1, out)).toBe(false);
    // Below the missing lower half: the arc ends are far away.
    expect(circleVsArc(0, -10, 4, 0, 0, 10, a0, a1, out)).toBe(false);
  });

  test('outside the span the nearer end point is used', () => {
    // End point a0 is at (10,0); ball at (10,-3).
    expect(circleVsArc(10, -3, 4, 0, 0, 10, a0, a1, out)).toBe(true);
    expectContact(out, 0, -1, 1, 10, 0);
    // End point a1 is at (-10,0).
    expect(circleVsArc(-13, -4, 6, 0, 0, 10, a0, a1, out)).toBe(true);
    expectContact(out, -0.6, -0.8, 1, -10, 0);
  });

  test('arc spanning the 0/2pi wrap', () => {
    const w0 = 5.5;
    const w1 = 7.0;
    // Angle 0 lies inside [5.5, 7.0] after wrapping.
    expect(circleVsArc(13, 0, 4, 0, 0, 10, w0, w1, out)).toBe(true);
    expectContact(out, 1, 0, 1, 10, 0);
    expect(circleVsArc(7, 0, 4, 0, 0, 10, w0, w1, out)).toBe(true);
    expectContact(out, -1, 0, 1, 10, 0);
    // Angle pi is outside the span and far from both ends.
    expect(circleVsArc(-10, 0, 4, 0, 0, 10, w0, w1, out)).toBe(false);
    // Angles given in a negative range describe the same arc.
    expect(circleVsArc(13, 0, 4, 0, 0, 10, w0 - 2 * Math.PI, w1 - 2 * Math.PI, out)).toBe(true);
    expectContact(out, 1, 0, 1, 10, 0);
  });

  test('ball centre on the arc centre: no NaN', () => {
    expect(circleVsArc(0, 0, 4, 0, 0, 10, a0, a1, out)).toBe(false);
    expect(circleVsArc(0, 0, 4, 0, 0, 3, a0, a1, out)).toBe(true);
    expectFinite(out);
    expect(out.depth).toBeCloseTo(1, C);
    expect(Math.hypot(out.px, out.py)).toBeCloseTo(3, C);
  });

  test('ball centre exactly on the arc: no NaN', () => {
    expect(circleVsArc(0, 10, 4, 0, 0, 10, a0, a1, out)).toBe(true);
    expectFinite(out);
    expect(out.depth).toBeCloseTo(4, C);
  });

  test('full circle arc and zero-radius arc', () => {
    expect(circleVsArc(0, -13, 4, 0, 0, 10, 0, 2 * Math.PI, out)).toBe(true);
    expectContact(out, 0, -1, 1, 0, -10);
    expect(circleVsArc(1, 0, 4, 0, 0, 0, 0, 1, out)).toBe(true);
    expectFinite(out);
  });
});

describe('circleVsCircle', () => {
  const out = newContact();

  test('overlap and separation', () => {
    expect(circleVsCircle(8, 0, 4, 0, 0, 5, out)).toBe(true);
    expectContact(out, 1, 0, 1, 5, 0);
    expect(circleVsCircle(0, 9, 4, 0, 0, 5, out)).toBe(false);
    expect(circleVsCircle(3, 4, 1, 0, 0, 5, out)).toBe(true);
    expectContact(out, 0.6, 0.8, 1, 3, 4);
  });

  test('coincident centres use normal (0,1)', () => {
    expect(circleVsCircle(2, 2, 4, 2, 2, 5, out)).toBe(true);
    expectContact(out, 0, 1, 9, 2, 7);
  });
});

describe('collideShape', () => {
  const out = newContact();

  test('dispatches to each primitive', () => {
    const seg: StaticShape = { type: 'seg', ax: 0, ay: 0, bx: 10, by: 0 };
    const arc: StaticShape = { type: 'arc', cx: 0, cy: 0, r: 10, a0: 0, a1: Math.PI };
    const circle: StaticShape = { type: 'circle', cx: 0, cy: 0, r: 5 };
    expect(collideShape(seg, 5, 3, 4, out)).toBe(true);
    expectContact(out, 0, 1, 1, 5, 0);
    expect(collideShape(arc, 0, 7, 4, out)).toBe(true);
    expectContact(out, 0, -1, 1, 0, 10);
    expect(collideShape(circle, 8, 0, 4, out)).toBe(true);
    expectContact(out, 1, 0, 1, 5, 0);
    expect(collideShape(circle, 20, 0, 4, out)).toBe(false);
  });
});

describe('shapeBounds', () => {
  test('segment', () => {
    expect(shapeBounds({ type: 'seg', ax: 10, ay: -2, bx: 3, by: 5 })).toEqual({
      minX: 3,
      minY: -2,
      maxX: 10,
      maxY: 5,
    });
  });

  test('circle', () => {
    expect(shapeBounds({ type: 'circle', cx: 10, cy: 20, r: 5 })).toEqual({
      minX: 5,
      minY: 15,
      maxX: 15,
      maxY: 25,
    });
  });

  test('quarter arc includes no interior extreme beyond its ends', () => {
    const b = shapeBounds({ type: 'arc', cx: 0, cy: 0, r: 10, a0: Math.PI / 6, a1: Math.PI / 3 });
    expect(b.minX).toBeCloseTo(5, C);
    expect(b.maxX).toBeCloseTo(10 * Math.cos(Math.PI / 6), C);
    expect(b.minY).toBeCloseTo(5, C);
    expect(b.maxY).toBeCloseTo(10 * Math.sin(Math.PI / 3), C);
  });

  test('upper half arc includes the top extreme', () => {
    const b = shapeBounds({ type: 'arc', cx: 1, cy: 2, r: 10, a0: 0, a1: Math.PI });
    expect(b.minX).toBeCloseTo(-9, C);
    expect(b.maxX).toBeCloseTo(11, C);
    expect(b.minY).toBeCloseTo(2, C);
    expect(b.maxY).toBeCloseTo(12, C);
  });

  test('wrapping arc includes the +x extreme', () => {
    const b = shapeBounds({ type: 'arc', cx: 0, cy: 0, r: 10, a0: 5.5, a1: 7.0 });
    expect(b.maxX).toBeCloseTo(10, C);
    expect(b.minY).toBeCloseTo(10 * Math.sin(5.5), C);
    expect(b.maxY).toBeCloseTo(10 * Math.sin(7.0), C);
    expect(b.minX).toBeCloseTo(Math.min(10 * Math.cos(5.5), 10 * Math.cos(7.0)), C);
  });

  test('full circle arc covers the whole circle', () => {
    const b = shapeBounds({ type: 'arc', cx: 0, cy: 0, r: 10, a0: 1, a1: 1 + 2 * Math.PI });
    expect(b.minX).toBeCloseTo(-10, C);
    expect(b.maxX).toBeCloseTo(10, C);
    expect(b.minY).toBeCloseTo(-10, C);
    expect(b.maxY).toBeCloseTo(10, C);
  });
});

describe('sideOfSegment', () => {
  test('sign convention', () => {
    expect(sideOfSegment(5, 1, 0, 0, 10, 0)).toBeGreaterThan(0);
    expect(sideOfSegment(5, -1, 0, 0, 10, 0)).toBeLessThan(0);
    expect(sideOfSegment(20, 0, 0, 0, 10, 0)).toBe(0);
  });
});

describe('segmentsCross', () => {
  test('proper crossing in either direction', () => {
    expect(segmentsCross(5, -1, 5, 1, 0, 0, 10, 0)).toBe(true);
    expect(segmentsCross(5, 1, 5, -1, 0, 0, 10, 0)).toBe(true);
  });

  test('q exactly on the line counts, p on the line does not', () => {
    expect(segmentsCross(5, -1, 5, 0, 0, 0, 10, 0)).toBe(true);
    expect(segmentsCross(5, 0, 5, 1, 0, 0, 10, 0)).toBe(false);
  });

  test('no crossing', () => {
    // Same side.
    expect(segmentsCross(5, 1, 5, 2, 0, 0, 10, 0)).toBe(false);
    // Crosses the line outside the segment.
    expect(segmentsCross(15, -1, 15, 1, 0, 0, 10, 0)).toBe(false);
    // Through an end point of a-b.
    expect(segmentsCross(10, -1, 10, 1, 0, 0, 10, 0)).toBe(false);
    expect(segmentsCross(0, -1, 0, 1, 0, 0, 10, 0)).toBe(false);
    // Collinear motion along the segment.
    expect(segmentsCross(2, 0, 8, 0, 0, 0, 10, 0)).toBe(false);
    // Degenerate path and degenerate segment.
    expect(segmentsCross(5, 1, 5, 1, 0, 0, 10, 0)).toBe(false);
    expect(segmentsCross(5, -1, 5, 1, 5, 0, 5, 0)).toBe(false);
  });
});
