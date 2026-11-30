import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  TorusGeometry,
  type Vector3,
} from 'three';
import type { MaterialId } from '../core/ids';
import { DEG } from '../core/units';
import type { ElementDef, Pt, TableDef } from '../table/schema';
import { Batcher, buildCabinet, buildLevel, WOOD_UV } from './cabinet';
import {
  arcPoints,
  boxUV,
  extrude,
  local,
  pathNormal,
  polygonShape,
  polyTube,
  smoothTube,
  stripShape,
} from './geom';
import { BALL_R, GLASS_H, type MachineLayout } from './layout';
import type { Materials } from './materials';

/** Height of elements on ramp layers, so raised guides read as ramps. */
const RAISED_H = 55;

export interface StaticScene {
  /** Children of the inclined playfield group. */
  table: Group;
  /** Level parts: cabinet body and backbox. */
  level: Group;
  glass: Mesh;
  playfield: Mesh;
}

function cylinder(r: number, h: number, x: number, y: number, base: number, seg = 16): BufferGeometry {
  const g = new CylinderGeometry(r, r, h, seg);
  g.translate(x, base + h / 2, -y);
  return g;
}

/** Flat torus (ring) around a vertical axis. */
function ring(r: number, tube: number, x: number, y: number, h: number): BufferGeometry {
  const g = new TorusGeometry(r, tube, 8, 28);
  g.rotateX(Math.PI / 2);
  g.translate(x, h, -y);
  return g;
}

/** Flat disc lying on the playfield. */
function disc(r: number, x: number, y: number, h: number): BufferGeometry {
  const g = new CircleGeometry(r, 28);
  g.rotateX(-Math.PI / 2);
  g.translate(x, h, -y);
  return g;
}

/** Flat rectangle on the playfield, rotated by `deg` about the vertical axis. */
function flatRect(w: number, l: number, x: number, y: number, h: number, deg: number): BufferGeometry {
  const g = new PlaneGeometry(w, l);
  g.rotateX(-Math.PI / 2);
  g.rotateY(deg * DEG);
  g.translate(x, h, -y);
  return g;
}

function addWall(
  b: Batcher,
  m: Materials,
  kind: string,
  pts: readonly Pt[],
  closed: boolean,
  material: MaterialId,
  layer: number,
  height: number | undefined,
): void {
  if (layer >= 1) {
    b.add(m.rampPlastic, kind, extrude(stripShape(pts, 3, closed), height ?? 25, RAISED_H));
    return;
  }
  switch (material) {
    case 'wood':
      b.add(m.wood, kind, boxUV(extrude(stripShape(pts, 5, closed), height ?? 25, 0), WOOD_UV));
      break;
    case 'rubber':
    case 'flipperRubber':
      b.add(m.rubber, kind, extrude(stripShape(pts, 5, closed), 12, 2));
      break;
    case 'plastic':
      b.add(m.plastic, kind, extrude(stripShape(pts, 3, closed), height ?? 25, 0));
      break;
    default:
      b.add(m.steel, kind, extrude(stripShape(pts, 3, closed), height ?? 25, 0));
  }
}

function addPost(b: Batcher, m: Materials, x: number, y: number, r: number, material: MaterialId): void {
  if (material === 'rubber' || material === 'flipperRubber') {
    b.add(m.whitePlastic, 'post', cylinder(Math.max(2.5, r - 5), 30, x, y, 0));
    b.add(m.chrome, 'post', cylinder(2.6, 2, x, y, 30, 10));
    b.add(m.rubber, 'post', ring(r - 2.5, 2.5, x, y, 13));
  } else if (material === 'steel') {
    b.add(m.steel, 'post', cylinder(r, 28, x, y, 0));
  } else {
    b.add(m.whitePlastic, 'post', cylinder(r, 28, x, y, 0));
  }
}

function addRamp(
  b: Batcher,
  m: Materials,
  path: readonly Pt[],
  heights: readonly number[],
  hw: number,
): void {
  const n = path.length;
  const surf: number[] = [];
  const idx: number[] = [];
  const left: Vector3[] = [];
  const right: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const p = path[i] ?? [0, 0];
    const h = heights[i] ?? 0;
    const nrm = pathNormal(path, i);
    left.push(local(p[0] + nrm.x * hw, p[1] + nrm.y * hw, h));
    right.push(local(p[0] - nrm.x * hw, p[1] - nrm.y * hw, h));
  }
  for (let i = 0; i < n; i++) {
    const l = left[i];
    const r = right[i];
    if (!l || !r) continue;
    surf.push(l.x, l.y, l.z, r.x, r.y, r.z);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new PlaneGeometry(1, 1);
  g.setAttribute('position', new Float32BufferAttribute(surf, 3));
  g.setIndex(idx);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  b.add(m.rampPlastic, 'rampSurface', g);
  for (const side of [left, right]) {
    const wall: number[] = [];
    const wi: number[] = [];
    side.forEach((v, i) => {
      wall.push(v.x, v.y, v.z, v.x, v.y + 16, v.z);
      if (i > 0) {
        const k = i * 2;
        wi.push(k - 2, k, k - 1, k - 1, k, k + 1);
      }
    });
    const w = new PlaneGeometry(1, 1);
    w.setAttribute('position', new Float32BufferAttribute(wall, 3));
    w.setIndex(wi);
    w.deleteAttribute('uv');
    w.deleteAttribute('normal');
    w.computeVertexNormals();
    b.add(m.rampPlastic, 'rampSurface', w);
  }
}

