import type { HitKind, PhysCommand, PhysEvent } from '../core/events';
import type { BallId, ElementId, MaterialId, SwitchId } from '../core/ids';
import type { PhysicsParams, PhysicsWorld, WorldSnapshot } from '../core/types';
import { DEG, DT, STEP_HZ } from '../core/units';
import type { TableDef } from '../table/schema';
import { type BuiltRail, type BuiltTable, buildTable, type Collider, type HeightPath } from './build';
import { circleVsSegment, collideShape, newContact, segmentsCross } from './colliders';
import { collideFlipper, createFlipper, type Flipper, updateFlipper } from './flipper';
import { DEFAULT_PARAMS } from './params';

interface Ball {
  id: BallId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  spin: number;
  layer: number;
  /** Position at the start of the step, for crossing tests. */
  px: number;
  py: number;
  /** Index of the saucer holding the ball, or -1. */
  saucer: number;
  /** Index of the wire rail carrying the ball, or -1. */
  rail: number;
  railS: number;
  railV: number;
  /** A just-ejected ball must not fall back into the same saucer / rail. */
  noSaucer: number;
  noSaucerUntil: number;
  noRailUntil: number;
}

/** Physics world plus a few hooks for tests, tools and the debug overlay. */
export interface World extends PhysicsWorld {
  readonly built: BuiltTable;
  /** Put a free ball anywhere, e.g. for shot tests. */
  addBall(x: number, y: number, vx: number, vy: number, layer?: number): BallId;
  ballCount(): number;
}

export interface WorldOptions {
  params?: Partial<PhysicsParams>;
}

// Impact speeds (mm/s) below which a contact is treated as resting or not worth an event.
const REST_SPEED = 60;
const SOUND_SPEED = 250;
const TARGET_SPEED = 120;
// Bumpers fire on a light touch so a ball cannot come to rest against one.
const BUMPER_SPEED = 40;
const SPIN_DECAY = 1.5;
const SPINNER_GAIN = 0.02;
const SPINNER_MAX = 80;
const RAIL_DAMPING = 0.3;
const RAIL_MIN_SPEED = 120;
const GATE_DAMPING = 0.3;

const HIT_KIND: Record<MaterialId, HitKind> = {
  steel: 'metal',
  wood: 'wall',
  plastic: 'wall',
  rubber: 'rubber',
  flipperRubber: 'rubber',
};

/** Segment index and local data of a height path at arc length s. */
function pathAt(
  p: HeightPath,
  s: number,
  out: { x: number; y: number; h: number; tx: number; ty: number; slope: number },
): void {
  let i = 0;
  while (i + 2 < p.ls.length && (p.ls[i + 1] as number) < s) i++;
  const l0 = p.ls[i] as number;
  const l1 = p.ls[i + 1] as number;
  const len = l1 - l0 || 1;
  const f = Math.min(1, Math.max(0, (s - l0) / len));
  const x0 = p.xs[i] as number;
  const y0 = p.ys[i] as number;
  const x1 = p.xs[i + 1] as number;
  const y1 = p.ys[i + 1] as number;
  const h0 = p.hs[i] as number;
  const h1 = p.hs[i + 1] as number;
  out.x = x0 + (x1 - x0) * f;
  out.y = y0 + (y1 - y0) * f;
  out.h = h0 + (h1 - h0) * f;
  out.tx = (x1 - x0) / len;
  out.ty = (y1 - y0) / len;
  out.slope = (h1 - h0) / len;
}

