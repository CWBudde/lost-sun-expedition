import {
  BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  CurvePath,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  LineCurve3,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEG } from '../core/units';
import type { Pt } from '../table/schema';

/**
 * Geometry helpers in the playfield-local frame: table (x, y) at height h above the playfield is
 * local (x, h, -y). Shapes are authored in table coordinates and extruded upward.
 */

export function local(x: number, y: number, h: number): Vector3 {
  return new Vector3(x, h, -y);
}

/** Rounded edges for `extrude`: radius in mm and the number of steps around each edge. */
export interface Bevel {
  r: number;
  segments: number;
}

/** Facets of a bevel meet at up to 90/segments degrees; outline corners sharper than this stay hard. */
const CREASE = 50 * DEG;

/**
 * Extrude a table-plane shape upward from `base` to `base + depth`. With `bevel`, the top and bottom
 * edges are rounded inside the same outline and height, so the footprint that physics and art use
 * stays exact. The radius is clamped to what the depth allows.
 */
export function extrude(
  shape: Shape,
  depth: number,
  base: number,
  curveSegments = 12,
  bevel?: Bevel,
): BufferGeometry {
  const r = bevel ? Math.min(bevel.r, depth * 0.45) : 0;
  if (!bevel || r <= 0) {
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
    g.rotateX(-Math.PI / 2);
    g.translate(0, base, 0);
    return g;
  }
  const g = new ExtrudeGeometry(shape, {
    depth: depth - 2 * r,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelOffset: -r,
    bevelSegments: bevel.segments,
    curveSegments,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, base + r, 0);
  // Smooth across the bevel facets, keep the corners of the outline and the cap edges of flat parts.
  const out = toCreasedNormals(g, CREASE);
  if (out !== g) g.dispose();
  return out;
}

/**
 * Upright cylinder from y = 0 to y = h whose top edge is rounded with radius `round` (a dome when
 * `round` equals `r`). The bottom stays open: these stand on a surface.
 */
export function roundedCylinder(
  r: number,
  h: number,
  round: number,
  // Thin posts need fewer sides to look round at table distance.
  radial = r < 4 ? 14 : r < 10 ? 20 : 28,
): BufferGeometry {
  const k = Math.min(round, r, h);
  const prof: Vector2[] = [new Vector2(r, 0), new Vector2(r, h - k)];
  const steps = 3;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    prof.push(new Vector2(r - k + k * Math.cos(a), h - k + k * Math.sin(a)));
  }
  prof.push(new Vector2(0, h));
  return new LatheGeometry(prof, radial);
}

/** Box in table coordinates (as `box` in cabinet.ts) with rounded top and bottom edges. */
export function roundedBox(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  h0: number,
  h1: number,
  r: number,
  segments = 3,
): BufferGeometry {
  const rect = polygonShape([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);
  const rr = Math.min(r, (x1 - x0) * 0.45, (y1 - y0) * 0.45);
  return extrude(rect, h1 - h0, h0, 1, { r: rr, segments });
}

/** Offset an open or closed polyline sideways by d (positive = left of the direction). */
export function offsetPolyline(pts: readonly Pt[], d: number, closed: boolean): Vector2[] {
  const n = pts.length;
  const out: Vector2[] = [];
  const dir = (i: number, j: number): Vector2 => {
    const a = pts[(i + n) % n] ?? [0, 0];
    const b = pts[(j + n) % n] ?? [0, 0];
    return new Vector2(b[0] - a[0], b[1] - a[1]).normalize();
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i] ?? [0, 0];
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    const t0 = hasPrev ? dir(i - 1, i) : dir(i, i + 1);
    const t1 = hasNext ? dir(i, i + 1) : t0;
    const nrm = new Vector2(-(t0.y + t1.y), t0.x + t1.x);
    if (nrm.lengthSq() < 1e-9) nrm.set(-t0.y, t0.x);
    nrm.normalize();
    // Miter length, capped so sharp corners do not spike.
    const cos = Math.max(0.35, nrm.dot(new Vector2(-t0.y, t0.x)));
    out.push(new Vector2(p[0] + (nrm.x * d) / cos, p[1] + (nrm.y * d) / cos));
  }
  return out;
}