function addWireRail(b: Batcher, m: Materials, path: readonly Pt[], heights: readonly number[]): void {
  // Wires 20 mm apart; a 13.5 mm ball between them rests ~4.5 mm below the wire centres.
  const lift = BALL_R - Math.sqrt(BALL_R * BALL_R - 100);
  for (const s of [-10, 10]) {
    const pts = path.map((p, i) => {
      const nrm = pathNormal(path, i);
      return local(p[0] + nrm.x * s, p[1] + nrm.y * s, (heights[i] ?? 0) + lift);
    });
    b.add(m.chrome, 'wireRail', smoothTube(pts, 1.5));
  }
  path.forEach((p, i) => {
    const h = (heights[i] ?? 0) + lift;
    if (h > 8 && i % 2 === 0) b.add(m.steel, 'wireRail', cylinder(1.2, h, p[0], p[1], 0, 6));
  });
}

function addElement(b: Batcher, m: Materials, e: ElementDef): void {
  const layer = e.layer ?? 0;
  switch (e.kind) {
    case 'wall':
      addWall(b, m, e.kind, e.pts, e.closed ?? false, e.material, layer, e.height);
      break;
    case 'arc':
      addWall(b, m, e.kind, arcPoints(e.center, e.radius, e.a0, e.a1), false, e.material, layer, e.height);
      break;
    case 'post':
      addPost(b, m, e.center[0], e.center[1], e.radius, e.material);
      break;
    case 'sling': {
      const tri = [e.a, e.b, e.c];
      b.add(m.plastic, 'sling', extrude(polygonShape(tri), 3, 31));
      for (const p of tri) b.add(m.whitePlastic, 'sling', cylinder(4, 31, p[0], p[1], 0));
      b.add(m.rubberWhite, 'sling', extrude(stripShape(tri, 5, true), 12, 3));
      break;
    }
    case 'plastic':
      b.add(m.plastic, 'plastic', extrude(polygonShape(e.outline), 2.5, e.z));
      break;
    case 'rampSurface':
      addRamp(b, m, e.path, e.heights, e.halfWidth);
      break;
    case 'wireRail':
      addWireRail(b, m, e.path, e.heights);
      break;
    case 'saucer':
      b.add(m.hole, 'saucer', disc(e.radius, e.center[0], e.center[1], 0.15));
      b.add(m.steel, 'saucer', ring(e.radius + 1.5, 1.6, e.center[0], e.center[1], 0.3));
      break;
    case 'rollover': {
      const [x, y] = e.center;
      b.add(m.hole, 'rollover', flatRect(5, 2 * e.radius + 8, x, y, 0.15, 0));
      const g = new TorusGeometry(e.radius + 2, 0.8, 5, 14, Math.PI);
      g.rotateY(Math.PI / 2);
      g.scale(1, 0.5, 1);
      g.translate(x, -1, -y);
      b.add(m.chrome, 'rollover', g);
      break;
    }
    case 'gate': {
      const [ax, ay] = e.a;
      const [bx, by] = e.b;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      const top = 30;
      b.add(m.steel, 'gate', polyTube([local(ax, ay, top), local(bx, by, top)], 1.4));
      const i0: Pt = [ax + ux * 3, ay + uy * 3];
      const i1: Pt = [bx - ux * 3, by - uy * 3];
      b.add(
        m.chrome,
        'gate',
        polyTube(
          [
            local(i0[0], i0[1], top),
            local(i0[0], i0[1], 4),
            local(i1[0], i1[1], 4),
            local(i1[0], i1[1], top),
          ],
          0.8,
          5,
        ),
      );
      b.add(m.steel, 'gate', cylinder(2, top, ax, ay, 0, 8));
      b.add(m.steel, 'gate', cylinder(2, top, bx, by, 0, 8));
      break;
    }
    case 'kickback':
      b.add(m.hole, 'kickback', flatRect(12, 2 * e.radius, e.center[0], e.center[1], 0.15, 90 - e.dirDeg));
      b.add(m.steel, 'kickback', cylinder(4.5, 7, e.center[0], e.center[1], 0, 12));
      break;
    case 'plunger': {
      const d = e.dirDeg * DEG;
      const tip = BALL_R + 2;
      const cx = e.rest[0] - Math.cos(d) * (tip + 34);
      const cy = e.rest[1] - Math.sin(d) * (tip + 34);
      const g = new BoxGeometry(10, 16, 22);
      g.rotateY(Math.PI / 2 - d);
      g.translate(cx, 8, -cy);
      b.add(m.steel, 'plunger', g);
      break;
    }
    default:
      // Flippers, bumpers, targets, spinners and inserts are dynamic or lamp meshes;
      // drains and portals are invisible.
      break;
  }
}

export function buildStatic(def: TableDef, layout: MachineLayout, m: Materials): StaticScene {
  const table = new Group();
  const b = new Batcher();
  for (const e of def.elements) addElement(b, m, e);
  let apronEnd = def.width;
  for (const e of def.elements)
    if (e.kind === 'plunger') apronEnd = Math.min(apronEnd, e.rest[0] - e.radius - 2);
  const apronArt = buildCabinet(def, m, b, apronEnd);
  b.flush(table);
  table.add(apronArt);

  const pf = new PlaneGeometry(def.width, def.height);
  pf.rotateX(-Math.PI / 2);
  pf.translate(def.width / 2, 0, -def.height / 2);
  const playfield = new Mesh(pf, m.playfield);
  playfield.receiveShadow = true;
  playfield.userData.kinds = ['playfield'];
  table.add(playfield);

  const gl = new PlaneGeometry(def.width, def.height);
  gl.rotateX(-Math.PI / 2);
  gl.translate(def.width / 2, GLASS_H, -def.height / 2);
  const glass = new Mesh(gl, m.glass);
  glass.renderOrder = 10;
  glass.userData.kinds = ['glass'];
  table.add(glass);

  return { table, level: buildLevel(def, layout, m), glass, playfield };
}
