import type { LampId } from '../../core/ids';
import type { ElementDef, InsertDef, InsertShape, Pt, TableDef } from '../schema';

/**
 * Lost Sun Expedition. Original layout; see docs/table-design.md for the shot map and rules.
 * The lower playfield is mirrored about x = MIRROR / 2 (left wall x=10, shooter wall x=474).
 */
const MIRROR = 484;
const mx = (x: number): number => MIRROR - x;

// The orbit arch: outer guide radius R_OUT, inner guides R_IN, both centred on ARCH.
const ARCH: Pt = [258, 809];
const R_OUT = 248;
const R_IN = 214;
const onArch = (r: number, deg: number): Pt => [
  ARCH[0] + r * Math.cos((deg * Math.PI) / 180),
  ARCH[1] + r * Math.sin((deg * Math.PI) / 180),
];

const GOLD = '#ffb030';
const RED = '#ff4030';
const GREEN = '#40e070';
const BLUE = '#40a0ff';
const WHITE = '#fff4d0';

let insertNo = 0;
function insert(
  lamp: LampId,
  x: number,
  y: number,
  color: string,
  shape: InsertShape = 'circle',
  rotDeg = 0,
  label?: string,
): InsertDef {
  const size: readonly [number, number] =
    shape === 'arrow' ? [22, 30] : shape === 'star' ? [24, 24] : [18, 18];
  insertNo++;
  return {
    id: `el.insert.${insertNo}`,
    kind: 'insert',
    center: [x, y],
    shape,
    size,
    rotDeg,
    color,
    lamp,
    label,
  };
}

const walls: ElementDef[] = [
  {
    id: 'el.wall.left',
    kind: 'wall',
    material: 'wood',
    pts: [
      [10, 0],
      [10, 809],
    ],
  },
  { id: 'el.arc.outer', kind: 'arc', center: ARCH, radius: R_OUT, a0: 0, a1: 180, material: 'steel' },
  {
    id: 'el.wall.right',
    kind: 'wall',
    material: 'wood',
    pts: [
      [506, 809],
      [506, 40],
      [474, 40],
    ],
  },
  {
    id: 'el.wall.shooter',
    kind: 'wall',
    material: 'steel',
    pts: [
      [474, 40],
      [474, 760],
    ],
  },
  // Left orbit: inner guide and the inner arch up to the top-lane opening.
  {
    id: 'el.wall.orbit.l',
    kind: 'wall',
    material: 'steel',
    pts: [
      [44, 610],
      [44, 809],
    ],
  },
  { id: 'el.arc.inner.l', kind: 'arc', center: ARCH, radius: R_IN, a0: 105, a1: 180, material: 'steel' },
  // Right orbit: inner guide joining a short inner arch.
  { id: 'el.wall.orbit.r', kind: 'wall', material: 'steel', pts: [[438, 610], [438, 880], onArch(R_IN, 28)] },
  { id: 'el.arc.inner.r', kind: 'arc', center: ARCH, radius: R_IN, a0: 28, a1: 50, material: 'steel' },
  // Funnels from the arch ends into the top lanes.
  { id: 'el.wall.funnel.l', kind: 'wall', material: 'steel', pts: [onArch(R_IN, 105), [262, 960]] },
  { id: 'el.wall.funnel.r', kind: 'wall', material: 'steel', pts: [onArch(R_IN, 50), [398, 960]] },
  {
    id: 'el.wall.lane.1',
    kind: 'wall',
    material: 'steel',
    pts: [
      [262, 915],
      [262, 960],
    ],
  },
  {
    id: 'el.wall.lane.2',
    kind: 'wall',
    material: 'steel',
    pts: [
      [308, 915],
      [308, 960],
    ],
  },
  {
    id: 'el.wall.lane.3',
    kind: 'wall',
    material: 'steel',
    pts: [
      [353, 915],
      [353, 960],
    ],
  },
  {
    id: 'el.wall.lane.4',
    kind: 'wall',
    material: 'steel',
    pts: [
      [398, 915],
      [398, 960],
    ],
  },
  // Inlane/outlane dividers and the guides that feed the flippers.
  {
    id: 'el.wall.divider.l',
    kind: 'wall',
    material: 'steel',
    pts: [
      [45, 335],
      [45, 205],
      [132, 162],
    ],
  },
  {
    id: 'el.wall.divider.r',
    kind: 'wall',
    material: 'steel',
    pts: [
      [mx(45), 335],
      [mx(45), 205],
      [mx(132), 162],
    ],
  },
  { id: 'el.post.divider.l', kind: 'post', center: [45, 337], radius: 4, material: 'rubber' },
  { id: 'el.post.divider.r', kind: 'post', center: [mx(45), 337], radius: 4, material: 'rubber' },
  // Sun Gate: the pocket behind the drop bank that holds the vault saucer.
  {
    id: 'el.wall.vault',
    kind: 'wall',
    material: 'steel',
    pts: [
      [199, 735],
      [206, 818],
      [242, 834],
      [278, 818],
      [285, 735],
    ],
  },
  // Map Room: a cup behind the saucer so shots settle into it.
  { id: 'el.arc.map', kind: 'arc', center: [104, 705], radius: 26, a0: 20, a1: 200, material: 'steel' },
];

