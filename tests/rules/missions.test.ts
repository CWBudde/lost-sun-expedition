import { describe, expect, test } from 'vitest';
import type { GameEffect } from '../../src/core';
import { EL, type Mode, POINTS, SW } from '../../src/rules';
import { createMissions, MISSIONS } from '../../src/rules/modes/missions';
import { dmds, physCmds, RulesHarness, sounds } from './harness';

/** Longer than the 6 s combo window and the 3 s orbit de-duplication. */
const GAP = 6_500;
const HOLD = 2_100;

/** Complete DIG through the base rules and shoot the Map Room; the saucer captures the ball. */
function openMap(h: RulesHarness): void {
  for (const id of SW.standups) h.sw(id);
  h.capture(EL.saucerMap);
  h.sw(SW.saucerMap);
}

function playing(modes: readonly Mode[] = createMissions()): RulesHarness {
  const h = new RulesHarness({ modes });
  h.startPlaying();
  return h;
}

/** Start the next mission and wait out the title-card hold. */
function enter(h: RulesHarness): void {
  openMap(h);
  h.advance(HOLD);
}

/** Score deltas of each step; mission awards plus the base scoring of unconsumed switches. */
function shots(h: RulesHarness, steps: ReadonlyArray<() => void>): number[] {
  return steps.map((fn) => {
    h.advance(GAP);
    return h.delta(fn);
  });
}

const jungle = (h: RulesHarness) =>
  shots(
    h,
    [0, 1, 2].map(() => () => h.sw(SW.rampMade)),
  );
const dig = (h: RulesHarness) =>
  shots(h, [
    ...SW.standups.map((id) => () => h.sw(id)),
    () => {
      h.capture(EL.saucerMap);
      h.sw(SW.saucerMap);
    },
  ]);
const biplane = (h: RulesHarness) =>
  shots(
    h,
    [SW.orbitL, SW.orbitR, SW.orbitL, SW.orbitR].map((id) => () => h.sw(id)),
  );
const idol = (h: RulesHarness) =>
  shots(h, [
    ...SW.drops.map((id) => () => h.sw(id)),
    () => {
      h.capture(EL.saucerVault);
      h.sw(SW.saucerVault);
    },
  ]);

function scenes(effects: readonly GameEffect[], scene: string) {
  return dmds(effects).filter((d) => d.scene === scene);
}

