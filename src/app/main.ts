import { createAudio } from '../audio';
import type { ActionEvent } from '../core/events';
import { createOverlay, createTuner, type Overlay } from '../debug';
import { combineInputs, createGamepadInput, createKeyboardInput, createTouchInput } from '../input';
import { addHighScore, loadHighScores, type ScoreEntry } from '../persist/highscores';
import { loadSettings, saveSettings } from '../persist/settings';
import { type CameraMode, createRenderer } from '../render';
import { ALL_MODES, createRules, DEFAULT_HIGH_SCORES } from '../rules';
import { createGame, type Game } from '../sim/game';
import { expedition } from '../table/tables/expedition';
import { testbench } from '../table/tables/testbench';
import { DmdDirector } from '../ui/dmd';
import { createDmdCanvas, paintDmd } from '../ui/dmdCanvas';
import { startLoop } from './loop';

declare global {
  interface Window {
    __pinball?: { ready: boolean; game: Game; frames: number };
  }
}

const query = new URLSearchParams(location.search);
const root = document.getElementById('app');
if (!root) throw new Error('missing #app');

const def = query.get('table') === 'testbench' ? testbench : expedition;
const seed = Number(query.get('seed') ?? Date.now() % 100000) || 1;
let scores: ScoreEntry[] = loadHighScores() ?? [...DEFAULT_HIGH_SCORES];
const game = createGame(def, createRules({ seed, highScores: scores, modes: ALL_MODES }));

// Display: a DOM canvas pinned to the top; the 3D backbox shows the same canvas as a texture.
const dmd = new DmdDirector();
const dmdView = createDmdCanvas(4);
// The canvas itself stays off-screen; it only feeds the backbox texture.

const stage = document.createElement('div');
Object.assign(stage.style, { position: 'absolute', inset: '0' });
root.appendChild(stage);

const input = combineInputs(
  createKeyboardInput(window),
  createTouchInput(stage, () => ({ width: stage.clientWidth, height: stage.clientHeight })),
  createGamepadInput(() => navigator.getGamepads?.() ?? []),
);

const audio = createAudio();
void audio.preload();
// Browsers only start audio from a user gesture.
const unlock = (): void => void audio.unlock();
window.addEventListener('pointerdown', unlock);
// With the default of touchstart cancelled below, iOS counts only touchend as the gesture.
window.addEventListener('touchend', unlock);

// A held flipper is a long press to the browser: iOS answers with the text magnifier, Android with
// a context menu. CSS alone does not stop the magnifier; cancelling touchstart does. Pointer events
// still fire, but clicks do not, so real controls are left alone.
const CONTROLS = 'button, input, select, textarea, a';
const onControl = (e: Event): boolean => e.target instanceof Element && e.target.closest(CONTROLS) !== null;
const cancelGesture = (e: Event): void => {
  if (!onControl(e)) e.preventDefault();
};
document.addEventListener('touchstart', cancelGesture, { passive: false });
for (const type of ['contextmenu', 'selectstart', 'gesturestart', 'dblclick']) {
  document.addEventListener(type, cancelGesture);
}
window.addEventListener('keydown', unlock);

const debug = query.has('debug');
const q = query.get('q');
const settings = loadSettings();
const cam = query.get('cam');
let cameraMode: CameraMode = cam === 'fixed' || cam === 'follow' ? cam : settings.camera;
const renderer = createRenderer(stage, def, {
  camera: cameraMode,
  ...(q === 'low' || q === 'high' ? { quality: q } : {}),
});
renderer.setDmdCanvas(dmdView.canvas);

