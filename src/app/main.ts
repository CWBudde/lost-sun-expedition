import type { ActionEvent } from '../core/events';
import { createOverlay, createTuner, type Overlay } from '../debug';
import { combineInputs, createGamepadInput, createKeyboardInput, createTouchInput } from '../input';
import { addHighScore, loadHighScores, type ScoreEntry } from '../persist/highscores';
import { createRules, DEFAULT_HIGH_SCORES } from '../rules';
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
const game = createGame(def, createRules({ seed, highScores: scores }));

// Display: a DOM canvas pinned to the top until the 3D backbox takes it over.
const dmd = new DmdDirector();
const dmdView = createDmdCanvas(4);
Object.assign(dmdView.canvas.style, {
  position: 'absolute',
  top: '0',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'min(100vw, 512px)',
  zIndex: '2',
  imageRendering: 'pixelated',
});
root.appendChild(dmdView.canvas);

const stage = document.createElement('div');
Object.assign(stage.style, { position: 'absolute', inset: '0', top: 'min(25vw, 128px)' });
root.appendChild(stage);

const input = combineInputs(
  createKeyboardInput(window),
  createTouchInput(stage, () => ({ width: stage.clientWidth, height: stage.clientHeight })),
  createGamepadInput(() => navigator.getGamepads?.() ?? []),
);

let overlay: Overlay | null = null;
const loop = startLoop({
  step(first) {
    game.step(first ? takeActions() : undefined);
  },
  frame(now) {
    const out = game.drain();
    for (const fx of out.effects) {
      if (fx.type === 'dmd') dmd.handle(fx, now);
      else if (fx.type === 'hiscore') scores = addHighScore(scores, { name: fx.name, score: fx.score });
    }
    paintDmd(dmdView.ctx, dmd.render(game.view(), now), 4);
    overlay?.draw(game.snapshot(), out.phys, now);
    if (window.__pinball) window.__pinball.frames++;
  },
});

overlay = createOverlay(stage, def, {
  spawnBall: (x, y, vx, vy) => {
    game.world.addBall(x, y, vx, vy);
  },
  setPaused: (p) => loop.setPaused(p),
  stepOnce: () => loop.stepOnce(),
});
if (query.has('debug')) createTuner(root, game.world.params);
window.addEventListener('resize', () => overlay?.resize());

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
