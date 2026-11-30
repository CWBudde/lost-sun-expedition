import type { PhysEvent } from '../core/events';
import type { SwitchId } from '../core/ids';
import type { WorldSnapshot } from '../core/types';
import type { TableDef } from '../table/schema';
import { tableIndex } from './geom';
import { cx, cy, type ViewTransform } from './view';

export const BALL_RADIUS = 13.5;
export const TRAIL_LEN = 600;
const FLASH_MS = 250;
const HIT_MS = 300;
const FX_SLOTS = 64;
/** Trail speed that maps to full red. */
const TRAIL_MAX_SPEED = 4000;
const TRAIL_COLORS = 24;
const LAYER_COLORS = ['#ffffff', '#b388ff', '#4cd964', '#3fd0e0'];

/** Blue (slow) to red (fast), precomputed so trail drawing allocates no strings. */
const TRAIL_PALETTE: readonly string[] = Array.from({ length: TRAIL_COLORS }, (_, i) => {
  const t = i / (TRAIL_COLORS - 1);
  const r = Math.round(40 + 215 * t);
  const g = Math.round(110 * (1 - Math.abs(2 * t - 1)));
  const b = Math.round(255 * (1 - t));
  return `rgba(${r}, ${g}, ${b}, 0.85)`;
});

function speedBucket(speed: number): number {
  const t = Math.min(1, speed / TRAIL_MAX_SPEED);
  return Math.round(t * (TRAIL_COLORS - 1));
}

/** Fixed-size ring of the last TRAIL_LEN positions of one ball. */
class Trail {
  readonly x = new Float32Array(TRAIL_LEN);
  readonly y = new Float32Array(TRAIL_LEN);
  readonly bucket = new Uint8Array(TRAIL_LEN);
  head = 0;
  count = 0;
  lastStep = -1;

  push(x: number, y: number, speed: number): void {
    this.x[this.head] = x;
    this.y[this.head] = y;
    this.bucket[this.head] = speedBucket(speed);
    this.head = (this.head + 1) % TRAIL_LEN;
    if (this.count < TRAIL_LEN) this.count++;
  }
}

/** Per-overlay memory between frames: trails, switch flashes and hit rings. */
export class LiveState {
  readonly trails = new Map<number, Trail>();
  /** Same trails as an array, so drawing needs no iterator objects. */
  readonly trailList: Trail[] = [];
  /** Ring of recent switch closures. */
  readonly flashSwitch: (SwitchId | null)[] = new Array<SwitchId | null>(FX_SLOTS).fill(null);
  readonly flashAt = new Float64Array(FX_SLOTS);
  flashHead = 0;
  /** Ring of recent hit positions. */
  readonly hitX = new Float32Array(FX_SLOTS);
  readonly hitY = new Float32Array(FX_SLOTS);
  readonly hitAt = new Float64Array(FX_SLOTS).fill(Number.NEGATIVE_INFINITY);
  hitHead = 0;
  nowMs = 0;

  constructor() {
    this.flashAt.fill(Number.NEGATIVE_INFINITY);
  }

  pushEvents(events: readonly PhysEvent[], nowMs: number): void {
    this.nowMs = nowMs;
    for (const e of events) {
      if ((e.type === 'switch' && e.closed) || e.type === 'spinner') {
        this.flashSwitch[this.flashHead] = e.type === 'switch' ? e.id : e.sw;
        this.flashAt[this.flashHead] = nowMs;
        this.flashHead = (this.flashHead + 1) % FX_SLOTS;
      } else if (e.type === 'hit') {
        this.hitX[this.hitHead] = e.x;
        this.hitY[this.hitHead] = e.y;
        this.hitAt[this.hitHead] = nowMs;
        this.hitHead = (this.hitHead + 1) % FX_SLOTS;
      }
    }
  }

  pushSnapshot(snap: WorldSnapshot): void {
    for (const b of snap.balls) {
      let t = this.trails.get(b.id);
      if (!t) {
        t = new Trail();
        this.trails.set(b.id, t);
        this.trailList.push(t);
      }
      if (t.lastStep === snap.step) continue;
      t.lastStep = snap.step;
      t.push(b.x, b.y, Math.hypot(b.vx, b.vy));
    }
    // Forget balls that left the world (drained or removed).
    for (const [id, t] of this.trails) {
      if (t.lastStep === snap.step) continue;
      this.trails.delete(id);
      this.trailList.splice(this.trailList.indexOf(t), 1);
    }
  }

  clear(): void {
    this.trails.clear();
    this.trailList.length = 0;
    this.flashSwitch.fill(null);
    this.flashAt.fill(Number.NEGATIVE_INFINITY);
    this.hitAt.fill(Number.NEGATIVE_INFINITY);
  }
}

