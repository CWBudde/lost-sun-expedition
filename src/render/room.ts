import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  PlaneGeometry,
  PointLight,
  Points,
  Sprite,
  type SpriteMaterial,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY_BOTTOM } from './cabinet';
import { mergeable } from './geom';
import { type MachineLayout, RAIL_W } from './layout';
import { type Materials, ROOM_FLOOR_UV, ROOM_WALL_UV } from './materials';

/** Floor height: a real playfield's front edge stands about 0.9 m above the floor. */
export const FLOOR_Y = -900;
const WALL_H = 3000;
/** Gap between the back of the backbox and the back wall. */
const BACK_GAP = 600;
/** Depth of the backbox box (see `buildLevel` in cabinet.ts). */
const BACKBOX_D = 160;
const PILLAR_W = 300;
const PEDESTAL_W = 200;
const PEDESTAL_H = 700;
const BOWL_H = 70;
const LEG_W = 50;
/** Two shallow steps of the dais the machine stands on. */
const DAIS_STEP = 70;
const DAIS_MARGIN = 260;
const EMBERS_PER_FIRE = 36;
/** Brazier light: warm, reaching the walls and floor near it but fading out before the playfield. */
const TORCH_COLOR = 0xff8a30;
const TORCH_INTENSITY = 3e5;
const TORCH_RANGE = 2600;

export interface RoomScene {
  group: Group;
  /** One light per brazier, for the flicker and for tests. */
  torches: PointLight[];
  /** Flicker the braziers; deterministic in `timeMs`. */
  update(timeMs: number): void;
  dispose(): void;
}

/**
 * Tiling UVs for the room: horizontal faces use (x, z) over the floor repeat, vertical faces run
 * along the wall horizontally and up from the floor, so the wall frieze stays at one height.
 */
