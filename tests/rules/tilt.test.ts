import { describe, expect, test } from 'vitest';
import { ALL_LAMPS, EL, SW } from '../../src/rules';
import { dmds, lampEffects, physCmds, RulesHarness, sounds } from './harness';

function playing(): RulesHarness {
  const h = new RulesHarness();
  h.startPlaying();
  h.effects();
  return h;
}

describe('tilt', () => {
  test('nudges emit a nudge and a shake', () => {
    const h = playing();
    h.tap('nudgeL');
    h.tap('nudgeR');
    h.tap('nudgeUp');
    const fx = h.effects();
    expect(physCmds(fx)).toEqual([
      { type: 'nudge', dx: -150, dy: 0 },
      { type: 'nudge', dx: 150, dy: 0 },
      { type: 'nudge', dx: 0, dy: 150 },
    ]);
    expect(fx.filter((e) => e.type === 'shake')).toHaveLength(3);
  });

  test('the meter decays 0.5/s: the warning test sees the decayed value', () => {
    const h = playing();
    h.tap('nudgeL');
    h.advance(100);
    h.tap('nudgeL'); // 0.95 + 1
    h.advance(100);
    h.tap('nudgeL'); // sees 1.9: no warning
    expect(sounds(h.effects())).not.toContain('sfx.tilt.warn');
    h.tap('nudgeL'); // sees 2.9: warning
    expect(sounds(h.effects())).toContain('sfx.tilt.warn');

    const spaced = playing();
    for (let i = 0; i < 10; i++) {
      spaced.tap('nudgeL');
      spaced.advance(2_000);
    }
    expect(sounds(spaced.effects())).not.toContain('sfx.tilt.warn');
  });

  test('warnings, then tilt: power off, flippers dead, lamps off, no bonus', () => {
    const h = playing();
    h.tap('nudgeL');
    h.tap('nudgeL');
    expect(sounds(h.effects())).not.toContain('sfx.tilt.warn');
    h.tap('nudgeL'); // meter was 2.0: warning 1
    h.tap('nudgeR'); // warning 2
    let fx = h.effects();
    expect(sounds(fx).filter((c) => c === 'sfx.tilt.warn')).toHaveLength(2);
    expect(dmds(fx).map((d) => [d.scene, d.args?.n])).toEqual([
      ['danger', 1],
      ['danger', 2],
    ]);
    expect(h.view().tilted).toBe(false);
    h.tap('nudgeUp'); // third warning tilts
    fx = h.effects();
    expect(h.view().tilted).toBe(true);
    expect(sounds(fx)).toContain('sfx.tilt');
    expect(physCmds(fx)).toEqual(
      expect.arrayContaining([
        { type: 'setPower', on: false },
        { type: 'flipper', id: EL.flipperL, on: false },
        { type: 'flipper', id: EL.flipperR, on: false },
      ]),
    );
    expect(dmds(fx).some((d) => d.scene === 'tilt')).toBe(true);
    h.steps(1);
    const lamps = h.view().lamps;
    expect(ALL_LAMPS.every((id) => lamps.get(id)?.mode === 'off')).toBe(true);
    // flippers dead, release still forwarded
    h.effects();
    h.press('flipL');
    expect(physCmds(h.effects())).toEqual([]);
    h.release('flipL');
    expect(physCmds(h.effects())).toEqual([{ type: 'flipper', id: EL.flipperL, on: false }]);
    // switches do not score while tilted
    expect(h.delta(() => h.sw(SW.rampMade))).toBe(0);
    // no ball save, no bonus: the next ball is served at once with power back on
    h.drain();
    fx = h.effects();
    expect(dmds(fx).some((d) => d.scene === 'bonus')).toBe(false);
    expect(physCmds(fx)).toEqual(
      expect.arrayContaining([
        { type: 'setPower', on: true },
        { type: 'spawnBall', at: 'spawn.plunger' },
      ]),
    );
    expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 2, tilted: false });
    h.steps(1);
    expect(lampEffects(h.effects()).some((l) => l.id === 'gi.lower' && l.mode === 'on')).toBe(true);
  });

  test('a tilt kicks a ball held in a saucer', () => {
    const h = playing();
    h.capture(EL.saucerMap);
    h.sw(SW.saucerMap);
    for (let i = 0; i < 5; i++) h.tap('nudgeL');
    expect(h.view().tilted).toBe(true);
    h.advance(600);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerMap });
  });
});

describe('flippers', () => {
  test('presses and releases are forwarded while a ball is in play', () => {
    const h = playing();
    h.press('flipR');
    h.release('flipR');
    expect(physCmds(h.effects())).toEqual([
      { type: 'flipper', id: EL.flipperR, on: true },
      { type: 'flipper', id: EL.flipperR, on: false },
    ]);
  });

  test('no flipper command in attract, but the release is', () => {
    const h = new RulesHarness();
    h.effects();
    h.tap('flipL');
    expect(physCmds(h.effects())).toEqual([{ type: 'flipper', id: EL.flipperL, on: false }]);
  });
});

describe('kickback', () => {
  test('lit at game start, unlit when used, relit after 40 spins', () => {
    const h = playing();
    expect(h.view().lamps.get('lamp.kickback')?.mode).toBe('on');
    h.sw(SW.outlaneL);
    h.phys({ type: 'hit', element: EL.kickback, kind: 'kickback', speed: 2400, x: 26, y: 150 });
    h.steps(1);
    let fx = h.effects();
    expect(physCmds(fx)).toContainEqual({ type: 'setKickback', id: EL.kickback, armed: false });
    expect(sounds(fx)).toContain('sfx.kickback');
    expect(dmds(fx).some((d) => d.scene === 'kickback')).toBe(true);
    expect(h.view().lamps.get('lamp.kickback')?.mode).toBe('off');
    h.spin(39);
    h.steps(1);
    expect(h.view().lamps.get('lamp.kickback')?.mode).toBe('off');
    h.effects();
    h.spin(1);
    h.steps(1);
    fx = h.effects();
    expect(physCmds(fx)).toContainEqual({ type: 'setKickback', id: EL.kickback, armed: true });
    expect(h.view().lamps.get('lamp.kickback')?.mode).toBe('on');
  });
});