const mechanisms: ElementDef[] = [
  {
    id: 'el.flipper.l',
    kind: 'flipper',
    pivot: [146, 150],
    length: 80,
    baseRadius: 9,
    tipRadius: 5.5,
    restDeg: -30,
    upDeg: 27,
    action: 'flipL',
  },
  {
    id: 'el.flipper.r',
    kind: 'flipper',
    pivot: [mx(146), 150],
    length: 80,
    baseRadius: 9,
    tipRadius: 5.5,
    restDeg: 210,
    upDeg: 153,
    action: 'flipR',
  },
  { id: 'el.sling.l', kind: 'sling', a: [84, 335], b: [136, 205], c: [84, 228], switch: 'sw.sling.l' },
  {
    id: 'el.sling.r',
    kind: 'sling',
    a: [mx(84), 335],
    b: [mx(136), 205],
    c: [mx(84), 228],
    switch: 'sw.sling.r',
  },
  { id: 'el.drain', kind: 'drain', a: [10, 25], b: [474, 25] },
  { id: 'el.plunger', kind: 'plunger', rest: [490, 58], radius: 22, dirDeg: 90, switch: 'sw.shooter' },
  // Shooter lane exit: lets the plunged ball into the arch, sends returning balls down the right orbit.
  { id: 'el.gate.shooter', kind: 'gate', a: [474, 760], b: onArch(R_OUT, 20) },
  // Loop gate: clockwise balls (left orbit shots) pass; counter-clockwise balls (plunge, right
  // orbit) are stopped and fall into the top lanes.
  { id: 'el.gate.loop', kind: 'gate', a: onArch(R_OUT, 75), b: onArch(R_IN, 75) },
  {
    id: 'el.kickback',
    kind: 'kickback',
    center: [27, 230],
    radius: 13,
    dirDeg: 90,
    speed: 2400,
    switch: 'sw.outlane.l',
    lamp: 'lamp.kickback',
  },
  {
    id: 'el.rollover.inlane.l',
    kind: 'rollover',
    center: [65, 270],
    radius: 10,
    switch: 'sw.inlane.l',
    lamp: 'lamp.inlane.l',
  },
  {
    id: 'el.rollover.inlane.r',
    kind: 'rollover',
    center: [mx(65), 270],
    radius: 10,
    switch: 'sw.inlane.r',
    lamp: 'lamp.inlane.r',
  },
  {
    id: 'el.rollover.outlane.r',
    kind: 'rollover',
    center: [mx(27), 270],
    radius: 10,
    switch: 'sw.outlane.r',
  },
  {
    id: 'el.rollover.top.1',
    kind: 'rollover',
    center: [285, 935],
    radius: 10,
    switch: 'sw.top.1',
    lamp: 'lamp.top.1',
  },
  {
    id: 'el.rollover.top.2',
    kind: 'rollover',
    center: [330, 935],
    radius: 10,
    switch: 'sw.top.2',
    lamp: 'lamp.top.2',
  },
  {
    id: 'el.rollover.top.3',
    kind: 'rollover',
    center: [375, 935],
    radius: 10,
    switch: 'sw.top.3',
    lamp: 'lamp.top.3',
  },
  { id: 'el.rollover.orbit.l', kind: 'rollover', center: [27, 700], radius: 12, switch: 'sw.orbit.l' },
  { id: 'el.rollover.orbit.r', kind: 'rollover', center: [456, 800], radius: 12, switch: 'sw.orbit.r' },
  { id: 'el.spinner', kind: 'spinner', a: [440, 720], b: [472, 720], switch: 'sw.spinner' },
  {
    id: 'el.bumper.1',
    kind: 'bumper',
    center: [300, 852],
    radius: 28,
    switch: 'sw.bumper.1',
    lamp: 'lamp.bumper.1',
  },
  {
    id: 'el.bumper.2',
    kind: 'bumper',
    center: [368, 828],
    radius: 28,
    switch: 'sw.bumper.2',
    lamp: 'lamp.bumper.2',
  },
  {
    id: 'el.bumper.3',
    kind: 'bumper',
    center: [326, 775],
    radius: 28,
    switch: 'sw.bumper.3',
    lamp: 'lamp.bumper.3',
  },
  {
    id: 'el.standup.d',
    kind: 'standup',
    center: [304, 668],
    width: 22,
    normalDeg: 250,
    switch: 'sw.standup.d',
    lamp: 'lamp.dig.d',
  },
  {
    id: 'el.standup.i',
    kind: 'standup',
    center: [326, 648],
    width: 22,
    normalDeg: 250,
    switch: 'sw.standup.i',
    lamp: 'lamp.dig.i',
  },
  {
    id: 'el.standup.g',
    kind: 'standup',
    center: [348, 628],
    width: 22,
    normalDeg: 250,
    switch: 'sw.standup.g',
    lamp: 'lamp.dig.g',
  },
  {
    id: 'el.drops',
    kind: 'dropBank',
    width: 26,
    normalDeg: 270,
    targets: [
      { id: 'el.drop.1', center: [214, 735], switch: 'sw.drop.1', lamp: 'lamp.drop.1' },
      { id: 'el.drop.2', center: [242, 735], switch: 'sw.drop.2', lamp: 'lamp.drop.2' },
      { id: 'el.drop.3', center: [270, 735], switch: 'sw.drop.3', lamp: 'lamp.drop.3' },
    ],
  },
  {
    id: 'el.saucer.vault',
    kind: 'saucer',
    center: [242, 770],
    radius: 34,
    maxCaptureSpeed: 2500,
    ejectDeg: -92,
    ejectSpeed: 1500,
    switch: 'sw.saucer.vault',
    lamp: 'lamp.vault',
  },
  {
    id: 'el.saucer.map',
    kind: 'saucer',
    center: [104, 705],
    radius: 17,
    maxCaptureSpeed: 3000,
    ejectDeg: -62,
    ejectSpeed: 1600,
    switch: 'sw.saucer.map',
    lamp: 'lamp.map.ready',
  },
];

