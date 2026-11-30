import { describe, expect, test } from 'vitest';
import type { BallId, GameEffect } from '../../src/core';
import { EL, type GameState, LAMP, SW } from '../../src/rules';
import { BIG_MODES } from '../../src/rules/modes/big';
import { dmds, physCmds, RulesHarness, sounds } from './harness';

/** The machine keeps its state private; tests read it the way modes do. */
function stateOf(h: RulesHarness): GameState {
  return (h.rules as unknown as { state: GameState }).state;
}

function completeBank(h: RulesHarness): void {
  for (const id of SW.drops) h.sw(id);
}

function shootVault(h: RulesHarness, ball: BallId): void {
  h.capture(EL.saucerVault, ball);
  h.sw(SW.saucerVault, ball);
}

/** A served ball reaches the shooter lane, is auto-plunged and leaves it. */
function autoPlunge(h: RulesHarness, ball: BallId): GameEffect[] {
  h.sw(SW.shooter, ball);
  h.advance(410);
  const fx = h.effects();
  h.swOpen(SW.shooter, ball);
  return fx;
}

/** Play, lock two balls and shoot the third lock (balls 1, 2, 3). */
function startMultiball(h: RulesHarness): void {
  h.startPlaying();
  for (const ball of [1, 2]) {
    completeBank(h);
    shootVault(h, ball);
    autoPlunge(h, ball + 1);
  }
  completeBank(h);
  shootVault(h, 3);
}

/** Multiball with all three balls (3, 4, 5) in play. */
function multiballRunning(): RulesHarness {
  const h = new RulesHarness({ modes: BIG_MODES });
  startMultiball(h);
  h.advance(4_600);
  h.effects();
  return h;
}

const jackpots = (fx: readonly GameEffect[]) =>
  dmds(fx)
    .filter((d) => d.scene === 'jackpot')
    .map((d) => d.args?.points);

describe('ball lock', () => {
  test('completing the bank lights the lock and leaves the bank down', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    h.startPlaying();
    completeBank(h);
    expect(stateOf(h).lockLit).toBe(true);
    h.effects();
    h.advance(2_000);
    expect(physCmds(h.effects()).filter((c) => c.type === 'setDropTarget')).toEqual([]);
    expect(h.view().lamps.get(LAMP.vault)?.mode).toBe('blink');
  });

  test('locks 1 and 2 remove the ball, reset the bank and auto-plunge a new one', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    h.startPlaying();
    for (const n of [1, 2]) {
      completeBank(h);
      h.effects();
      const points = h.delta(() => shootVault(h, n));
      const fx = h.effects();
      const cmds = physCmds(fx);
      expect(points).toBe(10_000);
      expect(cmds).toContainEqual({ type: 'removeBall', ball: n });
      expect(cmds.filter((c) => c.type === 'setDropTarget')).toHaveLength(3);
      expect(cmds).toContainEqual({ type: 'spawnBall', at: 'spawn.plunger' });
      expect(cmds.filter((c) => c.type === 'kick')).toEqual([]);
      expect(sounds(fx)).toContain('sting.lock');
      expect(dmds(fx)).toContainEqual({ type: 'dmd', scene: 'lock', args: { n }, priority: 2, ms: 2_000 });
      expect(h.view()).toMatchObject({ ballsLocked: n, ballsInPlay: 1, mode: null });
      expect(stateOf(h)).toMatchObject({ lockLit: false, dropsDown: [false, false, false] });
      expect(physCmds(autoPlunge(h, n + 1))).toContainEqual({ type: 'launch', power: 0.9 });
      h.steps(1);
      const lamps = h.view().lamps;
      for (const [i, id] of LAMP.locks.entries()) expect(lamps.get(id)?.mode).toBe(i < n ? 'on' : 'off');
    }
  });

  test('an unlit Vault is left to the base rules', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    h.startPlaying();
    expect(h.delta(() => shootVault(h, 1))).toBe(10_000);
    h.effects();
    h.advance(510);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerVault });
    expect(h.view()).toMatchObject({ ballsLocked: 0, ballsInPlay: 1 });
  });
});

