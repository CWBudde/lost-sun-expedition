import { PerspectiveCamera, Vector3 } from 'three';
import { DEG } from '../core/units';
import { framingPoints, machineLayout } from './layout';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/** Fraction of the half-extent of the view the framing points may use. */
const FILL = 0.94;

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Camera pose for a table of the given size and a viewport aspect (width / height). Landscape
 * views look along the table from the player's side; narrow portrait views get a steeper, more
 * top-down angle so the whole playfield width fills the screen with the display at the top.
 */
export function cameraPose(tableW: number, tableH: number, aspect: number, inclineDeg = 6.5): CameraPose {
  const layout = machineLayout(tableW, tableH, inclineDeg);
  const pts = framingPoints(layout);
  // 0 for landscape (>= 1.3), 1 for narrow portrait (<= 0.6).
  const portrait = smooth01((1.3 - aspect) / 0.7);
  const pitch = (36 + 26 * portrait) * DEG;
  const fov = 32 + 10 * portrait;
  const tanV = Math.tan((fov * DEG) / 2) * FILL;
  const tanH = tanV * aspect;

  const f = new Vector3(0, -Math.sin(pitch), -Math.cos(pitch));
  const right = new Vector3(1, 0, 0);
  const up = new Vector3().crossVectors(right, f);
  const target = new Vector3();
  for (const p of pts) target.add(p);
  target.divideScalar(pts.length);

  const r = new Vector3();
  let dist = 0;
  const fitDistance = (): void => {
    dist = 0;
    for (const p of pts) {
      r.subVectors(p, target);
      const depth = r.dot(f);
      dist = Math.max(dist, Math.abs(r.dot(right)) / tanH - depth, Math.abs(r.dot(up)) / tanV - depth);
    }
  };
  // Fit, then recentre the projected extent and fit again; converges in a few rounds.
  for (let iter = 0; iter < 6; iter++) {
    fitDistance();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      r.subVectors(p, target);
      const depth = r.dot(f) + dist;
      const x = r.dot(right) / (depth * tanH);
      const y = r.dot(up) / (depth * tanV);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    target.addScaledVector(right, ((minX + maxX) / 2) * dist * tanH);
    target.addScaledVector(up, ((minY + maxY) / 2) * dist * tanV);
  }
  fitDistance();
  const pos = target.clone().addScaledVector(f, -dist);
  return { position: [pos.x, pos.y, pos.z], target: [target.x, target.y, target.z], fov };
}

/** Owns the perspective camera, its framing and the shake offset. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(32, 1, 20, 30000);
  private readonly base = new Vector3();
  private readonly target = new Vector3();
  private shakeAmount = 0;
  private shakeStart = 0;

  constructor(
    private readonly tableW: number,
    private readonly tableH: number,
    private readonly inclineDeg: number,
  ) {}

  setAspect(aspect: number): void {
    const pose = cameraPose(this.tableW, this.tableH, aspect, this.inclineDeg);
    this.base.fromArray(pose.position);
    this.target.fromArray(pose.target);
    this.camera.fov = pose.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.update(this.shakeStart + 1e6);
  }

  shake(amount: number, nowMs: number): void {
    this.shakeAmount = Math.min(1, Math.max(this.shakeAmount * 0.5, amount));
    this.shakeStart = nowMs;
  }

  update(nowMs: number): void {
    const t = Math.max(0, nowMs - this.shakeStart);
    // Exponential decay with a 70 ms time constant is ~3% after 250 ms.
    const a = t < 400 ? this.shakeAmount * 7 * Math.exp(-t / 70) : 0;
    const s = t / 1000;
    this.camera.position.set(
      this.base.x + a * Math.sin(s * 2 * Math.PI * 23),
      this.base.y + a * 0.6 * Math.sin(s * 2 * Math.PI * 31 + 1),
      this.base.z + a * 0.4 * Math.cos(s * 2 * Math.PI * 17),
    );
    this.camera.lookAt(this.target);
  }
}
