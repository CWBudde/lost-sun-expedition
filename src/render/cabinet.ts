import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  type Material,
  Mesh,
  PlaneGeometry,
  Shape,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TableDef } from '../table/schema';
import { boxUV, extrude, fitUV, mergeable, roundedBox } from './geom';
import { GLASS_H, type MachineLayout, RAIL_W } from './layout';
import type { Materials } from './materials';

/** Wood texture repeat length in mm. */
export const WOOD_UV = 256;
/** Aspect (width / height) of the cabinet side and front art, 1536x1024. */
const CABINET_ART_ASPECT = 1.5;
/** Aspect of the apron strip art, 1536x440. */
const APRON_ART_ASPECT = 1536 / 440;
/** Gap between a decal plane and the face it sits on. */
const DECAL_GAP = 0.6;
/** Margin between the side art and the edges of the side panel. */
const SIDE_INSET = 8;
/** Bottom of the lower cabinet body, below the player end of the playfield. */
export const BODY_BOTTOM = -420;
/** Height of the apron box above the playfield. */
const APRON_H = 5;
/** Depth of the apron box from the player end. */
const APRON_D = 60;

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
      mesh.receiveShadow = !mat.transparent;
      into.add(mesh);
    }
    this.buckets.clear();
  }
}

/** Adds the rails and apron to `b`; returns the apron art decal (playfield-local). */
export function buildCabinet(def: TableDef, m: Materials, b: Batcher, apronEnd: number): Mesh {
  const W = def.width;
  const H = def.height;
  const top = GLASS_H + 6;
  const wood = (g: BufferGeometry): BufferGeometry => boxUV(g, WOOD_UV);
  // Side rails and back rail have softly rounded top edges, like routed and lacquered wood.
  b.add(m.wood, 'cabinet', wood(roundedBox(-RAIL_W, 0, -RAIL_W, H + RAIL_W, -30, top, 6)));
  b.add(m.wood, 'cabinet', wood(roundedBox(W, W + RAIL_W, -RAIL_W, H + RAIL_W, -30, top, 6)));
  b.add(m.wood, 'cabinet', wood(roundedBox(0, W, H, H + RAIL_W, -30, top, 6)));
  b.add(m.wood, 'cabinet', wood(roundedBox(0, W, -RAIL_W, 0, -30, 34, 4)));
  // The lockdown bar is a rounded steel bar, not a slab.
  b.add(m.lockdown, 'cabinet', roundedBox(-RAIL_W, W + RAIL_W, -RAIL_W + 4, -4, 34, 44, 4.5, 5));
  // Apron: a low panel over the drain area, leaving the shooter lane open.
  b.add(m.apron, 'cabinet', roundedBox(0, apronEnd, 0, APRON_D, 0, APRON_H, 1.5, 2));
  // The strip is wider than the apron is deep, so only its central band shows.
  const art = new PlaneGeometry(apronEnd, APRON_D);
  fitUV(art, apronEnd / APRON_D, APRON_ART_ASPECT);
  art.rotateX(-Math.PI / 2);
  art.translate(apronEnd / 2, APRON_H + DECAL_GAP / 2, -APRON_D / 2);
  const apronArt = new Mesh(art, m.apronArt);
  apronArt.userData.kinds = ['cabinet'];
  return apronArt;
}

/**
 * Decal on one side face of the lower body, which is a wedge: its top edge rises from `yTopFront`
 * at z = `zFront` to `yTopBack` at z = `zBack`. The art keeps its aspect at the full height of the
 * back end and runs toward the player; the sloping top trims the sky at its front edge. The same
 * UVs on both sides read mirrored on the right, so the biplane flies toward the player on each.
 */