function roomUV(g: BufferGeometry): BufferGeometry {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (Math.abs(nrm.getY(i)) > 0.5) {
      uv[i * 2] = x / ROOM_FLOOR_UV;
      uv[i * 2 + 1] = -z / ROOM_FLOOR_UV;
    } else {
      const along = Math.abs(nrm.getZ(i)) > Math.abs(nrm.getX(i)) ? x : -z;
      uv[i * 2] = along / ROOM_WALL_UV;
      uv[i * 2 + 1] = (y - FLOOR_Y) / ROOM_WALL_UV;
    }
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Bakes a pool of light into vertex colours: full brightness around the machine, falling off into
 * the dark toward the corners and up the walls. The key light is directional and would otherwise
 * light the whole room evenly.
 */
function shade(g: BufferGeometry, cx: number, cz: number, tint: Tint = PLAIN): BufferGeometry {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - cx;
    const dz = (pos.getZ(i) - cz) * 0.75;
    const d = Math.sqrt(dx * dx + dz * dz) / 1200;
    const up = Math.min(1, Math.max(0, (pos.getY(i) - FLOOR_Y - 900) / 2000));
    const s = (0.07 + 0.5 / (1 + d * d)) * (1 - 0.75 * up);
    col[i * 3] = s * tint[0];
    col[i * 3 + 1] = s * tint[1];
    col[i * 3 + 2] = s * tint[2];
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

/** Vertex-colour multiplier: tints pottery, darkens the recesses that no light reaches. */
type Tint = readonly [number, number, number];
const PLAIN: Tint = [1, 1, 1];
const RECESS: Tint = [0.25, 0.22, 0.2];
const TERRACOTTA: Tint = [1.25, 0.7, 0.5];

function stoneGeo(g: BufferGeometry, cx: number, cz: number, tint: Tint = PLAIN): BufferGeometry {
  return shade(roomUV(mergeable(g)), cx, cz, tint);
}

/** Deterministic pseudo-random in [0, 1), so the scatter and the embers are the same on every load. */
function rand(n: number): number {
  const s = Math.sin(n * 91.345 + 47.853) * 43758.5453;
  return s - Math.floor(s);
}

/** A stack of boxes, each narrower than the last: stepped bases and capitals. */
function steps(
  out: BufferGeometry[],
  x: number,
  y0: number,
  z: number,
  tiers: ReadonlyArray<readonly [number, number, number]>,
): number {
  let y = y0;
  for (const [w, d, h] of tiers) {
    out.push(boxAt(w, h, d, x, y, z));
    y += h;
  }
  return y;
}

/** A low-poly broken stone lying on the floor. */
function rubble(x: number, z: number, r: number, seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(r, 0);
  g.scale(1 + rand(seed) * 0.6, 0.45 + rand(seed + 1) * 0.3, 0.8 + rand(seed + 2) * 0.5);
  g.rotateY(rand(seed + 3) * Math.PI);
  g.translate(x, FLOOR_Y + r * 0.3, z);
  return g;
}

/** A plain offering jar, turned from a short profile; `h` is its height. */
function jar(x: number, z: number, h: number, y0 = FLOOR_Y): BufferGeometry {
  const prof = [
    [0, 0],
    [0.28, 0],
    [0.42, 0.25],
    [0.4, 0.55],
    [0.22, 0.82],
    [0.2, 0.92],
    [0.26, 1],
    [0.22, 1],
  ].map(([r = 0, y = 0]) => new Vector2(r * h, y * h));
  const g = new LatheGeometry(prof, 10);
  g.translate(x, y0, z);
  return g;
}

function boxAt(w: number, h: number, d: number, x: number, y0: number, z: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d);
  g.translate(x, y0 + h / 2, z);
  return g;
}

/** Sum of a few unrelated sines: an irregular flicker around 1 that never repeats visibly. */
export function flicker(timeMs: number, phase: number): number {
  return (
    1 +
    0.1 * Math.sin(timeMs * 0.0071 + phase) +
    0.07 * Math.sin(timeMs * 0.0173 + 2.3 * phase) +
    0.05 * Math.sin(timeMs * 0.0419 + 4.1 * phase)
  );
}

/** A sandstone temple chamber around the machine, lit by two braziers flanking the backbox. */
export function buildRoom(layout: MachineLayout, m: Materials): RoomScene {
  const group = new Group();
  const W = layout.width;
  const cx = W / 2;
  const bodyDepth = layout.height * Math.cos(layout.incline) + RAIL_W;
  const cz = -bodyDepth / 2;
  const backZ = layout.backboxFront - BACKBOX_D - BACK_GAP;
  const half = Math.max(1400, 2.8 * W);
  const frontZ = 2500;

  const floor = new PlaneGeometry(2 * half, frontZ - backZ, 48, 48);
  floor.rotateX(-Math.PI / 2);
  floor.translate(cx, FLOOR_Y, (frontZ + backZ) / 2);

  const stones: BufferGeometry[] = [];
  const back = new PlaneGeometry(2 * half, WALL_H, 32, 12);
  back.translate(cx, FLOOR_Y + WALL_H / 2, backZ);
  stones.push(back);
  for (const side of [-1, 1]) {
    const wall = new PlaneGeometry(frontZ - backZ, WALL_H, 32, 12);
    wall.rotateY((-side * Math.PI) / 2);
    wall.translate(cx + side * half, FLOOR_Y + WALL_H / 2, (frontZ + backZ) / 2);
    stones.push(wall);
  }

  const iron: BufferGeometry[] = [];
  const pots: BufferGeometry[] = [];
  const recess: BufferGeometry[] = [];
  const torches: PointLight[] = [];
  const flames: Array<{ glow: Sprite; core: Sprite; phase: number; x: number; y: number; z: number }> = [];
  const ownMats: SpriteMaterial[] = [];
  const frieze = FLOOR_Y + 0.55 * ROOM_WALL_UV;
  for (const side of [-1, 1]) {
    const x = cx + side * (W / 2 + 420);
    const pz = backZ + PILLAR_W / 2;
    stones.push(boxAt(PILLAR_W, WALL_H, PILLAR_W, x, FLOOR_Y, pz));
    steps(stones, x, FLOOR_Y, pz, [
      [PILLAR_W + 120, PILLAR_W + 120, 90],
      [PILLAR_W + 60, PILLAR_W + 60, 70],
    ]);
    // A collar at the frieze height ties the pillars into the carved band on the wall.
    steps(stones, x, frieze - 70, pz, [
      [PILLAR_W + 50, PILLAR_W + 50, 30],
      [PILLAR_W + 30, PILLAR_W + 30, 80],
      [PILLAR_W + 50, PILLAR_W + 50, 30],
    ]);
    steps(stones, x, FLOOR_Y + WALL_H - 260, pz, [
      [PILLAR_W + 40, PILLAR_W + 40, 60],
      [PILLAR_W + 100, PILLAR_W + 100, 80],
      [PILLAR_W + 160, PILLAR_W + 160, 120],
    ]);

    // A tall doorway-shaped niche in the back wall beyond each pillar: framed, with a dark recess.
    const nx = x + side * 760;
    const nw = 520;
    const nh = 1500;
    const frame = 90;
    stones.push(boxAt(frame, nh, 80, nx - nw / 2 - frame / 2, FLOOR_Y, backZ + 40));
    stones.push(boxAt(frame, nh, 80, nx + nw / 2 + frame / 2, FLOOR_Y, backZ + 40));
    steps(stones, nx, FLOOR_Y + nh, backZ + 50, [
      [nw + 2 * frame + 60, 100, 90],
      [nw + 2 * frame - 40, 70, 60],
    ]);
    stones.push(boxAt(nw + 2 * frame + 80, 60, 120, nx, FLOOR_Y, backZ + 60));
    const back = new PlaneGeometry(nw, nh);
    back.translate(nx, FLOOR_Y + nh / 2, backZ + 2);
    recess.push(back);
    pots.push(jar(nx - 90, backZ + 140, 340, FLOOR_Y + 60), jar(nx + 110, backZ + 150, 240, FLOOR_Y + 60));

    // Pedestal: a stepped plinth, the shaft, and a capital under the bowl.
    const z = backZ + PILLAR_W + 300;
    const shaftTop = FLOOR_Y + PEDESTAL_H - 70;
    const shaftBottom = steps(stones, x, FLOOR_Y, z, [
      [PEDESTAL_W + 110, PEDESTAL_W + 110, 50],
      [PEDESTAL_W + 50, PEDESTAL_W + 50, 50],
    ]);
    stones.push(boxAt(PEDESTAL_W, shaftTop - shaftBottom, PEDESTAL_W, x, shaftBottom, z));
    steps(stones, x, shaftTop, z, [
      [PEDESTAL_W + 30, PEDESTAL_W + 30, 30],
      [PEDESTAL_W + 70, PEDESTAL_W + 70, 40],
    ]);
    const bowl = new CylinderGeometry(130, 70, BOWL_H, 20);
    bowl.translate(x, FLOOR_Y + PEDESTAL_H + BOWL_H / 2, z);
    iron.push(bowl);
    const rim = new TorusGeometry(132, 9, 6, 24);
    rim.rotateX(Math.PI / 2);
    rim.translate(x, FLOOR_Y + PEDESTAL_H + BOWL_H, z);
    iron.push(rim);

    // Broken stones and jars at the foot of the side walls, where the torchlight just reaches.
    for (let k = 0; k < 5; k++) {
      const s = side * 10 + k;
      const rx = cx + side * (half - 220 - rand(s) * 380);
      const rz = backZ + 500 + rand(s + 0.4) * 1800;
      stones.push(rubble(rx, rz, 70 + rand(s + 0.7) * 110, s));
    }
    pots.push(
      jar(cx + side * (half - 180), backZ + 2100, 380),
      jar(cx + side * (half - 330), backZ + 2250, 260),
    );

    const fireY = FLOOR_Y + PEDESTAL_H + BOWL_H + 70;
    const glowMat = m.flame.clone();
    glowMat.color.set(0xff6a18);
    glowMat.opacity = 0.6;
    const coreMat = m.flame.clone();
    coreMat.color.set(0xffc870);
    ownMats.push(glowMat, coreMat);
    const glow = new Sprite(glowMat);
    const core = new Sprite(coreMat);
    glow.position.set(x, fireY + 30, z);
    core.position.set(x, fireY, z);
    const light = new PointLight(TORCH_COLOR, TORCH_INTENSITY, TORCH_RANGE, 2);
    light.position.set(x, fireY + 80, z);
    group.add(glow, core, light);
    torches.push(light);
    flames.push({ glow, core, phase: side > 0 ? 2.1 : 0, x, y: fireY, z });
  }

  // The machine stands on a two-step dais: it grounds the cabinet and breaks up the bare floor.
  const bodyW = W + 2 * RAIL_W;
  const bodyD = bodyDepth + RAIL_W;
  const bodyZ = (RAIL_W - bodyDepth) / 2;
  const dais: BufferGeometry[] = [];
  const daisTop = steps(dais, cx, FLOOR_Y, bodyZ, [
    [bodyW + 2 * DAIS_MARGIN, bodyD + 2 * DAIS_MARGIN, DAIS_STEP],
    [bodyW + DAIS_MARGIN, bodyD + DAIS_MARGIN, DAIS_STEP],
  ]);

  for (const lx of [-RAIL_W + 30, W + RAIL_W - 30])
    for (const lz of [RAIL_W - 30, -bodyDepth + 30]) {
      iron.push(boxAt(LEG_W, BODY_BOTTOM - daisTop, LEG_W, lx, daisTop, lz));
      iron.push(boxAt(LEG_W + 40, 14, LEG_W + 40, lx, daisTop, lz));
    }

  const floorMesh = new Mesh(mergeGeometries([floor, ...dais].map((g) => stoneGeo(g, cx, cz))), m.roomFloor);
  floorMesh.receiveShadow = true;
  const wallMesh = new Mesh(
    mergeGeometries([
      ...stones.map((g) => stoneGeo(g, cx, cz)),
      ...recess.map((g) => stoneGeo(g, cx, cz, RECESS)),
      ...pots.map((g) => stoneGeo(g, cx, cz, TERRACOTTA)),
    ]),
    m.roomWall,
  );
  wallMesh.receiveShadow = true;
  const ironMesh = new Mesh(mergeGeometries(iron.map(mergeable)), m.iron);
  // A soft contact shadow under the machine; the key light's shadow map does not reach the floor.
  const blob = new PlaneGeometry(W + 2 * RAIL_W + 500, bodyDepth + 600);
  blob.rotateX(-Math.PI / 2);
  blob.translate(cx, daisTop + 1, cz);
  const blobMesh = new Mesh(blob, m.blob);
  blobMesh.renderOrder = 1;

  // Embers: one point cloud for both fires, moved on the CPU each frame from `timeMs` alone.
  const nEmbers = EMBERS_PER_FIRE * flames.length;
  const emberPos = new BufferAttribute(new Float32Array(nEmbers * 3), 3);
  const emberCol = new BufferAttribute(new Float32Array(nEmbers * 3), 3);
  emberPos.setUsage(DynamicDrawUsage);
  emberCol.setUsage(DynamicDrawUsage);
  const emberGeo = new BufferGeometry();
  emberGeo.setAttribute('position', emberPos);
  emberGeo.setAttribute('color', emberCol);
  const embers = new Points(emberGeo, m.ember);
  // The positions move every frame; a stale bounding sphere would cull them.
  embers.frustumCulled = false;

  group.add(floorMesh, wallMesh, ironMesh, blobMesh, embers);
  for (const g of [floor, ...dais, ...stones, ...iron, ...pots, ...recess]) g.dispose();
  for (const o of group.children) o.userData.kinds = ['room'];

  const room: RoomScene = {
    group,
    torches,
    update(timeMs) {
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        const light = torches[i];
        if (!f || !light) continue;
        const k = flicker(timeMs, f.phase);
        light.intensity = TORCH_INTENSITY * k;
        f.glow.scale.setScalar(460 * (0.85 + 0.15 * k));
        f.core.scale.set(150 * k, 210 * (0.8 + 0.2 * flicker(timeMs * 1.7, f.phase + 1)), 1);
        for (let e = 0; e < EMBERS_PER_FIRE; e++) {
          const id = i * EMBERS_PER_FIRE + e;
          const period = 2200 + rand(id) * 2600;
          // Each ember loops on its own period from its own offset, so they never rise in step.
          const u = (timeMs / period + rand(id + 0.31)) % 1;
          const swirl = timeMs * 0.0011 + rand(id + 0.53) * 6.28;
          const spread = 25 + 140 * u;
          emberPos.setXYZ(
            id,
            f.x + Math.sin(swirl) * spread + (rand(id + 0.77) - 0.5) * 80,
            f.y + u * (500 + rand(id + 0.91) * 700),
            f.z + Math.cos(swirl * 0.8) * spread * 0.7,
          );
          const fade = Math.min(1, u * 12) * (1 - u) ** 1.6 * (0.6 + 0.4 * Math.sin(timeMs * 0.02 + id));
          emberCol.setXYZ(id, fade, fade * 0.5, fade * 0.16);
        }
      }
      emberPos.needsUpdate = true;
      emberCol.needsUpdate = true;
    },
    dispose() {
      floorMesh.geometry.dispose();
      wallMesh.geometry.dispose();
      ironMesh.geometry.dispose();
      blobMesh.geometry.dispose();
      emberGeo.dispose();
      for (const mat of ownMats) mat.dispose();
    },
  };
  room.update(0);
  return room;
}
