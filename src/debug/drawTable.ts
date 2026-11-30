import type { MaterialId } from '../core/ids';
import type { ElementDef, InsertDef, Pt, TableDef } from '../table/schema';
import { elementAnchor } from './geom';
import { toCanvas, type ViewTransform } from './view';

export interface DrawTableOptions {
  /** Draw only elements on this layer, or every layer when null. */
  layerFilter: number | null;
  showIds: boolean;
}

export const MATERIAL_COLORS: Record<MaterialId, string> = {
  steel: '#9fb4c8',
  wood: '#b98a4e',
  plastic: '#d6d6d6',
  rubber: '#e05a4f',
  flipperRubber: '#ff8a3c',
};

const RAMP_TINT = '#b388ff';
const ROLLOVER = '#4cd964';
const KICKBACK = '#ff9f1a';
const PLUNGER = '#3fd0e0';
const DRAIN = '#ff3b30';
const LABEL = '#e8e8e8';
const D2R = Math.PI / 180;

/** Draws the static table definition (everything except flippers, which move). */
export function drawTable(
  ctx: CanvasRenderingContext2D,
  def: TableDef,
  v: ViewTransform,
  opts: DrawTableOptions,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const el of def.elements) {
    const layer = el.layer ?? 0;
    if (opts.layerFilter !== null && layer !== opts.layerFilter) continue;
    if (el.kind === 'flipper') continue;
    ctx.save();
    drawElement(ctx, v, el);
    ctx.restore();
    if (opts.showIds) drawLabel(ctx, v, el);
  }
  for (const s of def.spawns) {
    if (opts.layerFilter !== null && (s.layer ?? 0) !== opts.layerFilter) continue;
    const [x, y] = toCanvas(v, s.at[0], s.at[1]);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x - 4, y - 4);
    ctx.lineTo(x + 4, y + 4);
    ctx.moveTo(x + 4, y - 4);
    ctx.lineTo(x - 4, y + 4);
    ctx.stroke();
    if (opts.showIds) text(ctx, s.id, x + 6, y - 6);
  }
  ctx.restore();
}