function sideDecal(
  x: number,
  outward: 1 | -1,
  zFront: number,
  zBack: number,
  yTopFront: number,
  yTopBack: number,
): BufferGeometry {
  const len = zFront - zBack;
  const yb = BODY_BOTTOM + SIDE_INSET;
  const h = yTopBack - SIDE_INSET - yb;
  const w = Math.min(h * CABINET_ART_ASPECT, len - 2 * SIDE_INSET);
  const z0 = zBack + SIDE_INSET;
  const z1 = z0 + w;
  const topAt = (z: number): number => yTopFront + ((yTopBack - yTopFront) * (zFront - z)) / len - SIDE_INSET;
  const corners: Array<[number, number]> = [
    [z0, yb],
    [z1, yb],
    [z1, topAt(z1)],
    [z0, topAt(z0)],
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  for (const [z, y] of corners) {
    pos.push(x, y, z);
    uv.push((z - z0) / w, (y - yb) / h);
    nrm.push(outward, 0, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  // Counter-clockwise as seen from outside: +z is to the viewer's right on the left side only.
  g.setIndex(outward < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  return g;
}

export function buildLevel(def: TableDef, layout: MachineLayout, m: Materials): Group {
  const level = new Group();
  const W = def.width;
  const c = Math.cos(layout.incline);
  const s = Math.sin(layout.incline);
  const depth = def.height * c + RAIL_W;
  // Side profile of the lower cabinet follows the incline so it meets the rails everywhere.
  const yTopFront = -RAIL_W * s - 30;
  const yTopBack = (def.height + RAIL_W) * s - 30;
  const prof = new Shape();
  prof.moveTo(-RAIL_W, BODY_BOTTOM);
  prof.lineTo(depth, BODY_BOTTOM);
  prof.lineTo(depth, yTopBack);
  prof.lineTo(-RAIL_W, yTopFront);
  prof.closePath();
  const body = extrude(prof, W + 2 * RAIL_W, 0, 1, { r: 5, segments: 3 });
  // extrude() lays the profile flat; undo that and stand it up along z instead.
  body.rotateX(Math.PI / 2);
  body.rotateY(Math.PI / 2);
  body.translate(-RAIL_W, 0, 0);
  boxUV(body, WOOD_UV);
  const bodyMesh = new Mesh(body, m.cabinet);
  bodyMesh.userData.kinds = ['cabinet'];
  level.add(bodyMesh);

  // Profile x runs toward the back, so the body spans world z from RAIL_W (front) to -depth.
  const sides = mergeGeometries([
    sideDecal(-RAIL_W - DECAL_GAP, -1, RAIL_W, -depth, yTopFront, yTopBack),
    sideDecal(W + RAIL_W + DECAL_GAP, 1, RAIL_W, -depth, yTopFront, yTopBack),
  ]);
  const sideMesh = new Mesh(sides, m.cabinetSide);
  sideMesh.userData.kinds = ['cabinet'];
  level.add(sideMesh);
  const frontW = W + 2 * RAIL_W;
  const frontH = yTopFront - BODY_BOTTOM;
  const front = fitUV(new PlaneGeometry(frontW, frontH), frontW / frontH, CABINET_ART_ASPECT);
  front.translate(W / 2, (yTopFront + BODY_BOTTOM) / 2, RAIL_W + DECAL_GAP);
  const frontMesh = new Mesh(front, m.cabinetFront);
  frontMesh.userData.kinds = ['cabinet'];
  level.add(frontMesh);

  const bbDepth = 160;
  const bbW = layout.backboxW + 24;
  // Table y = -world z, so the box spans y from -front to -front + depth.
  const bbY0 = -layout.backboxFront;
  const bb = roundedBox(
    W / 2 - bbW / 2,
    W / 2 + bbW / 2,
    bbY0,
    bbY0 + bbDepth,
    layout.backboxBottom,
    layout.backboxBottom + layout.backboxH,
    8,
  );
  boxUV(bb, WOOD_UV);
  const neckW = W + 2 * RAIL_W;
  const neck = roundedBox(
    W / 2 - neckW / 2,
    W / 2 + neckW / 2,
    bbY0 + 10,
    bbY0 + 10 + bbDepth,
    -420,
    layout.backboxBottom,
    6,
  );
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
  const l = layout.logo;
  const logoGeo = new PlaneGeometry(l.w, l.h);
  logoGeo.translate(l.cx, l.cy, l.cz);
  const logoMesh = new Mesh(logoGeo, m.logo);
  logoMesh.userData.kinds = ['backbox'];
  level.add(logoMesh);
  return level;
}