describe('Sun Vault Multiball', () => {
  test('the third lock starts it and releases three balls 1.5 s apart', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    startMultiball(h);
    const s = stateOf(h);
    expect(h.view()).toMatchObject({ mode: 'multiball', ballsLocked: 3, modeShotsLeft: 3, modeMs: 0 });
    expect(s.multiballsPlayed).toBe(1);
    const start = h.effects();
    expect(sounds(start)).toContain('sting.multiball');
    expect(start).toContainEqual({ type: 'music', track: 'multiball' });
    expect(dmds(start)).toContainEqual({
      type: 'dmd',
      scene: 'multiball',
      args: { name: 'SUN VAULT MULTIBALL' },
      priority: 2,
      ms: 3_000,
    });
    h.steps(1);
    expect(h.view().lamps.get('gi.upper')?.mode).toBe('off');
    expect(h.view().ballSaveMs).toBeGreaterThan(11_000);
    h.advance(1_600);
    expect(h.view().lamps.get('gi.upper')?.mode).toBe('on');
    let cmds = physCmds(h.effects());
    expect(cmds).toContainEqual({ type: 'kick', device: EL.saucerVault });
    expect(cmds.filter((c) => c.type === 'spawnBall')).toHaveLength(0);
    h.advance(3_000);
    cmds = physCmds(h.effects());
    expect(cmds.filter((c) => c.type === 'spawnBall')).toHaveLength(2);
    expect(h.view()).toMatchObject({ ballsInPlay: 3, ballsLocked: 0, mode: 'multiball' });
  });

  test('jackpots rise by 25,000, un-light, and need a counted orbit', () => {
    const h = multiballRunning();
    h.sw(SW.orbitL, 3);
    expect(h.view().modeShotsLeft).toBe(2);
    h.sw(SW.orbitR, 3); // full loop: de-duplicated, no jackpot
    h.sw(SW.orbitL, 3); // already collected
    expect(jackpots(h.effects())).toEqual([100_000]);
    h.steps(1);
    expect(h.view().lamps.get(LAMP.orbitL)?.mode).not.toBe('blink');
    expect(h.view().lamps.get(LAMP.rampJackpot)).toEqual({ mode: 'blink', hz: 6 });
    h.sw(SW.rampMade, 4);
    h.sw(SW.rampMade, 4);
    h.advance(3_100);
    h.sw(SW.orbitR, 5);
    expect(jackpots(h.effects())).toEqual([125_000, 150_000]);
    expect(h.view().modeShotsLeft).toBe(1);
  });

  test('the super jackpot needs all three, then jackpots relight and keep rising', () => {
    const h = multiballRunning();
    expect(h.delta(() => shootVault(h, 3))).toBe(10_000);
    h.sw(SW.orbitL, 4);
    h.sw(SW.rampMade, 4);
    h.advance(3_100);
    h.sw(SW.orbitR, 4);
    h.steps(1);
    expect(h.view().lamps.get(LAMP.vault)).toEqual({ mode: 'pulse', hz: 3 });
    h.effects();
    expect(h.delta(() => shootVault(h, 5))).toBe(500_000);
    const fx = h.effects();
    expect(sounds(fx)).toContain('sting.super');
    expect(dmds(fx).find((d) => d.scene === 'superJackpot')?.args).toEqual({ points: 500_000 });
    expect(h.view().modeShotsLeft).toBe(3);
    h.advance(1_250);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerVault });
    h.sw(SW.rampMade, 4);
    expect(jackpots(h.effects())).toEqual([175_000]);
  });

  test('drops score but do not light the lock and re-raise 1 s after the bank is down', () => {
    const h = multiballRunning();
    expect(h.delta(() => h.sw(SW.drops[0], 3))).toBe(7_500);
    h.sw(SW.drops[1], 3);
    h.sw(SW.drops[2], 3);
    expect(stateOf(h).lockLit).toBe(false);
    h.effects();
    h.advance(1_010);
    expect(physCmds(h.effects()).filter((c) => c.type === 'setDropTarget')).toHaveLength(3);
    expect(stateOf(h).dropsDown).toEqual([false, false, false]);
  });

  test('ends when one ball remains, not while the ball save re-serves', () => {
    const h = multiballRunning();
    h.drain(3);
    expect(h.view()).toMatchObject({ ballsInPlay: 3, mode: 'multiball' });
    autoPlunge(h, 6);
    h.advance(12_000);
    h.drain(4);
    h.steps(1);
    expect(h.view()).toMatchObject({ ballsInPlay: 2, mode: 'multiball' });
    h.drain(5);
    h.steps(1);
    expect(h.view()).toMatchObject({ ballsInPlay: 1, mode: null, ballsLocked: 0, phase: 'play' });
    expect(stateOf(h).lockLit).toBe(false);
    expect(stateOf(h).wizardReady).toBe(false);
  });

  test('draining every ball ends the ball cleanly', () => {
    const h = multiballRunning();
    h.advance(14_100);
    for (const ball of [3, 4, 5]) h.drain(ball);
    expect(h.view()).toMatchObject({ mode: null, phase: 'bonus', ballsLocked: 0 });
    h.advance(5_000);
    expect(h.view()).toMatchObject({ ballNo: 2, mode: null, ballsLocked: 0, ballsInPlay: 1 });
  });

  test('a tilt exits cleanly', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    startMultiball(h);
    h.advance(1_000);
    for (let i = 0; i < 5; i++) h.tap('nudgeL');
    expect(h.view()).toMatchObject({ mode: null, tilted: true, ballsLocked: 0 });
    h.effects();
    h.advance(5_000);
    expect(physCmds(h.effects()).filter((c) => c.type === 'spawnBall')).toEqual([]);
  });

  test('lamps: jackpots blink, lock lamps on', () => {
    const h = multiballRunning();
    h.steps(1);
    const lamps = h.view().lamps;
    for (const id of [LAMP.orbitL, LAMP.ramp, LAMP.rampJackpot, LAMP.orbitR])
      expect(lamps.get(id)).toEqual({ mode: 'blink', hz: 6 });
    for (const id of LAMP.locks) expect(lamps.get(id)?.mode).toBe('on');
  });

  test('two machines sharing BIG_MODES keep separate state; runs are deterministic', () => {
    const run = (): GameEffect[] => {
      const a = multiballRunning();
      const b = multiballRunning();
      a.sw(SW.orbitL, 3);
      a.sw(SW.rampMade, 3);
      b.sw(SW.rampMade, 3);
      expect(jackpots(a.effects())).toEqual([100_000, 125_000]);
      expect(jackpots(b.effects())).toEqual([100_000]);
      expect(a.view().modeShotsLeft).toBe(1);
      expect(b.view().modeShotsLeft).toBe(2);
      a.advance(20_000);
      a.drain(3);
      a.drain(4);
      a.advance(10);
      return a.effects();
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });
});