// The follow camera leaves the backbox out of view, so the display is also pinned to the screen.
Object.assign(dmdView.canvas.style, {
  position: 'absolute',
  top: 'max(6px, env(safe-area-inset-top))',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'min(320px, 54vw)',
  borderRadius: '4px',
  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.6)',
  pointerEvents: 'none',
});
dmdView.canvas.style.display = 'none';
root.appendChild(dmdView.canvas);
const camButton = document.createElement('button');
camButton.type = 'button';
camButton.title = 'Switch camera (C)';
Object.assign(camButton.style, {
  position: 'absolute',
  top: 'max(6px, env(safe-area-inset-top))',
  right: 'max(6px, env(safe-area-inset-right))',
  padding: '6px 10px',
  font: '600 11px system-ui, sans-serif',
  letterSpacing: '0.08em',
  color: '#ecb030',
  background: 'rgba(20, 10, 2, 0.7)',
  border: '1px solid rgba(236, 176, 48, 0.5)',
  borderRadius: '4px',
  cursor: 'pointer',
});
root.appendChild(camButton);
function applyCameraMode(): void {
  renderer.setCameraMode(cameraMode);
  camButton.textContent = cameraMode === 'follow' ? 'FOLLOW' : 'FIXED';
}
function toggleCamera(): void {
  cameraMode = cameraMode === 'follow' ? 'fixed' : 'follow';
  saveSettings({ ...settings, camera: cameraMode });
  applyCameraMode();
}
applyCameraMode();
// The follow camera only applies to landscape screens, so the switch is hidden on upright ones.
function showCamButton(): void {
  camButton.style.display = stage.clientWidth >= stage.clientHeight ? '' : 'none';
}
showCamButton();
camButton.addEventListener('click', () => {
  toggleCamera();
  // Keep Space and Enter on the game instead of on the focused button.
  camButton.blur();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC' && !e.repeat) toggleCamera();
});

let overlay: Overlay | null = null;
const loop = startLoop({
  step(first) {
    game.step(first ? takeActions() : undefined);
  },
  frame(now) {
    const out = game.drain();
    for (const e of out.phys) audio.handlePhys(e);
    for (const fx of out.effects) {
      if (fx.type === 'dmd') dmd.handle(fx, now);
      else if (fx.type === 'sound') audio.play(fx.cue, { x: fx.x, gain: fx.gain });
      else if (fx.type === 'music') audio.music(fx.track, fx.fadeMs);
      else if (fx.type === 'flasher') renderer.flash(fx.id, fx.ms);
      else if (fx.type === 'shake') renderer.shake(fx.amount);
      else if (fx.type === 'hiscore') scores = addHighScore(scores, { name: fx.name, score: fx.score });
    }
    paintDmd(dmdView.ctx, dmd.render(game.view(), now), 4);
    const snap = game.snapshot();
    for (const b of snap.balls) audio.setRoll(b.id, b.heldBy || b.z > 5 ? 0 : Math.hypot(b.vx, b.vy), b.x);
    for (const id of rolling) if (!snap.balls.some((b) => b.id === id)) audio.setRoll(id, 0, 257);
    rolling = snap.balls.map((b) => b.id);
    audio.update(now);
    renderer.render(snap, game.view(), now);
    dmdView.canvas.style.display = renderer.displayInView ? 'none' : 'block';
    overlay?.draw(snap, out.phys, now);
    if (window.__pinball) window.__pinball.frames++;
  },
});

if (debug) {
  overlay = createOverlay(stage, def, {
    spawnBall: (x, y, vx, vy) => {
      game.world.addBall(x, y, vx, vy);
    },
    setPaused: (p) => loop.setPaused(p),
    stepOnce: () => loop.stepOnce(),
  });
  createTuner(root, game.world.params);
}
window.addEventListener('resize', () => {
  renderer.resize();
  showCamButton();
  overlay?.resize();
});

let rolling: number[] = [];
let autoplayStarted = false;
function takeActions(): ActionEvent[] {
  const actions = input.poll();
  for (const a of actions) if (a.action === 'pause' && a.pressed) loop.setPaused(!loop.isPaused());
  // Smoke tests start a game without any input device.
  if (query.has('autoplay') && !autoplayStarted) {
    autoplayStarted = true;
    actions.push(
      { type: 'action', action: 'start', pressed: true },
      { type: 'action', action: 'start', pressed: false },
    );
  }
  return actions;
}

window.__pinball = { ready: true, game, frames: 0 };