/** Draws the moving parts: trails, flippers, balls, flashes and the status text. */
export function drawLive(
  ctx: CanvasRenderingContext2D,
  def: TableDef,
  snap: WorldSnapshot,
  v: ViewTransform,
  state: LiveState,
): void {
  const idx = tableIndex(def);
  const s = v.scale;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Down drop targets: cover the static face, then show a faint ghost.
  for (const id in snap.drops) {
    if (snap.drops[id] !== false) continue;
    const d = idx.drops.get(id);
    if (!d) continue;
    const x0 = cx(v, d.center[0] - d.tx * d.half);
    const y0 = cy(v, d.center[1] - d.ty * d.half);
    const x1 = cx(v, d.center[0] + d.tx * d.half);
    const y1 = cy(v, d.center[1] + d.ty * d.half);
    ctx.strokeStyle = '#0c0f14';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 214, 10, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  drawTrails(ctx, v, state);

  // Flippers as tapered capsules.
  ctx.fillStyle = 'rgba(255, 138, 60, 0.55)';
  ctx.strokeStyle = '#ff8a3c';
  ctx.lineWidth = 1.5;
  for (const f of snap.flippers) {
    const fd = idx.flippers.get(f.id);
    if (!fd) continue;
    const a = f.angle;
    const px = cx(v, fd.pivot[0]);
    const py = cy(v, fd.pivot[1]);
    const tx = cx(v, fd.pivot[0] + Math.cos(a) * fd.length);
    const ty = cy(v, fd.pivot[1] + Math.sin(a) * fd.length);
    const phi = Math.asin(Math.max(-1, Math.min(1, (fd.baseRadius - fd.tipRadius) / fd.length)));
    const side = Math.PI / 2 + phi;
    ctx.beginPath();
    // Canvas angles are negated table angles (y flip); anticlockwise=true walks table-CCW.
    ctx.arc(px, py, fd.baseRadius * s, -(a + side), -(a + 2 * Math.PI - side), true);
    ctx.arc(tx, ty, fd.tipRadius * s, -(a - side), -(a + side), true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Balls with velocity vectors.
  for (const b of snap.balls) {
    const x = cx(v, b.x);
    const y = cy(v, b.y);
    ctx.fillStyle = 'rgba(220, 225, 235, 0.35)';
    ctx.strokeStyle = LAYER_COLORS[b.layer] ?? '#ff3b30';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(cx(v, b.x + b.vx * 0.02), cy(v, b.y + b.vy * 0.02));
    ctx.stroke();
  }

  // Switch flashes.
  const now = state.nowMs;
  for (let i = 0; i < FX_SLOTS; i++) {
    const age = now - (state.flashAt[i] ?? Number.NEGATIVE_INFINITY);
    const sw = state.flashSwitch[i];
    if (!sw || age < 0 || age > FLASH_MS) continue;
    const p = idx.switchPos.get(sw);
    if (!p) continue;
    ctx.globalAlpha = 1 - age / FLASH_MS;
    ctx.fillStyle = 'rgba(255, 230, 0, 0.45)';
    ctx.beginPath();
    ctx.arc(cx(v, p[0]), cy(v, p[1]), Math.max(6, 22 * s), 0, Math.PI * 2);
    ctx.fill();
  }
  // Hit rings.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  for (let i = 0; i < FX_SLOTS; i++) {
    const age = now - (state.hitAt[i] ?? Number.NEGATIVE_INFINITY);
    if (age < 0 || age > HIT_MS) continue;
    const k = age / HIT_MS;
    ctx.globalAlpha = 1 - k;
    ctx.beginPath();
    ctx.arc(cx(v, state.hitX[i] ?? 0), cy(v, state.hitY[i] ?? 0), (3 + 15 * k) * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Status text.
  ctx.font = '11px monospace';
  ctx.fillStyle = '#e8e8e8';
  ctx.textBaseline = 'top';
  let line = 0;
  ctx.fillText(`step ${snap.step}`, 8, 8 + 13 * line++);
  ctx.fillText(`balls ${snap.balls.length}`, 8, 8 + 13 * line++);
  for (const b of snap.balls) {
    const mps = Math.hypot(b.vx, b.vy) / 1000;
    ctx.fillText(`#${b.id} ${mps.toFixed(2)} m/s L${b.layer}`, 8, 8 + 13 * line++);
  }
  ctx.restore();
}

/** Strokes each trail as runs of equal colour so only palette strings are used. */
function drawTrails(ctx: CanvasRenderingContext2D, v: ViewTransform, state: LiveState): void {
  ctx.lineWidth = 2;
  for (let n = 0; n < state.trailList.length; n++) {
    const t = state.trailList[n];
    if (!t || t.count < 2) continue;
    const start = (t.head - t.count + TRAIL_LEN) % TRAIL_LEN;
    let run = -1;
    let px = 0;
    let py = 0;
    for (let k = 0; k < t.count; k++) {
      const i = (start + k) % TRAIL_LEN;
      const x = cx(v, t.x[i] ?? 0);
      const y = cy(v, t.y[i] ?? 0);
      const bucket = t.bucket[i] ?? 0;
      if (k > 0) {
        if (bucket !== run) {
          if (run >= 0) ctx.stroke();
          run = bucket;
          ctx.strokeStyle = TRAIL_PALETTE[bucket] ?? '#ffffff';
          ctx.beginPath();
          ctx.moveTo(px, py);
        }
        ctx.lineTo(x, y);
      }
      px = x;
      py = y;
    }
    if (run >= 0) ctx.stroke();
  }
}
