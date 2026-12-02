import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { LampId } from '../core/ids';
import type { WorldSnapshot } from '../core/types';
import { DEG } from '../core/units';
import type { FlipperDef, TableDef } from '../table/schema';
import { extrude, roundedCylinder } from './geom';
import { BALL_R } from './layout';
import type { Materials } from './materials';

const DROP_MS = 60;
const DROP_DEPTH = 30;
const PLUNGER_STROKE = 40;
const DIP_MS = 80;
/** Lamp emissive gain of a flat-coloured bumper cap. */
const CAP_GLOW_FLAT = 2.2;
/** Lower gain once the cap shows its art, so a lit lamp brightens the picture without washing it out. */
const CAP_GLOW_ART = 1.0;
/** Radius in UV units that the cap rim maps to; the art's disc (with its dark outline) ends at ~0.49. */
const CAP_ART_R = 0.475;
/** A point in the red ring of the cap art, so the cap's side and rim match the picture's edge. */
const CAP_RIM_UV: readonly [number, number] = [0.588, 0.941];

/**
 * Top face: the art disc seen upright from the player end (image top toward -z, up-table).
 * Side and bottom: one texel of the rim colour, so they do not show a smeared strip of the picture.
 */
function capUV(g: BufferGeometry, radius: number): void {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const k = CAP_ART_R / radius;
  for (let i = 0; i < pos.count; i++) {
    if (nrm.getY(i) > 0.99) uv.setXY(i, 0.5 + pos.getX(i) * k, 0.5 - pos.getZ(i) * k);
    else uv.setXY(i, CAP_RIM_UV[0], CAP_RIM_UV[1]);
  }
  uv.needsUpdate = true;
}

/** Tapered capsule outline from the pivot (origin) toward +x, radii r1 at the pivot, r2 at the tip. */
export function capsuleShape(r1: number, r2: number, len: number): Shape {
  const s = (r1 - r2) / len;
  const c = Math.sqrt(Math.max(0, 1 - s * s));
  const t0 = Math.atan2(c, s);
  const shape = new Shape();
  shape.moveTo(r1 * s, -r1 * c);
  shape.lineTo(len + r2 * s, -r2 * c);
  shape.absarc(len, 0, r2, -t0, t0, false);
  shape.lineTo(r1 * s, r1 * c);
  shape.absarc(0, 0, r1, t0, 2 * Math.PI - t0, false);
  return shape;
}

interface FlipperVisual {
  group: Group;
  rest: number;
}

export interface BumperVisual {
  lamp: LampId | undefined;
  cap: Mesh;
  mat: MeshStandardMaterial;
  dipUntil: number;
  /** Emissive gain at full lamp level. */
  glow: number;
}

interface DropVisual {
  id: string;
  mesh: Mesh;
  /** 0 = up, 1 = fully down. */
  pos: number;
}

interface SpinnerVisual {
  id: string;
  plate: Group;
}

/** Opaque moving parts cast and receive real shadows (high quality; ignored while shadows are off). */
function tag<T extends Mesh>(mesh: T, kind: string): T {
  mesh.userData.kinds = [kind];
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const opaque = mats.every((m) => !m.transparent);
  mesh.castShadow = opaque;
  mesh.receiveShadow = opaque;
  return mesh;
}

/** Cylinder whose axis runs along local +x, from x0 to x1. */
function xCylinder(r: number, x0: number, x1: number, seg = 12): BufferGeometry {
  const g = new CylinderGeometry(r, r, x1 - x0, seg);
  g.rotateZ(Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, 0);
  return g;
}

/** Moving parts, updated from each WorldSnapshot. All meshes live in the playfield-local frame. */
export class DynamicScene {
  readonly group = new Group();
  readonly bumpers: BumperVisual[] = [];
  private readonly balls: Mesh[] = [];
  private readonly blobs: Mesh[] = [];
  private readonly ballGeo = new SphereGeometry(BALL_R, 36, 24);
  private readonly blobGeo = new PlaneGeometry(BALL_R * 2.6, BALL_R * 2.6).rotateX(-Math.PI / 2);
  private readonly flippers = new Map<string, FlipperVisual>();
  private readonly drops: DropVisual[] = [];
  private readonly spinners: SpinnerVisual[] = [];
  private plunger: { group: Group; x: number; z: number; dx: number; dz: number } | null = null;
  private readonly targetMat = new MeshStandardMaterial({ color: 0xf2b21c, roughness: 0.35 });
  private readonly flipperMat = new MeshStandardMaterial({ color: 0xe4e1d8, roughness: 0.3 });

