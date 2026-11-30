import { describe, expect, test } from 'vitest';
import type { BallId, GameEffect, PhysEvent } from '../../src/core';
import { EL, type GameState, LAMP, type Mode, SW } from '../../src/rules';
import { BIG_MODES } from '../../src/rules/modes/big';
import { dmds, physCmds, RulesHarness, sounds } from './harness';

function stateOf(h: RulesHarness): GameState {
  return (h.rules as unknown as { state: GameState }).state;
}

function shootSaucer(
  h: RulesHarness,
  sw: typeof SW.saucerMap | typeof SW.saucerVault,
  ball: BallId = 1,
): void {
  h.capture(sw === SW.saucerMap ? EL.saucerMap : EL.saucerVault, ball);
  h.sw(sw, ball);
}

/** A mission that would start at the Map Room whenever it is open. */
function fakeMission(): Mode & { started: number } {
  return {
    id: 'mission.jungle',
    started: 0,
    canStart: (s: Readonly<GameState>) => s.mapReady,
    onEnter(ctx) {
      this.started++;
      ctx.state.mapReady = false;
    },
    onEvent: (_ctx, _e: PhysEvent) => false,
    onTick: () => {},
    onExit: () => {},
  };
}

/** Wizard running with all four balls (1..4) in play. */
function wizardRunning(): RulesHarness {
  const h = new RulesHarness({ modes: BIG_MODES });
  h.startPlaying();
  stateOf(h).wizardReady = true;
  stateOf(h).missionsDone = [true, true, true, true];
  shootSaucer(h, SW.saucerMap);
  h.advance(4_600);
  h.effects();
  return h;
}

/** The six objectives in order, one ball each, with the orbits counted. */
function collectAll(h: RulesHarness): void {
  h.advance(3_100);
  h.sw(SW.orbitL, 1);
  h.sw(SW.rampMade, 1);
  shootSaucer(h, SW.saucerMap, 2);
  h.sw(SW.standups[1], 3);
  h.advance(3_100);
  h.sw(SW.orbitR, 4);
  shootSaucer(h, SW.saucerVault, 1);
}