/**
 * Centripetal Catmull-Rom through `pts`, `steps` segments per span: the ramp's U-turn is laid out as a few
 * control points and becomes a smooth bend for physics, renderer and art alike. The ends stay where they are.
 */
function spline(pts: readonly Pt[], steps = 5): Pt[] {
  const at = (i: number): Pt => pts[Math.max(0, Math.min(pts.length - 1, i))] ?? [0, 0];
  const out: Pt[] = [at(0)];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const knot = (a: Pt, b: Pt): number => Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5, 1e-6);
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    for (let k = 1; k <= steps; k++) {
      const t = t1 + ((t2 - t1) * k) / steps;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
        const u = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      };
      const a1 = lerp(p0, p1, 0, t1);
      const a2 = lerp(p1, p2, t1, t2);
      const a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, 0, t2);
      const b2 = lerp(a2, a3, t1, t3);
      const c = lerp(b1, b2, t1, t2);
      out.push([Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10]);
    }
  }
  return out;
}

/** Heights for a path made by `spline` with the same `steps`: linear between the control heights. */
function splineHeights(h: readonly number[], steps = 5): number[] {
  const out = [h[0] ?? 0];
  for (let i = 0; i < h.length - 1; i++) {
    const a = h[i] ?? 0;
    const b = h[i + 1] ?? a;
    for (let k = 1; k <= steps; k++) out.push(a + ((b - a) * k) / steps);
  }
  return out;
}