  constructor(
    def: TableDef,
    private readonly m: Materials,
  ) {
    for (const e of def.elements) {
      switch (e.kind) {
        case 'flipper':
          this.addFlipper(e);
          break;
        case 'bumper':
          this.addBumper(e.center[0], e.center[1], e.radius, e.lamp);
          break;
        case 'dropBank':
          for (const t of e.targets) {
            const g = new BoxGeometry(e.width - 2, 26, 4);
            g.translate(0, 13, 0);
            const mesh = tag(new Mesh(g, this.targetMat), 'dropBank');
            mesh.position.set(t.center[0], 0, -t.center[1]);
            mesh.rotation.y = (e.normalDeg - 90) * DEG;
            this.group.add(mesh);
            const slot = tag(
              new Mesh(new PlaneGeometry(e.width, 6).rotateX(-Math.PI / 2), m.hole),
              'dropBank',
            );
            slot.position.set(t.center[0], 0.15, -t.center[1]);
            slot.rotation.y = mesh.rotation.y;
            this.group.add(slot);
            this.drops.push({ id: t.id, mesh, pos: 0 });
          }
          break;
        case 'standup': {
          const face = new BoxGeometry(e.width, 22, 4);
          face.translate(0, 14, 0);
          const back = new BoxGeometry(4, 28, 4);
          back.translate(0, 14, 5);
          const g = new Group();
          g.add(tag(new Mesh(face, this.targetMat), 'standup'));
          g.add(tag(new Mesh(back, m.blackPlastic), 'standup'));
          g.position.set(e.center[0], 0, -e.center[1]);
          // Local -z points along the face normal, so the back post sits at +z.
          g.rotation.y = (e.normalDeg - 90) * DEG;
          this.group.add(g);
          break;
        }
        case 'spinner':
          this.addSpinner(e.id, e.a[0], e.a[1], e.b[0], e.b[1]);
          break;
        case 'plunger':
          this.addPlunger(e.rest[0], e.rest[1], e.dirDeg);
          break;
        default:
          break;
      }
    }
    this.ensureBalls(2);
  }

  private addFlipper(e: FlipperDef): void {
    const g = new Group();
    const body = extrude(capsuleShape(e.baseRadius - 2.5, e.tipRadius - 2.5, e.length), 18, 3, 16, {
      r: 1.6,
      segments: 2,
    });
    // The rubber ring is rounded to almost its full height, like a real flipper rubber.
    const band = extrude(capsuleShape(e.baseRadius, e.tipRadius, e.length), 8, 8, 16, {
      r: 2.4,
      segments: 3,
    });
    const cap = roundedCylinder(3.5, 2, 1.5, 20);
    cap.translate(0, 21, 0);
    g.add(tag(new Mesh(body, this.flipperMat), 'flipper'));
    g.add(tag(new Mesh(band, this.m.rubber), 'flipper'));
    g.add(tag(new Mesh(cap, this.m.chrome), 'flipper'));
    g.position.set(e.pivot[0], 0, -e.pivot[1]);
    g.rotation.y = e.restDeg * DEG;
    this.group.add(g);
    this.flippers.set(e.id, { group: g, rest: e.restDeg * DEG });
  }

  private addBumper(x: number, y: number, r: number, lamp: LampId | undefined): void {
    const g = new Group();
    const skirt = roundedCylinder(r + 3, 3, 1.2, 40);
    skirt.translate(0, 4, 0);
    const body = new CylinderGeometry(r - 9, r - 7, 36, 32);
    body.translate(0, 18, 0);
    const ring = new TorusGeometry(r - 4, 2.2, 8, 40).rotateX(Math.PI / 2);
    ring.translate(0, 21, 0);
    g.add(tag(new Mesh(skirt, this.m.rubber), 'bumper'));
    g.add(tag(new Mesh(body, this.m.whitePlastic), 'bumper'));
    g.add(tag(new Mesh(ring, this.m.chrome), 'bumper'));
    const mat = new MeshStandardMaterial({ color: 0xffd25a, emissive: 0xffb02a, roughness: 0.3 });
    const capGeo = new CylinderGeometry(r - 3, r - 1, 10, 48);
    capUV(capGeo, r - 3);
    capGeo.translate(0, 41, 0);
    const cap = tag(new Mesh(capGeo, mat), 'bumper');
    g.add(cap);
    g.position.set(x, 0, -y);
    this.group.add(g);
    const visual: BumperVisual = { lamp, cap, mat, dipUntil: -1, glow: CAP_GLOW_FLAT };
    this.bumpers.push(visual);
    this.m.bumperCap((t) => {
      // The art doubles as emissive map so the lamp lights the picture instead of a flat orange.
      mat.map = t;
      mat.emissiveMap = t;
      mat.color.set(0xffffff);
      mat.emissive.set(0xffffff);
      visual.glow = CAP_GLOW_ART;
      mat.needsUpdate = true;
    });
  }

