import {
  AdditiveBlending,
  type BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import type { GameView, LampSetting } from '../core/events';
import type { LampId } from '../core/ids';
import { DEG } from '../core/units';
import type { InsertDef, InsertShape, TableDef } from '../table/schema';
import type { DynamicScene } from './dynamicMeshes';
import type { Materials } from './materials';

const UNLIT = 0.12;
/** Lit inserts go above 1.0 so the bloom threshold picks them up. */
const LIT_GAIN = 2.1;
const MAX_POINT_LIGHTS = 3;
const SHAPES: readonly InsertShape[] = ['circle', 'arrow', 'rect', 'star'];

/** Brightness 0..1 of a lamp setting at time t (seconds). */
export function lampLevel(s: LampSetting | undefined, t: number): number {
  if (!s) return 0;
  const hz = s.hz ?? 4;
  switch (s.mode) {
    case 'on':
      return 1;
    case 'blink': {
      const p = t * hz;
      return p - Math.floor(p) < 0.5 ? 1 : 0;
    }
    case 'pulse':
      return 0.5 - 0.5 * Math.cos(2 * Math.PI * hz * t);
    default:
      return 0;
  }
}

/** Unit insert outline in the table plane: size 1 (diameter or width/length), pointing +x. */
function insertShape(shape: InsertShape): BufferGeometry {
  let g: BufferGeometry;
  if (shape === 'circle') g = new CircleGeometry(0.5, 32);
  else if (shape === 'rect') g = new PlaneGeometry(1, 1);
  else {
    const s = new Shape();
    if (shape === 'arrow') {
      s.moveTo(0.5, 0);
      s.lineTo(-0.1, 0.5);
      s.lineTo(-0.1, 0.18);
      s.lineTo(-0.5, 0.18);
      s.lineTo(-0.5, -0.18);
      s.lineTo(-0.1, -0.18);
      s.lineTo(-0.1, -0.5);
    } else {
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.21;
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a));
        else s.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
    }
    s.closePath();
    g = new ShapeGeometry(s);
  }
  g.rotateX(-Math.PI / 2);
  return g;
}

interface InsertBatch {
  mesh: InstancedMesh;
  defs: InsertDef[];
  colors: Color[];
}

interface FlasherVisual {
  lamp: LampId;
  mat: MeshStandardMaterial;
  color: Color;
  x: number;
  z: number;
  level: number;
}

/** Inserts, glows, flashers, GI and bumper caps, driven by the lamp map of the GameView. */
export class LampController {
  readonly group = new Group();
  private readonly batches: InsertBatch[] = [];
  private readonly glow: InstancedMesh;
  private readonly glowDefs: InsertDef[] = [];
  private readonly glowColors: Color[] = [];
  private readonly flashers: FlasherVisual[] = [];
  private readonly lights: PointLight[] = [];
  private readonly flashUntil = new Map<LampId, number>();
  private readonly bumperPrev: number[];
  private readonly tmp = new Color();
  private giSum = 0;
  private giCount = 0;
  private readonly giVisit = (s: LampSetting, id: LampId): void => {
    if (id.startsWith('gi.')) {
      this.giSum += lampLevel(s, this.t);
      this.giCount++;
    }
  };
  private t = 0;
  private view: GameView | null = null;

