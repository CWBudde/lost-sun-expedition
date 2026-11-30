import type { ElementId } from '../core/ids';
import type { PhysicsParams } from '../core/types';
import { DEG } from '../core/units';
import type { FlipperDef } from '../table/schema';

/** Dynamic state of one flipper. Angles are the direction pivot->tip in radians. */
export interface Flipper {
  id: ElementId;
  px: number;
  py: number;
  length: number;
  baseRadius: number;
  tipRadius: number;
  rest: number;
  up: number;
  /** +1 when raising increases the angle (left flipper), -1 otherwise. */
  dir: number;
  angle: number;
  omega: number;
  on: boolean;
}

export function createFlipper(def: FlipperDef): Flipper {
  const rest = def.restDeg * DEG;
  const up = def.upDeg * DEG;
  return {
    id: def.id,
    px: def.pivot[0],
    py: def.pivot[1],
    length: def.length,
    baseRadius: def.baseRadius,
    tipRadius: def.tipRadius,
    rest,
    up,
    dir: up > rest ? 1 : -1,
    angle: rest,
    omega: 0,
    on: false,
  };
}

/** Stroke position: 0 at rest, `span` fully raised. */
function stroke(f: Flipper): number {
  return (f.angle - f.rest) * f.dir;
}

export function updateFlipper(f: Flipper, p: PhysicsParams, dt: number): void {
  const span = (f.up - f.rest) * f.dir;
  const accel = f.on ? p.flipperAccelUp : -p.flipperAccelDown;
  // Work in stroke space so both flippers share the same code.
  let w = f.omega * f.dir + accel * dt;
  if (w > p.flipperMaxOmega) w = p.flipperMaxOmega;
  if (w < -p.flipperMaxOmega) w = -p.flipperMaxOmega;
  let u = stroke(f) + w * dt;
  if (u >= span) {
    u = span;
    // A slow arrival sticks to the stop; a fast one bounces slightly.
    w = w > 2 ? -w * p.flipperStopRestitution : Math.min(w, 0);
  } else if (u <= 0) {
    u = 0;
    w = w < -2 ? -w * p.flipperStopRestitution : Math.max(w, 0);
  }
  f.angle = f.rest + u * f.dir;
  f.omega = w * f.dir;
}

export interface FlipperBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
}

/**
 * Collide a ball with the flipper (a tapered capsule) and exchange momentum with it.
 * Returns the normal impact speed in mm/s, or 0 when there was no contact.
 */
export function collideFlipper(f: Flipper, b: FlipperBall, p: PhysicsParams): number {
  const r = p.ballRadius;
  const ca = Math.cos(f.angle);
  const sa = Math.sin(f.angle);
  const dx = b.x - f.px;
  const dy = b.y - f.py;
  // Closest point on the pivot->tip centre line.
  let t = (dx * ca + dy * sa) / f.length;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = f.px + ca * f.length * t;
  const qy = f.py + sa * f.length * t;
  const rad = f.baseRadius + (f.tipRadius - f.baseRadius) * t;
  let nx = b.x - qx;
  let ny = b.y - qy;
  const dist = Math.hypot(nx, ny);
  const minDist = r + rad;
  if (dist >= minDist) return 0;
  if (dist < 1e-9) {
    nx = -sa;
    ny = ca;
  } else {
    nx /= dist;
    ny /= dist;
  }
  // Push the ball out; the flipper is driven, so it does not give way positionally.
  b.x = qx + nx * minDist;
  b.y = qy + ny * minDist;

  // Contact point on the flipper surface, relative to the pivot.
  const rx = qx + nx * rad - f.px;
  const ry = qy + ny * rad - f.py;
  const arm = rx * ny - ry * nx;
  const vn = b.vx * nx + b.vy * ny - f.omega * arm;
  if (vn >= 0) return 0;

  // Against an end stop the flipper cannot be pushed further: treat it as rigid.
  const span = (f.up - f.rest) * f.dir;
  const u = stroke(f);
  const pushUp = -arm * f.dir > 0;
  const rigid = (u >= span - 1e-6 && pushUp) || (u <= 1e-6 && !pushUp);
  const invFlipper = rigid ? 0 : (arm * arm) / p.flipperInertia;

  const surf = p.surfaces.flipperRubber;
  const vnIn = -vn;
  const e = vnIn < 60 ? 0 : surf.restitution / (1 + (p.restitutionFalloff * vnIn) / 1000);
  // Impulse magnitude along n, in kg*mm/s.
  const j = ((1 + e) * vnIn) / (1 / p.ballMass + invFlipper);
  b.vx += (j / p.ballMass) * nx;
  b.vy += (j / p.ballMass) * ny;
  if (!rigid) f.omega -= (j * arm) / p.flipperInertia;

  // Friction against the moving rubber, coupled to the ball's spin about z.
  const tx = -ny;
  const ty = nx;
  const surfVt = f.omega * (-ry * tx + rx * ty);
  const slip = b.vx * tx + b.vy * ty - r * b.spin - surfVt;
  const maxJt = (surf.friction * j) / p.ballMass;
  let jt = (-2 / 7) * slip;
  if (jt > maxJt) jt = maxJt;
  else if (jt < -maxJt) jt = -maxJt;
  b.vx += jt * tx;
  b.vy += jt * ty;
  b.spin -= (2.5 * jt) / r;
  return vnIn;
}
