import type { ElementId, MaterialId, SpawnId, SwitchId } from '../core/ids';
import { DEG } from '../core/units';
import type {
  DrainDef,
  FlipperDef,
  GateDef,
  KickbackDef,
  PlungerDef,
  PortalDef,
  Pt,
  SaucerDef,
  SpinnerDef,
  TableDef,
} from '../table/schema';
import { type StaticShape, shapeBounds } from './colliders';
import { Grid } from './grid';

export type ColliderRole = 'plain' | 'bumper' | 'sling' | 'standup' | 'drop';

/** A static obstacle in the broadphase grid. Drop targets toggle `active`. */
export interface Collider {
  shape: StaticShape;
  layer: number;
  material: MaterialId;
  element: ElementId | null;
  role: ColliderRole;
  /** Index into the device list of its role. */
  index: number;
  active: boolean;
  /** Front-face normal for standups, drops and sling faces. */
  nx: number;
  ny: number;
}

export interface SwitchDevice {
  id: ElementId;
  sw: SwitchId;
}

/** Circular zone that closes a switch while a ball centre is inside. */
export interface Zone extends SwitchDevice {
  kind: 'rollover' | 'plunger' | 'kickback';
  x: number;
  y: number;
  r: number;
  layer: number;
  /** Index of the plunger/kickback this zone belongs to, or -1. */
  index: number;
}

/** Polyline with per-point heights, used by ramps and wire rails. */
export interface HeightPath {
  xs: number[];
  ys: number[];
  hs: number[];
  /** Cumulative length at each point. */
  ls: number[];
  length: number;
}

export interface BuiltRamp {
  id: ElementId;
  layer: number;
  path: HeightPath;
  halfWidth: number;
}

export interface BuiltRail {
  id: ElementId;
  layer: number;
  path: HeightPath;
  captureRadius: number;
  exitLayer: number;
  sw: SwitchId | null;
}

export interface BuiltTable {
  def: TableDef;
  colliders: Collider[];
  /** One broadphase grid per layer. */
  grids: Grid<Collider>[];
  flippers: FlipperDef[];
  bumpers: SwitchDevice[];
  slings: SwitchDevice[];
  standups: SwitchDevice[];
  drops: (SwitchDevice & { collider: Collider })[];
  zones: Zone[];
  spinners: SpinnerDef[];
  gates: GateDef[];
  saucers: SaucerDef[];
  drains: DrainDef[];
  plungers: PlungerDef[];
  kickbacks: KickbackDef[];
  portals: PortalDef[];
  ramps: BuiltRamp[];
  rails: BuiltRail[];
  spawns: Map<SpawnId, { x: number; y: number; layer: number }>;
}

function heightPath(pts: readonly Pt[], heights: readonly number[], id: string): HeightPath {
  if (pts.length < 2 || pts.length !== heights.length) throw new Error(`${id}: path and heights must match`);
  const xs: number[] = [];
  const ys: number[] = [];
  const ls: number[] = [];
  let length = 0;
  pts.forEach((p, i) => {
    const prev = pts[i - 1];
    if (prev) length += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    xs.push(p[0]);
    ys.push(p[1]);
    ls.push(length);
  });
  return { xs, ys, hs: [...heights], ls, length };
}