  constructor(
    def: TableDef,
    m: Materials,
    private readonly dyn: DynamicScene,
    private readonly setGi: (level: number) => void,
  ) {
    const mtx = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const pos = new Vector3();
    const scl = new Vector3();
    const inserts = def.elements.filter((e): e is InsertDef => e.kind === 'insert');
    for (const shape of SHAPES) {
      const defs = inserts.filter((e) => e.shape === shape);
      if (defs.length === 0) continue;
      const mat = new MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4 });
      const mesh = new InstancedMesh(insertShape(shape), mat, defs.length);
      mesh.userData.kinds = ['insert'];
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      defs.forEach((e, i) => {
        const round = shape === 'circle' || shape === 'star';
        scl.set(round ? e.size[0] : e.size[1], 1, e.size[0]);
        q.setFromAxisAngle(up, (e.rotDeg ?? 0) * DEG);
        mtx.compose(pos.set(e.center[0], 0.2, -e.center[1]), q, scl);
        mesh.setMatrixAt(i, mtx);
        mesh.setColorAt(i, this.tmp.set(e.color));
      });
      this.batches.push({ mesh, defs, colors: defs.map((e) => new Color(e.color)) });
      this.group.add(mesh);
    }
    const glowMat = new MeshBasicMaterial({
      map: m.glow,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.glow = new InstancedMesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      glowMat,
      Math.max(1, inserts.length),
    );
    this.glow.userData.kinds = ['insert'];
    this.glow.renderOrder = 2;
    this.glow.count = inserts.length;
    inserts.forEach((e, i) => {
      const s = Math.max(e.size[0], e.size[1]) * 2.6;
      mtx.compose(pos.set(e.center[0], 0.6, -e.center[1]), q.identity(), scl.set(s, 1, s));
      this.glow.setMatrixAt(i, mtx);
      this.glow.setColorAt(i, this.tmp.setRGB(0, 0, 0));
      this.glowDefs.push(e);
      this.glowColors.push(new Color(e.color));
    });
    this.group.add(this.glow);

    const domeGeo = new SphereGeometry(11, 20, 10, 0, 2 * Math.PI, 0, Math.PI / 2);
    const baseGeo = new CylinderGeometry(14, 14, 6, 20);
    for (const e of def.elements) {
      if (e.kind !== 'flasher') continue;
      const color = new Color(e.color);
      const mat = new MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.1,
        roughness: 0.15,
        transparent: true,
        opacity: 0.9,
      });
      const dome = new Mesh(domeGeo, mat);
      dome.position.set(e.center[0], 6, -e.center[1]);
      dome.userData.kinds = ['flasher'];
      const base = new Mesh(baseGeo, m.blackPlastic);
      base.position.set(e.center[0], 3, -e.center[1]);
      base.userData.kinds = ['flasher'];
      this.group.add(dome, base);
      this.flashers.push({ lamp: e.lamp, mat, color, x: e.center[0], z: -e.center[1], level: 0 });
    }
    // A fixed number of lights avoids shader recompiles when flashers come and go.
    for (let i = 0; i < MAX_POINT_LIGHTS; i++) {
      const l = new PointLight(0xffffff, 0, 450, 2);
      this.lights.push(l);
      this.group.add(l);
    }
    this.bumperPrev = dyn.bumpers.map(() => 0);
  }

  flash(lamp: LampId, untilMs: number, nowMs: number): void {
    this.flashUntil.set(lamp, untilMs);
    this.dyn.dipBumpers(lamp, nowMs);
  }

  private level(id: LampId, nowMs: number): number {
    const until = this.flashUntil.get(id);
    if (until !== undefined && nowMs < until) return 1;
    return this.view ? lampLevel(this.view.lamps.get(id), this.t) : 0;
  }

  update(view: GameView | null, nowMs: number): void {
    this.view = view;
    this.t = nowMs / 1000;
    for (const b of this.batches) {
      for (let i = 0; i < b.defs.length; i++) {
        const d = b.defs[i];
        const c = b.colors[i];
        if (!d || !c) continue;
        const lv = this.level(d.lamp, nowMs);
        b.mesh.setColorAt(i, this.tmp.copy(c).multiplyScalar(UNLIT + (LIT_GAIN - UNLIT) * lv));
      }
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < this.glowDefs.length; i++) {
      const d = this.glowDefs[i];
      const c = this.glowColors[i];
      if (!d || !c) continue;
      const lv = this.level(d.lamp, nowMs);
      this.glow.setColorAt(i, this.tmp.copy(c).multiplyScalar(lv * lv * 1.3));
    }
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;

    let used = 0;
    for (const f of this.flashers) {
      f.level = this.level(f.lamp, nowMs);
      f.mat.emissiveIntensity = 0.1 + f.level * 4;
      const light = this.lights[used];
      if (f.level > 0.05 && light) {
        light.color.copy(f.color);
        light.intensity = 60000 * f.level;
        light.position.set(f.x, 45, f.z);
        used++;
      }
    }
    for (let i = used; i < this.lights.length; i++) {
      const l = this.lights[i];
      if (l) l.intensity = 0;
    }

    for (let i = 0; i < this.dyn.bumpers.length; i++) {
      const b = this.dyn.bumpers[i];
      if (!b) continue;
      const lv = b.lamp ? this.level(b.lamp, nowMs) : 0;
      if (lv >= 0.5 && (this.bumperPrev[i] ?? 0) < 0.5) b.dipUntil = nowMs + 80;
      this.bumperPrev[i] = lv;
      this.dyn.setBumper(i, lv, nowMs);
    }

    this.giSum = 0;
    this.giCount = 0;
    if (view) view.lamps.forEach(this.giVisit);
    const gi = this.giCount > 0 ? this.giSum / this.giCount : 1;
    this.setGi(0.3 + 0.7 * gi);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        if (!Array.isArray(o.material)) o.material.dispose();
      }
    });
  }
}
