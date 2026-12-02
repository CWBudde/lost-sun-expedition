// Lost Sun Expedition on the ThreeRT path tracer (desktop, `threert-render play`).
//
// The browser build is untouched: this entry reuses the headless game (physics + rules) and the browser renderer's
// three.js scene builders, then mirrors that scene into ThreeRT (bridge.ts). QuickJS runs the simulation at its fixed
// 2000 steps/s inside the frame script.
import { defineGame, type FrameContext, hud } from '@threert/gameplay';
import {
  DataTexture,
  DirectionalLight,
  PerspectiveCamera,
  Mesh as RMesh,
  Object3D as RObject,
  PlaneGeometry as RPlane,
  MeshStandardMaterial as RStandard,
  Scene,
  SkyColor,
} from '@threert/scene';
import { RepeatWrapping, Texture as ThreeTexture, Vector3 } from 'three';
import type { ActionEvent } from '../src/core/events';
import type { Action } from '../src/core/ids';
import { DMD_H, DMD_W } from '../src/core/types';
import { DT, STEP_HZ } from '../src/core/units';
import { buildTableScene } from '../src/render/build';
import { CameraRig } from '../src/render/camera';
import type { LampController } from '../src/render/lamps';
import { machineLayout, tableToWorld } from '../src/render/layout';
import { createMaterials, type StoneMaps, type TextureProvider } from '../src/render/materials';
import { buildRoom } from '../src/render/room';
import { ALL_MODES, createRules, DEFAULT_HIGH_SCORES } from '../src/rules';
import { createGame, type Game } from '../src/sim/game';
import { expedition } from '../src/table/tables/expedition';
import { DmdDirector } from '../src/ui/dmd';
import { Bridge, MM } from './bridge';

const WIDTH = 1280;
const HEIGHT = 720;
/** Never simulate more than this many steps in one frame: the frame budget is 50 ms. */
const MAX_STEPS = 120;
/** Script time the simulation may take per frame, of the runtime's 50 ms. */
const SIM_BUDGET_MS = 26;
/** Key light illuminance: mid-grey at the camera's EV 5.5 needs about 100 lux. */
const KEY_LUX = 110;
/** Ball meshes mirrored up front: the wizard mode runs 4 balls, plus headroom for a re-serve during a drain and stills. */
const MAX_BALLS = 6;