/** Turn a table definition into colliders, devices and broadphase grids. */
export function buildTable(def: TableDef, ballRadius: number): BuiltTable {
  const t: BuiltTable = {
    def,
    colliders: [],
    grids: [],
    flippers: [],
    bumpers: [],
    slings: [],
    standups: [],
    drops: [],
    zones: [],
    spinners: [],
    gates: [],
    saucers: [],
    drains: [],
    plungers: [],
    kickbacks: [],
    portals: [],
    ramps: [],
    rails: [],
    spawns: new Map(),
  };
  let maxLayer = 0;

  const add = (
    shape: StaticShape,
    layer: number,
    material: MaterialId,
    element: ElementId,
    role: ColliderRole = 'plain',
    index = -1,
    nx = 0,
    ny = 0,
  ): Collider => {
    const c: Collider = { shape, layer, material, element, role, index, active: true, nx, ny };
    t.colliders.push(c);
    maxLayer = Math.max(maxLayer, layer);
    return c;
  };
  const seg = (a: Pt, b: Pt): StaticShape => ({ type: 'seg', ax: a[0], ay: a[1], bx: b[0], by: b[1] });
  /** Segment of `width` centred on `c`, perpendicular to the direction `normalDeg`. */
  const face = (c: Pt, width: number, normalDeg: number): { shape: StaticShape; nx: number; ny: number } => {
    const nx = Math.cos(normalDeg * DEG);
    const ny = Math.sin(normalDeg * DEG);
    const hx = (-ny * width) / 2;
    const hy = (nx * width) / 2;
    return { shape: seg([c[0] - hx, c[1] - hy], [c[0] + hx, c[1] + hy]), nx, ny };
  };

  for (const e of def.elements) {
    const layer = e.layer ?? 0;
    maxLayer = Math.max(maxLayer, layer);
    switch (e.kind) {
      case 'wall': {
        const n = e.pts.length;
        for (let i = 0; i + 1 < n; i++) add(seg(e.pts[i] as Pt, e.pts[i + 1] as Pt), layer, e.material, e.id);
        if (e.closed && n > 2) add(seg(e.pts[n - 1] as Pt, e.pts[0] as Pt), layer, e.material, e.id);
        break;
      }
      case 'arc':
        add(
          { type: 'arc', cx: e.center[0], cy: e.center[1], r: e.radius, a0: e.a0 * DEG, a1: e.a1 * DEG },
          layer,
          e.material,
          e.id,
        );
        break;
      case 'post':
        add({ type: 'circle', cx: e.center[0], cy: e.center[1], r: e.radius }, layer, e.material, e.id);
        break;
      case 'flipper':
        t.flippers.push(e);
        break;
      case 'bumper':
        add(
          { type: 'circle', cx: e.center[0], cy: e.center[1], r: e.radius },
          layer,
          'rubber',
          e.id,
          'bumper',
          t.bumpers.length,
        );
        t.bumpers.push({ id: e.id, sw: e.switch });
        break;
      case 'sling': {
        // Kicking-face normal: left normal of a->b, flipped to point away from c.
        let nx = -(e.b[1] - e.a[1]);
        let ny = e.b[0] - e.a[0];
        const len = Math.hypot(nx, ny) || 1;
        nx /= len;
        ny /= len;
        if (nx * (e.c[0] - e.a[0]) + ny * (e.c[1] - e.a[1]) > 0) {
          nx = -nx;
          ny = -ny;
        }
        add(seg(e.a, e.b), layer, 'rubber', e.id, 'sling', t.slings.length, nx, ny);
        add(seg(e.b, e.c), layer, 'rubber', e.id);
        add(seg(e.c, e.a), layer, 'rubber', e.id);
        t.slings.push({ id: e.id, sw: e.switch });
        break;
      }
      case 'standup': {
        const f = face(e.center, e.width, e.normalDeg);
        add(f.shape, layer, 'rubber', e.id, 'standup', t.standups.length, f.nx, f.ny);
        t.standups.push({ id: e.id, sw: e.switch });
        break;
      }
      case 'dropBank':
        for (const d of e.targets) {
          const f = face(d.center, e.width, e.normalDeg);
          const collider = add(f.shape, layer, 'plastic', d.id, 'drop', t.drops.length, f.nx, f.ny);
          t.drops.push({ id: d.id, sw: d.switch, collider });
        }
        break;
      case 'rollover':
        t.zones.push({
          kind: 'rollover',
          id: e.id,
          sw: e.switch,
          x: e.center[0],
          y: e.center[1],
          r: e.radius,
          layer,
          index: -1,
        });
        break;
      case 'plunger':
        t.zones.push({
          kind: 'plunger',
          id: e.id,
          sw: e.switch,
          x: e.rest[0],
          y: e.rest[1],
          r: e.radius,
          layer,
          index: t.plungers.length,
        });
        t.plungers.push(e);
        break;
      case 'kickback':
        t.zones.push({
          kind: 'kickback',
          id: e.id,
          sw: e.switch,
          x: e.center[0],
          y: e.center[1],
          r: e.radius,
          layer,
          index: t.kickbacks.length,
        });
        t.kickbacks.push(e);
        break;
      case 'spinner':
        t.spinners.push(e);
        break;
      case 'gate':
        t.gates.push(e);
        break;
      case 'saucer':
        t.saucers.push(e);
        break;
      case 'drain':
        t.drains.push(e);
        break;
      case 'portal':
        t.portals.push(e);
        maxLayer = Math.max(maxLayer, e.from, e.to);
        break;
      case 'rampSurface':
        t.ramps.push({
          id: e.id,
          layer: e.layer,
          path: heightPath(e.path, e.heights, e.id),
          halfWidth: e.halfWidth,
        });
        break;
      case 'wireRail':
        t.rails.push({
          id: e.id,
          layer: e.layer,
          path: heightPath(e.path, e.heights, e.id),
          captureRadius: e.captureRadius,
          exitLayer: e.exitLayer,
          sw: e.switch ?? null,
        });
        break;
      case 'insert':
      case 'plastic':
      case 'flasher':
        break;
    }
  }

  for (let l = 0; l <= maxLayer; l++) t.grids.push(new Grid<Collider>(def.width, def.height));
  for (const c of t.colliders) t.grids[c.layer]?.insert(c, shapeBounds(c.shape), ballRadius + 4);
  for (const s of def.spawns) t.spawns.set(s.id, { x: s.at[0], y: s.at[1], layer: s.layer ?? 0 });
  return t;
}
