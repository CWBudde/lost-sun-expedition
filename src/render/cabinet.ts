import { BoxGeometry, type BufferGeometry, Group, type Material, Mesh, PlaneGeometry, Shape } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TableDef } from '../table/schema';
import { boxUV, extrude, mergeable } from './geom';
import { GLASS_H, type MachineLayout, RAIL_W } from './layout';
import type { Materials } from './materials';

/** Wood texture repeat length in mm. */
export const WOOD_UV = 256;

/** Collects geometry per material, then merges each bucket into one mesh. */
export class Batcher {
  private readonly buckets = new Map<Material, { geoms: BufferGeometry[]; kinds: Set<string> }>();

  add(mat: Material, kind: string, g: BufferGeometry): void {
    let b = this.buckets.get(mat);
    if (!b) {
      b = { geoms: [], kinds: new Set() };
      this.buckets.set(mat, b);
    }
    const mg = mergeable(g);
    if (mg !== g) g.dispose();
    b.geoms.push(mg);
    b.kinds.add(kind);
  }

  flush(into: Group): void {
    for (const [mat, b] of this.buckets) {
      const merged = mergeGeometries(b.geoms, false);
      for (const g of b.geoms) g.dispose();
      const mesh = new Mesh(merged, mat);
      mesh.userData.kinds = [...b.kinds];
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = false;
      into.add(mesh);
    }
    this.buckets.clear();
  }
}

export function box(x0: number, x1: number, y0: number, y1: number, h0: number, h1: number): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, h1 - h0, y1 - y0);
  g.translate((x0 + x1) / 2, (h0 + h1) / 2, -(y0 + y1) / 2);
  return g;
}

export function buildCabinet(def: TableDef, m: Materials, b: Batcher, apronEnd: number): void {
  const W = def.width;
  const H = def.height;
  const top = GLASS_H + 6;
  const wood = (g: BufferGeometry): BufferGeometry => boxUV(g, WOOD_UV);
  b.add(m.wood, 'cabinet', wood(box(-RAIL_W, 0, -RAIL_W, H + RAIL_W, -30, top)));
  b.add(m.wood, 'cabinet', wood(box(W, W + RAIL_W, -RAIL_W, H + RAIL_W, -30, top)));
  b.add(m.wood, 'cabinet', wood(box(0, W, H, H + RAIL_W, -30, top)));
  b.add(m.wood, 'cabinet', wood(box(0, W, -RAIL_W, 0, -30, 34)));
  b.add(m.chrome, 'cabinet', box(-RAIL_W, W + RAIL_W, -RAIL_W + 4, -4, 34, 44));
  // Apron: a low panel over the drain area, leaving the shooter lane open.
  b.add(m.apron, 'cabinet', box(0, apronEnd, 0, 60, 0, 5));
}

export function buildLevel(def: TableDef, layout: MachineLayout, m: Materials): Group {
  const level = new Group();
  const W = def.width;
  const c = Math.cos(layout.incline);
  const s = Math.sin(layout.incline);
  const depth = def.height * c + RAIL_W;
  // Side profile of the lower cabinet follows the incline so it meets the rails everywhere.
  const prof = new Shape();
  prof.moveTo(-RAIL_W, -420);
  prof.lineTo(depth, -420);
  prof.lineTo(depth, (def.height + RAIL_W) * s - 30);
  prof.lineTo(-RAIL_W, -RAIL_W * s - 30);
  prof.closePath();
  const body = extrude(prof, W + 2 * RAIL_W, 0, 1);
  // extrude() lays the profile flat; undo that and stand it up along z instead.
  body.rotateX(Math.PI / 2);
  body.rotateY(Math.PI / 2);
  body.translate(-RAIL_W, 0, 0);
  boxUV(body, WOOD_UV);
  const bodyMesh = new Mesh(body, m.cabinet);
  bodyMesh.userData.kinds = ['cabinet'];
  level.add(bodyMesh);

  const bbDepth = 160;
  const bb = new BoxGeometry(layout.backboxW + 24, layout.backboxH, bbDepth);
  bb.translate(W / 2, layout.backboxBottom + layout.backboxH / 2, layout.backboxFront - bbDepth / 2);
  boxUV(bb, WOOD_UV);
  const neck = new BoxGeometry(W + 2 * RAIL_W, layout.backboxBottom + 420, bbDepth);
  neck.translate(W / 2, (layout.backboxBottom - 420) / 2, layout.backboxFront - bbDepth / 2 - 10);
  boxUV(neck, WOOD_UV);
  const bbMesh = new Mesh(mergeGeometries([mergeable(bb), mergeable(neck)]), m.cabinet);
  bbMesh.userData.kinds = ['backbox'];
  level.add(bbMesh);

  const d = layout.display;
  const bezel = new PlaneGeometry(d.w + 16, d.h + 16);
  bezel.translate(d.cx, d.cy, d.cz - 0.3);
  const bezelMesh = new Mesh(bezel, m.blackPlastic);
  bezelMesh.userData.kinds = ['backbox'];
  level.add(bezelMesh);
  const g = layout.backglass;
  const glassGeo = new PlaneGeometry(g.w, g.h);
  glassGeo.translate(g.cx, g.cy, g.cz);
  const bgMesh = new Mesh(glassGeo, m.backglass);
  bgMesh.userData.kinds = ['backbox'];
  level.add(bgMesh);
  return level;
}