function drawElement(ctx: CanvasRenderingContext2D, v: ViewTransform, el: ElementDef): void {
  const s = v.scale;
  const elevated = (el.layer ?? 0) >= 1;
  ctx.setLineDash([]);
  switch (el.kind) {
    case 'wall': {
      wallStyle(ctx, MATERIAL_COLORS[el.material], elevated);
      polyline(ctx, v, el.pts, el.closed ?? false);
      ctx.stroke();
      return;
    }
    case 'arc': {
      wallStyle(ctx, MATERIAL_COLORS[el.material], elevated);
      const [x, y] = toCanvas(v, el.center[0], el.center[1]);
      ctx.beginPath();
      // y is flipped, so a counter-clockwise table arc is an anticlockwise canvas arc of negated angles.
      ctx.arc(x, y, el.radius * s, -el.a0 * D2R, -el.a1 * D2R, true);
      ctx.stroke();
      return;
    }
    case 'post': {
      ctx.strokeStyle = elevated ? RAMP_TINT : MATERIAL_COLORS[el.material];
      ctx.lineWidth = 1.5;
      circle(ctx, v, el.center, el.radius);
      ctx.stroke();
      return;
    }
    case 'bumper': {
      ctx.strokeStyle = '#ff5ea8';
      ctx.fillStyle = 'rgba(255, 94, 168, 0.25)';
      ctx.lineWidth = 1.5;
      circle(ctx, v, el.center, el.radius);
      ctx.fill();
      ctx.stroke();
      return;
    }
    case 'sling': {
      ctx.strokeStyle = MATERIAL_COLORS.rubber;
      ctx.lineWidth = 1;
      polyline(ctx, v, [el.a, el.b, el.c], true);
      ctx.stroke();
      ctx.lineWidth = 4;
      polyline(ctx, v, [el.a, el.b], false);
      ctx.stroke();
      return;
    }
    case 'standup': {
      ctx.strokeStyle = '#ffd60a';
      target(ctx, v, el.center, el.width, el.normalDeg);
      return;
    }
    case 'dropBank': {
      ctx.strokeStyle = '#ffd60a';
      for (const t of el.targets) target(ctx, v, t.center, el.width, el.normalDeg);
      return;
    }
    case 'rollover': {
      ctx.strokeStyle = ROLLOVER;
      ctx.lineWidth = 1;
      circle(ctx, v, el.center, el.radius);
      ctx.stroke();
      return;
    }
    case 'kickback': {
      ctx.strokeStyle = KICKBACK;
      ctx.lineWidth = 1;
      circle(ctx, v, el.center, el.radius);
      ctx.stroke();
      arrow(ctx, v, el.center, el.dirDeg * D2R, el.radius * 2);
      return;
    }
    case 'plunger': {
      ctx.strokeStyle = PLUNGER;
      ctx.lineWidth = 1;
      circle(ctx, v, el.rest, el.radius);
      ctx.stroke();
      arrow(ctx, v, el.rest, el.dirDeg * D2R, el.radius * 2);
      return;
    }
    case 'saucer': {
      ctx.strokeStyle = '#f2f2f2';
      ctx.lineWidth = 1;
      circle(ctx, v, el.center, el.radius);
      ctx.stroke();
      circle(ctx, v, el.center, el.radius * 0.6);
      ctx.stroke();
      arrow(ctx, v, el.center, el.ejectDeg * D2R, el.radius * 2);
      return;
    }
    case 'spinner': {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 3]);
      polyline(ctx, v, [el.a, el.b], false);
      ctx.stroke();
      return;
    }
    case 'gate': {
      ctx.strokeStyle = el.open ? '#8e8e93' : '#c7c7cc';
      ctx.lineWidth = 2;
      polyline(ctx, v, [el.a, el.b], false);
      ctx.stroke();
      ctx.lineWidth = 1;
      arrow(ctx, v, mid(el.a, el.b), leftNormal(el.a, el.b), 14);
      return;
    }
    case 'drain': {
      ctx.strokeStyle = DRAIN;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      polyline(ctx, v, [el.a, el.b], false);
      ctx.stroke();
      return;
    }
    case 'portal': {
      ctx.strokeStyle = RAMP_TINT;
      ctx.lineWidth = 2;
      polyline(ctx, v, [el.a, el.b], false);
      ctx.stroke();
      ctx.lineWidth = 1;
      const m = mid(el.a, el.b);
      const dir = leftNormal(el.a, el.b);
      arrow(ctx, v, m, dir, 16);
      const [x, y] = toCanvas(v, m[0] + Math.cos(dir) * 20, m[1] + Math.sin(dir) * 20);
      text(ctx, `${el.from}→${el.to}`, x + 2, y, RAMP_TINT);
      return;
    }
    case 'rampSurface': {
      ctx.strokeStyle = 'rgba(179, 136, 255, 0.22)';
      ctx.lineWidth = 2 * el.halfWidth * s;
      polyline(ctx, v, el.path, false);
      ctx.stroke();
      heights(ctx, v, el.path, el.heights);
      return;
    }
    case 'wireRail': {
      ctx.strokeStyle = MATERIAL_COLORS.steel;
      ctx.lineWidth = 1;
      const off = 4;
      offsetPolyline(ctx, v, el.path, off);
      ctx.stroke();
      offsetPolyline(ctx, v, el.path, -off);
      ctx.stroke();
      heights(ctx, v, el.path, el.heights);
      return;
    }
    case 'insert': {
      ctx.strokeStyle = el.color;
      ctx.lineWidth = 1.5;
      insertShape(ctx, v, el);
      ctx.stroke();
      return;
    }
    case 'plastic': {
      ctx.strokeStyle = '#8e8e93';
      ctx.lineWidth = 0.75;
      polyline(ctx, v, el.outline, true);
      ctx.stroke();
      return;
    }
    case 'flasher': {
      ctx.fillStyle = el.color;
      circle(ctx, v, el.center, 6);
      ctx.fill();
      return;
    }
    case 'flipper':
      return;
  }
}

function wallStyle(ctx: CanvasRenderingContext2D, color: string, elevated: boolean): void {
  ctx.lineWidth = 2;
  if (elevated) {
    ctx.strokeStyle = RAMP_TINT;
    ctx.setLineDash([6, 4]);
  } else {
    ctx.strokeStyle = color;
  }
}

function polyline(
  ctx: CanvasRenderingContext2D,
  v: ViewTransform,
  pts: readonly Pt[],
  closed: boolean,
): void {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = toCanvas(v, p[0], p[1]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (closed && pts.length > 2) {
    const p = pts[0];
    if (p) {
      const [x, y] = toCanvas(v, p[0], p[1]);
      ctx.lineTo(x, y);
    }
  }
}

/** Polyline shifted sideways by `off` mm, using per-vertex averaged normals. */
function offsetPolyline(
  ctx: CanvasRenderingContext2D,
  v: ViewTransform,
  pts: readonly Pt[],
  off: number,
): void {
  const shifted: Pt[] = pts.map((p, i) => {
    const prev = pts[i - 1] ?? p;
    const next = pts[i + 1] ?? p;
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / len) * off, p[1] + (dx / len) * off];
  });
  polyline(ctx, v, shifted, false);
}