/** A texture the bridge hands to ThreeRT as a file under native/assets (`bun native/bake.ts`). */
function file(uri: string, repeat = true): ThreeTexture {
  const t = new ThreeTexture();
  t.userData.uri = uri;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

function stone(name: string): StoneMaps {
  return {
    map: file(`baked/${name}-map.png`),
    normalMap: file(`baked/${name}-normal.png`),
    roughnessMap: file(`baked/${name}-rough.png`),
  };
}

const wood = file('baked/wood.png');

/** The page's textures as files: its webp art converted to png, its canvases drawn once by the page's own code. */
const nativeTextures: TextureProvider = {
  wood: () => wood,
  floor: () => stone('floor'),
  wall: () => stone('wall'),
  // The placeholder playfield is never seen: the painted one replaces it.
  playfield: () => new ThreeTexture(),
  load(path, onLoad) {
    onLoad(file(path.replace(/\.webp$/, '.png'), false));
  },
};

const def = expedition;
const layout = machineLayout(def.width, def.height, def.inclineDeg);

let game: Game;
let dmd: DmdDirector;
let rig: CameraRig;
let bridge: Bridge;
let lampsUpdate: (nowMs: number) => void;
let lamps: LampController;
let dmdTexture: DataTexture;
let dmdWords: Uint32Array;
let dmdPrev: Uint8Array;
const timing = { sim: 0, dmd: 0, lamps: 0, sync: 0, frames: 0 };
let acc = 0;
let simMs = 0;
let frames = 0;
let stepsTotal = 0;
const pending: ActionEvent[] = [];

const KEYS: Array<[Action, string[]]> = [
  ['flipL', ['Shift', 'Z', 'Left', 'A']],
  ['flipR', ['Slash', 'M', 'Right', 'D']],
  ['plunge', ['Space', 'Enter', 'Down']],
  ['start', ['1', 'S']],
  ['nudgeL', ['Q']],
  ['nudgeR', ['E']],
  ['nudgeUp', ['W']],
];
const held = new Map<Action, boolean>();

/** Texels a DMD dot spans; the first row and column of each dot is the dark gap between dots. */
const DOT = 2;
/** Amber shades per dot level, packed as little-endian RGBA words. */
const SHADES = [
  [42, 20, 4],
  [110, 60, 14],
  [184, 112, 30],
  [255, 176, 48],
].map(([r = 0, g = 0, b = 0]) => (255 << 24) | (b << 16) | (g << 8) | r);
const GAP = (255 << 24) | (2 << 16) | (10 << 8) | 20;

function dmdPixels(buf: Uint8Array, out: Uint32Array): void {
  // Only the lit texel of each dot is written: the gaps are filled once (setup) and never change.
  const W = DMD_W * DOT;
  for (let y = 0; y < DMD_H; y++) {
    const row = (y * DOT + 1) * W + 1;
    for (let x = 0; x < DMD_W; x++) out[row + x * DOT] = SHADES[buf[y * DMD_W + x] ?? 0] ?? GAP;
  }
}

function setup() {
  const seed = 1 + (Date.now() % 100000);
  game = createGame(def, createRules({ seed, highScores: [...DEFAULT_HIGH_SCORES], modes: ALL_MODES }));
  dmd = new DmdDirector();

  const mats = createMaterials(def, nativeTextures);
  const built = buildTableScene(def, layout, mats, () => {});
  const room = buildRoom(layout, mats);
  bridge = new Bridge({
    pointLightScale: 4e-5,
    emissiveNits: 14,
    insertNits: 120,
    flameNits: 35,
    ballNits: 45,
    skipGlass: true,
  });
  // The bridge mirrors the scene once, so a ball mesh created later would never show: allocate them all up front.
  built.dyn.ensureBalls(MAX_BALLS);
  lamps = built.lamps;
  bridge.add(built.root);
  bridge.add(room.group);
  lampsUpdate = (now) => {
    built.dyn.update(game.snapshot(), 16);
    built.lamps.update(game.view(), now);
    room.update(now);
    // three.js refreshes world matrices while rendering; here nothing renders it, so do it before mirroring.
    built.root.updateMatrixWorld();
    room.group.updateMatrixWorld();
  };

  const scene = new Scene();
  scene.environment = new SkyColor(0x0a0705, 0.4);
  scene.add(bridge.root);

  // The display: 128×32 amber dots on the backbox, as emission.
  const d = layout.display;
  dmdTexture = new DataTexture(DMD_W * DOT, DMD_H * DOT, new Uint8Array(DMD_W * DOT * DMD_H * DOT * 4));
  dmdWords = new Uint32Array(dmdTexture.pixels.buffer);
  dmdWords.fill(GAP);
  dmdPrev = new Uint8Array(DMD_W * DMD_H).fill(255);
  dmdTexture.wrap = 'clamp';
  const screen = new RMesh(
    new RPlane(d.w * MM, d.h * MM),
    new RStandard({
      name: 'dmd',
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: dmdTexture,
      emissiveIntensity: 40,
    }),
  );
  screen.position.set(d.cx * MM, d.cy * MM, (d.cz + 0.5) * MM);
  scene.add(screen);

  // Key light as in the page: upper left, a little toward the player; area lights would show up in view.
  const centre = tableToWorld(layout, def.width / 2, def.height / 2, 0, new Vector3());
  const key = new DirectionalLight(0xfff4e6, KEY_LUX);
  key.position.set(
    (centre.x - def.width * 0.9) * MM,
    (centre.y + def.height * 1.3) * MM,
    (centre.z + def.height * 0.35) * MM,
  );
  const aim = new RObject();
  aim.position.set(centre.x * MM, centre.y * MM, centre.z * MM);
  key.target = aim;
  key.angularDiameter = 4;
  scene.add(key, aim);

  rig = new CameraRig(def.width, def.height, def.inclineDeg);
  rig.setMode('fixed');
  rig.setAspect(WIDTH / HEIGHT);
  const camera = new PerspectiveCamera(rig.camera.fov, WIDTH / HEIGHT, 0.05, 60);
  camera.setManualExposure(5.5);
  scene.add(camera);
  placeCamera(camera, 0);

  console.log(`pinball native: ${JSON.stringify(bridge.stats)}`);
  return {
    scene,
    camera,
    options: { name: 'lost-sun-expedition', preset: 'preview' as const, width: WIDTH, height: HEIGHT },
  };
}

function placeCamera(camera: PerspectiveCamera, nowMs: number): void {
  const focus = game.snapshot().balls.map((b) => ({ y: b.y, vy: b.vy, held: b.heldBy !== null }));
  rig.update(nowMs, focus);
  const c = rig.camera;
  camera.position.set(c.position.x * MM, c.position.y * MM, c.position.z * MM);
  camera.quaternion.set(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w);
  camera.fov = c.fov;
}

function readInput(f: FrameContext<StillState>): void {
  for (const [action, keys] of KEYS) {
    const was = held.get(action) ?? false;
    const down = keys.some((k) => f.input.down(k));
    // A tap shorter than a frame shows only as an edge: press and release it in the same step.
    const tapped = keys.some((k) => f.input.pressed(k));
    if (!was && (down || tapped)) pending.push({ type: 'action', action, pressed: true });
    if (!down && (was || tapped)) pending.push({ type: 'action', action, pressed: false });
    held.set(action, down);
  }
}

/** `render --state` can place balls for stills: `{"balls": [[x, y], ...]}` in table mm. */
interface StillState {
  balls?: Array<[number, number]>;
}
let placed: StillState['balls'];

function frame(f: FrameContext<StillState>): void {
  const nowMs = f.time * 1000;
  if (f.state.balls !== placed) {
    placed = f.state.balls;
    for (const [x, y] of placed ?? []) game.world.addBall(x, y, 0, 0);
  }
  readInput(f);
  const t0 = performance.now();
  acc += f.dt;
  let steps = Math.min(MAX_STEPS, Math.floor(acc / DT));
  acc -= steps * DT;
  if (acc > DT * MAX_STEPS) acc = 0;
  // A still render (dt 0) still shows a settled table.
  if (f.dt === 0 && frames === 0) steps = 1;
  // The runtime aborts a frame script after 50 ms, which would cut a physics step in half. Stop stepping well before
  // that and carry the rest: on a slow frame the game runs slower instead of breaking.
  let done = 0;
  for (; done < steps; done++) {
    game.step(done === 0 ? pending.splice(0) : undefined);
    if ((done & 7) === 7 && performance.now() - t0 > SIM_BUDGET_MS) break;
  }
  if (done < steps) acc = Math.min(acc + (steps - done - 1) * DT, DT * MAX_STEPS);
  steps = done + (done < steps ? 1 : 0);
  simMs += performance.now() - t0;
  stepsTotal += steps;
  frames++;

  const out = game.drain();
  for (const fx of out.effects) {
    if (fx.type === 'dmd') dmd.handle(fx, nowMs);
    else if (fx.type === 'shake') rig.shake(fx.amount, nowMs);
    // Flashers are not in the lamp map, so the lamp update alone never lights them.
    else if (fx.type === 'flasher') lamps.flash(fx.id, nowMs + fx.ms, nowMs);
  }
  const t1 = performance.now();
  const buf = dmd.render(game.view(), nowMs);
  let changed = false;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] !== dmdPrev[i]) {
      changed = true;
      break;
    }
  }
  if (changed) {
    dmdPrev.set(buf);
    dmdPixels(buf, dmdWords);
    dmdTexture.needsUpdate = true;
  }
  const t2 = performance.now();
  lampsUpdate(nowMs);
  const t3 = performance.now();
  bridge.sync();
  const t4 = performance.now();
  timing.sim += t1 - t0;
  timing.dmd += t2 - t1;
  timing.lamps += t3 - t2;
  timing.sync += t4 - t3;
  timing.frames++;
  placeCamera(f.camera, nowMs);

  const v = game.view();
  hud.set({
    items: [
      { type: 'text', anchor: 'top-left', label: 'Score', text: String(v.score), size: 'large' },
      { type: 'text', anchor: 'top-right', label: 'Ball', text: v.ballNo > 0 ? String(v.ballNo) : '-' },
    ],
  });
  if (timing.frames === 60) {
    const n = timing.frames;
    console.log(
      `script ms/frame: sim ${(timing.sim / n).toFixed(1)} (${(stepsTotal / frames).toFixed(0)} steps, ` +
        `${((stepsTotal / Math.max(1, simMs)) * 1000).toFixed(0)} steps/s, ${STEP_HZ} needed), ` +
        `dmd ${(timing.dmd / n).toFixed(1)}, lamps ${(timing.lamps / n).toFixed(1)}, sync ${(timing.sync / n).toFixed(1)}`,
    );
    timing.sim = timing.dmd = timing.lamps = timing.sync = timing.frames = 0;
  }
}

export default defineGame<StillState>({
  state: {},
  pointer: 'free',
  setup,
  frame,
  handlers: {
    /** Debugging and stills: drop balls onto the playfield (`{"cmd":"event","type":"drop","payload":{"balls":[[x,y]]}}`). */
    drop(tx, ev: StillState) {
      tx.state.balls = ev.balls ?? [];
    },
  },
});
