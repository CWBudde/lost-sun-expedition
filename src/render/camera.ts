import { PerspectiveCamera, Vector3 } from 'three';
import { DEG } from '../core/units';
import { framingPoints, machineLayout, tableToWorld } from './layout';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/** 'fixed' shows the whole machine; 'follow' moves in on the part of the table the ball is in. */
export type CameraMode = 'fixed' | 'follow';

/** Stretch of the playfield (table y, mm) that a follow view frames instead of the whole machine. */
export interface TableWindow {
  y0: number;
  y1: number;
}

/** What the camera needs to know about a ball. */
export interface BallFocus {
  y: number;
  vy: number;
  held: boolean;
}

/** Fraction of the half-extent of the view the framing points may use. */
const FILL = 0.94;
/** Fraction of the table length a follow view frames around a single ball. */
const FOLLOW_SPAN = 0.62;
/** Part of the follow window that lies below the ball, so the flippers come into view early. */
const FOLLOW_BELOW = 0.65;
/** The window is aimed at where the ball will be after this many seconds. */
const FOLLOW_LEAD_S = 0.12;
/** Margin kept around the outermost balls when several are in play. */
const FOLLOW_MARGIN = 120;
/** Follow views look along the table at a flatter angle than the overview, in degrees. */
const FOLLOW_PITCH_DROP = 6;
/** Time constant of the camera easing toward its goal pose. */
const EASE_MS = 260;

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Camera pose for a table of the given size and a viewport aspect (width / height). Landscape
 * views look along the table from the player's side; narrow portrait views get a steeper, more
 * top-down angle so the whole playfield width fills the screen with the display at the top.
 * With `window` the pose frames only that stretch of the playfield, at full width.
 */
export function cameraPose(
  tableW: number,
  tableH: number,
  aspect: number,
  inclineDeg = 6.5,
  window?: TableWindow,
): CameraPose {
  const layout = machineLayout(tableW, tableH, inclineDeg);
  const pts = window
    ? [
        tableToWorld(layout, 0, window.y0, 0, new Vector3()),
        tableToWorld(layout, tableW, window.y0, 0, new Vector3()),
        tableToWorld(layout, 0, window.y1, 0, new Vector3()),
        tableToWorld(layout, tableW, window.y1, 0, new Vector3()),
      ]
    : framingPoints(layout);
  // 0 for landscape (>= 1.3), 1 for narrow portrait (<= 0.6).
  const portrait = smooth01((1.3 - aspect) / 0.7);
  const pitch = (36 + 26 * portrait - (window ? FOLLOW_PITCH_DROP : 0)) * DEG;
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

/**
 * Stretch of the table a follow view should frame, or null for the overview (no free ball, or the
 * balls are spread over most of the table). A single ball sits in the upper part of the window, so
 * a ball coming down the table brings the flippers into view well before it reaches them.
 */
export function followWindow(tableH: number, balls: readonly BallFocus[]): TableWindow | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of balls) {
    if (b.held) continue;
    const y = b.y + b.vy * FOLLOW_LEAD_S;
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  if (lo > hi) return null;
  const span = Math.max(FOLLOW_SPAN * tableH, hi - lo + 2 * FOLLOW_MARGIN);
  if (span >= tableH) return null;
  const slack = span - (hi - lo);
  const y0 = Math.min(tableH - span, Math.max(0, lo - slack * FOLLOW_BELOW));
  return { y0, y1: y0 + span };
}

/** Owns the perspective camera, its framing and the shake offset. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(32, 1, 20, 30000);
  private readonly base = new Vector3();
  private readonly target = new Vector3();
  private readonly goalBase = new Vector3();
  private readonly goalTarget = new Vector3();
  private aspect = 1;
  private mode: CameraMode = 'fixed';
  private window: TableWindow | null = null;
  private lastMs = Number.NaN;
  private shakeAmount = 0;
  private shakeStart = 0;

  constructor(
    private readonly tableW: number,
    private readonly tableH: number,
    private readonly inclineDeg: number,
  ) {}

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect;
    this.camera.fov = this.aim();
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // A resize is not a camera move: jump to the new framing.
    this.base.copy(this.goalBase);
    this.target.copy(this.goalTarget);
    this.place(this.shakeStart + 1e6);
  }

  shake(amount: number, nowMs: number): void {
    this.shakeAmount = Math.min(1, Math.max(this.shakeAmount * 0.5, amount));
    this.shakeStart = nowMs;
  }

  /** Ease toward the framing for `balls` (follow mode only) and apply the shake. */
  update(nowMs: number, balls: readonly BallFocus[] = []): void {
    const dt = Number.isNaN(this.lastMs) ? 0 : Math.min(100, Math.max(0, nowMs - this.lastMs));
    this.lastMs = nowMs;
    // An upright screen already shows the table at full width, so a window could not move in closer.
    this.window = this.mode === 'follow' && this.aspect >= 1 ? followWindow(this.tableH, balls) : null;
    this.aim();
    const k = 1 - Math.exp(-dt / EASE_MS);
    this.base.lerp(this.goalBase, k);
    this.target.lerp(this.goalTarget, k);
    this.place(nowMs);
  }

  /** Sets the goal pose for the current window; returns its field of view. */
  private aim(): number {
    const pose = cameraPose(this.tableW, this.tableH, this.aspect, this.inclineDeg, this.window ?? undefined);
    this.goalBase.fromArray(pose.position);
    this.goalTarget.fromArray(pose.target);
    return pose.fov;
  }

  private place(nowMs: number): void {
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