describe('missions', () => {
  test('start in order 1 to 4 with exact awards on top of base scoring', () => {
    const h = playing();
    const R = POINTS.ramp;
    const O = POINTS.orbit;
    const expected: Array<[string, (h: RulesHarness) => number[], number[], number]> = [
      ['mission.jungle', jungle, [50_000 + R, 75_000 + R, 100_000 + 150_000 + R], 375_000],
      ['mission.dig', dig, [40_000, 40_000, 40_000, 150_000], 270_000],
      ['mission.biplane', biplane, [60_000 + O, 60_000 + O, 60_000 + O, 60_000 + 200_000 + O], 440_000],
      ['mission.idol', idol, [50_000, 50_000, 50_000, 250_000], 400_000],
    ];
    for (const [id, play, deltas, total] of expected) {
      enter(h);
      expect(h.view().mode).toBe(id);
      h.effects();
      expect(play(h)).toEqual(deltas);
      const fx = h.effects();
      expect(sounds(fx)).toContain('sting.mission.done');
      expect(scenes(fx, 'missionDone')[0]?.args).toMatchObject({ points: total });
      expect(h.view().mode).toBeNull();
      h.advance(2_000);
    }
    h.steps(1);
    for (const id of ['lamp.mission.1', 'lamp.mission.2', 'lamp.mission.3', 'lamp.mission.4'] as const)
      expect(h.view().lamps.get(id)).toEqual({ mode: 'on' });
    // all done, but no multiball played: the Map Room starts nothing
    openMap(h);
    expect(h.view().mode).toBeNull();
    expect(h.view().lamps.get('lamp.wizard')).toEqual({ mode: 'off' });
  });

  test('enter clears the Map Room and DIG, plays the start cues and holds the timer', () => {
    const h = playing();
    h.sw(SW.standups[0]);
    h.sw(SW.standups[1]);
    h.sw(SW.standups[2]);
    h.sw(SW.standups[0]); // D lit again after DIG completion
    h.effects();
    h.capture(EL.saucerMap);
    h.sw(SW.saucerMap);
    const fx = h.effects();
    expect(sounds(fx)).toContain('sting.mission.start');
    expect(fx).toContainEqual({ type: 'music', track: 'mission' });
    expect(scenes(fx, 'missionStart')[0]).toMatchObject({ args: { n: 1 }, priority: 2, ms: 2000 });
    expect(scenes(fx, 'missionStatus')[0]).toMatchObject({ args: { secs: 40, shots: 3, total: 40 }, ms: 0 });
    expect(h.view()).toMatchObject({ mode: 'mission.jungle', modeMs: 40_000, modeShotsLeft: 3 });
    h.advance(1_900);
    expect(h.view().modeMs).toBe(40_000);
    h.steps(1);
    expect(h.view().lamps.get('lamp.map.ready')).toEqual({ mode: 'off' });
    expect(h.view().lamps.get('lamp.dig.d')).toEqual({ mode: 'off' });
  });

  test('missionStatus is re-sent about once per second with decreasing secs', () => {
    const h = playing();
    enter(h);
    h.effects();
    h.advance(3_050);
    const secs = scenes(h.effects(), 'missionStatus').map((d) => d.args?.secs);
    expect(secs).toEqual([39, 38, 37]);
    h.sw(SW.rampMade);
    expect(scenes(h.effects(), 'missionStatus')[0]?.args).toMatchObject({ shots: 2 });
  });

  test('timeout fails the mission; it can be retried', () => {
    const h = playing();
    openMap(h);
    h.advance(2_000 + 39_900);
    expect(h.view().mode).toBe('mission.jungle');
    h.effects();
    h.advance(200);
    const fx = h.effects();
    expect(sounds(fx)).toContain('sting.mission.fail');
    expect(scenes(fx, 'missionFail')[0]).toMatchObject({ priority: 2, ms: 2000 });
    expect(h.view().mode).toBeNull();
    h.steps(1);
    expect(h.view().lamps.get('lamp.mission.1')).toEqual({ mode: 'off' });
    enter(h);
    expect(h.view()).toMatchObject({ mode: 'mission.jungle', modeShotsLeft: 3 });
  });

  test('lamps: running insert blinks, needed shots strobe', () => {
    const h = playing();
    enter(h);
    h.steps(1);
    const lamps = h.view().lamps;
    expect(lamps.get('lamp.mission.1')).toEqual({ mode: 'blink', hz: 4 });
    expect(lamps.get('lamp.ramp')).toEqual({ mode: 'blink', hz: 8 });
  });

  test('Desert Dig counts a letter once and does not re-light the Map Room', () => {
    const h = playing();
    enter(h);
    jungle(h);
    h.advance(2_000);
    enter(h);
    expect(h.view().mode).toBe('mission.dig');
    expect(h.delta(() => h.sw(SW.standups[1]))).toBe(40_000);
    expect(h.delta(() => h.sw(SW.standups[1]))).toBe(0);
    expect(h.view().modeShotsLeft).toBe(3);
    h.steps(1);
    expect(h.view().lamps.get('lamp.dig.i')?.mode).not.toBe('blink');
    expect(h.view().lamps.get('lamp.dig.d')).toEqual({ mode: 'blink', hz: 8 });
    h.sw(SW.standups[0]);
    h.sw(SW.standups[2]);
    h.steps(1);
    expect(h.view().lamps.get('lamp.map.ready')).toEqual({ mode: 'blink', hz: 8 });
    h.advance(40_000); // time out
    expect(h.view().mode).toBeNull();
    expect(h.view().lamps.get('lamp.map.ready')).toEqual({ mode: 'off' });
    expect(h.view().lamps.get('lamp.dig.d')).toEqual({ mode: 'off' });
  });

  test('second completed mission lights the extra ball', () => {
    const h = playing();
    enter(h);
    jungle(h);
    h.steps(1);
    expect(h.view().lamps.get('lamp.map.extraball')).toEqual({ mode: 'off' });
    h.advance(2_000);
    enter(h);
    dig(h);
    h.steps(1);
    expect(h.view().lamps.get('lamp.map.extraball')).toEqual({ mode: 'on' });
  });

  test('Biplane ignores a de-duplicated orbit and scores spins at 5,000', () => {
    const h = playing();
    for (const play of [jungle, dig]) {
      enter(h);
      play(h);
      h.advance(2_000);
    }
    enter(h);
    expect(h.view().mode).toBe('mission.biplane');
    h.advance(GAP);
    expect(h.delta(() => h.sw(SW.orbitL))).toBe(60_000 + POINTS.orbit);
    h.advance(1_000);
    expect(h.delta(() => h.sw(SW.orbitR))).toBe(0);
    expect(h.view().modeShotsLeft).toBe(3);
    h.effects();
    expect(h.delta(() => h.spin(3))).toBe(15_000);
    expect(sounds(h.effects()).filter((c) => c === 'sfx.spinner')).toHaveLength(3);
  });

  test('Idol resets the bank on enter and exit and ignores an early Vault hit', () => {
    const h = playing();
    for (const play of [jungle, dig, biplane]) {
      enter(h);
      play(h);
      h.advance(2_000);
    }
    h.effects();
    openMap(h);
    expect(h.view().mode).toBe('mission.idol');
    const drops = (fx: GameEffect[]) => physCmds(fx).filter((c) => c.type === 'setDropTarget');
    expect(drops(h.effects())).toHaveLength(3);
    h.advance(HOLD);
    h.sw(SW.drops[0]);
    h.effects();
    h.capture(EL.saucerVault);
    expect(h.delta(() => h.sw(SW.saucerVault))).toBe(POINTS.saucer);
    expect(h.view().modeShotsLeft).toBe(3);
    h.advance(600);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerVault });
    h.sw(SW.drops[1]);
    h.sw(SW.drops[2]);
    h.advance(1_500);
    // the bank was completed inside the mission: no lock lit, no base auto-reset
    expect(drops(h.effects())).toEqual([]);
    expect(h.view().lamps.get('lamp.vault')).toEqual({ mode: 'blink', hz: 8 });
    h.advance(45_000);
    expect(h.view().mode).toBeNull();
    expect(drops(h.effects())).toHaveLength(3);
    expect(h.view().lamps.get('lamp.vault')).toEqual({ mode: 'off' });
  });

  test('draining the last ball exits quietly; the next ball has no mode', () => {
    const h = playing();
    enter(h);
    h.advance(13_000); // past ball save and grace
    h.effects();
    h.drain();
    expect(h.view().mode).toBeNull();
    h.advance(6_000);
    const fx = h.effects();
    expect(sounds(fx)).not.toContain('sting.mission.fail');
    expect(scenes(fx, 'missionFail')).toEqual([]);
    expect(h.view()).toMatchObject({ ballNo: 2, mode: null });
  });

  test('wizard becomes ready when the last mission completes after a multiball', () => {
    const multiballPlayed: Mode = {
      id: 'multiball',
      canStart: () => false,
      onEnter: () => {},
      onEvent: () => false,
      onTick: () => {},
      onExit: () => {},
      onIdleEvent: (ctx) => {
        ctx.state.multiballsPlayed = 1;
        return false;
      },
    };
    const h = playing([multiballPlayed, ...createMissions()]);
    for (const play of [jungle, dig, biplane, idol]) {
      enter(h);
      play(h);
      h.advance(2_000);
    }
    h.steps(1);
    expect(h.view().lamps.get('lamp.wizard')).toEqual({ mode: 'blink', hz: 4 });
  });

  test('two machines sharing MISSIONS do not share mission state', () => {
    const a = playing(MISSIONS);
    const b = playing(MISSIONS);
    enter(a);
    enter(b);
    a.sw(SW.rampMade);
    a.advance(GAP);
    a.sw(SW.rampMade);
    expect(b.delta(() => b.sw(SW.rampMade))).toBe(50_000 + POINTS.ramp);
    expect(a.view().modeShotsLeft).toBe(1);
    expect(b.view().modeShotsLeft).toBe(2);
  });

  test('deterministic: the same script gives the same effects', () => {
    const script = () => {
      const h = playing();
      enter(h);
      jungle(h);
      enter(h);
      dig(h);
      return JSON.stringify(h.effects());
    };
    expect(script()).toBe(script());
  });
});