function circle(ctx: CanvasRenderingContext2D, v: ViewTransform, c: Pt, r: number): void {
  const [x, y] = toCanvas(v, c[0], c[1]);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r * v.scale), 0, Math.PI * 2);
}

/** Short thick face perpendicular to the normal, plus a tick along the normal. */
function target(
  ctx: CanvasRenderingContext2D,
  v: ViewTransform,
  c: Pt,
  width: number,
  normalDeg: number,
): void {
  const n = normalDeg * D2R;
  const tx = -Math.sin(n) * (width / 2);
  const ty = Math.cos(n) * (width / 2);
  ctx.lineWidth = 4;
  polyline(
    ctx,
    v,
    [
      [c[0] - tx, c[1] - ty],
      [c[0] + tx, c[1] + ty],
    ],
    false,
  );
  ctx.stroke();
  ctx.lineWidth = 1;
  polyline(ctx, v, [c, [c[0] + Math.cos(n) * 8, c[1] + Math.sin(n) * 8]], false);
  ctx.stroke();
}

/** Arrow from `from` along table angle `ang` (radians), `len` mm long. */
function arrow(ctx: CanvasRenderingContext2D, v: ViewTransform, from: Pt, ang: number, len: number): void {
  const tip: Pt = [from[0] + Math.cos(ang) * len, from[1] + Math.sin(ang) * len];
  const head = Math.min(6, len * 0.4);
  const l: Pt = [tip[0] - Math.cos(ang - 0.5) * head, tip[1] - Math.sin(ang - 0.5) * head];
  const r: Pt = [tip[0] - Math.cos(ang + 0.5) * head, tip[1] - Math.sin(ang + 0.5) * head];
  polyline(ctx, v, [from, tip], false);
  ctx.stroke();
  polyline(ctx, v, [l, tip, r], false);
  ctx.stroke();
}

function heights(
  ctx: CanvasRenderingContext2D,
  v: ViewTransform,
  path: readonly Pt[],
  hs: readonly number[],
): void {
  path.forEach((p, i) => {
    const h = hs[i];
    if (h === undefined) return;
    const [x, y] = toCanvas(v, p[0], p[1]);
    text(ctx, `${Math.round(h)}`, x + 3, y - 3, RAMP_TINT);
  });
}

function insertShape(ctx: CanvasRenderingContext2D, v: ViewTransform, el: InsertDef): void {
  const [w, l] = el.size;
  if (el.shape === 'circle') {
    circle(ctx, v, el.center, w / 2);
    return;
  }
  let local: Pt[];
  if (el.shape === 'star') {
    local = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? w / 2 : w / 5;
      // Points start along +x so `rotDeg` turns the star like every other shape.
      const a = (i * Math.PI) / 5;
      local.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  } else if (el.shape === 'rect') {
    // Length runs along the rotation direction, width across it (same convention as arrows).
    local = [
      [-l / 2, -w / 2],
      [l / 2, -w / 2],
      [l / 2, w / 2],
      [-l / 2, w / 2],
    ];
  } else {
    // Arrow pointing along local +x (the rotDeg direction): tip, then the base corners.
    local = [
      [l / 2, 0],
      [-l / 2, w / 2],
      [-l / 4, 0],
      [-l / 2, -w / 2],
    ];
  }
  const rot = (el.rotDeg ?? 0) * D2R;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const pts = local.map((p): Pt => [el.center[0] + p[0] * c - p[1] * s, el.center[1] + p[0] * s + p[1] * c]);
  polyline(ctx, v, pts, true);
}

function drawLabel(ctx: CanvasRenderingContext2D, v: ViewTransform, el: ElementDef): void {
  const a = elementAnchor(el);
  const [x, y] = toCanvas(v, a[0], a[1]);
  const id = el.id.replace(/^el\./, '');
  text(ctx, id, x + 5, y - 5);
  if (el.kind === 'dropBank') {
    for (const t of el.targets) {
      const [tx, ty] = toCanvas(v, t.center[0], t.center[1]);
      text(ctx, `${t.id.replace(/^el\./, '')} ${t.switch}`, tx + 5, ty + 12, '#ffd60a');
    }
    return;
  }
  if ('switch' in el && el.switch !== undefined) text(ctx, el.switch, x + 5, y + 5, '#ffd60a');
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color = LABEL): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = '9px monospace';
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
  ctx.restore();
}

function mid(a: Pt, b: Pt): Pt {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Angle of the left-hand normal (-(by-ay), bx-ax) of a->b. */
function leftNormal(a: Pt, b: Pt): number {
  return Math.atan2(b[0] - a[0], -(b[1] - a[1]));
}
