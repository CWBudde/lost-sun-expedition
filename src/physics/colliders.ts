/**
 * Static 2D collision primitives for the ball (a circle on the playfield plane).
 * Obstacles are zero-thickness curves (segments, arcs) touched from either side, plus solid discs.
 * The test functions run ~100k times per second, so they never allocate: results go into a
 * caller-owned `Contact`.
 */

const TWO_PI = Math.PI * 2;
/** Below this distance a direction is considered undefined and a fallback normal is used. */
const EPS = 1e-9;

/** Result of an overlap test. Reused by callers to avoid allocation. */
export interface Contact {
  /** Unit normal pointing from the obstacle toward the ball centre. */
  nx: number;
  ny: number;
  /** Penetration depth in mm (> 0 when overlapping). */
  depth: number;
  /** Closest point on the obstacle. */
  px: number;
  py: number;
}

export function newContact(): Contact {
  return { nx: 0, ny: 1, depth: 0, px: 0, py: 0 };
}

export type StaticShape =
  | { type: 'seg'; ax: number; ay: number; bx: number; by: number }
  | { type: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number } // radians, a1 > a0, a1 - a0 <= 2*PI
  | { type: 'circle'; cx: number; cy: number; r: number };

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Angle `a` mapped into [0, 2*PI) relative to `a0`. */
function angleFrom(a: number, a0: number): number {
  const t = a - a0;
  return t - TWO_PI * Math.floor(t / TWO_PI);
}

/**
 * Point obstacle at (px,py). When the ball centre sits on the point the direction is undefined,
 * so the caller supplies a fallback normal (fnx,fny), which must be unit length.
 */
function circleVsPoint(
  x: number,
  y: number,
  r: number,
  px: number,
  py: number,
  fnx: number,
  fny: number,
  out: Contact,
): boolean {
  const dx = x - px;
  const dy = y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2);
  if (d < EPS) {
    out.nx = fnx;
    out.ny = fny;
  } else {
    out.nx = dx / d;
    out.ny = dy / d;
  }
  out.depth = r - d;
  out.px = px;
  out.py = py;
  return true;
}

/** Each returns true and fills `out` when the ball (centre x,y, radius r) overlaps the obstacle. */
export function circleVsSegment(
  x: number,
  y: number,
  r: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  out: Contact,
): boolean {
  const ex = bx - ax;
  const ey = by - ay;
  const len2 = ex * ex + ey * ey;
  let qx = ax;
  let qy = ay;
  // Left-hand normal of a->b, used when the centre lies on the segment; (0,1) for a point segment.
  let lnx = 0;
  let lny = 1;
  if (len2 > EPS * EPS) {
    let t = ((x - ax) * ex + (y - ay) * ey) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    qx = ax + ex * t;
    qy = ay + ey * t;
    const len = Math.sqrt(len2);
    lnx = -ey / len;
    lny = ex / len;
  }
  return circleVsPoint(x, y, r, qx, qy, lnx, lny, out);
}

export function circleVsArc(
  x: number,
  y: number,
  r: number,
  cx: number,
  cy: number,
  R: number,
  a0: number,
  a1: number,
  out: Contact,
): boolean {
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.sqrt(dx * dx + dy * dy);
  const span = a1 - a0;

  if (d < EPS) {
    // Every arc point is equally far; report the start point so the result is deterministic.
    if (R >= r) return false;
    const c = Math.cos(a0);
    const s = Math.sin(a0);
    out.nx = -c;
    out.ny = -s;
    out.depth = r - R;
    out.px = cx + R * c;
    out.py = cy + R * s;
    return true;
  }

  const t = angleFrom(Math.atan2(dy, dx), a0);
  if (t <= span) {
    const gap = d - R;
    const dist = Math.abs(gap);
    if (dist >= r) return false;
    const ux = dx / d;
    const uy = dy / d;
    // On the arc itself (gap ~ 0) the side is undefined; push outward by convention.
    const sign = gap < -EPS ? -1 : 1;
    out.nx = ux * sign;
    out.ny = uy * sign;
    out.depth = r - dist;
    out.px = cx + ux * R;
    out.py = cy + uy * R;
    return true;
  }

  // Outside the angular span: the nearer end point acts as a point obstacle.
  const e0x = cx + R * Math.cos(a0);
  const e0y = cy + R * Math.sin(a0);
  const e1x = cx + R * Math.cos(a1);
  const e1y = cy + R * Math.sin(a1);
  const d0 = (x - e0x) * (x - e0x) + (y - e0y) * (y - e0y);
  const d1 = (x - e1x) * (x - e1x) + (y - e1y) * (y - e1y);
  // Fallback normal: radial direction of the ball centre, which is well defined here (d >= EPS).
  if (d0 <= d1) return circleVsPoint(x, y, r, e0x, e0y, dx / d, dy / d, out);
  return circleVsPoint(x, y, r, e1x, e1y, dx / d, dy / d, out);
}