/** Outline of a strip of the given thickness centred on a polyline. */
export function stripShape(pts: readonly Pt[], thickness: number, closed: boolean): Shape {
  const left = offsetPolyline(pts, thickness / 2, closed);
  const right = offsetPolyline(pts, -thickness / 2, closed);
  if (closed) {
    const shape = new Shape(left);
    shape.holes.push(new Path(right));
    return shape;
  }
  return new Shape([...left, ...right.reverse()]);
}

/** Arc sampled counter-clockwise from a0 to a1 (degrees), about every 4 degrees. */
export function arcPoints(center: Pt, r: number, a0: number, a1: number): Pt[] {
  const n = Math.max(2, Math.ceil((a1 - a0) / 4));
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (a0 + ((a1 - a0) * i) / n) * DEG;
    out.push([center[0] + r * Math.cos(a), center[1] + r * Math.sin(a)]);
  }
  return out;
}

export function polygonShape(pts: readonly Pt[]): Shape {
  return new Shape(pts.map((p) => new Vector2(p[0], p[1])));
}

/** Box-projected UVs in units of `scale` mm, so tiling textures keep a constant texel size. */
export function boxUV(g: BufferGeometry, scale = 1): BufferGeometry {
  const pos = g.getAttribute('position');
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const nrm = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u = x;
    let v = y;
    if (ay >= ax && ay >= az) v = z;
    else if (ax >= az) {
      u = y;
      v = z;
    }
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

/** Non-indexed copy with exactly position, normal and uv, so geometries can be merged. */
export function mergeable(g: BufferGeometry): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv'))
    out.setAttribute(
      'uv',
      new Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2),
    );
  for (const name of Object.keys(out.attributes))
    if (name !== 'position' && name !== 'normal' && name !== 'uv') out.deleteAttribute(name);
  out.clearGroups();
  return out;
}

/** Tube swept along a smooth curve through `pts`. */
export function smoothTube(pts: Vector3[], radius: number, radial = 8): BufferGeometry {
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const len = curve.getLength();
  return new TubeGeometry(curve, Math.max(8, Math.ceil(len / 8)), radius, radial, false);
}

/** Tube along straight segments through `pts` (wire forms with sharp corners). */
export function polyTube(pts: Vector3[], radius: number, radial = 8): BufferGeometry {
  const path = new CurvePath<Vector3>();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) path.add(new LineCurve3(a, b));
  }
  return new TubeGeometry(path, (pts.length - 1) * 4, radius, radial, false);
}

/** Unit left normal of the path at point i, in table coordinates. */
export function pathNormal(path: readonly Pt[], i: number): Vector2 {
  const a = path[Math.max(0, i - 1)] ?? [0, 0];
  const b = path[Math.min(path.length - 1, i + 1)] ?? [0, 0];
  const t = new Vector2(b[0] - a[0], b[1] - a[1]).normalize();
  return new Vector2(-t.y, t.x);
}

/**
 * Remap 0..1 UVs (as PlaneGeometry has) to the centred crop of an image of aspect `imageAspect`
 * that fills a face of aspect `faceAspect` without stretching. `cu`/`cv` move the crop centre.
 */
export function fitUV(
  g: BufferGeometry,
  faceAspect: number,
  imageAspect: number,
  cu = 0.5,
  cv = 0.5,
): BufferGeometry {
  const uv = g.getAttribute('uv');
  // The face is wider than the image: keep the full width and show a horizontal band, else the reverse.
  const ku = faceAspect >= imageAspect ? 1 : faceAspect / imageAspect;
  const kv = faceAspect >= imageAspect ? imageAspect / faceAspect : 1;
  const u0 = Math.min(1 - ku / 2, Math.max(ku / 2, cu));
  const v0 = Math.min(1 - kv / 2, Math.max(kv / 2, cv));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (uv.getX(i) - 0.5) * ku, v0 + (uv.getY(i) - 0.5) * kv);
  uv.needsUpdate = true;
  return g;
}
