import { expect, test } from 'vitest';
import type { ActionEvent } from '../../src/core/events';
import { createRng } from '../../src/core/rng';
import { STEP_HZ } from '../../src/core/units';
import { ALL_MODES, createRules } from '../../src/rules';
import { createGame } from '../../src/sim/game';
import { expedition } from '../../src/table/tables/expedition';

const act = (action: ActionEvent['action'], pressed: boolean): ActionEvent => ({
  type: 'action',
  action,
  pressed,
});

/** Plays whole games with a crude scripted player and checks that the game always finishes. */
test('a full game runs from attract to game over on the real table', () => {
  for (const seed of [1, 2, 3]) {
    const game = createGame(expedition, createRules({ seed, modes: ALL_MODES }));
    const rng = createRng(seed);
    expect(game.view().phase).toBe('attract');
    game.step([act('start', true)]);
    game.step([act('start', false)]);
    let maxScore = 0;
    let sawPlay = false;
    let flipL = false;
    let flipR = false;
    let plunging = false;
    const phases = new Set<string>();
    for (let i = 0; i < 600 * STEP_HZ; i++) {
      const actions: ActionEvent[] = [];
      const v = game.view();
      phases.add(v.phase);
      if (v.phase === 'play') sawPlay = true;
      if (sawPlay && (v.phase === 'gameOver' || v.phase === 'attract')) break;
      if (i % 40 === 0) {
        const balls = game.snapshot().balls;
        const low = balls.find((b) => b.y < 215 && b.vy < 200 && !b.heldBy && b.x < 470);
        const wantL = !!low && low.x < 242 && rng.next() > 0.3;
        const wantR = !!low && low.x >= 242 && rng.next() > 0.3;
        if (wantL !== flipL) {
          flipL = wantL;
          actions.push(act('flipL', flipL));
        }
        if (wantR !== flipR) {
          flipR = wantR;
          actions.push(act('flipR', flipR));
        }
        // Hold the plunger for about 0.6 s whenever a ball waits in the shooter lane.
        const waiting = balls.some((b) => b.x > 476 && b.y < 90 && Math.abs(b.vy) < 20);
        if (waiting && !plunging && i % 2000 === 0) {
          plunging = true;
          actions.push(act('plunge', true));
        } else if (plunging && i % 2000 === 1200) {
          plunging = false;
          actions.push(act('plunge', false));
        }
        if (v.phase === 'hiscore' && i % 400 === 0) actions.push(act('plunge', true), act('plunge', false));
      }
      game.step(actions);
      maxScore = Math.max(maxScore, game.view().score);
      game.drain();
    }
    expect(sawPlay, `seed ${seed} reached play`).toBe(true);
    expect(maxScore, `seed ${seed} scored`).toBeGreaterThan(10_000);
    expect(['gameOver', 'attract']).toContain(game.view().phase);
  }
});