export function circleVsCircle(
  x: number,
  y: number,
  r: number,
  cx: number,
  cy: number,
  R: number,
  out: Contact,
): boolean {
  const dx = x - cx;
  const dy = y - cy;
  const sum = r + R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= sum * sum) return false;
  const d = Math.sqrt(d2);
  if (d < EPS) {
    out.nx = 0;
    out.ny = 1;
  } else {
    out.nx = dx / d;
    out.ny = dy / d;
  }
  out.depth = sum - d;
  out.px = cx + out.nx * R;
  out.py = cy + out.ny * R;
  return true;
}

/** Dispatch on shape.type. */
export function collideShape(shape: StaticShape, x: number, y: number, r: number, out: Contact): boolean {
  switch (shape.type) {
    case 'seg':
      return circleVsSegment(x, y, r, shape.ax, shape.ay, shape.bx, shape.by, out);
    case 'arc':
      return circleVsArc(x, y, r, shape.cx, shape.cy, shape.r, shape.a0, shape.a1, out);
    case 'circle':
      return circleVsCircle(x, y, r, shape.cx, shape.cy, shape.r, out);
  }
}

/** Tight axis-aligned bounds of the shape itself (not inflated by any ball radius). */
export function shapeBounds(shape: StaticShape): Bounds {
  switch (shape.type) {
    case 'seg':
      return {
        minX: Math.min(shape.ax, shape.bx),
        minY: Math.min(shape.ay, shape.by),
        maxX: Math.max(shape.ax, shape.bx),
        maxY: Math.max(shape.ay, shape.by),
      };
    case 'circle':
      return {
        minX: shape.cx - shape.r,
        minY: shape.cy - shape.r,
        maxX: shape.cx + shape.r,
        maxY: shape.cy + shape.r,
      };
    case 'arc': {
      const { cx, cy, r, a0, a1 } = shape;
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const b: Bounds = {
        minX: Math.min(x0, x1),
        minY: Math.min(y0, y1),
        maxX: Math.max(x0, x1),
        maxY: Math.max(y0, y1),
      };
      const span = a1 - a0;
      for (let k = 0; k < 4; k++) {
        if (angleFrom((k * Math.PI) / 2, a0) > span) continue;
        if (k === 0) b.maxX = cx + r;
        else if (k === 1) b.maxY = cy + r;
        else if (k === 2) b.minX = cx - r;
        else b.minY = cy - r;
      }
      return b;
    }
  }
}

/** Signed side of point (x,y) relative to directed segment a->b: > 0 when on the left. */
export function sideOfSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

/** True when the path p->q properly crosses segment a-b (used for sensors, drains, portals). */
export function segmentsCross(
  px: number,
  py: number,
  qx: number,
  qy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const sp = sideOfSegment(px, py, ax, ay, bx, by);
  const sq = sideOfSegment(qx, qy, ax, ay, bx, by);
  // q landing exactly on the line counts; p starting on it does not, so one crossing fires once.
  if (!(sp * sq < 0 || (sq === 0 && sp !== 0))) return false;
  const sa = sideOfSegment(ax, ay, px, py, qx, qy);
  const sb = sideOfSegment(bx, by, px, py, qx, qy);
  // Strict: the crossing must be interior to a-b, end points do not count.
  return sa * sb < 0;
}