describe('wizard mode', () => {
  test('not startable until wizardReady', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    h.startPlaying();
    stateOf(h).missionsDone = [true, true, true, true];
    shootSaucer(h, SW.saucerMap);
    expect(h.view().mode).toBeNull();
  });

  test('a multiball that ends with all missions done makes the wizard ready', () => {
    const h = new RulesHarness({ modes: BIG_MODES });
    h.startPlaying();
    stateOf(h).missionsDone = [true, true, true, true];
    stateOf(h).ballsLocked = 2;
    for (const id of SW.drops) h.sw(id);
    shootSaucer(h, SW.saucerVault);
    expect(h.view().mode).toBe('multiball');
    h.advance(20_000);
    h.drain(1);
    h.drain(2);
    h.steps(1);
    expect(h.view().mode).toBeNull();
    expect(stateOf(h).wizardReady).toBe(true);
    h.steps(1);
    expect(h.view().lamps.get(LAMP.wizard)?.mode).toBe('blink');
  });

  test('starts at the Map Room ahead of a mission and brings four balls', () => {
    const mission = fakeMission();
    const h = new RulesHarness({ modes: [...BIG_MODES, mission] });
    h.startPlaying();
    const s = stateOf(h);
    s.wizardReady = true;
    s.mapReady = true;
    h.effects();
    shootSaucer(h, SW.saucerMap);
    expect(mission.started).toBe(0);
    expect(h.view()).toMatchObject({ mode: 'wizard', modeShotsLeft: 6, modeMs: 0 });
    expect(s.wizardReady).toBe(false);
    const fx = h.effects();
    expect(fx).toContainEqual({ type: 'music', track: 'wizard' });
    expect(dmds(fx).find((d) => d.scene === 'multiball')?.args).toEqual({ name: 'HEART OF THE SUN' });
    h.steps(1);
    expect(h.view().ballSaveMs).toBeGreaterThan(19_000);
    h.advance(4_600);
    const cmds = physCmds(h.effects());
    expect(cmds).toContainEqual({ type: 'kick', device: EL.saucerMap });
    expect(cmds.filter((c) => c.type === 'spawnBall')).toHaveLength(3);
    expect(h.view().ballsInPlay).toBe(4);
  });

  test('each objective counts once but scores 75,000 every time', () => {
    const h = wizardRunning();
    expect(h.delta(() => shootSaucer(h, SW.saucerMap, 2))).toBe(75_000);
    const fx = h.effects();
    expect(dmds(fx)).toContainEqual({
      type: 'dmd',
      scene: 'message',
      args: { text: 'MAP ROOM', sub: '1 OF 6' },
      priority: 2,
      ms: 1_500,
    });
    expect(sounds(fx)).toContain('sting.jackpot');
    expect(h.view().modeShotsLeft).toBe(5);
    h.advance(900);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerMap });
    expect(h.delta(() => shootSaucer(h, SW.saucerMap, 2))).toBe(75_000);
    expect(sounds(h.effects())).not.toContain('sting.jackpot');
    expect(h.view().modeShotsLeft).toBe(5);
    // DIG is consumed: no standup score, no letter, the Map Room stays closed
    expect(h.delta(() => h.sw(SW.standups[0], 3))).toBe(75_000);
    expect(stateOf(h).dig).toEqual([false, false, false]);
    expect(h.view().modeShotsLeft).toBe(4);
  });

  test('the Sun Treasure needs all six, scores 2,000,000, then objectives reset', () => {
    const h = wizardRunning();
    collectAll(h);
    expect(h.view().modeShotsLeft).toBe(1);
    h.steps(1);
    expect(h.view().lamps.get(LAMP.vault)).toEqual({ mode: 'pulse', hz: 3 });
    h.advance(900);
    h.effects();
    expect(h.delta(() => shootSaucer(h, SW.saucerVault, 2))).toBe(2_000_000);
    const fx = h.effects();
    expect(dmds(fx)).toContainEqual({
      type: 'dmd',
      scene: 'superJackpot',
      args: { points: 2_000_000 },
      priority: 3,
      ms: 4_000,
    });
    expect(sounds(fx)).toContain('sting.super');
    expect(h.view().modeShotsLeft).toBe(6);
    h.advance(2_400);
    expect(physCmds(h.effects()).filter((c) => c.type === 'kick')).toEqual([]);
    h.advance(200);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerVault });
    // the second round starts over: the Vault is an objective again
    expect(h.delta(() => shootSaucer(h, SW.saucerVault, 2))).toBe(75_000);
  });

  test('drops are consumed and re-raised', () => {
    const h = wizardRunning();
    for (const id of SW.drops) expect(h.delta(() => h.sw(id, 1))).toBe(7_500);
    expect(stateOf(h).lockLit).toBe(false);
    h.advance(1_010);
    expect(physCmds(h.effects()).filter((c) => c.type === 'setDropTarget')).toHaveLength(3);
  });

  test('ends at one ball and resets the missions', () => {
    const h = wizardRunning();
    const s = stateOf(h);
    s.dig = [true, false, false];
    s.mapReady = true;
    h.advance(22_100);
    h.drain(1);
    h.drain(2);
    h.steps(1);
    expect(h.view().mode).toBe('wizard');
    h.drain(3);
    h.steps(1);
    expect(h.view()).toMatchObject({ mode: null, ballsInPlay: 1, phase: 'play' });
    expect(s).toMatchObject({
      missionsDone: [false, false, false, false],
      wizardReady: false,
      mapReady: false,
      dig: [false, false, false],
    });
  });

  test('lamps: wizard pulses, objectives blink, mission lamps chase', () => {
    const h = wizardRunning();
    h.sw(SW.rampMade, 1);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      h.steps(1);
      const lamps = h.view().lamps;
      expect(lamps.get(LAMP.wizard)).toEqual({ mode: 'pulse', hz: 2 });
      for (const id of [LAMP.orbitL, LAMP.mapReady, ...LAMP.dig, LAMP.orbitR, LAMP.vault])
        expect(lamps.get(id)).toEqual({ mode: 'blink', hz: 6 });
      expect(lamps.get(LAMP.ramp)?.mode).toBe('on');
      const on = LAMP.missions.filter((id) => lamps.get(id)?.mode === 'on');
      expect(on).toHaveLength(1);
      seen.push(LAMP.missions.indexOf(on[0] ?? 'lamp.wizard'));
      h.advance(250);
    }
    expect(new Set(seen).size).toBe(4);
  });

  test('deterministic', () => {
    const run = (): GameEffect[] => {
      const h = wizardRunning();
      collectAll(h);
      h.advance(1_000);
      shootSaucer(h, SW.saucerVault, 2);
      h.advance(25_000);
      for (const ball of [1, 2, 3]) h.drain(ball);
      h.advance(10);
      return h.effects();
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });
});
