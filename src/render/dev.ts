// Renderer dev page: draws the test bench with a synthetic, time-driven world.
import type { GameView, LampMode, LampSetting } from '../core/events';
import type { LampId } from '../core/ids';
import type { FlipperState, WorldSnapshot } from '../core/types';
import { DEG } from '../core/units';
import type { FlipperDef, InsertDef } from '../table/schema';
import { testbench } from '../table/tables/testbench';
import { createRenderer, type Quality, rendererStats } from './index';

declare global {
  interface Window {
    __renderDev?: { ready: boolean; frames: number; calls?: number; triangles?: number };
  }
}

const app = document.getElementById('app');
if (!app) throw new Error('missing #app');
const q = new URLSearchParams(location.search).get('q');
const quality: Quality | undefined = q === 'low' || q === 'high' ? q : undefined;
const renderer = createRenderer(app, testbench, quality ? { quality } : {});

const flipperDefs = testbench.elements.filter((e): e is FlipperDef => e.kind === 'flipper');
const inserts = testbench.elements.filter((e): e is InsertDef => e.kind === 'insert');
const dropIds = testbench.elements.flatMap((e) => (e.kind === 'dropBank' ? e.targets.map((t) => t.id) : []));
const spinnerIds = testbench.elements.flatMap((e) => (e.kind === 'spinner' ? [e.id] : []));

const flippers: FlipperState[] = flipperDefs.map((f) => ({ id: f.id, angle: f.restDeg * DEG, omega: 0 }));
const snap: WorldSnapshot = {
  step: 0,
  balls: [
    { id: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, spin: 0, layer: 0, heldBy: null },
    { id: 2, x: 0, y: 0, z: 0, vx: 0, vy: 0, spin: 0, layer: 0, heldBy: null },
  ],
  flippers,
  drops: {},
  spinners: {},
  plunger: 0,
};
const lamps = new Map<LampId, LampSetting>();
const view: GameView = {
  phase: 'play',
  tilted: false,
  ballNo: 1,
  score: 0,
  bonusX: 1,
  mode: null,
  modeMs: 0,
  modeShotsLeft: 0,
  ballSaveMs: 0,
  ballsLocked: 0,
  ballsInPlay: 2,
  extraBalls: 0,
  lamps,
};
const MODES: readonly LampMode[] = ['on', 'blink', 'pulse', 'off'];

const dmd = document.createElement('canvas');
dmd.width = 128;
dmd.height = 32;
const dmdCtx = dmd.getContext('2d');
renderer.setDmdCanvas(dmd);

const statsEl = document.getElementById('stats');
let frames = 0;

function update(t: number): void {
  const s = t / 1000;
  const [b1, b2] = snap.balls;
  if (b1) {
    b1.x = 200 + 140 * Math.sin(s * 0.7);
    b1.y = 330 + 220 * Math.sin(s * 1.1 + 1);
  }
  if (b2) {
    b2.x = 190 + 120 * Math.sin(s * 1.3 + 2);
    b2.y = 250 + 120 * Math.cos(s * 0.9);
  }
  const up = s % 1 < 0.5;
  flipperDefs.forEach((f, i) => {
    const st = flippers[i];
    if (st) st.angle = (up ? f.upDeg : f.restDeg) * DEG;
  });
  const dropsUp = Math.floor(s / 2) % 2 === 0;
  for (const id of dropIds) snap.drops[id] = dropsUp;
  for (const id of spinnerIds) snap.spinners[id] = s * 9;
  snap.plunger = (s % 3) / 3;
  inserts.forEach((e, i) => {
    const mode = MODES[(Math.floor(s / 2) + i) % MODES.length] ?? 'on';
    lamps.set(e.lamp, { mode, hz: 3 });
  });
  if (dmdCtx) {
    dmdCtx.fillStyle = '#000';
    dmdCtx.fillRect(0, 0, 128, 32);
    dmdCtx.fillStyle = '#ff8a1e';
    dmdCtx.font = 'bold 14px monospace';
    dmdCtx.fillText('TEST BENCH', 22, 15);
    dmdCtx.font = '10px monospace';
    dmdCtx.fillText(String(Math.floor(s * 100)).padStart(8, '0'), 40, 28);
  }
}

function frame(t: number): void {
  update(t);
  renderer.render(snap, view, t);
  frames++;
  const st = rendererStats(renderer);
  window.__renderDev = { ready: true, frames, calls: st?.calls, triangles: st?.triangles };
  if (statsEl && frames % 30 === 1 && st) statsEl.textContent = `calls ${st.calls}  tris ${st.triangles}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