  private addSpinner(id: string, ax: number, ay: number, bx: number, by: number): void {
    const len = Math.hypot(bx - ax, by - ay);
    const g = new Group();
    g.position.set((ax + bx) / 2, 26, -(ay + by) / 2);
    g.rotation.y = Math.atan2(by - ay, bx - ax);
    g.add(tag(new Mesh(xCylinder(1, -len / 2, len / 2, 10), this.m.steel), 'spinner'));
    for (const s of [-1, 1]) {
      const post = new CylinderGeometry(1.6, 1.6, 28, 12);
      post.translate((s * len) / 2, -12, 0);
      g.add(tag(new Mesh(post, this.m.steel), 'spinner'));
    }
    const plate = new Group();
    const pg = new BoxGeometry(len - 6, 18, 1.2);
    pg.translate(0, -10, 0);
    plate.add(tag(new Mesh(pg, this.m.chrome), 'spinner'));
    g.add(plate);
    this.group.add(g);
    this.spinners.push({ id, plate });
  }

  private addPlunger(x: number, y: number, dirDeg: number): void {
    const d = dirDeg * DEG;
    const g = new Group();
    g.add(tag(new Mesh(xCylinder(3.5, -70, -6), this.m.chrome), 'plunger'));
    g.add(tag(new Mesh(xCylinder(7, -6, 0, 16), this.m.blackPlastic), 'plunger'));
    const tipX = x - Math.cos(d) * (BALL_R + 1);
    const tipY = y - Math.sin(d) * (BALL_R + 1);
    g.position.set(tipX, 10, -tipY);
    g.rotation.y = d;
    this.group.add(g);
    this.plunger = { group: g, x: tipX, z: -tipY, dx: Math.cos(d), dz: -Math.sin(d) };
  }

  /** Public for hosts that mirror the scene once (the native build): they need every ball mesh before mirroring. */
  ensureBalls(n: number): void {
    while (this.balls.length < n) {
      const ball = tag(new Mesh(this.ballGeo, this.m.ball), 'ball');
      // The ball would shadow itself with acne; the blob and the playfield take its shadow instead.
      ball.receiveShadow = false;
      ball.visible = false;
      const blob = tag(new Mesh(this.blobGeo, this.m.blob), 'ball');
      blob.visible = false;
      blob.renderOrder = 1;
      this.balls.push(ball);
      this.blobs.push(blob);
      this.group.add(ball, blob);
    }
  }

  update(snap: WorldSnapshot, dtMs: number): void {
    this.ensureBalls(snap.balls.length);
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];
      const blob = this.blobs[i];
      const s = snap.balls[i];
      if (!ball || !blob) continue;
      ball.visible = blob.visible = s !== undefined;
      if (!s) continue;
      ball.position.set(s.x, s.z + BALL_R, -s.y);
      // The blob spreads out as the ball rises, like a soft contact shadow.
      const spread = 1 + Math.min(1.5, s.z / 40);
      blob.position.set(s.x + s.z * 0.15, 0.4, -s.y);
      blob.scale.set(spread, 1, spread);
    }
    for (let i = 0; i < snap.flippers.length; i++) {
      const f = snap.flippers[i];
      if (!f) continue;
      const v = this.flippers.get(f.id);
      if (v) v.group.rotation.y = f.angle;
    }
    const step = dtMs / DROP_MS;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (!d) continue;
      const up = snap.drops[d.id] ?? true;
      d.pos = up ? Math.max(0, d.pos - step) : Math.min(1, d.pos + step);
      d.mesh.position.y = -d.pos * DROP_DEPTH;
    }
    for (let i = 0; i < this.spinners.length; i++) {
      const s = this.spinners[i];
      if (s) s.plate.rotation.x = snap.spinners[s.id] ?? 0;
    }
    const p = this.plunger;
    if (p) {
      const pull = Math.min(1, Math.max(0, snap.plunger)) * PLUNGER_STROKE;
      p.group.position.set(p.x - p.dx * pull, 10, p.z - p.dz * pull);
    }
  }

  /** Bumper cap dip and lighting; `level` 0..1 per bumper is set by the lamp controller. */
  setBumper(i: number, level: number, nowMs: number): void {
    const b = this.bumpers[i];
    if (!b) return;
    b.mat.emissiveIntensity = 0.04 + level * b.glow;
    b.cap.position.y = nowMs < b.dipUntil ? -4 : 0;
  }

  dipBumpers(lamp: LampId, nowMs: number): void {
    for (const b of this.bumpers) if (b.lamp === lamp) b.dipUntil = nowMs + DIP_MS;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.targetMat.dispose();
    this.flipperMat.dispose();
    for (const b of this.bumpers) b.mat.dispose();
  }
}