// Rope Bridge ramp (layer 1): up the left centre, a left U-turn, then a wire rail down to the left inlane.
const ramp: ElementDef[] = [
  { id: 'el.portal.ramp.in', kind: 'portal', a: [137, 650], b: [183, 650], from: 0, to: 1 },
  { id: 'el.portal.ramp.out', kind: 'portal', a: [183, 650], b: [137, 650], from: 1, to: 0 },
  {
    id: 'el.ramp.surface',
    kind: 'rampSurface',
    layer: 1,
    halfWidth: 23,
    path: spline([
      [160, 650],
      [152, 740],
      [146, 820],
      [140, 900],
      [120, 950],
      [90, 958],
      [66, 932],
    ]),
    heights: splineHeights([0, 40, 55, 55, 55, 53, 50]),
  },
  {
    id: 'el.ramp.wall.outer',
    kind: 'wall',
    layer: 1,
    material: 'plastic',
    pts: spline([
      [183, 650],
      [175, 740],
      [169, 820],
      [163, 905],
      [140, 970],
      [88, 985],
      [48, 955],
      [44, 925],
    ]),
  },
  {
    id: 'el.ramp.wall.inner',
    kind: 'wall',
    layer: 1,
    material: 'plastic',
    pts: spline([
      [137, 650],
      [129, 740],
      [123, 820],
      [117, 890],
      [108, 922],
      [92, 930],
      [84, 925],
    ]),
  },
  {
    id: 'el.rollover.ramp',
    kind: 'rollover',
    layer: 1,
    center: [155, 700],
    radius: 14,
    switch: 'sw.ramp.enter',
  },
  {
    id: 'el.rail.ramp',
    kind: 'wireRail',
    layer: 1,
    path: [
      [64, 925],
      [64, 600],
      [65, 345],
    ],
    heights: [50, 30, 8],
    captureRadius: 16,
    exitLayer: 0,
    switch: 'sw.ramp.made',
  },
];

const inserts: ElementDef[] = [
  insert('lamp.shootagain', 242, 80, RED, 'circle', 0, 'SHOOT AGAIN'),
  insert('lamp.kickback', 27, 290, GREEN, 'arrow', 90),
  insert('lamp.inlane.l', 65, 235, WHITE),
  insert('lamp.inlane.r', mx(65), 235, WHITE),
  ...[2, 3, 4, 5, 6].map((n, i) => insert(`lamp.bonusx.${n}`, 202 + i * 20, 215, GOLD, 'circle', 0, `${n}X`)),
  insert('lamp.mission.1', 188, 330, GREEN, 'star'),
  insert('lamp.mission.2', 224, 345, GOLD, 'star'),
  insert('lamp.mission.3', 260, 345, BLUE, 'star'),
  insert('lamp.mission.4', 296, 330, RED, 'star'),
  insert('lamp.wizard', 242, 380, GOLD, 'star'),
  insert('lamp.orbit.l', 27, 575, BLUE, 'arrow', 90),
  insert('lamp.map.ready', 118, 668, GOLD, 'arrow', 125),
  insert('lamp.map.extraball', 132, 642, RED),
  insert('lamp.ramp', 164, 600, GREEN, 'arrow', 95),
  insert('lamp.ramp.jackpot', 168, 568, RED),
  insert('lamp.drop.1', 214, 705, RED),
  insert('lamp.drop.2', 242, 705, RED),
  insert('lamp.drop.3', 270, 705, RED),
  insert('lamp.lock.1', 222, 665, GOLD),
  insert('lamp.lock.2', 242, 665, GOLD),
  insert('lamp.lock.3', 262, 665, GOLD),
  insert('lamp.vault', 242, 632, GOLD, 'arrow', 90),
  insert('lamp.dig.d', 292, 648, WHITE, 'circle', 0, 'D'),
  insert('lamp.dig.i', 314, 628, WHITE, 'circle', 0, 'I'),
  insert('lamp.dig.g', 336, 608, WHITE, 'circle', 0, 'G'),
  insert('lamp.orbit.r', 456, 575, BLUE, 'arrow', 90),
  insert('lamp.spinner', 456, 640, WHITE),
  insert('lamp.top.1', 285, 895, GOLD, 'circle', 0, 'S'),
  insert('lamp.top.2', 330, 895, GOLD, 'circle', 0, 'U'),
  insert('lamp.top.3', 375, 895, GOLD, 'circle', 0, 'N'),
  { id: 'el.flasher.vault', kind: 'flasher', center: [242, 840], lamp: 'flash.vault', color: GOLD },
  { id: 'el.flasher.ramp', kind: 'flasher', center: [150, 860], lamp: 'flash.ramp', color: GREEN },
  { id: 'el.flasher.bumpers', kind: 'flasher', center: [410, 880], lamp: 'flash.bumpers', color: RED },
];

export const expedition: TableDef = {
  name: 'Lost Sun Expedition',
  layoutVersion: 2,
  width: 514,
  height: 1067,
  inclineDeg: 6.5,
  spawns: [{ id: 'spawn.plunger', at: [490, 60] }],
  elements: [...walls, ...mechanisms, ...ramp, ...inserts],
};