export function createWorld(def: TableDef, opts: WorldOptions = {}): World {
  const params: PhysicsParams = {
    ...DEFAULT_PARAMS,
    ...opts.params,
    surfaces: { ...DEFAULT_PARAMS.surfaces, ...opts.params?.surfaces },
  };
  const built = buildTable(def, params.ballRadius);
  const flippers = built.flippers.map(createFlipper);
  const flipperById = new Map<ElementId, Flipper>(flippers.map((f) => [f.id, f]));

  const balls: Ball[] = [];
  let events: PhysEvent[] = [];
  let step = 0;
  let nextBallId = 1;
  let powered = true;
  let charging = false;
  let charge = 0;

  const zoneBalls = built.zones.map(() => new Set<BallId>());
  const spinners = built.spinners.map(() => ({ angle: 0, omega: 0, acc: 0 }));
  const gateOpen = built.gates.map((g) => g.open === true);
  const kickArmed = built.kickbacks.map(() => false);
  const saucerBall: (Ball | null)[] = built.saucers.map(() => null);
  const contact = newContact();
  const pt = { x: 0, y: 0, h: 0, tx: 0, ty: 0, slope: 0 };

  const emitSwitch = (id: SwitchId, closed: boolean, ball: BallId): void => {
    events.push({ type: 'switch', step, id, closed, ball });
  };
  const pulse = (id: SwitchId, ball: BallId): void => {
    emitSwitch(id, true, ball);
    emitSwitch(id, false, ball);
  };
  const emitHit = (element: ElementId | null, kind: HitKind, speed: number, b: Ball): void => {
    events.push({ type: 'hit', step, element, kind, speed, x: b.x, y: b.y });
  };

  function addBall(x: number, y: number, vx: number, vy: number, layer = 0): BallId {
    const id = nextBallId++;
    balls.push({
      id,
      x,
      y,
      z: 0,
      vx,
      vy,
      spin: 0,
      layer,
      px: x,
      py: y,
      saucer: -1,
      rail: -1,
      railS: 0,
      railV: 0,
      noSaucer: -1,
      noSaucerUntil: 0,
      noRailUntil: 0,
    });
    return id;
  }

  function removeBall(b: Ball): void {
    const i = balls.indexOf(b);
    if (i >= 0) balls.splice(i, 1);
    if (b.saucer >= 0) {
      const s = built.saucers[b.saucer];
      saucerBall[b.saucer] = null;
      if (s) emitSwitch(s.switch, false, b.id);
    }
    built.zones.forEach((z, zi) => {
      const set = zoneBalls[zi];
      if (set?.delete(b.id) && set.size === 0) emitSwitch(z.sw, false, b.id);
    });
  }

  function launch(power: number): void {
    const p = Math.min(1, Math.max(0, power));
    const speed = params.plungerMinSpeed + (params.plungerMaxSpeed - params.plungerMinSpeed) * p;
    built.zones.forEach((z, zi) => {
      if (z.kind !== 'plunger') return;
      const pl = built.plungers[z.index];
      if (!pl) return;
      for (const b of balls) {
        if (!zoneBalls[zi]?.has(b.id) || b.saucer >= 0 || b.rail >= 0) continue;
        b.vx = Math.cos(pl.dirDeg * DEG) * speed;
        b.vy = Math.sin(pl.dirDeg * DEG) * speed;
        events.push({ type: 'launched', step, ball: b.id, speed });
      }
    });
  }

  function apply(cmd: PhysCommand): void {
    switch (cmd.type) {
      case 'flipper': {
        const f = flipperById.get(cmd.id);
        if (!f) break;
        const on = cmd.on && powered;
        if (on !== f.on) events.push({ type: 'flipperMoved', step, id: f.id, phase: on ? 'up' : 'down' });
        f.on = on;
        break;
      }
      case 'plungerCharge':
        if (cmd.on) {
          charging = true;
        } else if (charging) {
          charging = false;
          launch(charge);
          charge = 0;
        }
        break;
      case 'launch':
        launch(cmd.power);
        break;
      case 'nudge':
        for (const b of balls) {
          if (b.saucer >= 0 || b.rail >= 0) continue;
          b.vx += cmd.dx;
          b.vy += cmd.dy;
        }
        break;
      case 'spawnBall': {
        const s = built.spawns.get(cmd.at);
        if (s) addBall(s.x, s.y, 0, 0, s.layer);
        break;
      }
      case 'removeBall': {
        const b = balls.find((x) => x.id === cmd.ball);
        if (b) removeBall(b);
        break;
      }
      case 'kick': {
        const i = built.saucers.findIndex((s) => s.id === cmd.device);
        const s = built.saucers[i];
        const b = saucerBall[i];
        if (!s || !b) break;
        const speed = cmd.speed ?? s.ejectSpeed;
        b.vx = Math.cos(s.ejectDeg * DEG) * speed;
        b.vy = Math.sin(s.ejectDeg * DEG) * speed;
        b.saucer = -1;
        b.noSaucer = i;
        b.noSaucerUntil = step + STEP_HZ * 0.4;
        saucerBall[i] = null;
        emitSwitch(s.switch, false, b.id);
        break;
      }
      case 'setDropTarget': {
        const d = built.drops.find((x) => x.id === cmd.id);
        if (!d || d.collider.active === cmd.up) break;
        d.collider.active = cmd.up;
        emitSwitch(d.sw, !cmd.up, 0);
        break;
      }
      case 'setGate': {
        const i = built.gates.findIndex((g) => g.id === cmd.id);
        if (i >= 0) gateOpen[i] = cmd.open;
        break;
      }
      case 'setKickback': {
        const i = built.kickbacks.findIndex((k) => k.id === cmd.id);
        if (i >= 0) kickArmed[i] = cmd.armed;
        break;
      }
      case 'setPower':
        powered = cmd.on;
        if (!powered) {
          for (const f of flippers) {
            if (f.on) events.push({ type: 'flipperMoved', step, id: f.id, phase: 'down' });
            f.on = false;
          }
        }
        break;
    }
  }

  /** Push the ball out of a static surface and bounce it. Returns the impact speed. */
  function resolve(b: Ball, material: MaterialId): number {
    const { nx, ny } = contact;
    b.x += nx * contact.depth;
    b.y += ny * contact.depth;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return 0;
    const surf = params.surfaces[material];
    const vnIn = -vn;
    const e = vnIn < REST_SPEED ? 0 : surf.restitution / (1 + (params.restitutionFalloff * vnIn) / 1000);
    const jn = (1 + e) * vnIn;
    b.vx += jn * nx;
    b.vy += jn * ny;
    // Coulomb friction coupled to the spin about z (a solid sphere sticks at 2/7 of the slip).
    const tx = -ny;
    const ty = nx;
    const slip = b.vx * tx + b.vy * ty - params.ballRadius * b.spin;
    const maxJt = surf.friction * jn;
    let jt = (-2 / 7) * slip;
    if (jt > maxJt) jt = maxJt;
    else if (jt < -maxJt) jt = -maxJt;
    b.vx += jt * tx;
    b.vy += jt * ty;
    b.spin -= (2.5 * jt) / params.ballRadius;
    return vnIn;
  }

  function collideStatics(b: Ball): void {
    const list = built.grids[b.layer]?.query(b.x, b.y);
    if (!list) return;
    // Repeat the pass: in a wedge, leaving one surface can push the ball into the other.
    for (let pass = 0; pass < 4; pass++) {
      let touched = false;
      for (const c of list) {
        if (!c.active || !collideShape(c.shape, b.x, b.y, params.ballRadius, contact)) continue;
        // Drop targets only block from the front, so a ball behind the bank can always get out.
        if (c.role === 'drop' && contact.nx * c.nx + contact.ny * c.ny < 0) continue;
        touched = true;
        const facing = contact.nx * c.nx + contact.ny * c.ny;
        const vnIn = resolve(b, c.material);
        if (vnIn > 0) deviceHit(b, c, vnIn, facing);
      }
      if (!touched) break;
    }
  }

  function deviceHit(b: Ball, c: Collider, vnIn: number, facing: number): void {
    switch (c.role) {
      case 'plain':
        if (vnIn > SOUND_SPEED) emitHit(c.element, HIT_KIND[c.material], vnIn, b);
        break;
      case 'bumper': {
        const d = built.bumpers[c.index];
        if (!d || !powered || vnIn < BUMPER_SPEED) break;
        // Replace the outgoing normal speed by the kick so weak hits still fly off.
        const out = b.vx * contact.nx + b.vy * contact.ny;
        const add = Math.max(0, params.bumperKick - out);
        b.vx += contact.nx * add;
        b.vy += contact.ny * add;
        pulse(d.sw, b.id);
        emitHit(d.id, 'bumper', vnIn, b);
        break;
      }
      case 'sling': {
        const d = built.slings[c.index];
        if (!d || !powered || vnIn < params.slingThreshold || facing < 0.7) {
          if (vnIn > SOUND_SPEED) emitHit(c.element, 'rubber', vnIn, b);
          break;
        }
        b.vx += c.nx * params.slingKick;
        b.vy += c.ny * params.slingKick;
        pulse(d.sw, b.id);
        emitHit(d.id, 'sling', vnIn, b);
        break;
      }
      case 'standup': {
        const d = built.standups[c.index];
        if (!d || vnIn < TARGET_SPEED || facing < 0.3) break;
        pulse(d.sw, b.id);
        emitHit(d.id, 'standup', vnIn, b);
        break;
      }
      case 'drop': {
        const d = built.drops[c.index];
        if (!d || vnIn < TARGET_SPEED || facing < 0.3) break;
        c.active = false;
        emitSwitch(d.sw, true, b.id);
        emitHit(d.id, 'drop', vnIn, b);
        break;
      }
    }
  }

  function collideGates(b: Ball): void {
    built.gates.forEach((g, i) => {
      if (gateOpen[i] || (g.layer ?? 0) !== b.layer) return;
      const [ax, ay] = g.a;
      const [bx, by] = g.b;
      // Left-hand normal of a->b is the pass direction.
      let nx = -(by - ay);
      let ny = bx - ax;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const side = (b.x - ax) * nx + (b.y - ay) * ny;
      // Only a ball that has passed and is coming back is blocked.
      if (side <= 0 || b.vx * nx + b.vy * ny >= 0) return;
      if (!circleVsSegment(b.x, b.y, params.ballRadius, ax, ay, bx, by, contact)) return;
      const vnIn = resolve(b, 'steel');
      if (vnIn <= 0) return;
      // A swinging wire gate soaks up most of the energy instead of bouncing the ball back.
      if (vnIn > 200) {
        b.vx *= GATE_DAMPING;
        b.vy *= GATE_DAMPING;
      }
      if (vnIn > SOUND_SPEED) emitHit(g.id, 'metal', vnIn, b);
    });
  }

  function updateZones(b: Ball): void {
    built.zones.forEach((z, zi) => {
      const set = zoneBalls[zi];
      if (!set) return;
      const dx = b.x - z.x;
      const dy = b.y - z.y;
      const inside = z.layer === b.layer && dx * dx + dy * dy < z.r * z.r;
      if (inside === set.has(b.id)) return;
      if (inside) {
        set.add(b.id);
        if (set.size === 1) emitSwitch(z.sw, true, b.id);
        const k = built.kickbacks[z.index];
        if (z.kind === 'kickback' && k && kickArmed[z.index] && powered) {
          b.vx = Math.cos(k.dirDeg * DEG) * k.speed;
          b.vy = Math.sin(k.dirDeg * DEG) * k.speed;
          emitHit(k.id, 'kickback', k.speed, b);
        }
      } else {
        set.delete(b.id);
        if (set.size === 0) emitSwitch(z.sw, false, b.id);
      }
    });
  }

  /** Crossing devices: spinners, portals, drains. Returns false when the ball was removed. */
  function crossings(b: Ball): boolean {
    built.spinners.forEach((s, i) => {
      if ((s.layer ?? 0) !== b.layer) return;
      if (!segmentsCross(b.px, b.py, b.x, b.y, s.a[0], s.a[1], s.b[0], s.b[1])) return;
      const st = spinners[i];
      if (!st) return;
      const nx = -(s.b[1] - s.a[1]);
      const ny = s.b[0] - s.a[0];
      const vn = (b.vx * nx + b.vy * ny) / (Math.hypot(nx, ny) || 1);
      st.omega = Math.max(-SPINNER_MAX, Math.min(SPINNER_MAX, st.omega + vn * SPINNER_GAIN));
      b.vx *= 0.97;
      b.vy *= 0.97;
    });
    for (const p of built.portals) {
      if (p.from !== b.layer) continue;
      if (!segmentsCross(b.px, b.py, b.x, b.y, p.a[0], p.a[1], p.b[0], p.b[1])) continue;
      const nx = -(p.b[1] - p.a[1]);
      const ny = p.b[0] - p.a[0];
      if (b.vx * nx + b.vy * ny <= 0) continue;
      events.push({ type: 'layer', step, ball: b.id, from: b.layer, to: p.to });
      b.layer = p.to;
      if (p.to === 0) b.z = 0;
      break;
    }
    for (const d of built.drains) {
      if ((d.layer ?? 0) !== b.layer) continue;
      if (segmentsCross(b.px, b.py, b.x, b.y, d.a[0], d.a[1], d.b[0], d.b[1])) {
        removeBall(b);
        events.push({ type: 'drained', step, ball: b.id });
        return false;
      }
    }
    // Safety net: a ball that somehow left the table counts as drained instead of being lost.
    if (b.x < -60 || b.y < -60 || b.x > def.width + 60 || b.y > def.height + 60) {
      removeBall(b);
      events.push({ type: 'drained', step, ball: b.id });
      return false;
    }
    return true;
  }

  function captures(b: Ball): void {
    built.saucers.forEach((s, i) => {
      if (b.saucer >= 0 || saucerBall[i] || (s.layer ?? 0) !== b.layer) return;
      if (b.noSaucer === i && step < b.noSaucerUntil) return;
      const dx = b.x - s.center[0];
      const dy = b.y - s.center[1];
      if (dx * dx + dy * dy > s.radius * s.radius) return;
      if (b.vx * b.vx + b.vy * b.vy > s.maxCaptureSpeed * s.maxCaptureSpeed) return;
      b.x = s.center[0];
      b.y = s.center[1];
      b.vx = 0;
      b.vy = 0;
      b.spin = 0;
      b.saucer = i;
      saucerBall[i] = b;
      events.push({ type: 'captured', step, device: s.id, ball: b.id });
      emitSwitch(s.switch, true, b.id);
    });
    if (b.saucer >= 0 || step < b.noRailUntil) return;
    built.rails.forEach((r, i) => {
      if (b.rail >= 0 || r.layer !== b.layer) return;
      const dx = b.x - (r.path.xs[0] as number);
      const dy = b.y - (r.path.ys[0] as number);
      if (dx * dx + dy * dy > r.captureRadius * r.captureRadius) return;
      pathAt(r.path, 0, pt);
      const along = b.vx * pt.tx + b.vy * pt.ty;
      if (along < 0) return;
      b.rail = i;
      b.railS = 0;
      b.railV = Math.max(RAIL_MIN_SPEED, along);
      b.spin = 0;
      if (r.sw) pulse(r.sw, b.id);
    });
  }

  function moveOnRail(b: Ball, r: BuiltRail): void {
    pathAt(r.path, b.railS, pt);
    b.railV += (-params.gravityFull * pt.slope - params.gravity * pt.ty) * DT;
    b.railV *= 1 - RAIL_DAMPING * DT;
    b.railS += b.railV * DT;
    const done = b.railS >= r.path.length;
    const back = b.railS < 0;
    pathAt(r.path, done ? r.path.length : back ? 0 : b.railS, pt);
    b.x = pt.x;
    b.y = pt.y;
    b.z = pt.h;
    b.vx = pt.tx * b.railV;
    b.vy = pt.ty * b.railV;
    if (!done && !back) return;
    b.rail = -1;
    b.noRailUntil = step + STEP_HZ * 0.5;
    if (done && r.exitLayer !== b.layer) {
      events.push({ type: 'layer', step, ball: b.id, from: b.layer, to: r.exitLayer });
      b.layer = r.exitLayer;
    }
    if (b.layer === 0) b.z = 0;
  }

  function integrate(b: Ball): void {
    b.px = b.x;
    b.py = b.y;
    let ax = 0;
    let ay = -params.gravity;
    if (b.layer > 0) {
      for (const r of built.ramps) {
        if (r.layer !== b.layer) continue;
        // Closest point on the centreline decides slope and height.
        let best = Number.POSITIVE_INFINITY;
        let bestS = 0;
        const p = r.path;
        for (let i = 0; i + 1 < p.xs.length; i++) {
          const x0 = p.xs[i] as number;
          const y0 = p.ys[i] as number;
          const dx = (p.xs[i + 1] as number) - x0;
          const dy = (p.ys[i + 1] as number) - y0;
          const len2 = dx * dx + dy * dy || 1;
          const f = Math.min(1, Math.max(0, ((b.x - x0) * dx + (b.y - y0) * dy) / len2));
          const d = Math.hypot(b.x - (x0 + dx * f), b.y - (y0 + dy * f));
          if (d < best) {
            best = d;
            bestS = (p.ls[i] as number) + Math.sqrt(len2) * f;
          }
        }
        if (best > r.halfWidth + params.ballRadius) continue;
        pathAt(p, bestS, pt);
        ax -= params.gravityFull * pt.slope * pt.tx;
        ay -= params.gravityFull * pt.slope * pt.ty;
        b.z = pt.h;
      }
    }
    b.vx += ax * DT;
    b.vy += ay * DT;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0) {
      // Viscous damping plus constant rolling resistance.
      let s = speed * (1 - params.linearDamping * DT) - params.rollingResistance * DT;
      if (s < 0) s = 0;
      if (s > params.maxSpeed) s = params.maxSpeed;
      b.vx *= s / speed;
      b.vy *= s / speed;
    }
    b.spin *= 1 - SPIN_DECAY * DT;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
  }

  function collideBalls(): void {
    const d = params.ballRadius * 2;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i] as Ball;
      if (a.saucer >= 0 || a.rail >= 0) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j] as Ball;
        if (b.saucer >= 0 || b.rail >= 0 || b.layer !== a.layer) continue;
        let nx = b.x - a.x;
        let ny = b.y - a.y;
        const dist = Math.hypot(nx, ny);
        if (dist >= d) continue;
        if (dist < 1e-9) {
          nx = 1;
          ny = 0;
        } else {
          nx /= dist;
          ny /= dist;
        }
        const push = (d - dist) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn >= 0) continue;
        const j2 = ((1 + params.ballBallRestitution) * -vn) / 2;
        a.vx -= nx * j2;
        a.vy -= ny * j2;
        b.vx += nx * j2;
        b.vy += ny * j2;
        if (-vn > SOUND_SPEED) emitHit(null, 'ball', -vn, a);
      }
    }
  }

  function updateSpinners(): void {
    built.spinners.forEach((s, i) => {
      const st = spinners[i];
      if (!st || st.omega === 0) return;
      const w = Math.abs(st.omega);
      st.angle += st.omega * DT;
      st.acc += w * DT;
      while (st.acc >= Math.PI) {
        st.acc -= Math.PI;
        events.push({ type: 'spinner', step, id: s.id, sw: s.switch });
      }
      const next = w - (5 + 0.8 * w) * DT;
      st.omega = next < 3 ? 0 : Math.sign(st.omega) * next;
    });
  }

  function stepWorld(cmds: readonly PhysCommand[]): void {
    for (const c of cmds) apply(c);
    if (charging) charge = Math.min(1, charge + DT / params.plungerChargeTime);
    for (const f of flippers) updateFlipper(f, params, DT);

    // Iterate over a copy: balls can be removed while stepping.
    for (const b of balls.slice()) {
      if (b.saucer >= 0) continue;
      if (b.rail >= 0) {
        const r = built.rails[b.rail];
        if (r) moveOnRail(b, r);
        continue;
      }
      integrate(b);
      collideStatics(b);
      collideGates(b);
      if (b.layer === 0) {
        for (const f of flippers) {
          const vnIn = collideFlipper(f, b, params);
          if (vnIn > SOUND_SPEED) emitHit(f.id, 'flipper', vnIn, b);
        }
      }
      if (!crossings(b)) continue;
      updateZones(b);
      captures(b);
    }
    collideBalls();
    updateSpinners();
    step++;
  }

  function snapshot(): WorldSnapshot {
    const drops: Record<string, boolean> = {};
    for (const d of built.drops) drops[d.id] = d.collider.active;
    const spin: Record<string, number> = {};
    built.spinners.forEach((s, i) => {
      spin[s.id] = spinners[i]?.angle ?? 0;
    });
    return {
      step,
      balls: balls.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        z: b.z,
        vx: b.vx,
        vy: b.vy,
        spin: b.spin,
        layer: b.layer,
        heldBy:
          b.saucer >= 0
            ? (built.saucers[b.saucer]?.id ?? null)
            : b.rail >= 0
              ? (built.rails[b.rail]?.id ?? null)
              : null,
      })),
      flippers: flippers.map((f) => ({ id: f.id, angle: f.angle, omega: f.omega })),
      drops,
      spinners: spin,
      plunger: charge,
    };
  }

  const hashBuf = new Float64Array(1);
  const hashBits = new Uint32Array(hashBuf.buffer);
  function hash(): number {
    let h = 0x811c9dc5;
    const mix = (v: number): void => {
      hashBuf[0] = v;
      h = Math.imul(h ^ (hashBits[0] as number), 0x01000193);
      h = Math.imul(h ^ (hashBits[1] as number), 0x01000193);
    };
    mix(step);
    for (const b of balls)
      for (const v of [b.id, b.x, b.y, b.vx, b.vy, b.spin, b.layer, b.saucer, b.rail, b.railS]) mix(v);
    for (const f of flippers) {
      mix(f.angle);
      mix(f.omega);
    }
    for (const s of spinners) mix(s.angle);
    for (const d of built.drops) mix(d.collider.active ? 1 : 0);
    return h >>> 0;
  }

  return {
    params,
    built,
    step: stepWorld,
    drainEvents: () => {
      const out = events;
      events = [];
      return out;
    },
    snapshot,
    hash,
    addBall,
    ballCount: () => balls.length,
  };
}
